import { randomBytes, randomInt } from 'node:crypto';
import {
  createInitialState,
  getGameMode,
  opponentOf,
  reduceGameState,
  rollDraftOffers,
  type AuthoritativeAction,
  type ClientCommand,
  type Color,
  type GameState,
} from '@chesu/engine';
import {
  getTimeControl,
  type ChatMessage,
  type ClockSnapshot,
  type CommittedEnvelope,
  type PlayerProfile,
  type RoomPlayersInfo,
  type ServerMessage,
  type TimeControlId,
  type TimeControlPreset,
} from '@chesu/protocol';
import type { WebSocket } from 'ws';

const LAG_TOLERANCE_PER_TURN_MS = 300;
const NETWORK_TRANSIT_GRACE_MS = 120;
const GLOBAL_VOTE_DURATION_MS = 20_000;
const DISCONNECT_GRACE_MS = 60_000;

export interface SeatBinding {
  sessionId: string;
  ws: WebSocket | null;
  profile: PlayerProfile;
}

export class GameRoom {
  readonly roomCode: string;
  readonly modeId: string;
  readonly timeControlId: TimeControlId;
  readonly timeControl: TimeControlPreset;

  state: GameState;
  envelopes: CommittedEnvelope[] = [];
  seats: Record<Color, SeatBinding | null> = { w: null, b: null };
  rematchRequests = new Set<Color>();
  chatHistory: ChatMessage[] = [];

  private chatSeq = 1;
  private wRemainingMs: number | null;
  private bRemainingMs: number | null;
  private turnStartedAtMs: number | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private voteTimer: ReturnType<typeof setTimeout> | null = null;
  private voteDeadlineAtMs: number | null = null;
  private disconnectTimers: Record<Color, ReturnType<typeof setTimeout> | null> = { w: null, b: null };
  private disconnectDeadlines: Record<Color, number | null> = { w: null, b: null };
  private lastClockBroadcastAtMs = 0;
  readonly createdAtMs = Date.now();
  lastActivityAtMs = Date.now();

  constructor(roomCode: string, modeId: string, timeControlId: TimeControlId) {
    this.roomCode = roomCode;
    this.modeId = modeId;
    this.timeControlId = timeControlId;
    this.timeControl = getTimeControl(timeControlId);
    const mode = getGameMode(modeId);
    const pool = mode.globalAugmentPool;
    const openingGlobalId =
      pool.length > 0 ? pool[randomInt(pool.length)] : undefined;
    const rngSeed = randomBytes(8).toString('hex');
    this.state = createInitialState(modeId, openingGlobalId, rngSeed);
    this.wRemainingMs = this.timeControl.initialMs;
    this.bRemainingMs = this.timeControl.initialMs;
  }

  get isFull(): boolean {
    return this.seats.w !== null && this.seats.b !== null;
  }

  get isEmpty(): boolean {
    const wOnline = this.seats.w?.ws !== null && this.seats.w?.ws !== undefined;
    const bOnline = this.seats.b?.ws !== null && this.seats.b?.ws !== undefined;
    return !wOnline && !bOnline;
  }

  get playersInfo(): RoomPlayersInfo {
    return {
      wConnected: Boolean(this.seats.w?.ws && this.seats.w.ws.readyState === 1),
      bConnected: Boolean(this.seats.b?.ws && this.seats.b.ws.readyState === 1),
      wProfile: this.seats.w?.profile,
      bProfile: this.seats.b?.profile,
    };
  }

  seatOfSession(sessionId: string): Color | null {
    if (this.seats.w?.sessionId === sessionId) return 'w';
    if (this.seats.b?.sessionId === sessionId) return 'b';
    return null;
  }

  assignSeat(
    seat: Color,
    sessionId: string,
    ws: WebSocket,
    profile: PlayerProfile = { name: 'PLAYER', rating: 1200 }
  ): void {
    this.seats[seat] = { sessionId, ws, profile };
    this.lastActivityAtMs = Date.now();
  }

