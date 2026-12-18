import { computeAdvisoryChecks, getPieceAttackSquares } from './attacks.js';
import { getAugment } from './augments.js';
import {
  BISHOP_EDGERUNNER_ID,
  canBoardExpressPawn,
  canCaptureOccupant,
  canKingProduceWithQueen,
  getBigfootPathSquares,
  getCowboyShotTargets,
  getEligibleAugmentTargets,
  getEligibleGlobalAugmentIds,
  getRookGazeVisibleEnemyIds,
  getSpyDisguise,
  GLOBAL_CHESS960_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  hasGlobalAugment,
  isEdgerunnerCharged,
  isExpressFrontBlocked,
  isPieceUnattackable,
  isSquareBlocked,
  KNIGHT_BIGFOOT_ID,
  KNIGHT_COWBOY_ID,
  PAWN_SPY_ID,
  pickWeightedTier,
  QUEEN_PRODUCE_ID,
  QUEEN_REGENT_ID,
  rollDraftOffers,
  ROOK_GAZE_ID,
} from './builtInAugments.js';
import {
  algebraicToSquare,
  FILES,
  fileOf,
  inBounds,
  makeSquare,
  opponentOf,
  RANKS,
  rankOf,
  squareToAlgebraic,
} from './coords.js';
import { getGameMode } from './modes.js';
import { getAllLegalMoves, getCandidateMovesForPiece } from './moves.js';
import type {
  AugmentTier,
  AuthoritativeAction,
  CandidateMove,
  Color,
  DomainEvent,
  GameState,
  GazeLock,
  MutationContext,
  PieceEntity,
  PieceId,
  PieceType,
  PromotionType,
  ReduceResult,
  ResolvedMove,
  Square,
} from './types.js';

const BACK_RANK: readonly PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
const PROMO_TYPES: readonly PromotionType[] = ['Q', 'R', 'B', 'N'];

export function cloneGameState(state: GameState): GameState {
  const pieces: Record<PieceId, PieceEntity> = {};
  for (const [id, p] of Object.entries(state.pieces)) {
    pieces[id] = {
      ...p,
      augment: p.augment
        ? { ...p.augment, data: p.augment.data ? { ...p.augment.data } : undefined }
        : null,
    };
  }
  return {
    ...state,
    board: [...state.board],
    pieces,
    castling: { ...state.castling },
    freeTickets: { ...state.freeTickets },
    tickets: { ...state.tickets },
    globalVote: state.globalVote
      ? {
          augmentId: state.globalVote.augmentId,
          votes: { ...state.globalVote.votes },
        }
      : null,
    activeGlobalAugments: [...state.activeGlobalAugments],
    usedGlobalAugments: [...state.usedGlobalAugments],
    pendingDraft: state.pendingDraft
      ? {
          ...state.pendingDraft,
          offers: state.pendingDraft.offers.map((o) => ({ ...o })),
        }
      : null,
    activeChain: state.activeChain ? { ...state.activeChain } : null,
    blockedZones: state.blockedZones.map((z) => ({
      ...z,
      squares: [...z.squares],
    })),
    lastCaptureByColor: {
      w: state.lastCaptureByColor.w ? { ...state.lastCaptureByColor.w } : null,
      b: state.lastCaptureByColor.b ? { ...state.lastCaptureByColor.b } : null,
    },
    gazeLocks: state.gazeLocks.map((l) => ({ ...l })),
    pendingSpawns: state.pendingSpawns.map((s) => ({ ...s })),
    advisoryInCheck: { ...state.advisoryInCheck },
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    history: [...state.history],
    result: state.result ? { ...state.result } : null,
  };
}

export function createInitialState(
  modeId = 'classic-king-capture',
  openingGlobalId?: string,
  rngSeed?: string
): GameState {
  const mode = getGameMode(modeId);
  const board: (PieceId | null)[] = Array(64).fill(null);
  const pieces: Record<PieceId, PieceEntity> = {};

  const place = (owner: Color, type: PieceType, coord: string) => {
    const sq = algebraicToSquare(coord);
    const id = `${owner}-${type}-${coord}`;
    pieces[id] = {
      id,
      owner,
      type,
      square: sq,
      hasMoved: false,
      augment: null,
      riderPieceId: null,
      mountedOnPieceId: null,
      suicideFuse: null,
    };
    board[sq] = id;
  };

  for (let f = 0; f < 8; f++) {
    const fileChar = FILES[f] ?? 'a';
    const pieceType = BACK_RANK[f] ?? 'P';
    place('w', pieceType, `${fileChar}1`);
    place('w', 'P', `${fileChar}2`);
    place('b', 'P', `${fileChar}7`);
    place('b', pieceType, `${fileChar}8`);
  }

  const firstGlobalId =
    openingGlobalId ??
    mode.globalAugmentPool[Math.floor(Math.random() * Math.max(1, mode.globalAugmentPool.length))];
  const hasGlobalVote = typeof firstGlobalId === 'string';
  const seed = rngSeed ?? Math.random().toString(36).slice(2, 10);

  return {
    version: 0,
    modeId: mode.id,
    phase: hasGlobalVote ? 'GLOBAL_VOTE' : 'MAIN_TURN',
    turn: 'w',
    ply: 0,
    round: 1,
    rngSeed: seed,
    sharedDraftTier: null,
    draftRollSeq: 0,
    board,
    pieces,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    enPassantPawnId: null,
    halfMoveClock: 0,
    freeTickets: {
      w: mode.preMatchFreeDrafts,
      b: mode.preMatchFreeDrafts,
    },
    tickets: {
      w: 0,
      b: 0,
    },
    globalVote: hasGlobalVote
      ? {
          augmentId: firstGlobalId,
          votes: { w: null, b: null },
        }
      : null,
    activeGlobalAugments: [],
    usedGlobalAugments: [],
    pendingDraft: null,
    activeChain: null,
    blockedZones: [],
    lastCaptureByColor: { w: null, b: null },
    gazeLocks: [],
    pendingSpawns: [],
    spawnSeq: 0,
    advisoryInCheck: { w: false, b: false },
    lastMove: null,
    history: [],
    drawOfferFrom: null,
    result: null,
  };
}

function revokeCastlingForSquare(state: GameState, sq: number): void {
  const alg = squareToAlgebraic(sq);
  if (alg === 'a1') state.castling.wQ = false;
  if (alg === 'h1') state.castling.wK = false;
  if (alg === 'e1') {
    state.castling.wK = false;
    state.castling.wQ = false;
  }
  if (alg === 'a8') state.castling.bQ = false;
  if (alg === 'h8') state.castling.bK = false;
  if (alg === 'e8') {
    state.castling.bK = false;
    state.castling.bQ = false;
  }
}

function computeDisambiguation(
  stateBefore: GameState,
  movingPiece: PieceEntity,
  move: CandidateMove
): string {
  if (movingPiece.type === 'P' || movingPiece.type === 'K') return '';

  const peers: PieceEntity[] = [];
  for (const p of Object.values(stateBefore.pieces)) {
    if (
      p.id !== movingPiece.id &&
      p.owner === movingPiece.owner &&
      p.type === movingPiece.type &&
      p.square !== null
    ) {
      const peerMoves = getCandidateMovesForPiece(stateBefore, p.id);
      if (peerMoves.some((m) => m.to === move.to)) {
        peers.push(p);
      }
    }
  }

  if (peers.length === 0) return '';

  const myFile = fileOf(move.from);
  const myRank = rankOf(move.from);
  const sameFile = peers.some((p) => p.square !== null && fileOf(p.square) === myFile);
  const sameRank = peers.some((p) => p.square !== null && rankOf(p.square) === myRank);

  if (!sameFile) return FILES[myFile] ?? '';
  if (!sameRank) return RANKS[myRank] ?? '';
  return `${FILES[myFile] ?? ''}${RANKS[myRank] ?? ''}`;
}

function formatSan(
  stateBefore: GameState,
  movingPiece: PieceEntity,
  move: CandidateMove,
  promotion: PromotionType | undefined,
  capturedKing: boolean,
  advisoryCheck: boolean,
  extraCapture = false
): string {
  if (move.kind === 'CASTLE_K') return advisoryCheck ? 'O-O+' : 'O-O';
  if (move.kind === 'CASTLE_Q') return advisoryCheck ? 'O-O-O+' : 'O-O-O';

  const toAlg = squareToAlgebraic(move.to);
  if (move.kind === 'BOARD') {
    const prefix =
      movingPiece.type === 'P'
        ? FILES[fileOf(move.from)] ?? 'a'
        : `${movingPiece.type}${computeDisambiguation(stateBefore, movingPiece, move)}`;
    return `${prefix}→${toAlg}${advisoryCheck ? '+' : ''}`;
  }
  if (move.kind === 'SWITCH') {
    const disambig = computeDisambiguation(stateBefore, movingPiece, move);
    return `B${disambig}⇄${toAlg}${advisoryCheck ? '+' : ''}`;
  }
  if (move.kind === 'PRODUCE') return `K⊕${toAlg}${advisoryCheck ? '+' : ''}`;
  if (move.kind === 'CHARGE') return `B»${toAlg}`;
  if (move.kind === 'IGNITE') return `P◎${toAlg}`;
  if (move.kind === 'CHARM') return `Q♡${toAlg}${advisoryCheck ? '+' : ''}`;
  if (move.kind === 'NECROMANCE') {
    return `K☠${toAlg}${advisoryCheck ? '+' : ''}`;
  }
  if (move.kind === 'COWBOY_SHOOT') {
    return `N⌖${toAlg}${advisoryCheck ? '+' : ''}`;
  }
  if (move.kind === 'SHOTGUN') {
    return `K✦${toAlg}${capturedKing ? '×K' : advisoryCheck ? '+' : ''}`;
  }
  if (move.kind === 'LEADERSHIP') {
    return `K⚑${toAlg}`;
  }

  const isCapture =
    move.kind === 'CAPTURE' || move.kind === 'EN_PASSANT' || extraCapture;
  let san = '';

  if (movingPiece.type === 'P') {
    san = isCapture ? `${FILES[fileOf(move.from)] ?? 'a'}x${toAlg}` : toAlg;
    if (promotion) san += `=${promotion}`;
  } else {
    const disambig = computeDisambiguation(stateBefore, movingPiece, move);
    san = `${movingPiece.type}${disambig}${isCapture ? 'x' : ''}${toAlg}`;
  }

  if (capturedKing) san += '×K';
  else if (advisoryCheck) san += '+';
  return san;
}

