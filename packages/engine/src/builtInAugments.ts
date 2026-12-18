import { registerAugment, getAugment } from './augments.js';
import { fileOf, inBounds, makeSquare, opponentOf, rankOf } from './coords.js';
import { getGameMode } from './modes.js';
import type {
  AugmentDefinition,
  AugmentOffer,
  AugmentTier,
  CandidateMove,
  Color,
  GameState,
  PieceEntity,
  PieceId,
  PieceType,
  Square,
} from './types.js';

import {
  BISHOP_BOUNCE_ID,
  BISHOP_EDGERUNNER_ID,
  BISHOP_SWITCH_ID,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  KING_LEADERSHIP_ID,
  KING_LOOP_ID,
  KING_NECROMANCER_ID,
  KING_SHOTGUN_ID,
  KNIGHT_BIGFOOT_ID,
  KNIGHT_COWBOY_ID,
  KNIGHT_JUMPER_ID,
  PAWN_ASSASSIN_ID,
  PAWN_EXPRESS_ID,
  PAWN_RETREAT_ID,
  PAWN_SPY_ID,
  PAWN_SUICIDE_ID,
  QUEEN_CHARM_ID,
  QUEEN_PRODUCE_ID,
  QUEEN_REGENT_ID,
  ROOK_GAZE_ID,
  ROOK_HORIZON_ID,
} from './augmentIds.js';
export * from './augmentIds.js';

export const ORTHOGONAL_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export const DIAGONAL_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export const ALL_8_DIRS: readonly [number, number][] = [
  ...ORTHOGONAL_DIRS,
  ...DIAGONAL_DIRS,
];

export function hasGlobalAugment(state: GameState, augmentId: string): boolean {
  return state.activeGlobalAugments.includes(augmentId);
}

export function isSquareBlocked(state: GameState, sq: Square): boolean {
  for (const zone of state.blockedZones) {
    if (zone.squares.includes(sq)) return true;
  }
  return false;
}

export function getSpyDisguise(
  piece: PieceEntity
): { disguisedAs: PieceType; turnsLeft: number } | null {
  if (piece.augment?.augmentId !== PAWN_SPY_ID) return null;
  const disguisedAs = piece.augment.data?.disguisedAs;
  const turnsLeft = piece.augment.data?.disguiseTurnsLeft;
  if (
    typeof disguisedAs === 'string' &&
    typeof turnsLeft === 'number' &&
    turnsLeft > 0
  ) {
    return {
      disguisedAs: disguisedAs as PieceType,
      turnsLeft,
    };
  }
  return null;
}

export function isPieceUnattackable(piece: PieceEntity): boolean {
  return getSpyDisguise(piece) !== null;
}

export function canCaptureOccupant(
  state: GameState,
  mover: PieceEntity,
  occupant: PieceEntity
): boolean {
  if (occupant.id === mover.id) return false;
  if (isPieceUnattackable(occupant)) return false;
  if (occupant.owner !== mover.owner) return true;
  if (hasGlobalAugment(state, GLOBAL_FRIENDLY_FIRE_ID) && occupant.type !== 'K') {
    return true;
  }
  return false;
}

export function isEdgerunnerCharged(piece: PieceEntity): boolean {
  return (
    piece.augment?.augmentId === BISHOP_EDGERUNNER_ID &&
    piece.augment.data?.charged === true
  );
}

export function getAugmentCooldown(piece: PieceEntity): number {
  const val = piece.augment?.data?.cooldownLeft;
  return typeof val === 'number' && val > 0 ? val : 0;
}

export function isExpressFrontBlocked(
  state: GameState,
  carrier: PieceEntity
): boolean {
  if (carrier.square === null || carrier.type !== 'P') return false;
  const f = fileOf(carrier.square);
  const r = rankOf(carrier.square);
  const dir = carrier.owner === 'w' ? 1 : -1;
  const nextR = r + dir;
  if (!inBounds(f, nextR)) return true;

  if (hasGlobalAugment(state, GLOBAL_MINI_BISHOP_ID)) {
    for (const df of [-1, 1]) {
      const nf = f + df;
      if (!inBounds(nf, nextR)) continue;
      const sq = makeSquare(nf, nextR);
      if (!isSquareBlocked(state, sq) && (state.board[sq] ?? null) === null) {
        return false;
      }
    }
    return true;
  }

  const frontSq = makeSquare(f, nextR);
  return isSquareBlocked(state, frontSq) || (state.board[frontSq] ?? null) !== null;
}

export function canBoardExpressPawn(
  state: GameState,
  mover: PieceEntity,
  target: PieceEntity
): boolean {
  return (
    mover.id !== target.id &&
    mover.owner === target.owner &&
    mover.type !== 'K' &&
    !mover.riderPieceId &&
    target.type === 'P' &&
    target.square !== null &&
    target.augment?.augmentId === PAWN_EXPRESS_ID &&
    !target.riderPieceId &&
    !isExpressFrontBlocked(state, target)
  );
}

export function canKingProduceWithQueen(
  king: PieceEntity,
  target: PieceEntity
): boolean {
  return (
    king.type === 'K' &&
    king.owner === target.owner &&
    target.type === 'Q' &&
    target.square !== null &&
    target.augment?.augmentId === QUEEN_PRODUCE_ID &&
    getAugmentCooldown(target) === 0
  );
}

