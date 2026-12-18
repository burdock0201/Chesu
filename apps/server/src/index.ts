import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeRulesetHash } from '@chesu/engine';
import {
  CLIENT_VERSION,
  PROTOCOL_VERSION,
  type AvatarPieceType,
  type ClientMessage,
  type PlayerAvatar,
  type PlayerProfile,
  type ServerMessage,
} from '@chesu/protocol';
import { WebSocketServer, type WebSocket } from 'ws';
import { RoomManager } from './roomManager.js';

export interface ChesuServerOptions {
  port?: number;
  host?: string;
}

export interface ChesuServerHandle {
  port: number;
  close: () => Promise<void>;
}

interface ConnectionContext {
  authed: boolean;
  sessionId: string | null;
  profile: PlayerProfile;
}

const VALID_AVATAR_PIECES = new Set<AvatarPieceType>(['P', 'N', 'B', 'R', 'Q', 'K']);

function sanitizeAvatar(raw?: PlayerAvatar): PlayerAvatar | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  if (raw.kind === 'image' && typeof raw.dataUrl === 'string') {
    if (
      raw.dataUrl.length <= 65_536 &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(raw.dataUrl)
    ) {
      return { kind: 'image', dataUrl: raw.dataUrl };
    }
  }
  const piece: AvatarPieceType =
    raw.pieceType && VALID_AVATAR_PIECES.has(raw.pieceType) ? raw.pieceType : 'P';
  return { kind: 'piece', pieceType: piece };
}

function sanitizeProfile(p?: PlayerProfile): PlayerProfile {
  const rawName = typeof p?.name === 'string' ? p.name.trim() : '';
  const name = rawName.length > 0 ? rawName.slice(0, 16) : 'PLAYER';
  const rawRating = typeof p?.rating === 'number' && Number.isFinite(p.rating) ? Math.round(p.rating) : 1200;
  const rating = Math.max(100, Math.min(4000, rawRating));
  const avatar = sanitizeAvatar(p?.avatar);
  return avatar ? { name, rating, avatar } : { name, rating };
}

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(msg));
  }
}

