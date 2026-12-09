import { getAttackersOfSquare } from './attacks.js';
import { getAugment } from './augments.js';
import {
  ALL_8_DIRS,
  BISHOP_EDGERUNNER_ID,
  canBoardExpressPawn,
  canCaptureOccupant,
  canKingProduceWithQueen,
  DIAGONAL_DIRS,
  getCowboyShotTargets,
  getNecromancerTarget,
  getQueenCharmTargets,
  getShotgunTargets,
  getSpyDisguise,
  GLOBAL_MINI_BISHOP_ID,
  hasGlobalAugment,
  isEdgerunnerCharged,
  isPieceUnattackable,
  isSquareBlocked,
  KING_LEADERSHIP_ID,
  KING_NECROMANCER_ID,
  KING_SHOTGUN_ID,
  ORTHOGONAL_DIRS,
  PAWN_SUICIDE_ID,
  QUEEN_CHARM_ID,
} from './builtInAugments.js';
import { fileOf, inBounds, makeSquare, opponentOf, rankOf } from './coords.js';
import { getGameMode } from './modes.js';
import type { CandidateMove, Color, GameState, PieceEntity, PieceId, Square } from './types.js';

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

const KING_DELTAS: readonly [number, number][] = ALL_8_DIRS;
const BISHOP_DIRS = DIAGONAL_DIRS;
const ROOK_DIRS = ORTHOGONAL_DIRS;
const QUEEN_DIRS = ALL_8_DIRS;

function generateRayMoves(
  state: GameState,
  piece: PieceEntity,
  dirs: readonly [number, number][]
): CandidateMove[] {
  if (piece.square === null) return [];
  const from = piece.square;
  const startF = fileOf(from);
  const startR = rankOf(from);
  const moves: CandidateMove[] = [];

  for (const [df, dr] of dirs) {
    let f = startF + df;
    let r = startR + dr;
    while (inBounds(f, r)) {
      const to = makeSquare(f, r);
      if (isSquareBlocked(state, to)) break;

      const occupantId = state.board[to] ?? null;
      if (occupantId === null) {
        moves.push({ pieceId: piece.id, from, to, kind: 'QUIET' });
      } else {
        const occupant = state.pieces[occupantId];
        if (occupant && canBoardExpressPawn(state, piece, occupant)) {
          moves.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'BOARD',
            boardTargetId: occupant.id,
          });
        } else if (occupant && canCaptureOccupant(state, piece, occupant)) {
          moves.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'CAPTURE',
            capturedPieceId: occupant.id,
          });
        }
        break;
      }
      f += df;
      r += dr;
    }
  }
  return moves;
}

function generateLeapMoves(
  state: GameState,
  piece: PieceEntity,
  deltas: readonly [number, number][]
): CandidateMove[] {
  if (piece.square === null) return [];
  const from = piece.square;
  const f = fileOf(from);
  const r = rankOf(from);
  const moves: CandidateMove[] = [];

  for (const [df, dr] of deltas) {
    const nf = f + df;
    const nr = r + dr;
    if (!inBounds(nf, nr)) continue;
    const to = makeSquare(nf, nr);
    if (isSquareBlocked(state, to)) continue;

    const occupantId = state.board[to] ?? null;
    if (occupantId === null) {
      moves.push({ pieceId: piece.id, from, to, kind: 'QUIET' });
    } else {
      const occupant = state.pieces[occupantId];
      if (occupant && canBoardExpressPawn(state, piece, occupant)) {
        moves.push({
          pieceId: piece.id,
          from,
          to,
          kind: 'BOARD',
          boardTargetId: occupant.id,
        });
      } else if (occupant && canKingProduceWithQueen(piece, occupant)) {
        moves.push({
          pieceId: piece.id,
          from,
          to,
          kind: 'PRODUCE',
          produceQueenId: occupant.id,
        });
      } else if (
        piece.type === 'K' &&
        piece.augment?.augmentId === KING_LEADERSHIP_ID &&
        occupant &&
        occupant.owner === piece.owner &&
        occupant.id !== piece.id
      ) {
        if (getLeadershipForcedMoves(state, piece, occupant, to).length > 0) {
          moves.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'LEADERSHIP',
            leadershipAllyId: occupant.id,
          });
        }
      } else if (occupant && canCaptureOccupant(state, piece, occupant)) {
        moves.push({
          pieceId: piece.id,
          from,
          to,
          kind: 'CAPTURE',
          capturedPieceId: occupant.id,
        });
      }
    }
  }
  return moves;
}

