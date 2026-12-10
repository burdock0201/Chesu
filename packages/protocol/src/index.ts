import type {
  AuthoritativeAction,
  ClientCommand,
  Color,
  DomainEvent,
  GameState,
} from '@chesu/engine';

export const PROTOCOL_VERSION = 3;
export const CLIENT_VERSION = '0.1.1';
export const DEFAULT_SERVER_URL = 'wss://chesu-server-production.up.railway.app';

export type TimeControlId = 'unlimited' | '10+0' | '5+3' | '3+2';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  initialMs: number | null;
  incrementMs: number;
}

export const TIME_CONTROLS: readonly TimeControlPreset[] = [
  { id: 'unlimited', label: '무제한', initialMs: null, incrementMs: 0 },
  { id: '10+0', label: '10분', initialMs: 10 * 60 * 1000, incrementMs: 0 },
  { id: '5+3', label: '5분 + 3초', initialMs: 5 * 60 * 1000, incrementMs: 3000 },
  { id: '3+2', label: '3분 + 2초', initialMs: 3 * 60 * 1000, incrementMs: 2000 },
];

export function getTimeControl(id: TimeControlId): TimeControlPreset {
  return TIME_CONTROLS.find((t) => t.id === id) ?? TIME_CONTROLS[0]!;
}

export interface ClockSnapshot {
  wMs: number | null;
  bMs: number | null;
  active: Color | null;
}

export interface CommittedEnvelope {
  version: number;
  action: AuthoritativeAction;
  events: DomainEvent[];
  clocks: ClockSnapshot;
  serverTimeMs: number;
}

export interface PlayerProfile {
  name: string;
  rating: number;
}

export interface RoomPlayersInfo {
  wConnected: boolean;
  bConnected: boolean;
  wProfile?: PlayerProfile;
  bProfile?: PlayerProfile;
}

export type ClientMessage =
  | {
      type: 'HELLO';
      clientVersion: string;
      protocolVersion: number;
      rulesetHash: string;
      sessionId: string;
      profile?: PlayerProfile;
    }
  | {
      type: 'UPDATE_PROFILE';
      profile: PlayerProfile;
    }
  | {
      type: 'CREATE_ROOM';
      timeControlId: TimeControlId;
      modeId: string;
    }
  | {
      type: 'JOIN_ROOM';
      roomCode: string;
    }
  | {
      type: 'QUICK_MATCH';
      timeControlId: TimeControlId;
      modeId: string;
    }
  | {
      type: 'CANCEL_QUICK_MATCH';
    }
  | {
      type: 'LEAVE_ROOM';
      roomCode: string;
    }
  | {
      type: 'SEND_COMMAND';
      roomCode: string;
      ackId: number;
      command: ClientCommand;
    }
  | {
      type: 'RECONNECT_ROOM';
      roomCode: string;
      sessionId: string;
      lastVersion: number;
    }
  | {
      type: 'REQUEST_REMATCH';
      roomCode: string;
    }
  | {
      type: 'PING';
      clientTimeMs: number;
    };

export type ServerMessage =
  | {
      type: 'HELLO_OK';
      sessionId: string;
      serverVersion: string;
      protocolVersion: number;
      rulesetHash: string;
    }
  | {
      type: 'HELLO_REJECT';
      code: 'CLIENT_UPDATE_REQUIRED' | 'RULESET_MISMATCH';
      requiredVersion: string;
      message: string;
    }
  | {
      type: 'ROOM_CREATED';
      roomCode: string;
      seat: Color;
      timeControlId: TimeControlId;
    }
  | {
      type: 'QUEUED_FOR_MATCH';
      timeControlId: TimeControlId;
    }
  | {
      type: 'QUICK_MATCH_CANCELLED';
    }
  | {
      type: 'MATCH_READY';
      roomCode: string;
      seat: Color;
      modeId: string;
      timeControlId: TimeControlId;
      initialState: GameState;
      clocks: ClockSnapshot;
      version: number;
      players: RoomPlayersInfo;
    }
  | {
      type: 'ENVELOPE_COMMITTED';
      roomCode: string;
      ackId?: number;
      envelope: CommittedEnvelope;
    }
  | {
      type: 'STATE_HYDRATE';
      roomCode: string;
      seat: Color;
      timeControlId: TimeControlId;
      state: GameState;
      clocks: ClockSnapshot;
      version: number;
      missedEnvelopes?: CommittedEnvelope[];
      actionLog?: AuthoritativeAction[];
      players: RoomPlayersInfo;
    }
  | {
      type: 'COMMAND_REJECTED';
      roomCode: string;
      ackId: number;
      reason: string;
    }
  | {
      type: 'OPPONENT_STATUS';
      roomCode: string;
      connected: boolean;
    }
  | {
      type: 'REMATCH_STATUS';
      roomCode: string;
      requestedBy: Color;
    }
  | {
      type: 'CLOCK_TICK';
      roomCode: string;
      clocks: ClockSnapshot;
      serverTimeMs: number;
    }
  | {
      type: 'ERROR';
      code: string;
      message: string;
    }
  | {
      type: 'PONG';
      clientTimeMs: number;
      serverTimeMs: number;
    };