export function startChesuServer(
  options: ChesuServerOptions = {}
): Promise<ChesuServerHandle> {
  const port = options.port ?? Number(process.env.PORT ?? 8787);
  const host = options.host ?? process.env.HOST ?? '0.0.0.0';
  const expectedRulesetHash = computeRulesetHash('classic-king-capture');
  const roomManager = new RoomManager();

  const cleanupTimer = setInterval(() => {
    roomManager.cleanupIdleRooms();
  }, 60_000);

  const httpServer = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'GET' && (req.url === '/health' || req.url === '/')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'chesu-server',
          serverVersion: CLIENT_VERSION,
          protocolVersion: PROTOCOL_VERSION,
          rulesetHash: expectedRulesetHash,
          activeRooms: roomManager.roomCount,
        })
      );
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  const wss = new WebSocketServer({ server: httpServer });
  const contexts = new WeakMap<WebSocket, ConnectionContext>();
  const isAlive = new WeakMap<WebSocket, boolean>();

  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (isAlive.get(client) === false) {
        client.terminate();
        continue;
      }
      isAlive.set(client, false);
      try {
        client.ping();
      } catch {
        // Ignore terminated socket write edge error
      }
    }
  }, 25_000);

  wss.on('connection', (ws) => {
    contexts.set(ws, { authed: false, sessionId: null, profile: { name: 'PLAYER', rating: 1200 } });
    isAlive.set(ws, true);
    ws.on('pong', () => {
      isAlive.set(ws, true);
    });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        send(ws, {
          type: 'ERROR',
          code: 'BAD_JSON',
          message: 'Malformed JSON payload',
        });
        return;
      }

      const ctx = contexts.get(ws)!;

      if (msg.type === 'PING') {
        send(ws, {
          type: 'PONG',
          clientTimeMs: msg.clientTimeMs,
          serverTimeMs: Date.now(),
        });
        return;
      }

      if (msg.type === 'HELLO') {
        if (msg.protocolVersion !== PROTOCOL_VERSION) {
          send(ws, {
            type: 'HELLO_REJECT',
            code: 'CLIENT_UPDATE_REQUIRED',
            requiredVersion: CLIENT_VERSION,
            message: `프로토콜 버전이 다릅니다 (서버 v${PROTOCOL_VERSION}, 클라이언트 v${msg.protocolVersion}). 런처에서 최신 버전으로 업데이트해 주세요.`,
          });
          return;
        }
        if (msg.rulesetHash !== expectedRulesetHash) {
          send(ws, {
            type: 'HELLO_REJECT',
            code: 'RULESET_MISMATCH',
            requiredVersion: CLIENT_VERSION,
            message: `규칙/증강 해시가 서버와 일치하지 않습니다. 런처를 통해 Chesu 클라이언트를 업데이트해 주세요.`,
          });
          return;
        }

        ctx.authed = true;
        ctx.sessionId = msg.sessionId;
        ctx.profile = sanitizeProfile(msg.profile);
        send(ws, {
          type: 'HELLO_OK',
          sessionId: msg.sessionId,
          serverVersion: CLIENT_VERSION,
          protocolVersion: PROTOCOL_VERSION,
          rulesetHash: expectedRulesetHash,
        });
        return;
      }

      if (!ctx.authed || !ctx.sessionId) {
        send(ws, {
          type: 'ERROR',
          code: 'HANDSHAKE_REQUIRED',
          message: 'HELLO handshake must complete before sending game messages',
        });
        return;
      }

      switch (msg.type) {
        case 'UPDATE_PROFILE': {
          ctx.profile = sanitizeProfile(msg.profile);
          roomManager.updateSessionProfile(ctx.sessionId, ctx.profile);
          break;
        }

        case 'CREATE_ROOM': {
          try {
            const room = roomManager.createRoom(
              ctx.sessionId,
              ws,
              msg.modeId,
              msg.timeControlId,
              ctx.profile
            );
            send(ws, {
              type: 'ROOM_CREATED',
              roomCode: room.roomCode,
              seat: 'w',
              timeControlId: room.timeControlId,
            });
          } catch (err) {
            send(ws, {
              type: 'ERROR',
              code: 'CREATE_ROOM_FAILED',
              message: err instanceof Error ? err.message : 'Failed to create room',
            });
          }
          break;
        }

        case 'JOIN_ROOM': {
          const joined = roomManager.joinRoom(msg.roomCode, ctx.sessionId, ws, ctx.profile);
          if (!joined.ok) {
            send(ws, {
              type: 'ERROR',
              code: 'JOIN_ROOM_FAILED',
              message: joined.error,
            });
            return;
          }
          if (joined.rejoined) {
            joined.room.handleReconnect(ctx.sessionId, ws, -1);
          } else if (joined.room.isFull) {
            joined.room.startMatch();
          }
          break;
        }

        case 'QUICK_MATCH': {
          try {
            const qm = roomManager.enqueueQuickMatch(
              ctx.sessionId,
              ws,
              msg.modeId,
              msg.timeControlId,
              ctx.profile
            );
            if (qm.matched) {
              qm.room.startMatch();
            } else {
              send(ws, {
                type: 'QUEUED_FOR_MATCH',
                timeControlId: msg.timeControlId,
              });
            }
          } catch (err) {
            send(ws, {
              type: 'ERROR',
              code: 'QUICK_MATCH_FAILED',
              message: err instanceof Error ? err.message : 'Quick match failed',
            });
          }
          break;
        }

        case 'CANCEL_QUICK_MATCH': {
          roomManager.removeFromQueues(ctx.sessionId);
          send(ws, { type: 'QUICK_MATCH_CANCELLED' });
          break;
        }

        case 'LEAVE_ROOM': {
          roomManager.leaveRoom(msg.roomCode, ctx.sessionId, ws);
          break;
        }

        case 'SEND_COMMAND': {
          const room = roomManager.getRoom(msg.roomCode);
          if (!room) {
            send(ws, {
              type: 'COMMAND_REJECTED',
              roomCode: msg.roomCode,
              ackId: msg.ackId,
              reason: 'Room does not exist',
            });
            return;
          }
          room.handleCommand(ctx.sessionId, msg.ackId, msg.command);
          break;
        }

        case 'RECONNECT_ROOM': {
          const room = roomManager.getRoom(msg.roomCode);
          if (!room || !room.handleReconnect(msg.sessionId, ws, msg.lastVersion)) {
            send(ws, {
              type: 'ERROR',
              code: 'RECONNECT_FAILED',
              message: '재접속할 대국 방을 찾을 수 없습니다.',
            });
          } else {
            ctx.sessionId = msg.sessionId;
          }
          break;
        }

        case 'REQUEST_REMATCH': {
          const room = roomManager.getRoom(msg.roomCode);
          if (room) {
            room.handleRematchRequest(ctx.sessionId);
          }
          break;
        }

        case 'CHAT_SEND': {
          const room = roomManager.getRoom(msg.roomCode);
          if (room) {
            room.handleChat(ctx.sessionId, msg.text);
          }
          break;
        }
      }
    });

    ws.on('close', () => {
      const ctx = contexts.get(ws);
      if (ctx?.sessionId) {
        roomManager.handleDisconnect(ctx.sessionId, ws);
      }
    });
  });

  return new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      const addr = httpServer.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        port: boundPort,
        close: () =>
          new Promise<void>((resClose) => {
            clearInterval(cleanupTimer);
            clearInterval(heartbeatTimer);
            roomManager.disposeAll();
            for (const client of wss.clients) {
              client.terminate();
            }
            wss.close(() => {
              httpServer.close(() => resClose());
            });
          }),
      });
    });
  });
}

// Run standalone if invoked directly
const isMain =
  typeof process !== 'undefined' &&
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]!);

if (isMain) {
  const bindHost = process.env.HOST ?? '0.0.0.0';
  startChesuServer({ host: bindHost })
    .then((handle) => {
      console.log(`[chesu-server] listening on ws://${bindHost}:${handle.port}`);
      const shutdown = (signal: string) => {
        console.log(`[chesu-server] ${signal} received, shutting down cleanly...`);
        void handle.close().then(() => process.exit(0));
      };
      process.once('SIGTERM', () => shutdown('SIGTERM'));
      process.once('SIGINT', () => shutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('[chesu-server] failed to start:', err);
      process.exit(1);
    });
}