function generatePawnMoves(state: GameState, piece: PieceEntity): CandidateMove[] {
  if (piece.square === null) return [];
  const from = piece.square;
  const f = fileOf(from);
  const r = rankOf(from);
  const dir = piece.owner === 'w' ? 1 : -1;
  const startRank = piece.owner === 'w' ? 1 : 6;
  const promoRank = piece.owner === 'w' ? 7 : 0;
  const moves: CandidateMove[] = [];
  const r1 = r + dir;

  if (hasGlobalAugment(state, GLOBAL_MINI_BISHOP_ID)) {
    for (const df of [-1, 1]) {
      const nf = f + df;
      if (!inBounds(nf, r1)) continue;
      const targetSq = makeSquare(nf, r1);
      if (isSquareBlocked(state, targetSq)) continue;

      const occupantId = state.board[targetSq] ?? null;
      if (occupantId === null) {
        moves.push({
          pieceId: piece.id,
          from,
          to: targetSq,
          kind: 'QUIET',
          promotionRequired: r1 === promoRank,
        });
      } else {
        const occupant = state.pieces[occupantId];
        if (occupant && canBoardExpressPawn(state, piece, occupant)) {
          moves.push({
            pieceId: piece.id,
            from,
            to: targetSq,
            kind: 'BOARD',
            boardTargetId: occupant.id,
          });
        } else if (occupant && canCaptureOccupant(state, piece, occupant)) {
          moves.push({
            pieceId: piece.id,
            from,
            to: targetSq,
            kind: 'CAPTURE',
            capturedPieceId: occupant.id,
            promotionRequired: r1 === promoRank,
          });
        }
      }
    }
    return moves;
  }

  // 1-step forward
  if (inBounds(f, r1)) {
    const sq1 = makeSquare(f, r1);
    if (!isSquareBlocked(state, sq1) && (state.board[sq1] ?? null) === null) {
      moves.push({
        pieceId: piece.id,
        from,
        to: sq1,
        kind: 'QUIET',
        promotionRequired: r1 === promoRank,
      });

      // 2-step from start rank
      const r2 = r + dir * 2;
      if (r === startRank && inBounds(f, r2)) {
        const sq2 = makeSquare(f, r2);
        if (!isSquareBlocked(state, sq2) && (state.board[sq2] ?? null) === null) {
          moves.push({
            pieceId: piece.id,
            from,
            to: sq2,
            kind: 'QUIET',
          });
        }
      }
    }
  }

  // Diagonal captures & en passant
  for (const df of [-1, 1]) {
    const nf = f + df;
    if (!inBounds(nf, r1)) continue;
    const targetSq = makeSquare(nf, r1);
    if (isSquareBlocked(state, targetSq)) continue;

    const occupantId = state.board[targetSq] ?? null;
    if (occupantId !== null) {
      const occupant = state.pieces[occupantId];
      if (occupant && canBoardExpressPawn(state, piece, occupant)) {
        moves.push({
          pieceId: piece.id,
          from,
          to: targetSq,
          kind: 'BOARD',
          boardTargetId: occupant.id,
        });
      } else if (occupant && canCaptureOccupant(state, piece, occupant)) {
        moves.push({
          pieceId: piece.id,
          from,
          to: targetSq,
          kind: 'CAPTURE',
          capturedPieceId: occupant.id,
          promotionRequired: r1 === promoRank,
        });
      }
    } else if (
      state.enPassantTarget !== null &&
      targetSq === state.enPassantTarget &&
      state.enPassantPawnId !== null
    ) {
      const epPawn = state.pieces[state.enPassantPawnId];
      if (
        epPawn &&
        epPawn.owner !== piece.owner &&
        epPawn.square !== null &&
        !isSquareBlocked(state, epPawn.square) &&
        !isPieceUnattackable(epPawn)
      ) {
        moves.push({
          pieceId: piece.id,
          from,
          to: targetSq,
          kind: 'EN_PASSANT',
          capturedPieceId: epPawn.id,
        });
      }
    }
  }

  return moves;
}