export function getBigfootPathSquares(from: Square, to: Square): Square[] {
  const f0 = fileOf(from);
  const r0 = rankOf(from);
  const df = fileOf(to) - f0;
  const dr = rankOf(to) - r0;
  if (Math.abs(df) === 2 && Math.abs(dr) === 1) {
    const nf = f0 + Math.sign(df);
    return inBounds(nf, r0) ? [makeSquare(nf, r0)] : [];
  }
  if (Math.abs(dr) === 2 && Math.abs(df) === 1) {
    const nr = r0 + Math.sign(dr);
    return inBounds(f0, nr) ? [makeSquare(f0, nr)] : [];
  }
  return [];
}

export function getShotgunSpreadSquares(from: Square, targetSq: Square): Square[] {
  const df = Math.sign(fileOf(targetSq) - fileOf(from));
  const dr = Math.sign(rankOf(targetSq) - rankOf(from));
  const tf = fileOf(targetSq);
  const tr = rankOf(targetSq);
  const coords: [number, number][] =
    df === 0 || dr === 0
      ? [
          [tf - dr, tr + df],
          [tf + dr, tr - df],
        ]
      : [
          [tf - df, tr],
          [tf, tr - dr],
        ];
  const out: Square[] = [];
  for (const [cf, cr] of coords) {
    if (inBounds(cf, cr)) {
      out.push(makeSquare(cf, cr));
    }
  }
  return out;
}

export interface ShotgunTargetInfo {
  targetSq: Square;
  targetId: PieceId;
  dist: number;
  spreadSquares: Square[];
}

export function getShotgunTargets(
  state: GameState,
  king: PieceEntity
): ShotgunTargetInfo[] {
  if (
    king.square === null ||
    king.augment?.augmentId !== KING_SHOTGUN_ID ||
    getAugmentCooldown(king) > 0
  ) {
    return [];
  }
  const from = king.square;
  const startF = fileOf(from);
  const startR = rankOf(from);
  const out: ShotgunTargetInfo[] = [];

  for (const [df, dr] of ALL_8_DIRS) {
    for (let dist = 1; dist <= 3; dist++) {
      const f = startF + df * dist;
      const r = startR + dr * dist;
      if (!inBounds(f, r)) break;
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      const occId = state.board[sq] ?? null;
      if (occId !== null) {
        const occ = state.pieces[occId];
        if (occ && occ.owner !== king.owner && !isPieceUnattackable(occ)) {
          out.push({
            targetSq: sq,
            targetId: occ.id,
            dist,
            spreadSquares: getShotgunSpreadSquares(from, sq),
          });
        }
        break;
      }
    }
  }
  return out;
}

export interface QueenCharmTargetInfo {
  targetSq: Square;
  targetId: PieceId;
  pullTo: Square;
}

export function getQueenCharmTargets(
  state: GameState,
  queen: PieceEntity
): QueenCharmTargetInfo[] {
  if (queen.square === null || queen.augment?.augmentId !== QUEEN_CHARM_ID) {
    return [];
  }
  const startF = fileOf(queen.square);
  const startR = rankOf(queen.square);
  const out: QueenCharmTargetInfo[] = [];

  for (const [df, dr] of ALL_8_DIRS) {
    let dist = 1;
    let f = startF + df;
    let r = startR + dr;
    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      const occId = state.board[sq] ?? null;
      if (occId !== null) {
        const occ = state.pieces[occId];
        if (
          occ &&
          occ.owner !== queen.owner &&
          !isPieceUnattackable(occ) &&
          dist >= 2
        ) {
          const pullSq = makeSquare(f - df, r - dr);
          if (!isSquareBlocked(state, pullSq) && (state.board[pullSq] ?? null) === null) {
            out.push({ targetSq: sq, targetId: occ.id, pullTo: pullSq });
          }
        }
        break;
      }
      dist += 1;
      f += df;
      r += dr;
    }
  }
  return out;
}

export function getCowboyShotTargets(
  state: GameState,
  knight: PieceEntity
): { targetSq: Square; targetId: PieceId }[] {
  if (knight.square === null) return [];
  const startF = fileOf(knight.square);
  const startR = rankOf(knight.square);
  const out: { targetSq: Square; targetId: PieceId }[] = [];

  for (const [df, dr] of ALL_8_DIRS) {
    let f = startF + df;
    let r = startR + dr;
    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      const occId = state.board[sq] ?? null;
      if (occId !== null) {
        const occ = state.pieces[occId];
        if (
          occ &&
          occ.owner !== knight.owner &&
          occ.type !== 'K' &&
          !isPieceUnattackable(occ)
        ) {
          out.push({ targetSq: sq, targetId: occ.id });
        }
        break;
      }
      f += df;
      r += dr;
    }
  }
  return out;
}

export function getNecromancerTarget(
  state: GameState,
  king: PieceEntity
): { killerSq: Square; killerId: PieceId; victimId: PieceId } | null {
  if (king.square === null || king.augment?.augmentId !== KING_NECROMANCER_ID) {
    return null;
  }
  const opp = opponentOf(king.owner);
  const rec = state.lastCaptureByColor[opp];
  if (!rec || rec.ply !== state.ply) return null;

  const killer = state.pieces[rec.killerId];
  if (!killer || killer.square === null || isPieceUnattackable(killer)) return null;

  const victim = state.pieces[rec.victimId];
  if (!victim || victim.owner !== king.owner) return null;
  if (victim.square !== null || victim.mountedOnPieceId) return null;

  const dist = Math.max(
    Math.abs(fileOf(king.square) - fileOf(killer.square)),
    Math.abs(rankOf(king.square) - rankOf(killer.square))
  );
  if (dist > 1) return null;

  return { killerSq: killer.square, killerId: killer.id, victimId: victim.id };
}