function clearSpyDisguise(
  piece: PieceEntity,
  emit: (event: DomainEvent) => void
): void {
  if (!piece.augment?.data) return;
  delete piece.augment.data.disguisedAs;
  delete piece.augment.data.disguiseTurnsLeft;
  if (Object.keys(piece.augment.data).length === 0) {
    delete piece.augment.data;
  }
  emit({ type: 'SPY_REVEALED', pieceId: piece.id, owner: piece.owner });
}

function tickOpponentSpyDisguises(
  state: GameState,
  finishedActor: Color,
  emit: (event: DomainEvent) => void
): void {
  const spyOwner = opponentOf(finishedActor);
  for (const p of Object.values(state.pieces)) {
    if (p.owner !== spyOwner || p.square === null) continue;
    const disguise = getSpyDisguise(p);
    if (!disguise || !p.augment?.data) continue;
    const nextTurns = disguise.turnsLeft - 1;
    if (nextTurns <= 0) {
      clearSpyDisguise(p, emit);
    } else {
      p.augment.data.disguiseTurnsLeft = nextTurns;
    }
  }
}

function findBestAdjacentOpenSquare(
  state: GameState,
  centerSq: Square,
  owner: Color
): Square | null {
  const f = fileOf(centerSq);
  const r = rankOf(centerSq);
  const dir = owner === 'w' ? 1 : -1;
  const order: [number, number][] = [
    [0, -dir],
    [-1, 0],
    [1, 0],
    [-1, -dir],
    [1, -dir],
    [-1, dir],
    [1, dir],
  ];
  for (const [df, dr] of order) {
    const nf = f + df;
    const nr = r + dr;
    if (!inBounds(nf, nr)) continue;
    const sq = makeSquare(nf, nr);
    if (!isSquareBlocked(state, sq) && (state.board[sq] ?? null) === null) {
      return sq;
    }
  }
  return null;
}

function tryTriggerQueensNeverCry(state: GameState, ctx: MutationContext): void {
  if (hasGlobalAugment(state, GLOBAL_TRUE_EQUALITY_ID)) return;

  for (const color of ['w', 'b'] as const) {
    const hasKing = Object.values(state.pieces).some(
      (p) => p.owner === color && p.type === 'K' && p.square !== null
    );
    if (hasKing) continue;

    const regent = Object.values(state.pieces)
      .filter(
        (p) =>
          p.owner === color &&
          p.type === 'Q' &&
          p.square !== null &&
          p.augment?.augmentId === QUEEN_REGENT_ID
      )
      .sort((a, b) => (a.square ?? 0) - (b.square ?? 0))[0];

    if (regent && regent.square !== null) {
      regent.type = 'K';
      regent.augment = null;
      regent.hasMoved = true;
      ctx.emit({
        type: 'QUEEN_CROWNED_KING',
        queenId: regent.id,
        owner: color,
        square: regent.square,
      });
    }
  }
}

function seededPrng(seedStr: string): () => number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let s = h >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function applyChess960Shuffle(state: GameState, ctx: MutationContext): void {
  const livePieces = Object.values(state.pieces)
    .filter((p) => p.square !== null)
    .sort((a, b) => a.id.localeCompare(b.id));
  if (livePieces.length === 0) return;

  const oldSquareById = new Map<PieceId, Square>();
  for (const p of livePieces) {
    oldSquareById.set(p.id, p.square!);
  }

  const rand = seededPrng(
    `chess960:${state.ply}:${state.round}:${state.version}:${livePieces
      .map((p) => `${p.id}@${p.square}`)
      .join(',')}`
  );

  const pickShuffled = <T>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  };

  const kings = livePieces.filter((p) => p.type === 'K');
  const pawns = livePieces.filter((p) => p.type === 'P');
  const others = livePieces.filter((p) => p.type !== 'K' && p.type !== 'P');

  const allSquares = Array.from({ length: 64 }, (_, i) => i);
  const middleSquares = allSquares.filter((sq) => rankOf(sq) >= 1 && rankOf(sq) <= 6);

  let chosenAssignment: Map<PieceId, Square> | null = null;

  for (let attempt = 0; attempt < 400; attempt++) {
    const used = new Set<Square>();
    const assign = new Map<PieceId, Square>();

    // Place Kings first, non-adjacent
    const kingPool = pickShuffled(allSquares);
    let kingsOk = true;
    for (const k of kings) {
      const sq = kingPool.find((candidate) => {
        if (used.has(candidate)) return false;
        for (const placedSq of assign.values()) {
          if (
            Math.max(
              Math.abs(fileOf(candidate) - fileOf(placedSq)),
              Math.abs(rankOf(candidate) - rankOf(placedSq))
            ) <= 1
          ) {
            return false;
          }
        }
        return true;
      });
      if (sq === undefined) {
        kingsOk = false;
        break;
      }
      used.add(sq);
      assign.set(k.id, sq);
    }
    if (!kingsOk) continue;

    // Place Pawns on ranks 1..6 (squares 8..55)
    const pawnPool = pickShuffled(middleSquares.filter((sq) => !used.has(sq)));
    if (pawnPool.length < pawns.length) continue;
    for (let i = 0; i < pawns.length; i++) {
      const sq = pawnPool[i]!;
      used.add(sq);
      assign.set(pawns[i]!.id, sq);
    }

    // Place remaining pieces anywhere remaining
    const otherPool = pickShuffled(allSquares.filter((sq) => !used.has(sq)));
    if (otherPool.length < others.length) continue;
    for (let i = 0; i < others.length; i++) {
      assign.set(others[i]!.id, otherPool[i]!);
    }

    // Apply tentatively to verify Kings are not in enemy attack range
    state.board.fill(null);
    for (const p of livePieces) {
      const sq = assign.get(p.id)!;
      p.square = sq;
      state.board[sq] = p.id;
    }

    let kingsSafe = true;
    for (const k of kings) {
      const kSq = assign.get(k.id)!;
      for (const other of livePieces) {
        if (other.owner === k.owner) continue;
        if (getPieceAttackSquares(state, other).includes(kSq)) {
          kingsSafe = false;
          break;
        }
      }
      if (!kingsSafe) break;
    }

    if (kingsSafe || attempt === 399) {
      chosenAssignment = assign;
      if (kingsSafe) break;
    }
  }

  state.board.fill(null);
  const moves: { pieceId: PieceId; from: Square; to: Square }[] = [];
  for (const p of livePieces) {
    const oldSq = oldSquareById.get(p.id)!;
    const newSq = chosenAssignment?.get(p.id) ?? oldSq;
    p.square = newSq;
    p.hasMoved = true;
    state.board[newSq] = p.id;
    if (oldSq !== newSq) {
      moves.push({ pieceId: p.id, from: oldSq, to: newSq });
    }
  }

  state.castling = { wK: false, wQ: false, bK: false, bQ: false };
  state.enPassantTarget = null;
  state.enPassantPawnId = null;
  state.gazeLocks = [];
  state.blockedZones = [];
  state.pendingSpawns = [];
  state.activeChain = null;

  ctx.emit({ type: 'BOARD_SHUFFLED', moves });
}

function syncGazeLocksWithoutIncrement(state: GameState): void {
  const prevMap = new Map<string, GazeLock>();
  for (const l of state.gazeLocks) {
    prevMap.set(`${l.rookId}:${l.targetId}`, l);
  }

  const nextLocks: GazeLock[] = [];
  const liveGazeRooks = Object.values(state.pieces)
    .filter((p) => p.square !== null && p.augment?.augmentId === ROOK_GAZE_ID)
    .sort((a, b) => (a.square ?? 0) - (b.square ?? 0));

  for (const rook of liveGazeRooks) {
    const enemyIds = getRookGazeVisibleEnemyIds(state, rook).sort(
      (a, b) => (state.pieces[a]?.square ?? 0) - (state.pieces[b]?.square ?? 0)
    );
    for (const targetId of enemyIds) {
      const prev = prevMap.get(`${rook.id}:${targetId}`);
      nextLocks.push({
        rookId: rook.id,
        rookOwner: rook.owner,
        targetId,
        exposedTurns: prev ? prev.exposedTurns : 0,
      });
    }
  }

  state.gazeLocks = nextLocks;
}

function updateGazeLocks(
  state: GameState,
  ctx: MutationContext,
  finishedActor: Color
): void {
  const prevMap = new Map<string, GazeLock>();
  for (const l of state.gazeLocks) {
    prevMap.set(`${l.rookId}:${l.targetId}`, l);
  }

  const liveGazeRooks = Object.values(state.pieces)
    .filter((p) => p.square !== null && p.augment?.augmentId === ROOK_GAZE_ID)
    .sort((a, b) => (a.square ?? 0) - (b.square ?? 0));

  const executions: GazeLock[] = [];
  const kept: GazeLock[] = [];

  for (const rook of liveGazeRooks) {
    const enemyIds = getRookGazeVisibleEnemyIds(state, rook).sort(
      (a, b) => (state.pieces[a]?.square ?? 0) - (state.pieces[b]?.square ?? 0)
    );
    for (const targetId of enemyIds) {
      const target = state.pieces[targetId];
      if (!target || target.square === null) continue;
      const prev = prevMap.get(`${rook.id}:${targetId}`);
      const nextTurns = prev
        ? target.owner === finishedActor
          ? prev.exposedTurns + 1
          : prev.exposedTurns
        : 0;
      const lock: GazeLock = {
        rookId: rook.id,
        rookOwner: rook.owner,
        targetId,
        exposedTurns: nextTurns,
      };
      if (nextTurns >= 2) executions.push(lock);
      else kept.push(lock);
    }
  }

  for (const lock of executions) {
    const target = state.pieces[lock.targetId];
    if (!target || target.square === null) continue;
    const capSq = target.square;

    if (target.riderPieceId) {
      const rider = state.pieces[target.riderPieceId];
      target.riderPieceId = null;
      revokeCastlingForSquare(state, capSq);
      target.square = null;
      target.suicideFuse = null;

      ctx.emit({
        type: 'PIECE_CAPTURED',
        pieceId: target.id,
        pieceType: target.type,
        owner: target.owner,
        square: capSq,
        byPieceId: lock.rookId,
        isEnPassant: false,
      });

      if (rider) {
        rider.mountedOnPieceId = null;
        rider.square = capSq;
        state.board[capSq] = rider.id;
      } else {
        state.board[capSq] = null;
      }

      ctx.emit({
        type: 'ROOK_GAZE_EXECUTED',
        rookId: lock.rookId,
        rookOwner: lock.rookOwner,
        targetId: target.id,
        targetType: target.type,
        targetOwner: target.owner,
        square: capSq,
        survivedRiderId: rider?.id,
      });
    } else {
      revokeCastlingForSquare(state, capSq);
      state.board[capSq] = null;
      target.square = null;
      target.suicideFuse = null;

      ctx.emit({
        type: 'PIECE_CAPTURED',
        pieceId: target.id,
        pieceType: target.type,
        owner: target.owner,
        square: capSq,
        byPieceId: lock.rookId,
        isEnPassant: false,
      });

      ctx.emit({
        type: 'ROOK_GAZE_EXECUTED',
        rookId: lock.rookId,
        rookOwner: lock.rookOwner,
        targetId: target.id,
        targetType: target.type,
        targetOwner: target.owner,
        square: capSq,
      });
    }
  }

  state.gazeLocks = kept;
  syncGazeLocksWithoutIncrement(state);
}