function generateCastlingMoves(
  state: GameState,
  piece: PieceEntity,
  castlingThroughCheckAllowed: boolean
): CandidateMove[] {
  if (piece.type !== 'K' || piece.hasMoved || piece.square === null) return [];
  const homeRank = piece.owner === 'w' ? 0 : 7;
  const kingHome = makeSquare(4, homeRank);
  if (piece.square !== kingHome) return [];

  const enemy = opponentOf(piece.owner);
  const moves: CandidateMove[] = [];

  const canPassSquares = (squares: Square[]) => {
    if (castlingThroughCheckAllowed) return true;
    return squares.every((sq) => getAttackersOfSquare(state, sq, enemy).length === 0);
  };

  // Kingside
  const kRight = piece.owner === 'w' ? state.castling.wK : state.castling.bK;
  if (kRight) {
    const rookSq = makeSquare(7, homeRank);
    const fSq = makeSquare(5, homeRank);
    const gSq = makeSquare(6, homeRank);
    const rookId = state.board[rookSq] ?? null;
    const rook = rookId ? state.pieces[rookId] : undefined;
    if (
      rook &&
      rook.owner === piece.owner &&
      rook.type === 'R' &&
      !rook.hasMoved &&
      !isSquareBlocked(state, fSq) &&
      !isSquareBlocked(state, gSq) &&
      (state.board[fSq] ?? null) === null &&
      (state.board[gSq] ?? null) === null &&
      canPassSquares([kingHome, fSq, gSq])
    ) {
      moves.push({
        pieceId: piece.id,
        from: kingHome,
        to: gSq,
        kind: 'CASTLE_K',
        rookId: rook.id,
        rookFrom: rookSq,
        rookTo: fSq,
      });
    }
  }

  // Queenside
  const qRight = piece.owner === 'w' ? state.castling.wQ : state.castling.bQ;
  if (qRight) {
    const rookSq = makeSquare(0, homeRank);
    const bSq = makeSquare(1, homeRank);
    const cSq = makeSquare(2, homeRank);
    const dSq = makeSquare(3, homeRank);
    const rookId = state.board[rookSq] ?? null;
    const rook = rookId ? state.pieces[rookId] : undefined;
    if (
      rook &&
      rook.owner === piece.owner &&
      rook.type === 'R' &&
      !rook.hasMoved &&
      !isSquareBlocked(state, bSq) &&
      !isSquareBlocked(state, cSq) &&
      !isSquareBlocked(state, dSq) &&
      (state.board[bSq] ?? null) === null &&
      (state.board[cSq] ?? null) === null &&
      (state.board[dSq] ?? null) === null &&
      canPassSquares([kingHome, dSq, cSq])
    ) {
      moves.push({
        pieceId: piece.id,
        from: kingHome,
        to: cSq,
        kind: 'CASTLE_Q',
        rookId: rook.id,
        rookFrom: rookSq,
        rookTo: dSq,
      });
    }
  }

  return moves;
}