  updateProfile(sessionId: string, profile: PlayerProfile): void {
    const seat = this.seatOfSession(sessionId);
    if (!seat) return;
    const binding = this.seats[seat];
    if (binding) {
      binding.profile = profile;
    }
  }

  attachSocket(seat: Color, ws: WebSocket): void {
    const binding = this.seats[seat];
    if (binding) {
      binding.ws = ws;
    }
    this.lastActivityAtMs = Date.now();
  }

  detachSocket(sessionId: string, ws: WebSocket): Color | null {
    for (const color of ['w', 'b'] as const) {
      const binding = this.seats[color];
      if (binding && binding.sessionId === sessionId && binding.ws === ws) {
        binding.ws = null;
        this.lastActivityAtMs = Date.now();
        return color;
      }
    }
    return null;
  }

  private isClockRunning(): boolean {
    return (
      this.timeControl.initialMs !== null &&
      (this.state.phase === 'MAIN_TURN' || this.state.phase === 'TICKET_CHOICE') &&
      this.state.ply >= 2 &&
      this.turnStartedAtMs !== null
    );
  }

  getClockSnapshot(nowMs = performance.now()): ClockSnapshot {
    if (this.timeControl.initialMs === null) {
      return { wMs: null, bMs: null, active: null };
    }

    let wMs = this.wRemainingMs ?? 0;
    let bMs = this.bRemainingMs ?? 0;
    const active = this.isClockRunning() ? this.state.turn : null;

    if (active && this.turnStartedAtMs !== null) {
      const elapsed = Math.max(0, nowMs - this.turnStartedAtMs);
      if (active === 'w') {
        wMs = Math.max(0, wMs - elapsed);
      } else {
        bMs = Math.max(0, bMs - elapsed);
      }
    }

    return { wMs: Math.round(wMs), bMs: Math.round(bMs), active };
  }

  private clearVoteTimer(): void {
    if (this.voteTimer) {
      clearTimeout(this.voteTimer);
      this.voteTimer = null;
    }
    this.voteDeadlineAtMs = null;
  }