function tickBlockedZones(state: GameState, nextTurn: Color): void {
  const nextZones = [];
  for (const z of state.blockedZones) {
    if (z.owner === nextTurn) {
      const nextTurns = z.turnsLeft - 1;
      if (nextTurns > 0) {
        nextZones.push({ ...z, turnsLeft: nextTurns });
      }
    } else {
      nextZones.push(z);
    }
  }
  state.blockedZones = nextZones;
}

function processSuicideDetonations(
  state: GameState,
  ctx: MutationContext,
  nextTurn: Color
): void {
  const candidates = Object.values(state.pieces)
    .filter(
      (p) =>
        p.owner === nextTurn &&
        p.square !== null &&
        typeof p.suicideFuse === 'number' &&
        p.suicideFuse > 0
    )
    .sort((a, b) => (a.square ?? 0) - (b.square ?? 0));

  const readyToExplode: PieceEntity[] = [];
  for (const p of candidates) {
    p.suicideFuse = (p.suicideFuse ?? 0) - 1;
    if (p.suicideFuse <= 0) {
      readyToExplode.push(p);
    }
  }

  for (const bomber of readyToExplode) {
    if (bomber.square === null) {
      bomber.suicideFuse = null;
      continue;
    }
    const centerSq = bomber.square;
    const cf = fileOf(centerSq);
    const cr = rankOf(centerSq);
    const affectedSquares: Square[] = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let df = -1; df <= 1; df++) {
        if (inBounds(cf + df, cr + dr)) {
          affectedSquares.push(makeSquare(cf + df, cr + dr));
        }
      }
    }

    const killedPieceIds: PieceId[] = [];
    for (const sq of affectedSquares) {
      const occId = state.board[sq] ?? null;
      if (!occId) continue;
      const occ = state.pieces[occId];
      if (!occ) continue;

      revokeCastlingForSquare(state, sq);
      state.board[sq] = null;
      occ.square = null;
      occ.suicideFuse = null;
      killedPieceIds.push(occ.id);

      ctx.emit({
        type: 'PIECE_CAPTURED',
        pieceId: occ.id,
        pieceType: occ.type,
        owner: occ.owner,
        square: sq,
        byPieceId: bomber.id,
        isEnPassant: false,
      });

      if (occ.riderPieceId) {
        const rider = state.pieces[occ.riderPieceId];
        occ.riderPieceId = null;
        if (rider) {
          rider.mountedOnPieceId = null;
          rider.square = null;
          rider.suicideFuse = null;
          killedPieceIds.push(rider.id);
          ctx.emit({
            type: 'PIECE_CAPTURED',
            pieceId: rider.id,
            pieceType: rider.type,
            owner: rider.owner,
            square: sq,
            byPieceId: bomber.id,
            isEnPassant: false,
          });
        }
      }
    }

    ctx.emit({
      type: 'SUICIDE_EXPLODED',
      pieceId: bomber.id,
      owner: nextTurn,
      centerSquare: centerSq,
      affectedSquares,
      killedPieceIds,
    });
  }
}

function tickCooldowns(
  state: GameState,
  actor: Color,
  skipPieceIds?: ReadonlySet<PieceId>
): void {
  for (const p of Object.values(state.pieces)) {
    if (p.owner !== actor || p.square === null || !p.augment?.data) continue;
    if (skipPieceIds?.has(p.id)) continue;
    const cd = p.augment.data.cooldownLeft;
    if (typeof cd === 'number' && cd > 0) {
      const next = cd - 1;
      if (next <= 0) {
        delete p.augment.data.cooldownLeft;
        if (Object.keys(p.augment.data).length === 0) {
          delete p.augment.data;
        }
      } else {
        p.augment.data.cooldownLeft = next;
      }
    }
  }
}

function processPendingSpawnsForTurn(
  state: GameState,
  ctx: MutationContext,
  nextTurn: Color
): void {
  const due = state.pendingSpawns.filter((s) => s.owner === nextTurn);
  state.pendingSpawns = state.pendingSpawns.filter((s) => s.owner !== nextTurn);

  for (const entry of due) {
    const queen = state.pieces[entry.queenId];
    if (!queen || queen.square === null || queen.owner !== nextTurn) continue;
    const frontF = fileOf(queen.square);
    const frontR = rankOf(queen.square) + (nextTurn === 'w' ? 1 : -1);
    if (!inBounds(frontF, frontR)) continue;
    const frontSq = makeSquare(frontF, frontR);
    if (isSquareBlocked(state, frontSq) || (state.board[frontSq] ?? null) !== null) {
      continue;
    }

    state.spawnSeq += 1;
    const pawnId = `${nextTurn}-P-spawn-${state.spawnSeq}`;
    state.pieces[pawnId] = {
      id: pawnId,
      owner: nextTurn,
      type: 'P',
      square: frontSq,
      hasMoved: false,
      augment: null,
      riderPieceId: null,
      mountedOnPieceId: null,
      suicideFuse: null,
    };
    state.board[frontSq] = pawnId;

    ctx.emit({
      type: 'PAWN_SPAWNED',
      pawnId,
      queenId: queen.id,
      owner: nextTurn,
      square: frontSq,
    });
  }
}

function processExpressForcedDismounts(
  state: GameState,
  ctx: MutationContext
): void {
  const mountedCarriers = Object.values(state.pieces)
    .filter((p) => p.square !== null && Boolean(p.riderPieceId))
    .sort((a, b) => (a.square ?? 0) - (b.square ?? 0));

  for (const carrier of mountedCarriers) {
    if (carrier.square === null || !carrier.riderPieceId) continue;
    if (!isExpressFrontBlocked(state, carrier)) continue;

    const rider = state.pieces[carrier.riderPieceId];
    if (!rider) {
      carrier.riderPieceId = null;
      continue;
    }

    const dismountSq = findBestAdjacentOpenSquare(
      state,
      carrier.square,
      carrier.owner
    );
    if (dismountSq === null) continue;

    carrier.riderPieceId = null;
    rider.mountedOnPieceId = null;
    rider.square = dismountSq;
    state.board[dismountSq] = rider.id;

    ctx.emit({
      type: 'PIECE_DISMOUNTED',
      carrierId: carrier.id,
      riderId: rider.id,
      riderType: rider.type,
      owner: carrier.owner,
      from: carrier.square,
      to: dismountSq,
    });
  }
}

function maybeOpenPeriodicGlobalVote(
  state: GameState,
  ctx: MutationContext,
  completedRounds: number
): void {
  const mode = getGameMode(state.modeId);
  if (
    mode.globalVoteIntervalRounds <= 0 ||
    completedRounds % mode.globalVoteIntervalRounds !== 0
  ) {
    return;
  }
  if (state.phase !== 'MAIN_TURN' || state.globalVote !== null) return;

  const eligible = getEligibleGlobalAugmentIds(state);
  if (eligible.length === 0) return;

  const rand = seededPrng(
    `global:${completedRounds}:${state.ply}:${state.activeGlobalAugments.join(',')}`
  );
  const pickedId = eligible[Math.floor(rand() * eligible.length)] ?? eligible[0]!;

  state.phase = 'GLOBAL_VOTE';
  state.globalVote = {
    augmentId: pickedId,
    votes: { w: null, b: null },
  };
  ctx.emit({
    type: 'GLOBAL_VOTE_OPENED',
    augmentId: pickedId,
    round: state.round,
  });
}

function tryAutoOpenDraft(
  state: GameState,
  ctx: MutationContext,
  actor: Color,
  source: 'OPENING_FREE' | 'TICKET'
): boolean {
  if (state.phase === 'GAME_OVER' || state.pendingDraft !== null || state.activeChain !== null) {
    return false;
  }
  const available = source === 'OPENING_FREE' ? state.freeTickets[actor] : state.tickets[actor];
  if (available <= 0) return false;

  const seq = state.draftRollSeq;
  state.draftRollSeq = seq + 1;
  const rand = seededPrng(`${state.rngSeed}:draft:${seq}:${actor}:${source}`);
  const randInt = (max: number) => Math.floor(rand() * max);

  const tier = state.sharedDraftTier ?? pickWeightedTier(source, randInt);
  state.sharedDraftTier = tier;

  const offers = rollDraftOffers(state, actor, 3, randInt, source, tier);
  if (offers.length === 0) {
    if (source === 'OPENING_FREE') {
      state.freeTickets[actor] = Math.max(0, state.freeTickets[actor] - 1);
    } else {
      state.tickets[actor] = Math.max(0, state.tickets[actor] - 1);
    }
    return false;
  }

  state.phase = 'TICKET_CHOICE';
  state.turn = actor;
  state.pendingDraft = {
    player: actor,
    source,
    tier,
    offers: offers.map((o) => ({ ...o })),
  };
  ctx.emit({
    type: 'DRAFT_OPENED',
    actor,
    source,
    tier,
    offers: state.pendingDraft.offers.map((o) => ({ ...o })),
  });
  return true;
}