export function getRookGazeVisibleEnemyIds(
  state: GameState,
  rook: PieceEntity
): PieceId[] {
  if (rook.square === null || rook.augment?.augmentId !== ROOK_GAZE_ID) return [];
  const startF = fileOf(rook.square);
  const startR = rankOf(rook.square);
  const enemies: PieceId[] = [];

  for (const [df, dr] of ORTHOGONAL_DIRS) {
    let f = startF + df;
    let r = startR + dr;
    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      const occupantId = state.board[sq] ?? null;
      if (occupantId !== null) {
        const occ = state.pieces[occupantId];
        if (occ && occ.owner !== rook.owner && !isPieceUnattackable(occ)) {
          enemies.push(occ.id);
        }
        break;
      }
      f += df;
      r += dr;
    }
  }
  return enemies;
}

export function getBounceRayMoves(
  state: GameState,
  piece: PieceEntity
): CandidateMove[] {
  if (piece.square === null) return [];
  const from = piece.square;
  const startF = fileOf(from);
  const startR = rankOf(from);
  const moves: CandidateMove[] = [];

  for (const [df, dr] of DIAGONAL_DIRS) {
    let f = startF + df;
    let r = startR + dr;
    let edgeSq: Square | null = null;
    let edgeF = f;
    let edgeR = r;

    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      if ((state.board[sq] ?? null) !== null) break;

      const atVerticalEdge = (f === 0 || f === 7) && inBounds(f, r + dr);
      const atHorizontalEdge = (r === 0 || r === 7) && inBounds(f + df, r);
      if (atVerticalEdge || atHorizontalEdge) {
        edgeSq = sq;
        edgeF = f;
        edgeR = r;
        break;
      }
      f += df;
      r += dr;
    }

    if (edgeSq === null) continue;
    const df2 = edgeF === 0 || edgeF === 7 ? -df : df;
    const dr2 = edgeR === 0 || edgeR === 7 ? -dr : dr;

    let bf = edgeF + df2;
    let br = edgeR + dr2;
    while (inBounds(bf, br)) {
      const to = makeSquare(bf, br);
      if (isSquareBlocked(state, to)) break;
      const occId = state.board[to] ?? null;
      if (occId === null) {
        moves.push({
          pieceId: piece.id,
          from,
          to,
          kind: 'QUIET',
          bounceSquare: edgeSq,
        });
      } else {
        const occ = state.pieces[occId];
        if (occ && canBoardExpressPawn(state, piece, occ)) {
          moves.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'BOARD',
            boardTargetId: occ.id,
            bounceSquare: edgeSq,
          });
        } else if (occ && canCaptureOccupant(state, piece, occ)) {
          moves.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'CAPTURE',
            capturedPieceId: occ.id,
            bounceSquare: edgeSq,
          });
        }
        break;
      }
      bf += df2;
      br += dr2;
    }
  }
  return moves;
}

export function getBounceAttackSquares(
  state: GameState,
  piece: PieceEntity
): Square[] {
  if (piece.square === null) return [];
  const startF = fileOf(piece.square);
  const startR = rankOf(piece.square);
  const squares: Square[] = [];

  for (const [df, dr] of DIAGONAL_DIRS) {
    let f = startF + df;
    let r = startR + dr;
    let edgeF = -1;
    let edgeR = -1;

    while (inBounds(f, r)) {
      const sq = makeSquare(f, r);
      if (isSquareBlocked(state, sq)) break;
      if ((state.board[sq] ?? null) !== null) break;

      const atVerticalEdge = (f === 0 || f === 7) && inBounds(f, r + dr);
      const atHorizontalEdge = (r === 0 || r === 7) && inBounds(f + df, r);
      if (atVerticalEdge || atHorizontalEdge) {
        edgeF = f;
        edgeR = r;
        break;
      }
      f += df;
      r += dr;
    }

    if (edgeF < 0) continue;
    const df2 = edgeF === 0 || edgeF === 7 ? -df : df;
    const dr2 = edgeR === 0 || edgeR === 7 ? -dr : dr;

    let bf = edgeF + df2;
    let br = edgeR + dr2;
    while (inBounds(bf, br)) {
      const to = makeSquare(bf, br);
      if (isSquareBlocked(state, to)) break;
      squares.push(to);
      if ((state.board[to] ?? null) !== null) break;
      bf += df2;
      br += dr2;
    }
  }
  return squares;
}

export function getKingLoopSquares(from: Square): Square[] {
  const f = fileOf(from);
  const r = rankOf(from);
  if (f !== 0 && f !== 7) return [];
  const wrapF = f === 0 ? 7 : 0;
  const out: Square[] = [];
  for (const dr of [-1, 0, 1]) {
    const nr = r + dr;
    if (inBounds(wrapF, nr)) {
      out.push(makeSquare(wrapF, nr));
    }
  }
  return out;
}

export function findSymmetricPartnerPawn(
  state: GameState,
  pawn: PieceEntity
): PieceEntity | null {
  if (pawn.square === null || pawn.type !== 'P') return null;
  const myFile = fileOf(pawn.square);
  const myRank = rankOf(pawn.square);
  const mirrorFile = 7 - myFile;
  if (mirrorFile === myFile) return null;

  let best: PieceEntity | null = null;
  let bestDist = Infinity;

  for (const candidate of Object.values(state.pieces)) {
    if (
      candidate.id === pawn.id ||
      candidate.owner !== pawn.owner ||
      candidate.type !== 'P' ||
      candidate.square === null ||
      candidate.augment !== null
    ) {
      continue;
    }
    if (fileOf(candidate.square) !== mirrorFile) continue;
    const dist = Math.abs(rankOf(candidate.square) - myRank);
    if (
      dist < bestDist ||
      (dist === bestDist && best && candidate.square < best.square!)
    ) {
      best = candidate;
      bestDist = dist;
    }
  }

  return best;
}

