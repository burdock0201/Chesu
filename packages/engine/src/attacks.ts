import { GLOBAL_TRUE_EQUALITY_ID } from './augmentIds.js';
import { getAugment } from './augments.js';
import { getSpyDisguise, hasGlobalAugment, isSquareBlocked } from './builtInAugments.js';
import { fileOf, inBounds, makeSquare, opponentOf, rankOf } from './coords.js';
import { findKing } from './modes.js';
import type { Color, GameState, PieceEntity, PieceId, Square } from './types.js';

const KNIGHT_DELTAS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const KING_DELTAS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ROOK_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const QUEEN_DIRS: readonly [number, number][] = [...BISHOP_DIRS, ...ROOK_DIRS];

function rayAttacks(
  state: GameState,
  from: Square,
  dirs: readonly [number, number][]
): Square[] {
  const squares: Square[] = [];
  const startF = fileOf(from);
  const startR = rankOf(from);

  for (const [df, dr] of dirs) {
    let f = startF + df;
    let r = startR + dr;
    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      squares.push(sq);
      if (state.board[sq] !== null) {
        break;
      }
      f += df;
      r += dr;
    }
  }
  return squares;
}

export function getPieceAttackSquares(state: GameState, piece: PieceEntity): Square[] {
  if (piece.square === null || getSpyDisguise(piece) !== null) return [];

  const from = piece.square;
  const f = fileOf(from);
  const r = rankOf(from);
  let attacks: Square[] = [];

  switch (piece.type) {
    case 'P': {
      const dir = piece.owner === 'w' ? 1 : -1;
      for (const df of [-1, 1]) {
        const nf = f + df;
        const nr = r + dir;
        if (inBounds(nf, nr)) {
          const sq = makeSquare(nf, nr);
          if (!isSquareBlocked(state, sq)) attacks.push(sq);
        }
      }
      break;
    }
    case 'N': {
      for (const [df, dr] of KNIGHT_DELTAS) {
        const nf = f + df;
        const nr = r + dr;
        if (inBounds(nf, nr)) {
          const sq = makeSquare(nf, nr);
          if (!isSquareBlocked(state, sq)) attacks.push(sq);
        }
      }
      break;
    }
    case 'B': {
      attacks = rayAttacks(state, from, BISHOP_DIRS);
      break;
    }
    case 'R': {
      attacks = rayAttacks(state, from, ROOK_DIRS);
      break;
    }
    case 'Q': {
      attacks = rayAttacks(state, from, QUEEN_DIRS);
      break;
    }
    case 'K': {
      for (const [df, dr] of KING_DELTAS) {
        const nf = f + df;
        const nr = r + dr;
        if (inBounds(nf, nr)) {
          const sq = makeSquare(nf, nr);
          if (!isSquareBlocked(state, sq)) attacks.push(sq);
        }
      }
      break;
    }
  }

  if (piece.augment) {
    const def = getAugment(piece.augment.augmentId);
    if (def?.modifyAttackSquares) {
      attacks = def.modifyAttackSquares(state, piece, attacks, piece.augment.level);
    }
  }

  return attacks;
}

export function getAttackersOfSquare(
  state: GameState,
  targetSquare: Square,
  byColor: Color
): PieceId[] {
  const attackers: PieceId[] = [];
  for (const piece of Object.values(state.pieces)) {
    if (piece.owner !== byColor || piece.square === null) continue;
    const sqs = getPieceAttackSquares(state, piece);
    if (sqs.includes(targetSquare)) {
      attackers.push(piece.id);
    }
  }
  return attackers;
}

export function computeAdvisoryChecks(state: GameState): {
  advisoryInCheck: Record<Color, boolean>;
  attackers: Record<Color, { kingSquare: Square | null; attackerIds: PieceId[] }>;
} {
  if (hasGlobalAugment(state, GLOBAL_TRUE_EQUALITY_ID)) {
    return {
      advisoryInCheck: { w: false, b: false },
      attackers: {
        w: { kingSquare: null, attackerIds: [] },
        b: { kingSquare: null, attackerIds: [] },
      },
    };
  }
  const wKing = findKing(state, 'w');
  const bKing = findKing(state, 'b');

  const wAttackers =
    wKing && wKing.square !== null ? getAttackersOfSquare(state, wKing.square, 'b') : [];
  const bAttackers =
    bKing && bKing.square !== null ? getAttackersOfSquare(state, bKing.square, 'w') : [];

  return {
    advisoryInCheck: {
      w: wAttackers.length > 0,
      b: bAttackers.length > 0,
    },
    attackers: {
      w: { kingSquare: wKing?.square ?? null, attackerIds: wAttackers },
      b: { kingSquare: bKing?.square ?? null, attackerIds: bAttackers },
    },
  };
}

export function isSquareAttackedBy(state: GameState, square: Square, byColor: Color): boolean {
  return getAttackersOfSquare(state, square, byColor).length > 0;
}

export function getOpponentAttackers(state: GameState, piece: PieceEntity): PieceId[] {
  if (piece.square === null) return [];
  return getAttackersOfSquare(state, piece.square, opponentOf(piece.owner));
}
