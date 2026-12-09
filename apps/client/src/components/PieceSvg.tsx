import type { Color, PieceType } from '@chesu/engine';
import React from 'react';
import { MonolithPiece } from './MonolithPiece.js';

export type PieceSetId = 'monolith' | 'chessnut' | 'cburnett' | 'kosal';

interface PieceSvgProps {
  owner: Color;
  type: PieceType;
  pieceSet?: PieceSetId;
  augmentId?: string;
  augmentLevel?: 1 | 2;
  disguiseType?: PieceType;
  disguiseTurnsLeft?: number;
  isMiniBishop?: boolean;
  riderType?: PieceType;
  suicideFuse?: number | null;
  isCharged?: boolean;
  cooldownLeft?: number;
  className?: string;
}

const AUGMENT_SHORT_TAG: Record<string, string> = {
  'pawn-spy': 'SPY',
  'pawn-assassin': 'ASN',
  'pawn-express': 'EXP',
  'bishop-switch': 'SWP',
  'bishop-edgerunner': 'EDG',
  'king-loop': 'LOP',
  'pawn-suicide': 'BMB',
  'knight-jumper': 'JMP',
  'bishop-bounce': 'BNC',
  'rook-gaze': 'LOK',
  'rook-horizon': 'HRZ',
  'queen-produce': 'PRD',
  'queen-charm': 'CHM',
  'king-necromancer': 'NEC',
  'knight-bigfoot': 'BIG',
  'knight-cowboy': 'CWY',
  'queen-regent': 'QNC',
  'king-shotgun': 'SHG',
  'king-leadership': 'LDR',
};

export const PieceSvg: React.FC<PieceSvgProps> = ({
  owner,
  type,
  pieceSet = 'monolith',
  augmentId,
  augmentLevel,
  disguiseType,
  disguiseTurnsLeft,
  isMiniBishop,
  riderType,
  suicideFuse,
  isCharged,
  cooldownLeft,
  className,
}) => {
  if (pieceSet === 'monolith') {
    return (
      <MonolithPiece
        owner={owner}
        type={type}
        augmentId={augmentId}
        augmentLevel={augmentLevel}
        disguiseType={disguiseType}
        disguiseTurnsLeft={disguiseTurnsLeft}
        isMiniBishop={isMiniBishop}
        riderType={riderType}
        suicideFuse={suicideFuse}
        isCharged={isCharged}
        cooldownLeft={cooldownLeft}
        className={className}
      />
    );
  }

  const displayType: PieceType = disguiseType ?? type;
  const displayOwner: Color = disguiseType ? (owner === 'w' ? 'b' : 'w') : owner;
  const src = `/pieces/${pieceSet}/${displayOwner}${displayType}.svg`;
  const tag =
    typeof suicideFuse === 'number' && suicideFuse > 0
      ? `B${suicideFuse}`
      : isCharged
        ? '2×'
        : typeof cooldownLeft === 'number' && cooldownLeft > 0
          ? `CD${cooldownLeft}`
          : disguiseType && typeof disguiseTurnsLeft === 'number'
            ? `${disguiseTurnsLeft}`
            : augmentId
              ? AUGMENT_SHORT_TAG[augmentId]
              : isMiniBishop && type === 'P'
                ? 'MB'
                : null;

  if (!tag && !riderType) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className={
          className
            ? `piece-img piece-spy-crossfade ${className}`
            : 'piece-img piece-spy-crossfade'
        }
      />
    );
  }

  return (
    <span className="piece-img-wrap" aria-hidden="true">
      <img
        src={src}
        alt=""
        draggable={false}
        className={
          className
            ? `piece-img piece-spy-crossfade ${className}`
            : 'piece-img piece-spy-crossfade'
        }
      />
      {riderType && (
        <span className="piece-rider-mini">
          <img
            src={`/pieces/${pieceSet}/${owner}${riderType}.svg`}
            alt=""
            draggable={false}
            className="piece-img"
          />
        </span>
      )}
      {tag && <span className="piece-fallback-tag tnum">{tag}</span>}
    </span>
  );
};
