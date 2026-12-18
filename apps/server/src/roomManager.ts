import { getGameMode } from '@chesu/engine';
import type { PlayerProfile, TimeControlId } from '@chesu/protocol';
import type { WebSocket } from 'ws';
import { GameRoom } from './gameRoom.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface QueueEntry {
  sessionId: string;
  ws: WebSocket;
  modeId: string;
  timeControlId: TimeControlId;
  profile: PlayerProfile;
}

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private quickMatchQueues = new Map<string, QueueEntry[]>();

  get roomCount(): number {
    return this.rooms.size;
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Date.now().toString(36).slice(-5).toUpperCase()}`;
  }

  createRoom(
    sessionId: string,
    ws: WebSocket,
    modeId: string,
    timeControlId: TimeControlId,
    profile: PlayerProfile = { name: 'PLAYER', rating: 1200 }
  ): GameRoom {
    getGameMode(modeId); // validate mode exists
    this.removeFromQueues(sessionId);
    const code = this.generateRoomCode();
    const room = new GameRoom(code, modeId, timeControlId);
    room.assignSeat('w', sessionId, ws, profile);
    this.rooms.set(code, room);
    return room;
  }

  joinRoom(
    roomCode: string,
    sessionId: string,
    ws: WebSocket,
    profile: PlayerProfile = { name: 'PLAYER', rating: 1200 }
  ): { ok: true; room: GameRoom; rejoined: boolean } | { ok: false; error: string } {
    const normalized = roomCode.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      return { ok: false, error: '방을 찾을 수 없습니다.' };
    }

    const existingSeat = room.seatOfSession(sessionId);
    if (existingSeat) {
      room.updateProfile(sessionId, profile);
      room.attachSocket(existingSeat, ws);
      return { ok: true, room, rejoined: true };
    }

    if (room.isFull) {
      return { ok: false, error: '이미 정원이 가득 찬 방입니다.' };
    }

    this.removeFromQueues(sessionId);
    room.assignSeat('b', sessionId, ws, profile);
    return { ok: true, room, rejoined: false };
  }

  enqueueQuickMatch(
    sessionId: string,
    ws: WebSocket,
    modeId: string,
    timeControlId: TimeControlId,
    profile: PlayerProfile = { name: 'PLAYER', rating: 1200 }
  ): { matched: true; room: GameRoom } | { matched: false } {
    getGameMode(modeId);
    this.removeFromQueues(sessionId);

    const queueKey = `${modeId}:${timeControlId}`;
    const queue = this.quickMatchQueues.get(queueKey) ?? [];

    while (queue.length > 0) {
      const opponent = queue.shift()!;
      if (opponent.ws.readyState !== 1 || opponent.sessionId === sessionId) {
        continue;
      }
      const code = this.generateRoomCode();
      const room = new GameRoom(code, modeId, timeControlId);
      // Randomize White/Black for quick-match fairness
      const firstIsWhite = Math.random() < 0.5;
      if (firstIsWhite) {
        room.assignSeat('w', opponent.sessionId, opponent.ws, opponent.profile);
        room.assignSeat('b', sessionId, ws, profile);
      } else {
        room.assignSeat('w', sessionId, ws, profile);
        room.assignSeat('b', opponent.sessionId, opponent.ws, opponent.profile);
      }
      this.rooms.set(code, room);
      this.quickMatchQueues.set(queueKey, queue);
      return { matched: true, room };
    }

    queue.push({ sessionId, ws, modeId, timeControlId, profile });
    this.quickMatchQueues.set(queueKey, queue);
    return { matched: false };
  }

  updateSessionProfile(sessionId: string, profile: PlayerProfile): void {
    for (const queue of this.quickMatchQueues.values()) {
      for (const entry of queue) {
        if (entry.sessionId === sessionId) {
          entry.profile = profile;
        }
      }
    }
    for (const room of this.rooms.values()) {
      room.updateProfile(sessionId, profile);
    }
  }

  removeFromQueues(sessionId: string): boolean {
    let removed = false;
    for (const [key, queue] of this.quickMatchQueues.entries()) {
      const next = queue.filter((e) => e.sessionId !== sessionId);
      if (next.length !== queue.length) {
        removed = true;
        if (next.length === 0) this.quickMatchQueues.delete(key);
        else this.quickMatchQueues.set(key, next);
      }
    }
    return removed;
  }

  getRoom(roomCode: string): GameRoom | undefined {
    return this.rooms.get(roomCode.trim().toUpperCase());
  }

  handleDisconnect(sessionId: string, ws: WebSocket): void {
    this.removeFromQueues(sessionId);

    for (const [code, room] of this.rooms.entries()) {
      const seat = room.detachSocket(sessionId, ws);
      if (seat) {
        if (room.isFull) {
          room.handleSeatDisconnected(seat);
        } else {
          const opp = seat === 'w' ? 'b' : 'w';
          room.sendToSeat(opp, {
            type: 'OPPONENT_STATUS',
            roomCode: code,
            connected: false,
          });
          if (room.isEmpty) {
            room.dispose();
            this.rooms.delete(code);
          }
        }
      }
    }
  }

  leaveRoom(roomCode: string, sessionId: string, ws: WebSocket): void {
    const room = this.getRoom(roomCode);
    if (!room) return;
    const seat = room.detachSocket(sessionId, ws);
    if (seat) {
      room.handleSeatDisconnected(seat);
    }
    if (room.isEmpty) {
      room.dispose();
      this.rooms.delete(room.roomCode);
    }
  }

  cleanupIdleRooms(maxIdleMs = 15 * 60 * 1000): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (room.isEmpty && now - room.lastActivityAtMs > maxIdleMs) {
        room.dispose();
        this.rooms.delete(code);
      }
    }
  }

  disposeAll(): void {
    for (const room of this.rooms.values()) {
      room.dispose();
    }
    this.rooms.clear();
    this.quickMatchQueues.clear();
  }
}