export function getEligibleAugmentTargets(
  state: GameState,
  owner: Color,
  augmentId: string
): PieceId[] {
  const def = getAugment(augmentId);
  if (!def || def.scope !== 'PIECE') return [];

  const targets: PieceId[] = [];
  for (const piece of Object.values(state.pieces)) {
    if (piece.owner !== owner || piece.square === null) continue;
    if (def.pieceType && piece.type !== def.pieceType) continue;
    if (piece.augment !== null) continue;
    if (def.canApply && !def.canApply(state, piece, 1)) continue;
    targets.push(piece.id);
  }
  return targets.sort(
    (a, b) => (state.pieces[a]!.square ?? 0) - (state.pieces[b]!.square ?? 0)
  );
}

export function getEligibleDraftAugmentIds(
  state: GameState,
  owner: Color
): string[] {
  const mode = getGameMode(state.modeId);
  return mode.augmentPool.filter(
    (id) => getEligibleAugmentTargets(state, owner, id).length > 0
  );
}

export function countLivingPawns(state: GameState, color: Color): number {
  let count = 0;
  for (const p of Object.values(state.pieces)) {
    if (p.owner === color && p.type === 'P' && (p.square !== null || p.mountedOnPieceId)) {
      count += 1;
    }
  }
  return count;
}

export function getEligibleGlobalAugmentIds(state: GameState): string[] {
  const mode = getGameMode(state.modeId);
  const wPawns = countLivingPawns(state, 'w');
  const bPawns = countLivingPawns(state, 'b');

  const isEligible = (id: string): boolean => {
    const def = getAugment(id);
    if (!def || def.scope !== 'GLOBAL') return false;
    if (!def.oneShot && state.activeGlobalAugments.includes(id)) return false;
    if (id === GLOBAL_CHESS960_ID && state.usedGlobalAugments.includes(id)) {
      return false;
    }
    if (id === GLOBAL_TRUE_EQUALITY_ID && (wPawns === 0 || bPawns === 0)) {
      return false;
    }
    return true;
  };

  const allValid = mode.globalAugmentPool.filter(isEligible);
  const unused = allValid.filter((id) => !state.usedGlobalAugments.includes(id));
  return unused.length > 0 ? unused : allValid;
}

function shuffleInPlace<T>(items: T[], randInt: (max: number) => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, randInt(i + 1)));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

export function pickWeightedTier(
  source: 'OPENING_FREE' | 'TICKET',
  randInt: (max: number) => number
): AugmentTier {
  const roll = Math.max(0, Math.min(99, randInt(100)));
  if (source === 'OPENING_FREE') {
    if (roll < 55) return 'SILVER';
    if (roll < 90) return 'GOLD';
    return 'PRISM';
  }
  if (roll < 30) return 'SILVER';
  if (roll < 75) return 'GOLD';
  return 'PRISM';
}

export function rollDraftOffers(
  state: GameState,
  owner: Color,
  count = 3,
  randInt: (max: number) => number = (max) => Math.floor(Math.random() * max),
  source: 'OPENING_FREE' | 'TICKET' = 'TICKET',
  forcedTier?: AugmentTier
): AugmentOffer[] {
  const eligible = getEligibleDraftAugmentIds(state, owner);
  if (eligible.length === 0) return [];

  const targetTier = forcedTier ?? pickWeightedTier(source, randInt);
  const primary = shuffleInPlace(
    eligible.filter((id) => (getAugment(id)?.tier ?? 'SILVER') === targetTier),
    randInt
  );
  const fallback = shuffleInPlace(
    eligible.filter((id) => (getAugment(id)?.tier ?? 'SILVER') !== targetTier),
    randInt
  );

  const chosenIds = [...primary, ...fallback].slice(0, count);
  const offers: AugmentOffer[] = [];
  for (const id of chosenIds) {
    const def = getAugment(id);
    if (!def) continue;
    offers.push({
      augmentId: def.id,
      scope: def.scope,
      tier: def.tier,
      targetPieceType: def.pieceType,
    });
  }
  return offers;
}

// =========================================================================
// GLOBAL AUGMENTS (5)
// =========================================================================

const MINI_BISHOP_GLOBAL: AugmentDefinition = {
  id: GLOBAL_MINI_BISHOP_ID,
  version: 2,
  scope: 'GLOBAL',
  name: '미니 비숍',
  description:
    '모든 폰이 전방 대각선 1칸으로만 이동·포획하며, 첫 2칸 전진과 앙파상이 사라집니다.',
};

const GLOBAL_UPRISING: AugmentDefinition = {
  id: GLOBAL_UPRISING_ID,
  version: 1,
  scope: 'GLOBAL',
  name: '하극상',
  description:
    '폰이 적 기물을 잡으면 자신이 잡은 그 기물로 즉시 변신합니다. (수어사이드 폭탄은 변신 후에도 유지)',
};

const GLOBAL_FRIENDLY_FIRE: AugmentDefinition = {
  id: GLOBAL_FRIENDLY_FIRE_ID,
  version: 1,
  scope: 'GLOBAL',
  name: '프렌들리 파이어',
  description:
    '모든 기물이 아군 기물(아군 킹 제외)도 공격할 수 있습니다. 탑승·스위치·리더십 등 고유 아군 능력이 우선 적용됩니다.',
};