function isLegalLeadershipPushMove(move: CandidateMove, originSq: Square): boolean {
  return (
    move.to !== originSq &&
    move.kind !== 'SWITCH' &&
    move.kind !== 'CHARGE' &&
    move.kind !== 'IGNITE' &&
    move.kind !== 'PRODUCE' &&
    move.kind !== 'LEADERSHIP' &&
    move.kind !== 'CHARM' &&
    move.kind !== 'SHOTGUN' &&
    move.kind !== 'NECROMANCE' &&
    move.kind !== 'CASTLE_K' &&
    move.kind !== 'CASTLE_Q'
  );
}

function getLeadershipForcedMoves(
  state: GameState,
  king: PieceEntity,
  ally: PieceEntity,
  originSq: Square
): CandidateMove[] {
  if (king.square === null || getSpyDisguise(ally) !== null) return [];
  const vBoard = [...state.board];
  vBoard[king.square] = null;
  vBoard[originSq] = ally.id;
  const vAlly: PieceEntity = { ...ally, square: originSq };
  const vKing: PieceEntity = { ...king, square: null };
  const vState: GameState = {
    ...state,
    activeChain: null,
    board: vBoard,
    pieces: {
      ...state.pieces,
      [ally.id]: vAlly,
      [king.id]: vKing,
    },
  };
  return getCandidateMovesForPiece(vState, ally.id).filter((m) =>
    isLegalLeadershipPushMove(m, originSq)
  );
}

export function getCandidateMovesForPiece(
  state: GameState,
  pieceId: PieceId
): CandidateMove[] {
  if (state.phase === 'GAME_OVER') return [];
  const piece = state.pieces[pieceId];
  if (!piece) return [];

  // Active multi-step chain restricts moves exclusively to the chain's active piece
  if (state.activeChain) {
    if (state.activeChain.pieceId !== pieceId) return [];

    if (state.activeChain.kind === 'EDGERUNNER_STEP2') {
      if (piece.square === null) return [];
      return generateRayMoves(state, piece, BISHOP_DIRS);
    }

    if (state.activeChain.kind === 'COWBOY_SHOT') {
      if (piece.square === null) return [];
      const from = piece.square;
      return getCowboyShotTargets(state, piece).map((t) => ({
        pieceId: piece.id,
        from,
        to: t.targetSq,
        kind: 'COWBOY_SHOOT',
        capturedPieceId: t.targetId,
      }));
    }

    if (state.activeChain.kind === 'LEADERSHIP_PUSH') {
      const originSq = state.activeChain.originSquare;
      const vBoard = [...state.board];
      vBoard[originSq] = piece.id;
      const vAlly: PieceEntity = { ...piece, square: originSq };
      const vState: GameState = {
        ...state,
        activeChain: null,
        board: vBoard,
        pieces: {
          ...state.pieces,
          [piece.id]: vAlly,
        },
      };
      return getCandidateMovesForPiece(vState, piece.id).filter((m) =>
        isLegalLeadershipPushMove(m, originSq)
      );
    }
  }

  if (piece.square === null) return [];

  // Disguised Spy is pure invincible roadblock — cannot move or attack!
  if (getSpyDisguise(piece) !== null) return [];

  const mode = getGameMode(state.modeId);
  let moves: CandidateMove[] = [];

  switch (piece.type) {
    case 'P':
      moves = generatePawnMoves(state, piece);
      break;
    case 'N':
      moves = generateLeapMoves(state, piece, KNIGHT_DELTAS);
      break;
    case 'B':
      moves = generateRayMoves(state, piece, BISHOP_DIRS);
      break;
    case 'R':
      moves = generateRayMoves(state, piece, ROOK_DIRS);
      break;
    case 'Q':
      moves = generateRayMoves(state, piece, QUEEN_DIRS);
      break;
    case 'K':
      moves = [
        ...generateLeapMoves(state, piece, KING_DELTAS),
        ...generateCastlingMoves(state, piece, mode.castlingThroughCheckAllowed),
      ];
      break;
  }

  if (piece.augment) {
    const def = getAugment(piece.augment.augmentId);
    if (def?.modifyCandidateMoves) {
      moves = def.modifyCandidateMoves(state, piece, moves, piece.augment.level);
    }

    // Active-command augment abilities
    const augId = piece.augment.augmentId;
    if (augId === BISHOP_EDGERUNNER_ID && !isEdgerunnerCharged(piece)) {
      moves.push({
        pieceId: piece.id,
        from: piece.square,
        to: piece.square,
        kind: 'CHARGE',
      });
    } else if (augId === PAWN_SUICIDE_ID && !(piece.suicideFuse && piece.suicideFuse > 0)) {
      moves.push({
        pieceId: piece.id,
        from: piece.square,
        to: piece.square,
        kind: 'IGNITE',
      });
    } else if (augId === QUEEN_CHARM_ID) {
      for (const t of getQueenCharmTargets(state, piece)) {
        moves.push({
          pieceId: piece.id,
          from: piece.square,
          to: t.targetSq,
          kind: 'CHARM',
          variant: 'CHARM',
          charmTargetId: t.targetId,
          charmPullTo: t.pullTo,
        });
      }
    } else if (augId === KING_NECROMANCER_ID) {
      const nec = getNecromancerTarget(state, piece);
      if (nec) {
        moves = moves.filter((m) => m.to !== nec.killerSq);
        moves.push({
          pieceId: piece.id,
          from: piece.square,
          to: nec.killerSq,
          kind: 'NECROMANCE',
          necromanceKillerId: nec.killerId,
          necromanceVictimId: nec.victimId,
        });
      }
    } else if (augId === KING_SHOTGUN_ID) {
      for (const t of getShotgunTargets(state, piece)) {
        const isDist1 = t.dist === 1;
        moves.push({
          pieceId: piece.id,
          from: piece.square,
          to: t.targetSq,
          kind: 'SHOTGUN',
          variant: isDist1 ? 'SHOTGUN' : undefined,
          capturedPieceId: t.targetId,
          shotgunSpreadSquares: t.spreadSquares,
        });
      }
    }
  }

  for (const filter of mode.moveFilters) {
    moves = filter(state, piece, moves);
  }

  return moves;
}