function finalizeTurnChecksAndRound(
  state: GameState,
  ctx: MutationContext,
  finishedActor: Color,
  nextTurn: Color,
  cooldownSetPieceIds?: ReadonlySet<PieceId>
): void {
  const mode = getGameMode(state.modeId);
  let completedRoundsForGlobalVote: number | null = null;

  if (finishedActor === 'b') {
    for (const p of Object.values(state.pieces)) {
      if (p.square !== null && p.augment) {
        const def = getAugment(p.augment.augmentId);
        def?.onRoundEnd?.(ctx, p, p.augment.level);
      }
    }
    const completedRounds = state.round;
    completedRoundsForGlobalVote = completedRounds;
    state.round += 1;
    ctx.emit({ type: 'ROUND_ADVANCED', round: state.round });

    if (
      mode.ticketIntervalRounds > 0 &&
      completedRounds % mode.ticketIntervalRounds === 0
    ) {
      state.tickets.w += 1;
      state.tickets.b += 1;
      state.sharedDraftTier = null;
      ctx.emit({ type: 'TICKET_GRANTED', round: state.round, amount: 1 });
    }
  }

  updateGazeLocks(state, ctx, finishedActor);
  tryTriggerQueensNeverCry(state, ctx);

  for (const checker of mode.winCheckers) {
    const winResult = checker(state);
    if (winResult) {
      state.phase = 'GAME_OVER';
      state.result = winResult;
      state.advisoryInCheck = computeAdvisoryChecks(state).advisoryInCheck;
      ctx.emit({
        type: 'GAME_ENDED',
        winner: winResult.winner,
        reason: winResult.reason,
      });
      return;
    }
  }

  tickBlockedZones(state, nextTurn);
  processSuicideDetonations(state, ctx, nextTurn);
  tryTriggerQueensNeverCry(state, ctx);

  for (const checker of mode.winCheckers) {
    const winResult = checker(state);
    if (winResult) {
      state.phase = 'GAME_OVER';
      state.result = winResult;
      state.advisoryInCheck = computeAdvisoryChecks(state).advisoryInCheck;
      ctx.emit({
        type: 'GAME_ENDED',
        winner: winResult.winner,
        reason: winResult.reason,
      });
      return;
    }
  }

  tickCooldowns(state, finishedActor, cooldownSetPieceIds);
  processPendingSpawnsForTurn(state, ctx, nextTurn);
  processExpressForcedDismounts(state, ctx);
  syncGazeLocksWithoutIncrement(state);

  if (completedRoundsForGlobalVote !== null) {
    maybeOpenPeriodicGlobalVote(state, ctx, completedRoundsForGlobalVote);
  }

  const advisory = computeAdvisoryChecks(state);
  state.advisoryInCheck = advisory.advisoryInCheck;
  const nextAdv = advisory.attackers[nextTurn];
  if (
    state.advisoryInCheck[nextTurn] &&
    nextAdv.kingSquare !== null &&
    nextAdv.attackerIds.length > 0
  ) {
    ctx.emit({
      type: 'ADVISORY_CHECK',
      threatenedColor: nextTurn,
      kingSquare: nextAdv.kingSquare,
      attackerIds: nextAdv.attackerIds,
    });
  }

  if (state.phase === 'MAIN_TURN') {
    const nextMoves = getAllLegalMoves(state, nextTurn);
    if (nextMoves.size === 0) {
      state.phase = 'GAME_OVER';
      state.result = { winner: null, reason: 'STALEMATE' };
      ctx.emit({ type: 'GAME_ENDED', winner: null, reason: 'STALEMATE' });
      return;
    }

    if (state.tickets[nextTurn] > 0) {
      tryAutoOpenDraft(state, ctx, nextTurn, 'TICKET');
    } else if (state.tickets.w <= 0 && state.tickets.b <= 0) {
      state.sharedDraftTier = null;
    }
  }
}

export function roundsUntilNextTicket(state: GameState): number {
  const mode = getGameMode(state.modeId);
  if (mode.ticketIntervalRounds <= 0) return 0;
  const completedRounds = Math.max(0, state.round - 1);
  const mod = completedRounds % mode.ticketIntervalRounds;
  return mode.ticketIntervalRounds - mod;
}