  private clearDisconnectTimer(seat: Color): void {
    const timer = this.disconnectTimers[seat];
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers[seat] = null;
    }
    this.disconnectDeadlines[seat] = null;
  }

  private clearAllDisconnectTimers(): void {
    this.clearDisconnectTimer('w');
    this.clearDisconnectTimer('b');
  }

  private startGlobalVoteTimer(): void {
    this.clearVoteTimer();
    if (this.state.phase !== 'GLOBAL_VOTE' || !this.state.globalVote) return;
    this.voteDeadlineAtMs = Date.now() + GLOBAL_VOTE_DURATION_MS;
    this.voteTimer = setTimeout(() => {
      this.voteTimer = null;
      this.voteDeadlineAtMs = null;
      if (this.state.phase !== 'GLOBAL_VOTE' || !this.state.globalVote) return;
      const actor: Color =
        this.state.globalVote.votes.w === null
          ? 'w'
          : this.state.globalVote.votes.b === null
            ? 'b'
            : 'w';
      const action: AuthoritativeAction = {
        type: 'VOTE_GLOBAL_AUGMENT',
        actor,
        agree: false,
      };
      const res = reduceGameState(this.state, action);
      if (res.ok) {
        this.state = res.state;
        const envelope: CommittedEnvelope = {
          version: this.state.version,
          action,
          events: res.events,
          clocks: this.getClockSnapshot(),
          serverTimeMs: Date.now(),
        };
        this.envelopes.push(envelope);
        this.broadcast({
          type: 'ENVELOPE_COMMITTED',
          roomCode: this.roomCode,
          envelope,
        });
      }
    }, GLOBAL_VOTE_DURATION_MS + 400);
  }

  startMatch(): void {
    this.lastActivityAtMs = Date.now();
    this.clearAllDisconnectTimers();
    this.startClockLoop();
    this.startGlobalVoteTimer();

    for (const seat of ['w', 'b'] as const) {
      this.sendToSeat(seat, {
        type: 'MATCH_READY',
        roomCode: this.roomCode,
        seat,
        modeId: this.modeId,
        timeControlId: this.timeControlId,
        initialState: this.state,
        clocks: this.getClockSnapshot(),
        version: this.state.version,
        players: this.playersInfo,
        voteDeadlineAtMs: this.voteDeadlineAtMs,
      });
    }
  }

  private startClockLoop(): void {
    this.stopClockLoop();
    if (this.timeControl.initialMs === null) return;

    this.tickTimer = setInterval(() => {
      if (!this.isClockRunning()) return;
      const now = performance.now();
      const snap = this.getClockSnapshot(now);
      const active = this.state.turn;
      const remaining = active === 'w' ? snap.wMs : snap.bMs;

      if (remaining !== null && remaining <= 0) {
        if (active === 'w') this.wRemainingMs = 0;
        else this.bRemainingMs = 0;
        this.turnStartedAtMs = null;

        const res = reduceGameState(this.state, {
          type: 'TIMEOUT',
          loser: active,
        });
        if (res.ok) {
          this.state = res.state;
          const envelope: CommittedEnvelope = {
            version: this.state.version,
            action: { type: 'TIMEOUT', loser: active },
            events: res.events,
            clocks: this.getClockSnapshot(now),
            serverTimeMs: Date.now(),
          };
          this.envelopes.push(envelope);
          this.broadcast({
            type: 'ENVELOPE_COMMITTED',
            roomCode: this.roomCode,
            envelope,
          });
        }
        this.stopClockLoop();
        return;
      }

      if (now - this.lastClockBroadcastAtMs >= 1000) {
        this.lastClockBroadcastAtMs = now;
        this.broadcast({
          type: 'CLOCK_TICK',
          roomCode: this.roomCode,
          clocks: snap,
          serverTimeMs: Date.now(),
        });
      }
    }, 250);
  }

  stopClockLoop(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  handleCommand(
    sessionId: string,
    ackId: number,
    command: ClientCommand
  ): void {
    const seat = this.seatOfSession(sessionId);
    if (!seat) {
      this.sendToSession(sessionId, {
        type: 'COMMAND_REJECTED',
        roomCode: this.roomCode,
        ackId,
        reason: 'Not a participant in this room',
      });
      return;
    }

    if (!this.isFull) {
      this.sendToSeat(seat, {
        type: 'COMMAND_REJECTED',
        roomCode: this.roomCode,
        ackId,
        reason: 'Waiting for opponent to join',
      });
      return;
    }

    let action: AuthoritativeAction | null = null;

    switch (command.type) {
      case 'VOTE_GLOBAL_AUGMENT':
        action = {
          type: 'VOTE_GLOBAL_AUGMENT',
          actor: seat,
          agree: command.agree,
        };
        break;
      case 'START_TICKET_DRAFT': {
        if (this.state.phase !== 'MAIN_TURN' || this.state.turn !== seat) {
          this.sendToSeat(seat, {
            type: 'COMMAND_REJECTED',
            roomCode: this.roomCode,
            ackId,
            reason: '지금은 강화권을 사용할 수 없습니다.',
          });
          return;
        }
        const hasFree = this.state.freeTickets[seat] > 0;
        const hasRegular = this.state.tickets[seat] > 0;
        if (!hasFree && !hasRegular) {
          this.sendToSeat(seat, {
            type: 'COMMAND_REJECTED',
            roomCode: this.roomCode,
            ackId,
            reason: '사용 가능한 강화권이 없습니다.',
          });
          return;
        }
        const source = hasFree ? 'OPENING_FREE' : 'TICKET';
        const offers = rollDraftOffers(
          this.state,
          seat,
          3,
          (max) => randomInt(max),
          source
        );
        if (offers.length === 0) {
          this.sendToSeat(seat, {
            type: 'COMMAND_REJECTED',
            roomCode: this.roomCode,
            ackId,
            reason: '강화할 수 있는 기물이 없습니다.',
          });
          return;
        }
        action = {
          type: 'OPEN_DRAFT',
          actor: seat,
          source,
          offers,
        };
        break;
      }
      case 'PICK_AUGMENT':
        action = {
          type: 'APPLY_AUGMENT',
          actor: seat,
          choiceIndex: command.choiceIndex,
          targetPieceId: command.targetPieceId,
          secondaryTargetPieceId: command.secondaryTargetPieceId,
          sacrificePieceId: command.sacrificePieceId,
        };
        break;
      case 'PASS_DRAFT':
        action = {
          type: 'PASS_DRAFT',
          actor: seat,
        };
        break;
      case 'MOVE':
        action = {
          type: 'MOVE',
          actor: seat,
          pieceId: command.pieceId,
          to: command.to,
          promotion: command.promotion,
          variant: command.variant,
          sacrificePieceId: command.sacrificePieceId,
        };
        break;
      case 'RESIGN':
        action = { type: 'RESIGN', actor: seat };
        break;
      case 'OFFER_DRAW':
        if (this.state.drawOfferFrom === seat) {
          this.sendToSeat(seat, {
            type: 'COMMAND_REJECTED',
            roomCode: this.roomCode,
            ackId,
            reason: 'Draw offer already pending',
          });
          return;
        }
        action = { type: 'OFFER_DRAW', actor: seat };
        break;
      case 'ACCEPT_DRAW':
        if (this.state.drawOfferFrom !== opponentOf(seat)) {
          this.sendToSeat(seat, {
            type: 'COMMAND_REJECTED',
            roomCode: this.roomCode,
            ackId,
            reason: 'No draw offer from opponent to accept',
          });
          return;
        }
        action = { type: 'DRAW_AGREED' };
        break;
      default:
        this.sendToSeat(seat, {
          type: 'COMMAND_REJECTED',
          roomCode: this.roomCode,
          ackId,
          reason: `Unsupported command ${(command as { type: string }).type}`,
        });
        return;
    }

    const now = performance.now();
    // Compute tentative clock deduction before committing turn-consuming action
    const prevTurn = this.state.turn;
    const wasClockRunning = this.isClockRunning();
    const willConsumeTurn =
      action.type === 'MOVE' ||
      (action.type === 'APPLY_AUGMENT' && this.state.pendingDraft?.source === 'TICKET');
    let nextW = this.wRemainingMs;
    let nextB = this.bRemainingMs;

    if (willConsumeTurn && wasClockRunning && this.turnStartedAtMs !== null) {
      const rawElapsed = Math.max(0, now - this.turnStartedAtMs);
      const forgivenLag = Math.min(
        LAG_TOLERANCE_PER_TURN_MS,
        Math.min(rawElapsed, NETWORK_TRANSIT_GRACE_MS)
      );
      const charged = Math.max(0, rawElapsed - forgivenLag);

      if (prevTurn === 'w' && nextW !== null) {
        nextW = Math.max(0, nextW - charged);
        if (nextW <= 0) {
          this.commitTimeout('w', now);
          return;
        }
        nextW += this.timeControl.incrementMs;
      } else if (prevTurn === 'b' && nextB !== null) {
        nextB = Math.max(0, nextB - charged);
        if (nextB <= 0) {
          this.commitTimeout('b', now);
          return;
        }
        nextB += this.timeControl.incrementMs;
      }
    }

    const res = reduceGameState(this.state, action);
    if (!res.ok) {
      this.sendToSeat(seat, {
        type: 'COMMAND_REJECTED',
        roomCode: this.roomCode,
        ackId,
        reason: res.error,
      });
      return;
    }

    const turnChanged = res.state.turn !== prevTurn || res.state.phase === 'GAME_OVER';
    if (!turnChanged) {
      // Mid-turn chain action (e.g. Edgerunner Step 2 / Cowboy Shot / Leadership Push): do not award increment yet
      if (prevTurn === 'w' && nextW !== null && wasClockRunning) {
        nextW = Math.max(0, nextW - this.timeControl.incrementMs);
      } else if (prevTurn === 'b' && nextB !== null && wasClockRunning) {
        nextB = Math.max(0, nextB - this.timeControl.incrementMs);
      }
    }

    this.state = res.state;
    this.lastActivityAtMs = Date.now();
    if (this.state.phase !== 'GLOBAL_VOTE') {
      this.clearVoteTimer();
    }

    if (this.timeControl.initialMs !== null) {
      this.wRemainingMs = nextW;
      this.bRemainingMs = nextB;
      if (this.state.phase === 'GAME_OVER' || this.state.phase === 'GLOBAL_VOTE') {
        this.turnStartedAtMs = null;
        if (this.state.phase === 'GAME_OVER') {
          this.stopClockLoop();
          this.clearAllDisconnectTimers();
        }
      } else if ((willConsumeTurn || this.turnStartedAtMs === null) && this.state.ply >= 2) {
        this.turnStartedAtMs = now;
      }
    } else if (this.state.phase === 'GAME_OVER') {
      this.stopClockLoop();
      this.clearAllDisconnectTimers();
    }

    const envelope: CommittedEnvelope = {
      version: this.state.version,
      action,
      events: res.events,
      clocks: this.getClockSnapshot(now),
      serverTimeMs: Date.now(),
    };
    this.envelopes.push(envelope);

    this.sendToSeat(seat, {
      type: 'ENVELOPE_COMMITTED',
      roomCode: this.roomCode,
      ackId,
      envelope,
    });
    this.sendToSeat(opponentOf(seat), {
      type: 'ENVELOPE_COMMITTED',
      roomCode: this.roomCode,
      envelope,
    });
  }

  private commitTimeout(loser: Color, nowMs: number): void {
    if (loser === 'w') this.wRemainingMs = 0;
    else this.bRemainingMs = 0;
    this.turnStartedAtMs = null;
    this.stopClockLoop();

    const res = reduceGameState(this.state, { type: 'TIMEOUT', loser });
    if (!res.ok) return;
    this.state = res.state;
    const envelope: CommittedEnvelope = {
      version: this.state.version,
      action: { type: 'TIMEOUT', loser },
      events: res.events,
      clocks: this.getClockSnapshot(nowMs),
      serverTimeMs: Date.now(),
    };
    this.envelopes.push(envelope);
    this.broadcast({
      type: 'ENVELOPE_COMMITTED',
      roomCode: this.roomCode,
      envelope,
    });
  }

  private commitDisconnectForfeit(loser: Color): void {
    this.clearDisconnectTimer(loser);
    this.clearVoteTimer();
    if (this.state.phase === 'GAME_OVER') return;
    // Do not forfeit if the seat reconnected cleanly in the meantime
    const binding = this.seats[loser];
    if (binding?.ws && binding.ws.readyState === 1) return;

    this.turnStartedAtMs = null;
    this.stopClockLoop();
    const res = reduceGameState(this.state, { type: 'DISCONNECT_FORFEIT', loser });
    if (!res.ok) return;
    this.state = res.state;
    const envelope: CommittedEnvelope = {
      version: this.state.version,
      action: { type: 'DISCONNECT_FORFEIT', loser },
      events: res.events,
      clocks: this.getClockSnapshot(),
      serverTimeMs: Date.now(),
    };
    this.envelopes.push(envelope);
    this.broadcast({
      type: 'ENVELOPE_COMMITTED',
      roomCode: this.roomCode,
      envelope,
    });
  }

  handleSeatDisconnected(seat: Color): void {
    const opp = opponentOf(seat);
    if (this.state.phase === 'GAME_OVER') {
      this.clearDisconnectTimer(seat);
      this.sendToSeat(opp, {
        type: 'OPPONENT_STATUS',
        roomCode: this.roomCode,
        connected: false,
        graceEndsAtMs: null,
      });
      return;
    }

    this.clearDisconnectTimer(seat);
    const graceEndsAtMs = Date.now() + DISCONNECT_GRACE_MS;
    this.disconnectDeadlines[seat] = graceEndsAtMs;
    this.disconnectTimers[seat] = setTimeout(() => {
      this.commitDisconnectForfeit(seat);
    }, DISCONNECT_GRACE_MS);

    this.sendToSeat(opp, {
      type: 'OPPONENT_STATUS',
      roomCode: this.roomCode,
      connected: false,
      graceEndsAtMs,
    });
  }

  handleChat(sessionId: string, rawText: string): void {
    const seat = this.seatOfSession(sessionId);
    if (!seat) return;
    const text = typeof rawText === 'string' ? rawText.trim().slice(0, 140) : '';
    if (!text) return;
    const author = this.seats[seat]?.profile.name || 'PLAYER';
    const message: ChatMessage = {
      id: `${this.roomCode}-${this.chatSeq++}`,
      author,
      seat,
      text,
      timestampMs: Date.now(),
    };
    this.chatHistory.push(message);
    if (this.chatHistory.length > 100) {
      this.chatHistory.shift();
    }
    this.lastActivityAtMs = Date.now();
    this.broadcast({
      type: 'CHAT_MESSAGE',
      roomCode: this.roomCode,
      message,
    });
  }

  handleReconnect(sessionId: string, ws: WebSocket, lastVersion: number): boolean {
    const seat = this.seatOfSession(sessionId);
    if (!seat) return false;

    this.attachSocket(seat, ws);
    this.clearDisconnectTimer(seat);
    const opp = opponentOf(seat);
    const missed =
      lastVersion >= 0 && lastVersion <= this.state.version
        ? this.envelopes.filter((e) => e.version > lastVersion)
        : undefined;

    this.sendToSeat(seat, {
      type: 'STATE_HYDRATE',
      roomCode: this.roomCode,
      modeId: this.modeId,
      seat,
      timeControlId: this.timeControlId,
      state: this.state,
      clocks: this.getClockSnapshot(),
      version: this.state.version,
      missedEnvelopes: missed && missed.length > 0 ? missed : undefined,
      actionLog: this.envelopes.map((e) => e.action),
      players: this.playersInfo,
      chatHistory: this.chatHistory,
      voteDeadlineAtMs: this.voteDeadlineAtMs,
      opponentGraceEndsAtMs: this.disconnectDeadlines[opp],
    });

    this.sendToSeat(opp, {
      type: 'OPPONENT_STATUS',
      roomCode: this.roomCode,
      connected: true,
      graceEndsAtMs: null,
    });

    return true;
  }

  handleRematchRequest(sessionId: string): void {
    const seat = this.seatOfSession(sessionId);
    if (!seat || this.state.phase !== 'GAME_OVER') return;
    if (!this.seats.w || !this.seats.b) return;

    this.rematchRequests.add(seat);
    this.sendToSeat(opponentOf(seat), {
      type: 'REMATCH_STATUS',
      roomCode: this.roomCode,
      requestedBy: seat,
    });

    if (this.rematchRequests.has('w') && this.rematchRequests.has('b')) {
      // Swap seats so players alternate White and Black!
      const prevW = this.seats.w;
      const prevB = this.seats.b;
      this.seats.w = prevB;
      this.seats.b = prevW;

      this.rematchRequests.clear();
      this.envelopes = [];
      const mode = getGameMode(this.modeId);
      const pool = mode.globalAugmentPool;
      const openingGlobalId =
        pool.length > 0 ? pool[randomInt(pool.length)] : undefined;
      const rngSeed = randomBytes(8).toString('hex');
      this.state = createInitialState(this.modeId, openingGlobalId, rngSeed);
      this.wRemainingMs = this.timeControl.initialMs;
      this.bRemainingMs = this.timeControl.initialMs;
      this.turnStartedAtMs = null;

      this.startMatch();
    }
  }

  sendToSeat(seat: Color, msg: ServerMessage): void {
    const ws = this.seats[seat]?.ws;
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }

  private sendToSession(sessionId: string, msg: ServerMessage): void {
    const seat = this.seatOfSession(sessionId);
    if (seat) this.sendToSeat(seat, msg);
  }

  broadcast(msg: ServerMessage): void {
    this.sendToSeat('w', msg);
    this.sendToSeat('b', msg);
  }

  dispose(): void {
    this.stopClockLoop();
    this.clearVoteTimer();
    this.clearAllDisconnectTimers();
  }
}