const GLOBAL_CHESS960: AugmentDefinition = {
  id: GLOBAL_CHESS960_ID,
  version: 1,
  scope: 'GLOBAL',
  oneShot: true,
  name: '체스960',
  description:
    '보드에 살아남은 모든 기물의 위치를 무작위로 재배치합니다. 킹은 서로 떨어져 적의 공격 범위 밖에 배치됩니다.',
};

const GLOBAL_TRUE_EQUALITY: AugmentDefinition = {
  id: GLOBAL_TRUE_EQUALITY_ID,
  version: 1,
  scope: 'GLOBAL',
  name: '진정한 평등',
  description:
    '킹이 죽어도 게임이 끝나지 않으며, 자신의 폰이 모두 전멸하면 즉시 패배합니다.',
};

// =========================================================================
// SILVER TIER PERSONAL AUGMENTS (6)
// =========================================================================

const PAWN_SPY: AugmentDefinition = {
  id: PAWN_SPY_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'P',
  symmetricPair: true,
  name: '스파이',
  description:
    '적을 처치하면 2턴간 무적 상태로 둔갑합니다. 둔갑 중에는 이동·공격할 수 없는 순수 길막 상태로 유지됩니다.',
};

const PAWN_ASSASSIN: AugmentDefinition = {
  id: PAWN_ASSASSIN_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'P',
  symmetricPair: true,
  name: '어쌔신',
  description:
    '대각선 공격이 불가능해지는 대신 전방 1칸 적을 공격합니다. 공격 후 바로 뒤 칸이 비어 있다면 제자리 또는 1칸 돌파를 선택할 수 있습니다.',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const f = fileOf(from);
    const r = rankOf(from);
    const dir = piece.owner === 'w' ? 1 : -1;
    const promoRank = piece.owner === 'w' ? 7 : 0;

    // Remove diagonal captures, en passant, and diagonal boarding
    const filtered = baseMoves.filter(
      (m) => m.kind !== 'CAPTURE' && m.kind !== 'EN_PASSANT' && m.kind !== 'BOARD'
    );

    const frontR = r + dir;
    if (!inBounds(f, frontR)) return filtered;

    const frontSq = makeSquare(f, frontR);
    if (isSquareBlocked(state, frontSq)) return filtered;

    const occupantId = state.board[frontSq] ?? null;
    if (!occupantId) return filtered;

    const occupant = state.pieces[occupantId];
    if (!occupant) return filtered;

    if (canBoardExpressPawn(state, piece, occupant)) {
      filtered.push({
        pieceId: piece.id,
        from,
        to: frontSq,
        kind: 'BOARD',
        boardTargetId: occupant.id,
      });
      return filtered;
    }

    if (!canCaptureOccupant(state, piece, occupant)) {
      return filtered;
    }

    // Always allow staying on frontSq
    filtered.push({
      pieceId: piece.id,
      from,
      to: frontSq,
      kind: 'CAPTURE',
      capturedPieceId: occupant.id,
      captureSquare: frontSq,
      promotionRequired: frontR === promoRank,
    });

    // Optional 1-square breakthrough behind the captured enemy if open & unblocked
    const behindR = r + dir * 2;
    if (inBounds(f, behindR)) {
      const behindSq = makeSquare(f, behindR);
      if (!isSquareBlocked(state, behindSq) && (state.board[behindSq] ?? null) === null) {
        filtered.push({
          pieceId: piece.id,
          from,
          to: behindSq,
          kind: 'CAPTURE',
          capturedPieceId: occupant.id,
          captureSquare: frontSq,
          promotionRequired: behindR === promoRank,
        });
      }
    }

    return filtered;
  },
  modifyAttackSquares(_state: GameState, piece: PieceEntity): Square[] {
    if (piece.square === null) return [];
    const f = fileOf(piece.square);
    const r = rankOf(piece.square);
    const frontR = r + (piece.owner === 'w' ? 1 : -1);
    return inBounds(f, frontR) ? [makeSquare(f, frontR)] : [];
  },
};

const PAWN_EXPRESS: AugmentDefinition = {
  id: PAWN_EXPRESS_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'P',
  symmetricPair: true,
  name: '폰 익스프레스',
  description:
    '아군 기물(킹 제외)을 태우고 이동할 수 있습니다. 피격 시 폰이 대신 쓰러지고 탑승 기물이 생존하며, 앞이 막히면 빈 칸으로 강제 하차합니다.',
};

const BISHOP_SWITCH: AugmentDefinition = {
  id: BISHOP_SWITCH_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'B',
  symmetricPair: false,
  name: '스위치',
  description:
    '자신의 대각선 경로 내에 있는 아군 기물(킹·폰 익스프레스 포함)과 위치를 맞바꿉니다.',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const startF = fileOf(from);
    const startR = rankOf(from);
    const result = baseMoves.filter((m) => m.kind !== 'BOARD');

    for (const [df, dr] of DIAGONAL_DIRS) {
      let f = startF + df;
      let r = startR + dr;
      while (inBounds(f, r)) {
        const sq = makeSquare(f, r);
        if (isSquareBlocked(state, sq)) break;
        const occupantId = state.board[sq] ?? null;
        if (occupantId !== null) {
          const occ = state.pieces[occupantId];
          if (occ && occ.owner === piece.owner && occ.id !== piece.id) {
            const idx = result.findIndex((m) => m.to === sq);
            if (idx >= 0) result.splice(idx, 1);
            result.push({
              pieceId: piece.id,
              from,
              to: sq,
              kind: 'SWITCH',
              switchTargetId: occ.id,
            });
          }
          break;
        }
        f += df;
        r += dr;
      }
    }
    return result;
  },
};