export function getAllLegalMoves(
  state: GameState,
  color: Color = state.turn
): Map<PieceId, CandidateMove[]> {
  const map = new Map<PieceId, CandidateMove[]>();
  if (state.phase === 'GAME_OVER') return map;

  if (state.activeChain) {
    if (state.activeChain.owner !== color) return map;
    const moves = getCandidateMovesForPiece(state, state.activeChain.pieceId);
    if (moves.length > 0) {
      map.set(state.activeChain.pieceId, moves);
    }
    return map;
  }

  for (const piece of Object.values(state.pieces)) {
    if (piece.owner === color && piece.square !== null) {
      const moves = getCandidateMovesForPiece(state, piece.id);
      if (moves.length > 0) {
        map.set(piece.id, moves);
      }
    }
  }
  return map;
}

export function getDestinationsMap(
  state: GameState,
  color: Color = state.turn
): Record<Square, CandidateMove[]> {
  const byFrom: Record<Square, CandidateMove[]> = {};
  if (state.activeChain) {
    if (state.activeChain.owner !== color) return byFrom;
    const moves = getCandidateMovesForPiece(state, state.activeChain.pieceId);
    if (moves.length > 0) {
      const fromSq =
        state.activeChain.kind === 'LEADERSHIP_PUSH'
          ? state.activeChain.originSquare
          : state.pieces[state.activeChain.pieceId]?.square;
      if (fromSq !== null && fromSq !== undefined) {
        byFrom[fromSq] = moves;
      }
    }
    return byFrom;
  }

  const all = getAllLegalMoves(state, color);
  for (const [pieceId, moves] of all.entries()) {
    const piece = state.pieces[pieceId];
    if (piece && piece.square !== null) {
      byFrom[piece.square] = moves;
    }
  }
  return byFrom;
}
