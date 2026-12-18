import type { Color, GameState, PieceType } from '@chesu/engine';
import type { PlayerAvatar } from '@chesu/protocol';
import React from 'react';
import { AvatarSquare } from './AvatarSquare.js';
import { IconAlert } from './icons.js';
import { PieceSvg, type PieceSetId } from './PieceSvg.js';

const PIECE_VALUES: Record<PieceType, number> = {
  P: 1,
  N: 3,
  B: 3,
  R: 5,
  Q: 9,
  K: 0,
};

const PIECE_ORDER: readonly PieceType[] = ['Q', 'R', 'B', 'N', 'P'];

export function formatClockMs(ms: number | null): string {
  if (ms === null) return '';
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const totalTenths = Math.ceil(clamped / 100);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSecs = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getCapturedPiecesSummary(state: GameState) {
  const capturedByWhite: Record<PieceType, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0, K: 0 };
  const capturedByBlack: Record<PieceType, number> = { Q: 0, R: 0, B: 0, N: 0, P: 0, K: 0 };
  let whiteMat = 0;
  let blackMat = 0;

  for (const p of Object.values(state.pieces)) {
    const isLeadershipDisplaced =
      state.activeChain?.kind === 'LEADERSHIP_PUSH' &&
      state.activeChain.pieceId === p.id;
    if (p.square === null && !p.mountedOnPieceId && !isLeadershipDisplaced) {
      if (p.owner === 'b') capturedByWhite[p.type] += 1;
      else capturedByBlack[p.type] += 1;
    } else {
      const val = PIECE_VALUES[p.type] ?? 0;
      if (p.owner === 'w') whiteMat += val;
      else blackMat += val;
    }
  }

  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: whiteMat - blackMat,
  };
}

interface PlayerBarProps {
  color: Color;
  label: string;
  subtitle?: string;
  avatar?: PlayerAvatar;
  avatarSize?: number;
  pieceSet: PieceSetId;
  isTurn: boolean;
  inThreat: boolean;
  disconnected?: boolean;
  clockMs: number | null;
  clockActive: boolean;
  freeTickets?: number;
  regularTickets?: number;
  pawnCount?: number;
  capturedCounts: Record<PieceType, number>;
  materialLead: number;
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  color,
  label,
  subtitle,
  avatar,
  avatarSize = 38,
  pieceSet,
  isTurn,
  inThreat,
  disconnected,
  clockMs,
  clockActive,
  freeTickets = 0,
  regularTickets = 0,
  pawnCount,
  capturedCounts,
  materialLead,
}) => {
  const isLow = clockMs !== null && clockMs <= 20_000;
  const capturedOwner: Color = color === 'w' ? 'b' : 'w';
  const hasAnyCaptured = PIECE_ORDER.some((t) => capturedCounts[t] > 0);

  return (
    <div
      className={`player-bar${isTurn ? ' is-turn' : ''}${inThreat ? ' is-threat' : ''}`}
    >
      <div className="player-identity">
        <AvatarSquare avatar={avatar} size={avatarSize} owner={color} />
        <div className="player-name-stack">
          <span className="player-name">{label}</span>
          {subtitle && <span className="player-sub tnum">{subtitle}</span>}
        </div>
        {disconnected && (
          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>오프라인</span>
        )}
        {(hasAnyCaptured || materialLead > 0) && (
          <div className="captured-tray" aria-label="포획 기물">
            {PIECE_ORDER.map((type) => {
              const count = capturedCounts[type];
              if (count <= 0) return null;
              return (
                <span key={type} className="captured-group">
                  {Array.from({ length: count }).map((_, idx) => (
                    <span key={`${type}-${idx}`} className="captured-mini">
                      <PieceSvg owner={capturedOwner} type={type} pieceSet={pieceSet} />
                    </span>
                  ))}
                </span>
              );
            })}
            {materialLead > 0 && (
              <span className="material-diff tnum">+{materialLead}</span>
            )}
          </div>
        )}
      </div>

      <div className="player-right">
        {typeof pawnCount === 'number' && (
          <span className="ticket-pill tnum" title="진정한 평등: 모든 폰이 전멸하면 패배">
            폰 {pawnCount}
          </span>
        )}
        {freeTickets > 0 && (
          <span className="ticket-pill is-free tnum">무료 {freeTickets}</span>
        )}
        {regularTickets > 0 && (
          <span className="ticket-pill tnum">강화권 {regularTickets}</span>
        )}
        {inThreat && (
          <span className="threat-pill">
            <IconAlert size={11} />
            킹 위협
          </span>
        )}
        {clockMs !== null && (
          <div
            className={`clock-box tnum${clockActive ? ' is-active' : ''}${isLow ? ' is-low' : ''}`}
          >
            {formatClockMs(clockMs)}
          </div>
        )}
      </div>
    </div>
  );
};