const BISHOP_EDGERUNNER: AugmentDefinition = {
  id: BISHOP_EDGERUNNER_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'B',
  symmetricPair: false,
  name: '엣지러너',
  description:
    '제자리를 클릭해 1턴 충전하면 다음 이동 시 대각선으로 2회 연속 이동할 수 있습니다. 첫 이동에서 적을 잡으면 즉시 턴이 종료됩니다.',
};

const KING_LOOP: AugmentDefinition = {
  id: KING_LOOP_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'SILVER',
  pieceType: 'K',
  symmetricPair: false,
  name: '루프 더 보드',
  description:
    '보드 좌우 끝(A열 ↔ H열)에서 반대편 끝으로 직선 및 대각선 이동이 가능합니다. (상하 이동 불가)',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const existingTos = new Set(baseMoves.map((m) => m.to));
    const extras: CandidateMove[] = [];

    for (const to of getKingLoopSquares(from)) {
      if (existingTos.has(to) || isSquareBlocked(state, to)) continue;
      const wrapDir: -1 | 1 = fileOf(from) === 0 ? -1 : 1;
      const occId = state.board[to] ?? null;
      if (occId === null) {
        extras.push({ pieceId: piece.id, from, to, kind: 'QUIET', wrapDir });
      } else {
        const occ = state.pieces[occId];
        if (occ && canCaptureOccupant(state, piece, occ)) {
          extras.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'CAPTURE',
            wrapDir,
            capturedPieceId: occ.id,
          });
        }
      }
    }
    return extras.length > 0 ? [...baseMoves, ...extras] : baseMoves;
  },
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    if (piece.square === null) return baseAttacks;
    const set = new Set<Square>(baseAttacks);
    for (const sq of getKingLoopSquares(piece.square)) {
      if (!isSquareBlocked(state, sq)) {
        set.add(sq);
      }
    }
    return Array.from(set);
  },
};

// =========================================================================
// GOLD TIER PERSONAL AUGMENTS (9)
// =========================================================================

const PAWN_SUICIDE: AugmentDefinition = {
  id: PAWN_SUICIDE_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'P',
  symmetricPair: false,
  name: '수어사이드',
  description:
    '1기 한정. 점화 버튼으로 턴을 써 점화하면 2턴 뒤 내 턴 시작 시 3×3 구역의 아군·적군·킹 구분 없이 모든 기물을 폭파합니다.',
  canApply(state: GameState, piece: PieceEntity): boolean {
    return !Object.values(state.pieces).some(
      (p) => p.owner === piece.owner && p.augment?.augmentId === PAWN_SUICIDE_ID
    );
  },
};

const KNIGHT_JUMPER: AugmentDefinition = {
  id: KNIGHT_JUMPER_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'N',
  symmetricPair: false,
  name: '점퍼',
  description: '기존 2+1 도약에 더해 전방 방향 3+1 원거리 도약이 추가됩니다.',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const f = fileOf(from);
    const r = rankOf(from);
    const dir = piece.owner === 'w' ? 1 : -1;
    const deltas: [number, number][] = [
      [-1, 3 * dir],
      [1, 3 * dir],
      [-3, dir],
      [3, dir],
    ];
    const extras: CandidateMove[] = [];

    for (const [df, dr] of deltas) {
      const nf = f + df;
      const nr = r + dr;
      if (!inBounds(nf, nr)) continue;
      const to = makeSquare(nf, nr);
      if (isSquareBlocked(state, to)) continue;
      const occId = state.board[to] ?? null;
      if (occId === null) {
        extras.push({ pieceId: piece.id, from, to, kind: 'QUIET' });
      } else {
        const occ = state.pieces[occId];
        if (occ && canBoardExpressPawn(state, piece, occ)) {
          extras.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'BOARD',
            boardTargetId: occ.id,
          });
        } else if (occ && canCaptureOccupant(state, piece, occ)) {
          extras.push({
            pieceId: piece.id,
            from,
            to,
            kind: 'CAPTURE',
            capturedPieceId: occ.id,
          });
        }
      }
    }
    return extras.length > 0 ? [...baseMoves, ...extras] : baseMoves;
  },
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    if (piece.square === null) return baseAttacks;
    const set = new Set<Square>(baseAttacks);
    const f = fileOf(piece.square);
    const r = rankOf(piece.square);
    const dir = piece.owner === 'w' ? 1 : -1;
    const deltas: [number, number][] = [
      [-1, 3 * dir],
      [1, 3 * dir],
      [-3, dir],
      [3, dir],
    ];
    for (const [df, dr] of deltas) {
      const nf = f + df;
      const nr = r + dr;
      if (inBounds(nf, nr)) {
        const sq = makeSquare(nf, nr);
        if (!isSquareBlocked(state, sq)) set.add(sq);
      }
    }
    return Array.from(set);
  },
};