export function reduceGameState(
  prevState: GameState,
  action: AuthoritativeAction
): ReduceResult {
  if (prevState.phase === 'GAME_OVER') {
    return { ok: false, error: 'Game is already over' };
  }

  const state = cloneGameState(prevState);
  const events: DomainEvent[] = [];
  const emit = (ev: DomainEvent) => {
    events.push(ev);
  };
  const ctx: MutationContext = { state, emit };

  if (action.type === 'RESIGN') {
    const winner = opponentOf(action.actor);
    state.phase = 'GAME_OVER';
    state.pendingDraft = null;
    state.activeChain = null;
    state.result = { winner, reason: 'RESIGNATION' };
    state.version += 1;
    emit({ type: 'GAME_ENDED', winner, reason: 'RESIGNATION' });
    return { ok: true, state, events };
  }

  if (action.type === 'TIMEOUT') {
    const winner = opponentOf(action.loser);
    state.phase = 'GAME_OVER';
    state.pendingDraft = null;
    state.activeChain = null;
    state.result = { winner, reason: 'TIMEOUT' };
    state.version += 1;
    emit({ type: 'GAME_ENDED', winner, reason: 'TIMEOUT' });
    return { ok: true, state, events };
  }

  if (action.type === 'DISCONNECT_FORFEIT') {
    const winner = opponentOf(action.loser);
    state.phase = 'GAME_OVER';
    state.pendingDraft = null;
    state.activeChain = null;
    state.result = { winner, reason: 'DISCONNECT_FORFEIT' };
    state.version += 1;
    emit({ type: 'GAME_ENDED', winner, reason: 'DISCONNECT_FORFEIT' });
    return { ok: true, state, events };
  }

  if (action.type === 'OFFER_DRAW') {
    if (state.phase !== 'MAIN_TURN') {
      return { ok: false, error: 'Cannot offer draw right now' };
    }
    state.drawOfferFrom = action.actor;
    state.version += 1;
    return { ok: true, state, events };
  }

  if (action.type === 'DRAW_AGREED') {
    state.phase = 'GAME_OVER';
    state.pendingDraft = null;
    state.activeChain = null;
    state.result = { winner: null, reason: 'DRAW_AGREED' };
    state.version += 1;
    emit({ type: 'GAME_ENDED', winner: null, reason: 'DRAW_AGREED' });
    return { ok: true, state, events };
  }

  if (action.type === 'VOTE_GLOBAL_AUGMENT') {
    if (state.phase !== 'GLOBAL_VOTE' || !state.globalVote) {
      return { ok: false, error: 'No global augment vote is pending' };
    }
    state.globalVote.votes[action.actor] = action.agree;
    emit({
      type: 'GLOBAL_AUGMENT_VOTED',
      actor: action.actor,
      augmentId: state.globalVote.augmentId,
      agree: action.agree,
    });

    const wVote = state.globalVote.votes.w;
    const bVote = state.globalVote.votes.b;
    const augId = state.globalVote.augmentId;

    if (wVote === false || bVote === false) {
      if (!state.usedGlobalAugments.includes(augId)) {
        state.usedGlobalAugments.push(augId);
      }
      state.globalVote = null;
      state.phase = 'MAIN_TURN';
      emit({
        type: 'GLOBAL_AUGMENT_RESOLVED',
        augmentId: augId,
        accepted: false,
      });
      if (state.freeTickets.w > 0) {
        tryAutoOpenDraft(state, ctx, 'w', 'OPENING_FREE');
      } else if (state.freeTickets.b > 0) {
        tryAutoOpenDraft(state, ctx, 'b', 'OPENING_FREE');
      }
    } else if (wVote === true && bVote === true) {
      if (!state.usedGlobalAugments.includes(augId)) {
        state.usedGlobalAugments.push(augId);
      }
      const def = getAugment(augId);
      if (augId === GLOBAL_CHESS960_ID || def?.oneShot) {
        if (augId === GLOBAL_CHESS960_ID) {
          applyChess960Shuffle(state, ctx);
        }
      } else if (!state.activeGlobalAugments.includes(augId)) {
        state.activeGlobalAugments.push(augId);
      }
      state.globalVote = null;
      state.phase = 'MAIN_TURN';
      emit({
        type: 'GLOBAL_AUGMENT_RESOLVED',
        augmentId: augId,
        accepted: true,
      });
      processExpressForcedDismounts(state, ctx);
      syncGazeLocksWithoutIncrement(state);
      const advisory = computeAdvisoryChecks(state);
      state.advisoryInCheck = advisory.advisoryInCheck;
      if (state.freeTickets.w > 0) {
        tryAutoOpenDraft(state, ctx, 'w', 'OPENING_FREE');
      } else if (state.freeTickets.b > 0) {
        tryAutoOpenDraft(state, ctx, 'b', 'OPENING_FREE');
      }
    }

    state.version += 1;
    return { ok: true, state, events };
  }

  if (action.type === 'OPEN_DRAFT') {
    if (state.phase !== 'MAIN_TURN' || state.activeChain !== null) {
      return {
        ok: false,
        error: `Cannot open draft during phase ${state.phase}`,
      };
    }
    if (action.actor !== state.turn) {
      return { ok: false, error: `Not ${action.actor}'s turn` };
    }
    if (state.pendingDraft !== null) {
      return { ok: false, error: 'A draft is already pending' };
    }
    if (action.source === 'OPENING_FREE') {
      if (state.freeTickets[action.actor] <= 0) {
        return { ok: false, error: 'No opening free ticket available' };
      }
    } else if (state.tickets[action.actor] <= 0) {
      return { ok: false, error: 'No regular augment ticket available' };
    }
    if (action.offers.length < 1 || action.offers.length > 3) {
      return { ok: false, error: 'Draft must contain 1 to 3 offers' };
    }
    for (const offer of action.offers) {
      const def = getAugment(offer.augmentId);
      if (!def || def.scope !== 'PIECE') {
        return {
          ok: false,
          error: `Invalid piece augment offer: ${offer.augmentId}`,
        };
      }
      if (getEligibleAugmentTargets(state, action.actor, offer.augmentId).length === 0) {
        return {
          ok: false,
          error: `No eligible targets for offer: ${offer.augmentId}`,
        };
      }
    }

    state.phase = 'TICKET_CHOICE';
    state.pendingDraft = {
      player: action.actor,
      source: action.source,
      offers: action.offers.map((o) => ({ ...o })),
    };
    emit({
      type: 'DRAFT_OPENED',
      actor: action.actor,
      source: action.source,
      offers: state.pendingDraft.offers.map((o) => ({ ...o })),
    });
    state.version += 1;
    return { ok: true, state, events };
  }

  if (action.type === 'PASS_DRAFT') {
    if (state.phase !== 'TICKET_CHOICE' || !state.pendingDraft) {
      return { ok: false, error: 'No pending draft to pass' };
    }
    if (state.pendingDraft.player !== action.actor) {
      return { ok: false, error: `Not ${action.actor}'s draft` };
    }

    const passedSource = state.pendingDraft.source;
    if (passedSource === 'OPENING_FREE') {
      state.freeTickets[action.actor] = Math.max(0, state.freeTickets[action.actor] - 1);
      state.pendingDraft = null;
      emit({ type: 'DRAFT_PASSED', actor: action.actor });

      if (action.actor === 'w' && state.freeTickets.b > 0) {
        if (!tryAutoOpenDraft(state, ctx, 'b', 'OPENING_FREE')) {
          state.sharedDraftTier = null;
          state.phase = 'MAIN_TURN';
          state.turn = 'w';
        }
      } else {
        state.sharedDraftTier = null;
        state.phase = 'MAIN_TURN';
        state.turn = 'w';
      }
    } else {
      state.tickets[action.actor] = Math.max(0, state.tickets[action.actor] - 1);
      state.pendingDraft = null;
      state.phase = 'MAIN_TURN';
      if (state.tickets.w <= 0 && state.tickets.b <= 0) {
        state.sharedDraftTier = null;
      }
      emit({ type: 'DRAFT_PASSED', actor: action.actor });
    }
    state.version += 1;
    return { ok: true, state, events };
  }

  if (action.type === 'APPLY_AUGMENT') {
    if (state.phase !== 'TICKET_CHOICE' || !state.pendingDraft) {
      return { ok: false, error: 'No pending draft to apply' };
    }
    if (state.pendingDraft.player !== action.actor) {
      return { ok: false, error: `Not ${action.actor}'s draft` };
    }

    const offer = state.pendingDraft.offers[action.choiceIndex];
    if (!offer) {
      return { ok: false, error: 'Invalid augment choice index' };
    }
    const def = getAugment(offer.augmentId);
    if (!def || def.scope !== 'PIECE') {
      return { ok: false, error: `Unknown piece augment ${offer.augmentId}` };
    }

    const target = state.pieces[action.targetPieceId];
    if (!target || target.square === null) {
      return { ok: false, error: 'Target piece not on board' };
    }
    if (target.owner !== action.actor) {
      return { ok: false, error: 'Cannot augment opponent piece' };
    }
    if (def.pieceType && target.type !== def.pieceType) {
      return { ok: false, error: `Augment requires piece type ${def.pieceType}` };
    }
    if (target.augment !== null) {
      return { ok: false, error: 'Piece already has an augment' };
    }
    if (def.canApply && !def.canApply(state, target, 1)) {
      return { ok: false, error: 'Target piece cannot receive this augment' };
    }

    let secondaryTarget: PieceEntity | null = null;
    if (def.symmetricPair) {
      const otherEligibleIds = getEligibleAugmentTargets(state, action.actor, def.id).filter(
        (id) => id !== target.id
      );
      if (action.secondaryTargetPieceId !== undefined) {
        const candidate = state.pieces[action.secondaryTargetPieceId];
        if (!candidate || candidate.square === null) {
          return { ok: false, error: 'Secondary target piece not on board' };
        }
        if (candidate.owner !== action.actor) {
          return { ok: false, error: 'Cannot augment opponent piece' };
        }
        if (candidate.id === target.id) {
          return { ok: false, error: 'Secondary target must differ from primary target' };
        }
        if (def.pieceType && candidate.type !== def.pieceType) {
          return { ok: false, error: `Augment requires piece type ${def.pieceType}` };
        }
        if (candidate.augment !== null) {
          return { ok: false, error: 'Secondary target already has an augment' };
        }
        if (def.canApply && !def.canApply(state, candidate, 1)) {
          return { ok: false, error: 'Secondary target cannot receive this augment' };
        }
        secondaryTarget = candidate;
      } else if (otherEligibleIds.length > 0) {
        return { ok: false, error: 'Second pawn target required for this augment' };
      }
    }

    const targetSq = target.square;
    target.augment = { augmentId: def.id, level: 1 };
    def.onEquip?.(ctx, target, 1, action.sacrificePieceId);

    const affectedPieceIds: PieceId[] = [target.id];
    if (secondaryTarget) {
      secondaryTarget.augment = { augmentId: def.id, level: 1 };
      def.onEquip?.(ctx, secondaryTarget, 1);
      affectedPieceIds.push(secondaryTarget.id);
    }

    const mode = getGameMode(state.modeId);
    const isFree = state.pendingDraft.source === 'OPENING_FREE';
    if (isFree) {
      state.freeTickets[action.actor] = Math.max(0, state.freeTickets[action.actor] - 1);
    } else {
      state.tickets[action.actor] = Math.max(0, state.tickets[action.actor] - 1);
    }
    const consumedTurn = !isFree && mode.midGameTicketConsumesTurn;

    state.pendingDraft = null;
    state.phase = 'MAIN_TURN';
    emit({
      type: 'AUGMENT_APPLIED',
      actor: action.actor,
      augmentId: def.id,
      targetPieceIds: affectedPieceIds,
      consumedTurn,
    });

    if (!consumedTurn) {
      syncGazeLocksWithoutIncrement(state);
      const advisory = computeAdvisoryChecks(state);
      state.advisoryInCheck = advisory.advisoryInCheck;
      const opp = opponentOf(action.actor);
      const oppAdv = advisory.attackers[opp];
      if (
        state.advisoryInCheck[opp] &&
        oppAdv.kingSquare !== null &&
        oppAdv.attackerIds.length > 0
      ) {
        emit({
          type: 'ADVISORY_CHECK',
          threatenedColor: opp,
          kingSquare: oppAdv.kingSquare,
          attackerIds: oppAdv.attackerIds,
        });
      }
      if (isFree) {
        if (action.actor === 'w' && state.freeTickets.b > 0) {
          if (!tryAutoOpenDraft(state, ctx, 'b', 'OPENING_FREE')) {
            state.sharedDraftTier = null;
            state.phase = 'MAIN_TURN';
            state.turn = 'w';
          }
        } else {
          state.sharedDraftTier = null;
          state.phase = 'MAIN_TURN';
          state.turn = 'w';
        }
      }
      state.version += 1;
      return { ok: true, state, events };
    }

    // Turn-consuming mid-game augment
    state.enPassantTarget = null;
    state.enPassantPawnId = null;
    state.drawOfferFrom = null;
    state.lastCaptureByColor[action.actor] = null;
    state.ply += 1;
    const completedRoundNumber = state.round;
    tickOpponentSpyDisguises(state, action.actor, emit);

    const nextTurn = opponentOf(action.actor);
    state.turn = nextTurn;

    finalizeTurnChecksAndRound(state, ctx, action.actor, nextTurn);

    const nextVersion = state.version + 1;
    state.history.push({
      ply: state.ply,
      round: completedRoundNumber,
      actor: action.actor,
      entryKind: 'AUGMENT',
      stateVersion: nextVersion,
      augmentId: def.id,
      affectedPieceIds,
      san: `★${def.name}`,
      pieceId: target.id,
      pieceType: target.type,
      from: targetSq,
      to: targetSq,
      events: [...events],
    });

    state.version = nextVersion;
    return { ok: true, state, events };
  }

  // Handle MOVE
  if (state.phase !== 'MAIN_TURN') {
    return { ok: false, error: `Cannot move during phase ${state.phase}` };
  }
  if (action.actor !== state.turn) {
    return { ok: false, error: `Not ${action.actor}'s turn` };
  }

  const piece = state.pieces[action.pieceId];
  const wasLeadershipPush =
    state.activeChain?.kind === 'LEADERSHIP_PUSH' &&
    state.activeChain.pieceId === action.pieceId;
  const wasEdgerunnerStep2 =
    state.activeChain?.kind === 'EDGERUNNER_STEP2' &&
    state.activeChain.pieceId === action.pieceId;
  const wasCowboyShot =
    state.activeChain?.kind === 'COWBOY_SHOT' &&
    state.activeChain.pieceId === action.pieceId;

  if (!piece || (!wasLeadershipPush && piece.square === null)) {
    return { ok: false, error: 'Piece not on board' };
  }
  if (piece.owner !== action.actor) {
    return { ok: false, error: 'Cannot move opponent piece' };
  }

  const legalMoves = getCandidateMovesForPiece(state, piece.id);
  const chosen =
    (action.variant
      ? legalMoves.find((m) => m.to === action.to && m.variant === action.variant)
      : legalMoves.find((m) => m.to === action.to && !m.variant)) ??
    legalMoves.find((m) => m.to === action.to);
  if (!chosen) {
    return { ok: false, error: 'Illegal move destination' };
  }

  if (chosen.promotionRequired) {
    if (!action.promotion || !PROMO_TYPES.includes(action.promotion)) {
      return { ok: false, error: 'Valid promotion piece (Q/R/B/N) is required' };
    }
  } else if (action.promotion) {
    return { ok: false, error: 'Promotion is not applicable for this move' };
  }

  const mode = getGameMode(state.modeId);
  const originalPieceType = piece.type;
  const wasDisguisedBefore = getSpyDisguise(piece) !== null;
  const resolvedMove: ResolvedMove = {
    actor: action.actor,
    pieceId: piece.id,
    from: chosen.from,
    to: chosen.to,
    kind: chosen.kind,
    variant: chosen.variant,
    wrapDir: chosen.wrapDir,
    promotion: action.promotion,
    capturedPieceId: chosen.capturedPieceId,
    captureSquare: chosen.captureSquare,
    bounceSquare: chosen.bounceSquare,
    boardTargetId: chosen.boardTargetId,
    switchTargetId: chosen.switchTargetId,
    produceQueenId: chosen.produceQueenId,
    charmTargetId: chosen.charmTargetId,
    charmPullTo: chosen.charmPullTo,
    necromanceKillerId: chosen.necromanceKillerId,
    necromanceVictimId: chosen.necromanceVictimId,
    leadershipAllyId: chosen.leadershipAllyId,
    shotgunSpreadSquares: chosen.shotgunSpreadSquares,
    sacrificePieceId: action.sacrificePieceId,
  };

  if (piece.augment) {
    const def = getAugment(piece.augment.augmentId);
    def?.onBeforeMove?.(ctx, resolvedMove, piece.augment.level);
  }

  let capturedEntity: PieceEntity | undefined;
  let capturedType: PieceType | undefined;
  let capturedSquare: number | undefined;
  let expressTriggered = false;
  let bigfootTrampledCount = 0;
  let killedKingAny = false;
  const killedTracker: {
    current: {
      killerId: PieceId;
      victimId: PieceId;
      victimType: PieceType;
      square: Square;
    } | null;
  } = { current: null };
  let enteredChain: GameState['activeChain'] = null;
  const cooldownSetPieceIds = new Set<PieceId>();

  const markEnemyKilled = (
    killerId: PieceId,
    victim: PieceEntity,
    sq: Square
  ) => {
    if (victim.type === 'K') killedKingAny = true;
    if (victim.owner !== action.actor) {
      killedTracker.current = {
        killerId,
        victimId: victim.id,
        victimType: victim.type,
        square: sq,
      };
    }
  };

  // Clear incoming chain state now that we captured the branch booleans
  if (wasLeadershipPush || wasEdgerunnerStep2 || wasCowboyShot) {
    state.activeChain = null;
  }

  if (chosen.kind === 'CHARGE') {
    piece.augment = {
      ...(piece.augment ?? { augmentId: BISHOP_EDGERUNNER_ID, level: 1 }),
      data: { ...(piece.augment?.data ?? {}), charged: true },
    };
    emit({
      type: 'EDGERUNNER_CHARGED',
      pieceId: piece.id,
      owner: piece.owner,
      square: chosen.from,
    });
  } else if (chosen.kind === 'IGNITE') {
    piece.suicideFuse = 2;
    emit({
      type: 'SUICIDE_IGNITED',
      pieceId: piece.id,
      owner: piece.owner,
      square: chosen.from,
      fuseTurns: 2,
    });
  } else if (chosen.kind === 'SWITCH' && chosen.switchTargetId) {
    if (wasLeadershipPush) {
      return { ok: false, error: 'Cannot switch during leadership push' };
    }
    const ally = state.pieces[chosen.switchTargetId];
    if (!ally || ally.square !== chosen.to || ally.owner !== piece.owner) {
      return { ok: false, error: 'Invalid switch ally target' };
    }
    state.board[chosen.from] = ally.id;
    state.board[chosen.to] = piece.id;
    piece.square = chosen.to;
    ally.square = chosen.from;
    piece.hasMoved = true;
    ally.hasMoved = true;
    revokeCastlingForSquare(state, chosen.from);
    revokeCastlingForSquare(state, chosen.to);

    emit({
      type: 'PIECES_SWITCHED',
      bishopId: piece.id,
      allyId: ally.id,
      allyType: ally.type,
      owner: piece.owner,
      from: chosen.from,
      to: chosen.to,
    });
  } else if (chosen.kind === 'PRODUCE' && chosen.produceQueenId) {
    const queen = state.pieces[chosen.produceQueenId];
    if (!queen || queen.square !== chosen.to || !canKingProduceWithQueen(piece, queen)) {
      return { ok: false, error: 'Invalid produce Queen target' };
    }
    piece.hasMoved = true;
    queen.hasMoved = true;
    revokeCastlingForSquare(state, chosen.from);
    queen.augment = {
      ...(queen.augment ?? { augmentId: QUEEN_PRODUCE_ID, level: 1 }),
      data: { ...(queen.augment?.data ?? {}), cooldownLeft: 2 },
    };
    cooldownSetPieceIds.add(queen.id);
    if (
      !state.pendingSpawns.some((s) => s.queenId === queen.id && s.owner === piece.owner)
    ) {
      state.pendingSpawns.push({ queenId: queen.id, owner: piece.owner });
    }

    emit({
      type: 'QUEEN_PRODUCE_QUEUED',
      kingId: piece.id,
      queenId: queen.id,
      owner: piece.owner,
      kingSquare: chosen.from,
      queenSquare: queen.square,
    });
  } else if (chosen.kind === 'CHARM' && chosen.charmTargetId && chosen.charmPullTo !== undefined) {
    const target = state.pieces[chosen.charmTargetId];
    const pullTo = chosen.charmPullTo;
    if (
      !target ||
      target.square !== chosen.to ||
      isSquareBlocked(state, pullTo) ||
      (state.board[pullTo] ?? null) !== null
    ) {
      return { ok: false, error: 'Invalid charm pull target' };
    }
    state.board[chosen.to] = null;
    state.board[pullTo] = target.id;
    target.square = pullTo;
    target.hasMoved = true;
    revokeCastlingForSquare(state, chosen.to);
    revokeCastlingForSquare(state, pullTo);

    emit({
      type: 'QUEEN_CHARMED',
      queenId: piece.id,
      targetId: target.id,
      targetType: target.type,
      owner: piece.owner,
      from: chosen.to,
      to: pullTo,
    });
  } else if (
    chosen.kind === 'NECROMANCE' &&
    chosen.necromanceKillerId &&
    chosen.necromanceVictimId
  ) {
    const killer = state.pieces[chosen.necromanceKillerId];
    const victim = state.pieces[chosen.necromanceVictimId];
    if (!killer || killer.square !== chosen.to || !victim || victim.square !== null) {
      return { ok: false, error: 'Invalid necromancy target' };
    }
    const killerSq = killer.square;
    revokeCastlingForSquare(state, killerSq);
    state.board[killerSq] = null;
    killer.square = null;
    killer.suicideFuse = null;
    capturedEntity = killer;
    capturedType = killer.type;
    capturedSquare = killerSq;
    markEnemyKilled(piece.id, killer, killerSq);

    emit({
      type: 'PIECE_CAPTURED',
      pieceId: killer.id,
      pieceType: killer.type,
      owner: killer.owner,
      square: killerSq,
      byPieceId: piece.id,
      isEnPassant: false,
    });

    if (killer.riderPieceId) {
      const rider = state.pieces[killer.riderPieceId];
      killer.riderPieceId = null;
      if (rider) {
        const adjSq = findBestAdjacentOpenSquare(state, killerSq, killer.owner);
        rider.mountedOnPieceId = null;
        if (adjSq !== null) {
          rider.square = adjSq;
          state.board[adjSq] = rider.id;
        } else {
          rider.square = null;
        }
      }
    }

    // Revive fallen ally onto killerSq!
    victim.mountedOnPieceId = null;
    victim.square = killerSq;
    victim.hasMoved = true;
    state.board[killerSq] = victim.id;

    emit({
      type: 'NECROMANCE_TRIGGERED',
      kingId: piece.id,
      killerId: killer.id,
      killerType: killer.type,
      revivedPieceId: victim.id,
      revivedPieceType: victim.type,
      owner: piece.owner,
      square: killerSq,
    });
  } else if (chosen.kind === 'COWBOY_SHOOT' && chosen.capturedPieceId) {
    const target = state.pieces[chosen.capturedPieceId];
    if (!target || target.square !== chosen.to || target.type === 'K') {
      return { ok: false, error: 'Invalid cowboy shot target' };
    }
    let survivedRiderId: PieceId | undefined;
    revokeCastlingForSquare(state, chosen.to);
    target.square = null;
    target.suicideFuse = null;
    capturedEntity = target;
    capturedType = target.type;
    capturedSquare = chosen.to;
    markEnemyKilled(piece.id, target, chosen.to);

    emit({
      type: 'PIECE_CAPTURED',
      pieceId: target.id,
      pieceType: target.type,
      owner: target.owner,
      square: chosen.to,
      byPieceId: piece.id,
      isEnPassant: false,
    });

    if (target.riderPieceId) {
      const rider = state.pieces[target.riderPieceId];
      target.riderPieceId = null;
      if (rider) {
        rider.mountedOnPieceId = null;
        rider.square = chosen.to;
        state.board[chosen.to] = rider.id;
        survivedRiderId = rider.id;
      } else {
        state.board[chosen.to] = null;
      }
    } else {
      state.board[chosen.to] = null;
    }

    emit({
      type: 'COWBOY_SHOT_FIRED',
      knightId: piece.id,
      targetId: target.id,
      targetType: target.type,
      owner: piece.owner,
      from: chosen.from,
      to: chosen.to,
      survivedRiderId,
    });
  } else if (chosen.kind === 'SHOTGUN' && chosen.capturedPieceId) {
    const spreadSqs = chosen.shotgunSpreadSquares ?? [];
    const blastSquares = [chosen.to, ...spreadSqs];
    const killedPieceIds: PieceId[] = [];
    const survivedRiderIds: PieceId[] = [];

    for (const sq of blastSquares) {
      if (isSquareBlocked(state, sq)) continue;
      const occId = state.board[sq] ?? null;
      if (!occId) continue;
      const occ = state.pieces[occId];
      if (!occ || occ.id === piece.id || isPieceUnattackable(occ)) continue;
      if (occ.owner === piece.owner && occ.type === 'K') continue;

      revokeCastlingForSquare(state, sq);
      occ.square = null;
      occ.suicideFuse = null;
      killedPieceIds.push(occ.id);
      if (sq === chosen.to) {
        capturedEntity = occ;
        capturedType = occ.type;
        capturedSquare = sq;
      }
      markEnemyKilled(piece.id, occ, sq);

      emit({
        type: 'PIECE_CAPTURED',
        pieceId: occ.id,
        pieceType: occ.type,
        owner: occ.owner,
        square: sq,
        byPieceId: piece.id,
        isEnPassant: false,
      });

      if (occ.riderPieceId) {
        const rider = state.pieces[occ.riderPieceId];
        occ.riderPieceId = null;
        if (rider) {
          rider.mountedOnPieceId = null;
          rider.square = sq;
          state.board[sq] = rider.id;
          survivedRiderIds.push(rider.id);
        } else {
          state.board[sq] = null;
        }
      } else {
        state.board[sq] = null;
      }
    }

    piece.augment = {
      ...(piece.augment ?? { augmentId: 'king-shotgun', level: 1 }),
      data: { ...(piece.augment?.data ?? {}), cooldownLeft: 2 },
    };
    cooldownSetPieceIds.add(piece.id);

    emit({
      type: 'SHOTGUN_FIRED',
      kingId: piece.id,
      owner: piece.owner,
      from: chosen.from,
      targetSquare: chosen.to,
      blastSquares,
      killedPieceIds,
      survivedRiderIds,
    });
  } else if (chosen.kind === 'LEADERSHIP' && chosen.leadershipAllyId) {
    const ally = state.pieces[chosen.leadershipAllyId];
    if (!ally || ally.square !== chosen.to || ally.owner !== piece.owner) {
      return { ok: false, error: 'Invalid leadership ally target' };
    }
    state.board[chosen.from] = null;
    state.board[chosen.to] = piece.id;
    piece.square = chosen.to;
    piece.hasMoved = true;
    ally.square = null;
    revokeCastlingForSquare(state, chosen.from);
    revokeCastlingForSquare(state, chosen.to);

    enteredChain = {
      kind: 'LEADERSHIP_PUSH',
      pieceId: ally.id,
      owner: piece.owner,
      originSquare: chosen.to,
      vacatedKingSquare: chosen.from,
    };

    emit({
      type: 'LEADERSHIP_STARTED',
      kingId: piece.id,
      allyId: ally.id,
      allyType: ally.type,
      owner: piece.owner,
      kingFrom: chosen.from,
      allySquare: chosen.to,
    });
  } else if (chosen.kind === 'BOARD' && chosen.boardTargetId) {
    const carrier = state.pieces[chosen.boardTargetId];
    if (!carrier || !canBoardExpressPawn(state, piece, carrier) || carrier.square === null) {
      return { ok: false, error: 'Invalid boarding carrier' };
    }
    if (!wasLeadershipPush) {
      state.board[chosen.from] = null;
    }
    piece.square = null;
    piece.hasMoved = true;
    piece.mountedOnPieceId = carrier.id;
    carrier.riderPieceId = piece.id;
    revokeCastlingForSquare(state, chosen.from);

    if (wasDisguisedBefore) {
      clearSpyDisguise(piece, emit);
    }

    emit({
      type: 'PIECE_BOARDED',
      riderId: piece.id,
      riderType: piece.type,
      carrierId: carrier.id,
      owner: piece.owner,
      from: chosen.from,
      carrierSquare: carrier.square,
    });
  } else {
    const target = chosen.capturedPieceId
      ? state.pieces[chosen.capturedPieceId]
      : undefined;

    if (target && target.square !== null && target.riderPieceId) {
      // Mounted Pawn Express rescue: Express Pawn dies, attacker rebounds, riding piece survives on capSq!
      const rider = state.pieces[target.riderPieceId];
      const capSq = chosen.captureSquare ?? target.square;
      target.riderPieceId = null;

      if (rider) {
        expressTriggered = true;
        rider.mountedOnPieceId = null;
        revokeCastlingForSquare(state, capSq);
        target.square = null;
        target.suicideFuse = null;
        capturedEntity = target;
        capturedType = target.type;
        capturedSquare = capSq;
        markEnemyKilled(piece.id, target, capSq);

        emit({
          type: 'PIECE_CAPTURED',
          pieceId: target.id,
          pieceType: target.type,
          owner: target.owner,
          square: capSq,
          byPieceId: piece.id,
          isEnPassant: chosen.kind === 'EN_PASSANT',
        });

        emit({
          type: 'PIECE_MOVED',
          pieceId: piece.id,
          pieceType: originalPieceType,
          owner: piece.owner,
          from: chosen.from,
          to: chosen.to,
          kind: chosen.kind,
          bounceSquare: chosen.bounceSquare,
          wrapDir: chosen.wrapDir,
        });

        state.board[chosen.to] = null;
        state.board[capSq] = rider.id;
        rider.square = capSq;
        let reboundSq: Square = chosen.from;
        if (wasLeadershipPush) {
          // Attacker was pushed from King's square, cannot rebound onto King or overwrite rider at capSq!
          const adjSq = findBestAdjacentOpenSquare(state, capSq, piece.owner);
          if (adjSq !== null) {
            state.board[adjSq] = piece.id;
            piece.square = adjSq;
            reboundSq = adjSq;
          } else {
            piece.square = null;
            reboundSq = chosen.to;
          }
        } else {
          state.board[chosen.from] = piece.id;
          piece.square = chosen.from;
        }
        piece.hasMoved = true;
        revokeCastlingForSquare(state, chosen.from);

        emit({
          type: 'PAWN_EXPRESS_TRIGGERED',
          carrierId: target.id,
          riderId: rider.id,
          riderType: rider.type,
          carrierOwner: target.owner,
          surviveSquare: capSq,
          knockedBackAttackerId: piece.id,
          attackerFrom: reboundSq,
        });
      }
    } else {
      // Standard capture (enemy or Cowboy friendly pawn or Friendly Fire)
      if (target && target.square !== null) {
        capturedEntity = target;
        capturedType = target.type;
        const capSq = chosen.captureSquare ?? target.square;
        capturedSquare = capSq;
        revokeCastlingForSquare(state, capSq);
        state.board[capSq] = null;
        target.square = null;
        target.suicideFuse = null;
        markEnemyKilled(piece.id, target, capSq);
        emit({
          type: 'PIECE_CAPTURED',
          pieceId: target.id,
          pieceType: target.type,
          owner: target.owner,
          square: capSq,
          byPieceId: piece.id,
          isEnPassant: chosen.kind === 'EN_PASSANT',
        });
      }

      if (!wasLeadershipPush) {
        state.board[chosen.from] = null;
      }
      state.board[chosen.to] = piece.id;
      piece.square = chosen.to;
      piece.hasMoved = true;
      revokeCastlingForSquare(state, chosen.from);

      if (
        (chosen.kind === 'CASTLE_K' || chosen.kind === 'CASTLE_Q') &&
        chosen.rookId &&
        chosen.rookFrom !== undefined &&
        chosen.rookTo !== undefined
      ) {
        const rook = state.pieces[chosen.rookId];
        if (rook) {
          state.board[chosen.rookFrom] = null;
          state.board[chosen.rookTo] = rook.id;
          rook.square = chosen.rookTo;
          rook.hasMoved = true;
          emit({
            type: 'CASTLED',
            owner: piece.owner,
            side: chosen.kind === 'CASTLE_K' ? 'K' : 'Q',
            kingId: piece.id,
            kingFrom: chosen.from,
            kingTo: chosen.to,
            rookId: rook.id,
            rookFrom: chosen.rookFrom,
            rookTo: chosen.rookTo,
          });
        }
      } else {
        emit({
          type: 'PIECE_MOVED',
          pieceId: piece.id,
          pieceType: originalPieceType,
          owner: piece.owner,
          from: chosen.from,
          to: chosen.to,
          kind: chosen.kind,
          bounceSquare: chosen.bounceSquare,
          wrapDir: chosen.wrapDir,
        });
      }
    }

    // Bigfoot Prism: tramples the single front square passed through when off cooldown
    const bigfootPathSquares = getBigfootPathSquares(chosen.from, chosen.to);
    if (
      piece.augment?.augmentId === KNIGHT_BIGFOOT_ID &&
      bigfootPathSquares.length > 0 &&
      !(typeof piece.augment.data?.cooldownLeft === 'number' && piece.augment.data.cooldownLeft > 0)
    ) {
      const trampledPieceIds: PieceId[] = [];
      const trampledSquares: Square[] = [];
      const survivedRiderIds: PieceId[] = [];

      for (const crossSq of bigfootPathSquares) {
        if (isSquareBlocked(state, crossSq)) continue;
        const occId = state.board[crossSq] ?? null;
        const occ = occId ? state.pieces[occId] : undefined;
        if (!occ || occ.owner === piece.owner || isPieceUnattackable(occ)) continue;

        if (occ.riderPieceId) {
          const rider = state.pieces[occ.riderPieceId];
          occ.riderPieceId = null;
          revokeCastlingForSquare(state, crossSq);
          occ.square = null;
          occ.suicideFuse = null;
          markEnemyKilled(piece.id, occ, crossSq);

          emit({
            type: 'PIECE_CAPTURED',
            pieceId: occ.id,
            pieceType: occ.type,
            owner: occ.owner,
            square: crossSq,
            byPieceId: piece.id,
            isEnPassant: false,
          });

          if (rider) {
            rider.mountedOnPieceId = null;
            rider.square = crossSq;
            state.board[crossSq] = rider.id;
            survivedRiderIds.push(rider.id);
          } else {
            state.board[crossSq] = null;
          }
          trampledPieceIds.push(occ.id);
          trampledSquares.push(crossSq);
        } else {
          revokeCastlingForSquare(state, crossSq);
          state.board[crossSq] = null;
          occ.square = null;
          occ.suicideFuse = null;
          markEnemyKilled(piece.id, occ, crossSq);

          emit({
            type: 'PIECE_CAPTURED',
            pieceId: occ.id,
            pieceType: occ.type,
            owner: occ.owner,
            square: crossSq,
            byPieceId: piece.id,
            isEnPassant: false,
          });

          if (occ.augment) {
            const victimDef = getAugment(occ.augment.augmentId);
            victimDef?.onCaptured?.(ctx, resolvedMove, piece, occ.augment.level);
          }
          trampledPieceIds.push(occ.id);
          trampledSquares.push(crossSq);
        }
      }

      if (trampledPieceIds.length > 0) {
        bigfootTrampledCount = trampledPieceIds.length;
        piece.augment = {
          ...piece.augment,
          data: { ...(piece.augment.data ?? {}), cooldownLeft: 2 },
        };
        cooldownSetPieceIds.add(piece.id);
        emit({
          type: 'BIGFOOT_TRAMPLED',
          knightId: piece.id,
          owner: piece.owner,
          from: chosen.from,
          to: chosen.to,
          trampledPieceIds,
          trampledSquares,
          survivedRiderIds,
        });
      }
    }

    // Promotion (preserves PieceId & suicideFuse, clears Pawn augment & detaches any rider)
    if (!expressTriggered && chosen.promotionRequired && action.promotion) {
      piece.type = action.promotion;
      piece.augment = null;
      if (piece.riderPieceId) {
        const rider = state.pieces[piece.riderPieceId];
        if (rider) rider.mountedOnPieceId = null;
        piece.riderPieceId = null;
      }
      emit({
        type: 'PIECE_PROMOTED',
        pieceId: piece.id,
        owner: piece.owner,
        square: chosen.to,
        fromType: 'P',
        toType: action.promotion,
      });
    } else if (
      // Global Uprising: Pawn capturing enemy non-King transforms immediately into captured piece type!
      hasGlobalAugment(state, GLOBAL_UPRISING_ID) &&
      originalPieceType === 'P' &&
      !expressTriggered &&
      capturedEntity &&
      capturedEntity.owner !== piece.owner &&
      capturedEntity.type !== 'K' &&
      capturedEntity.type !== 'P'
    ) {
      piece.type = capturedEntity.type;
      piece.augment = null;
      if (piece.riderPieceId) {
        const rider = state.pieces[piece.riderPieceId];
        if (rider) rider.mountedOnPieceId = null;
        piece.riderPieceId = null;
      }
      emit({
        type: 'PIECE_TRANSFORMED',
        pieceId: piece.id,
        owner: piece.owner,
        square: piece.square ?? chosen.to,
        fromType: 'P',
        toType: capturedEntity.type,
        reason: 'UPRISING',
      });
    }

    // Spy disguise / reveal handling (after promotion / uprising)
    if (piece.augment?.augmentId === PAWN_SPY_ID) {
      if (capturedEntity && capturedEntity.owner !== piece.owner && capturedEntity.type !== 'K') {
        piece.augment.data = {
          ...(piece.augment.data ?? {}),
          disguisedAs: capturedEntity.type,
          disguiseTurnsLeft: 2,
        };
        emit({
          type: 'SPY_DISGUISED',
          pieceId: piece.id,
          owner: piece.owner,
          disguisedAs: capturedEntity.type,
          turns: 2,
        });
      } else if (!capturedEntity && wasDisguisedBefore) {
        clearSpyDisguise(piece, emit);
      }
    }

    // Edgerunner Step 1 -> chain Step 2 on quiet move while charged!
    if (
      !wasEdgerunnerStep2 &&
      piece.augment?.augmentId === BISHOP_EDGERUNNER_ID &&
      isEdgerunnerCharged(piece)
    ) {
      if (piece.augment.data) {
        delete piece.augment.data.charged;
        if (Object.keys(piece.augment.data).length === 0) {
          delete piece.augment.data;
        }
      }
      if (!capturedEntity && piece.square !== null) {
        const tempState: GameState = {
          ...state,
          activeChain: { kind: 'EDGERUNNER_STEP2', pieceId: piece.id, owner: piece.owner },
        };
        if (getCandidateMovesForPiece(tempState, piece.id).length > 0) {
          enteredChain = {
            kind: 'EDGERUNNER_STEP2',
            pieceId: piece.id,
            owner: piece.owner,
          };
        }
      }
    }

    // Cowboy Step 1: killing a friendly Pawn loads a bullet for stationary shot!
    if (
      !wasCowboyShot &&
      piece.augment?.augmentId === KNIGHT_COWBOY_ID &&
      capturedEntity &&
      capturedEntity.owner === piece.owner &&
      capturedEntity.type === 'P' &&
      piece.square !== null
    ) {
      emit({
        type: 'COWBOY_RELOADED',
        knightId: piece.id,
        sacrificedPawnId: capturedEntity.id,
        owner: piece.owner,
        square: piece.square,
      });
      if (getCowboyShotTargets(state, piece).length > 0) {
        enteredChain = {
          kind: 'COWBOY_SHOT',
          pieceId: piece.id,
          owner: piece.owner,
        };
      }
    }

    // Post-capture & post-move augment hooks
    if (capturedEntity) {
      if (piece.augment) {
        const attackerDef = getAugment(piece.augment.augmentId);
        attackerDef?.onCapture?.(ctx, resolvedMove, capturedEntity, piece.augment.level);
      }
      if (capturedEntity.augment) {
        const victimDef = getAugment(capturedEntity.augment.augmentId);
        victimDef?.onCaptured?.(ctx, resolvedMove, piece, capturedEntity.augment.level);
      }
    }
    if (piece.augment) {
      const def = getAugment(piece.augment.augmentId);
      def?.onAfterMove?.(ctx, resolvedMove, piece.augment.level);
    }
  }

  // En passant tracking (quiet double pawn push only)
  if (
    originalPieceType === 'P' &&
    chosen.kind === 'QUIET' &&
    Math.abs(rankOf(chosen.to) - rankOf(chosen.from)) === 2
  ) {
    state.enPassantTarget = (chosen.from + chosen.to) / 2;
    state.enPassantPawnId = piece.id;
  } else {
    state.enPassantTarget = null;
    state.enPassantPawnId = null;
  }

  // Half-move clock
  if (originalPieceType === 'P' || capturedEntity || bigfootTrampledCount > 0) {
    state.halfMoveClock = 0;
  } else {
    state.halfMoveClock += 1;
  }

  state.drawOfferFrom = null;
  state.ply += 1;
  const completedRoundNumber = state.round;
  state.lastMove = { from: chosen.from, to: chosen.to, pieceId: piece.id };

  if (killedTracker.current) {
    state.lastCaptureByColor[action.actor] = {
      ...killedTracker.current,
      ply: state.ply,
    };
  } else if (!enteredChain) {
    state.lastCaptureByColor[action.actor] = null;
  }

  // Crown Queen's Never Cry if a King fell on this action
  tryTriggerQueensNeverCry(state, ctx);

  // Check mode win conditions immediately
  let winResult = null;
  for (const checker of mode.winCheckers) {
    winResult = checker(state);
    if (winResult) break;
  }

  const nextVersion = state.version + 1;

  if (winResult) {
    state.activeChain = null;
    state.phase = 'GAME_OVER';
    state.result = winResult;
    state.advisoryInCheck = computeAdvisoryChecks(state).advisoryInCheck;
    emit({
      type: 'GAME_ENDED',
      winner: winResult.winner,
      reason: winResult.reason,
    });
    const san = formatSan(
      prevState,
      prevState.pieces[action.pieceId]!,
      chosen,
      expressTriggered ? undefined : action.promotion,
      capturedType === 'K' || killedKingAny,
      false,
      bigfootTrampledCount > 0
    );
    state.history.push({
      ply: state.ply,
      round: completedRoundNumber,
      actor: action.actor,
      entryKind: 'MOVE',
      stateVersion: nextVersion,
      san,
      pieceId: piece.id,
      pieceType: originalPieceType,
      from: chosen.from,
      to: chosen.to,
      capturedType,
      promotion: expressTriggered ? undefined : action.promotion,
      isCastle:
        chosen.kind === 'CASTLE_K'
          ? 'K'
          : chosen.kind === 'CASTLE_Q'
            ? 'Q'
            : undefined,
      events: [...events],
    });
    state.version = nextVersion;
    return { ok: true, state, events };
  }

  // Mid-turn continuation (Edgerunner Step 2 / Cowboy Shot / Leadership Push)
  if (enteredChain) {
    state.activeChain = enteredChain;
    state.turn = action.actor;
    syncGazeLocksWithoutIncrement(state);
    const advisory = computeAdvisoryChecks(state);
    state.advisoryInCheck = advisory.advisoryInCheck;
    const san = formatSan(
      prevState,
      prevState.pieces[action.pieceId]!,
      chosen,
      expressTriggered ? undefined : action.promotion,
      false,
      state.advisoryInCheck[opponentOf(action.actor)],
      bigfootTrampledCount > 0
    );
    state.history.push({
      ply: state.ply,
      round: completedRoundNumber,
      actor: action.actor,
      entryKind: 'MOVE',
      stateVersion: nextVersion,
      san,
      pieceId: piece.id,
      pieceType: originalPieceType,
      from: chosen.from,
      to: chosen.to,
      capturedType,
      promotion: expressTriggered ? undefined : action.promotion,
      events: [...events],
    });
    state.version = nextVersion;
    return { ok: true, state, events };
  }

  const nextTurn = opponentOf(action.actor);
  state.turn = nextTurn;

  // Tick opponent Spy disguises after non-game-ending turn
  tickOpponentSpyDisguises(state, action.actor, emit);

  // Round progression, Gaze, Suicide detonations, cooldowns, spawns, dismounts, periodic global vote
  finalizeTurnChecksAndRound(state, ctx, action.actor, nextTurn, cooldownSetPieceIds);

  const san = formatSan(
    prevState,
    prevState.pieces[action.pieceId]!,
    chosen,
    expressTriggered ? undefined : action.promotion,
    false,
    state.advisoryInCheck[nextTurn],
    bigfootTrampledCount > 0
  );

  state.history.push({
    ply: state.ply,
    round: completedRoundNumber,
    actor: action.actor,
    entryKind: 'MOVE',
    stateVersion: nextVersion,
    san,
    pieceId: piece.id,
    pieceType: originalPieceType,
    from: chosen.from,
    to: chosen.to,
    capturedType,
    promotion: expressTriggered ? undefined : action.promotion,
    isCastle:
      chosen.kind === 'CASTLE_K'
        ? 'K'
        : chosen.kind === 'CASTLE_Q'
          ? 'Q'
          : undefined,
    events: [...events],
  });

  state.version = nextVersion;
  return { ok: true, state, events };
}

export function replayActions(
  modeId: string,
  actions: readonly AuthoritativeAction[],
  openingGlobalId?: string,
  rngSeed?: string
): ReduceResult {
  let current = createInitialState(modeId, openingGlobalId, rngSeed);
  const allEvents: DomainEvent[] = [];

  for (const act of actions) {
    const res = reduceGameState(current, act);
    if (!res.ok) return res;
    current = res.state;
    allEvents.push(...res.events);
  }

  return { ok: true, state: current, events: allEvents };
}
