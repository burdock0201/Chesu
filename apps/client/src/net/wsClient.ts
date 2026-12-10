import { computeRulesetHash } from '@chesu/engine';
import {
  CLIENT_VERSION,
  PROTOCOL_VERSION,
  type ClientMessage,
  type PlayerProfile,
  type ServerMessage,
} from '@chesu/protocol';

export type WsConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'rejected'
  | 'error';

function getOrCreateSessionId(): string {
  try {
    const key = 'chesu_session_id';
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `s-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    window.sessionStorage.setItem(key, id);
    return id;
  } catch {
    return `s-${Math.random().toString(36).slice(2)}`;
  }
}

export class ChesuWsClient {
  private ws: WebSocket | null = null;
  private keepaliveTimer: number | null = null;
  private ackSeq = 1;
  private profile: PlayerProfile = { name: 'PLAYER', rating: 1200 };
  readonly sessionId = getOrCreateSessionId();

  onStatusChange?: (status: WsConnectionStatus, detail?: string) => void;
  onMessage?: (msg: ServerMessage) => void;

  private clearKeepalive(): void {
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private startKeepalive(): void {
    this.clearKeepalive();
    this.keepaliveTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.send({ type: 'PING', clientTimeMs: Date.now() });
      }
    }, 20_000);
  }

  setProfile(profile: PlayerProfile): void {
    this.profile = {
      name: profile.name.trim().slice(0, 16) || 'PLAYER',
      rating: Math.max(100, Math.min(4000, Math.round(profile.rating))),
    };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'UPDATE_PROFILE', profile: this.profile });
    }
  }

  connect(url: string): void {
    this.disconnect();
    this.onStatusChange?.('connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.onStatusChange?.('error', '올바르지 않은 WebSocket 주소입니다.');
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      this.send({
        type: 'HELLO',
        clientVersion: CLIENT_VERSION,
        protocolVersion: PROTOCOL_VERSION,
        rulesetHash: computeRulesetHash('classic-king-capture'),
        sessionId: this.sessionId,
        profile: this.profile,
      });
    };

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerMessage;
        if (msg.type === 'HELLO_OK') {
          this.startKeepalive();
          this.onStatusChange?.('connected');
        } else if (msg.type === 'HELLO_REJECT') {
          this.clearKeepalive();
          this.onStatusChange?.('rejected', msg.message);
        }
        this.onMessage?.(msg);
      } catch {
        // Ignore malformed frame
      }
    };

    socket.onerror = () => {
      this.onStatusChange?.('error', '서버에 연결할 수 없습니다. 인터넷 연결과 서버 상태를 확인해 주세요.');
    };

    socket.onclose = () => {
      if (this.ws === socket) {
        this.clearKeepalive();
        this.ws = null;
        this.onStatusChange?.('disconnected');
      }
    };
  }

  disconnect(): void {
    this.clearKeepalive();
    if (this.ws) {
      const s = this.ws;
      this.ws = null;
      s.onclose = null;
      s.onerror = null;
      s.onmessage = null;
      s.close();
    }
    this.onStatusChange?.('disconnected');
  }

  nextAckId(): number {
    return this.ackSeq++;
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(msg));
    return true;
  }
}