const BISHOP_BOUNCE: AugmentDefinition = {
  id: BISHOP_BOUNCE_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'B',
  symmetricPair: false,
  name: '탄성',
  description:
    '대각선 이동 중 보드 끝 벽에 닿으면 90도로 1회 도탄되어 대각선 이동을 이어갑니다.',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    const existing = new Set(baseMoves.map((m) => m.to));
    const bounceMoves = getBounceRayMoves(state, piece).filter(
      (m) => !existing.has(m.to)
    );
    return bounceMoves.length > 0 ? [...baseMoves, ...bounceMoves] : baseMoves;
  },
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    const set = new Set<Square>(baseAttacks);
    for (const sq of getBounceAttackSquares(state, piece)) {
      set.add(sq);
    }
    return Array.from(set);
  },
};

const ROOK_GAZE: AugmentDefinition = {
  id: ROOK_GAZE_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'R',
  symmetricPair: false,
  name: 'LOOK',
  description:
    '룩의 직선 시야 내 첫 번째 적 기물이 붉게 강조되며, 시야를 벗어나지 못한 채 상대 턴 종료 2회를 넘기면 즉시 처형합니다.',
};

const ROOK_HORIZON: AugmentDefinition = {
  id: ROOK_HORIZON_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'R',
  symmetricPair: false,
  name: '오버·더·호라이즌',
  description:
    '보드 좌우 끝(A열 ↔ H열)을 가로질러 수평 이동합니다. (빈 가로줄에서 제자리 한 바퀴 복귀 금지)',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const startF = fileOf(from);
    const startR = rankOf(from);
    const seenTos = new Set(baseMoves.map((m) => m.to));
    const extras: CandidateMove[] = [];

    for (const df of [-1, 1] as const) {
      let wrapped = false;
      for (let step = 1; step <= 7; step++) {
        const rawF = startF + df * step;
        if (rawF < 0 || rawF > 7) wrapped = true;
        const f = ((rawF % 8) + 8) % 8;
        const to = makeSquare(f, startR);
        if (to === from) break;
        if (isSquareBlocked(state, to)) break;

        const occId = state.board[to] ?? null;
        if (occId === null) {
          if (wrapped && !seenTos.has(to)) {
            seenTos.add(to);
            extras.push({ pieceId: piece.id, from, to, kind: 'QUIET', wrapDir: df });
          }
        } else {
          if (wrapped && !seenTos.has(to)) {
            const occ = state.pieces[occId];
            if (occ && canBoardExpressPawn(state, piece, occ)) {
              seenTos.add(to);
              extras.push({
                pieceId: piece.id,
                from,
                to,
                kind: 'BOARD',
                wrapDir: df,
                boardTargetId: occ.id,
              });
            } else if (occ && canCaptureOccupant(state, piece, occ)) {
              seenTos.add(to);
              extras.push({
                pieceId: piece.id,
                from,
                to,
                kind: 'CAPTURE',
                wrapDir: df,
                capturedPieceId: occ.id,
              });
            }
          }
          break;
        }
      }
    }
    return extras.length > 0 ? [...baseMoves, ...extras] : baseMoves;
  },
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    if (piece.square === null) return baseAttacks;
    const from = piece.square;
    const startF = fileOf(from);
    const startR = rankOf(from);
    const set = new Set<Square>(baseAttacks);

    for (const df of [-1, 1]) {
      for (let step = 1; step <= 7; step++) {
        const f = (((startF + df * step) % 8) + 8) % 8;
        const sq = makeSquare(f, startR);
        if (sq === from || isSquareBlocked(state, sq)) break;
        set.add(sq);
        if ((state.board[sq] ?? null) !== null) break;
      }
    }
    return Array.from(set);
  },
};

const QUEEN_PRODUCE: AugmentDefinition = {
  id: QUEEN_PRODUCE_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'Q',
  symmetricPair: false,
  name: '출산',
  description:
    '인접한 아군 킹이 이 퀸 칸으로 이동하면 제자리로 복귀하고, 다음 내 턴 시작 시 퀸 앞 칸이 비면 폰 1기를 생성합니다. (쿨타임 2턴)',
};

const QUEEN_CHARM: AugmentDefinition = {
  id: QUEEN_CHARM_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'Q',
  symmetricPair: false,
  name: '매혹',
  description:
    '이동 대신 턴을 소모해 공격 범위(직선·대각선, 거리 2 이상) 내 적 기물 1개를 자신 쪽으로 1칸 끌어당깁니다.',
};

const KING_NECROMANCER: AugmentDefinition = {
  id: KING_NECROMANCER_ID,
  version: 3,
  scope: 'PIECE',
  tier: 'PRISM',
  pieceType: 'K',
  symmetricPair: false,
  name: '네크로맨서',
  description:
    '직전 턴에 아군 기물을 잡은 적이 킹의 기본 사거리(인접 1칸) 내에 있으면 제자리에서 처형하고, 희생된 아군을 그 자리에 부활시킵니다.',
};

// =========================================================================
// PRISM TIER PERSONAL AUGMENTS (5) / KNIGHT BIGFOOT (GOLD)
// =========================================================================

const KNIGHT_BIGFOOT: AugmentDefinition = {
  id: KNIGHT_BIGFOOT_ID,
  version: 4,
  scope: 'PIECE',
  tier: 'GOLD',
  pieceType: 'N',
  symmetricPair: false,
  name: '빅풋',
  description:
    '이동 시 지나간 진행 방향 바로 앞 1칸의 적 기물도 함께 밟아 처치합니다. (적 처치 발동 시 쿨타임 2턴)',
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    if (piece.square === null || getAugmentCooldown(piece) > 0) return baseAttacks;
    const set = new Set<Square>(baseAttacks);
    for (const to of baseAttacks) {
      if (isSquareBlocked(state, to)) continue;
      const occId = state.board[to] ?? null;
      const occ = occId ? state.pieces[occId] : undefined;
      if (!occ || canCaptureOccupant(state, piece, occ)) {
        for (const pathSq of getBigfootPathSquares(piece.square, to)) {
          set.add(pathSq);
        }
      }
    }
    return Array.from(set);
  },
};

const KNIGHT_COWBOY: AugmentDefinition = {
  id: KNIGHT_COWBOY_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'PRISM',
  pieceType: 'N',
  symmetricPair: false,
  name: '카우보이',
  description:
    '아군 폰도 처치할 수 있습니다. 아군 폰을 처치해 장전하면 그 턴 제자리에서 직선·대각선 적(킹 제외) 1기를 즉시 사격해 처치합니다.',
  modifyCandidateMoves(
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[]
  ): CandidateMove[] {
    if (piece.square === null) return baseMoves;
    const from = piece.square;
    const f = fileOf(from);
    const r = rankOf(from);
    const cowboyDeltas: readonly [number, number][] = [
      [-2, -1],
      [-2, 1],
      [-1, -2],
      [-1, 2],
      [1, -2],
      [1, 2],
      [2, -1],
      [2, 1],
    ];
    const result = [...baseMoves];

    for (const [df, dr] of cowboyDeltas) {
      const nf = f + df;
      const nr = r + dr;
      if (!inBounds(nf, nr)) continue;
      const to = makeSquare(nf, nr);
      if (isSquareBlocked(state, to)) continue;
      const occId = state.board[to] ?? null;
      if (!occId) continue;
      const occ = state.pieces[occId];
      if (
        occ &&
        occ.owner === piece.owner &&
        occ.type === 'P' &&
        !isPieceUnattackable(occ)
      ) {
        const idx = result.findIndex((m) => m.to === to);
        if (idx >= 0) result.splice(idx, 1);
        result.push({
          pieceId: piece.id,
          from,
          to,
          kind: 'CAPTURE',
          capturedPieceId: occ.id,
        });
      }
    }
    return result;
  },
};

const QUEEN_REGENT: AugmentDefinition = {
  id: QUEEN_REGENT_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'PRISM',
  pieceType: 'Q',
  symmetricPair: false,
  name: '퀸즈 네버 크라이',
  description:
    '아군 킹이 잡혀도 패배하지 않고 이 퀸이 즉시 새로운 킹으로 즉위합니다. 즉위 후 일반 킹의 행마법을 따릅니다.',
};

const KING_SHOTGUN: AugmentDefinition = {
  id: KING_SHOTGUN_ID,
  version: 2,
  scope: 'PIECE',
  tier: 'PRISM',
  pieceType: 'K',
  symmetricPair: false,
  name: '샷건 킹',
  description:
    '사거리 3칸 내 적을 원거리 사격으로 처치하고 변이 닿는 양옆 2칸의 기물도 아군 불문 함께 처치합니다. (재장전 2턴)',
  modifyAttackSquares(
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[]
  ): Square[] {
    if (piece.square === null || getAugmentCooldown(piece) > 0) return baseAttacks;
    const from = piece.square;
    const startF = fileOf(from);
    const startR = rankOf(from);
    const set = new Set<Square>(baseAttacks);

    for (const [df, dr] of ALL_8_DIRS) {
      for (let dist = 1; dist <= 3; dist++) {
        const f = startF + df * dist;
        const r = startR + dr * dist;
        if (!inBounds(f, r)) break;
        const sq = makeSquare(f, r);
        if (isSquareBlocked(state, sq)) break;
        set.add(sq);
        if (state.board[sq] !== null) break;
      }
    }

    for (const t of getShotgunTargets(state, piece)) {
      set.add(t.targetSq);
      for (const fl of t.spreadSquares) {
        set.add(fl);
      }
    }
    return Array.from(set);
  },
};

const KING_LEADERSHIP: AugmentDefinition = {
  id: KING_LEADERSHIP_ID,
  version: 1,
  scope: 'PIECE',
  tier: 'PRISM',
  pieceType: 'K',
  symmetricPair: false,
  name: '리더십',
  description:
    '인접한 아군 기물 자리로 이동하며 그 아군을 즉시 강제 이동시킵니다. 강제 이동으로 적을 포획할 수도 있습니다.',
};

// =========================================================================
// REGISTRY EXPORT
// =========================================================================

export const BUILT_IN_AUGMENTS: readonly AugmentDefinition[] = [
  // Globals
  MINI_BISHOP_GLOBAL,
  GLOBAL_UPRISING,
  GLOBAL_FRIENDLY_FIRE,
  GLOBAL_CHESS960,
  GLOBAL_TRUE_EQUALITY,
  // Silver
  PAWN_SPY,
  PAWN_ASSASSIN,
  PAWN_EXPRESS,
  BISHOP_SWITCH,
  BISHOP_EDGERUNNER,
  KING_LOOP,
  // Gold (8)
  PAWN_SUICIDE,
  KNIGHT_JUMPER,
  BISHOP_BOUNCE,
  ROOK_GAZE,
  ROOK_HORIZON,
  QUEEN_PRODUCE,
  QUEEN_CHARM,
  KING_NECROMANCER,
  // Prism
  KNIGHT_BIGFOOT,
  KNIGHT_COWBOY,
  QUEEN_REGENT,
  KING_SHOTGUN,
  KING_LEADERSHIP,
];

export function registerBuiltInAugments(): void {
  for (const def of BUILT_IN_AUGMENTS) {
    registerAugment(def);
  }
}

registerBuiltInAugments();
