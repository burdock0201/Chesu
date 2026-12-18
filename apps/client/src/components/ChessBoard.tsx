import {
  fileOf,
  getAugment,
  getAugmentCooldown,
  getBigfootPathSquares,
  getSpyDisguise,
  GLOBAL_MINI_BISHOP_ID,
  hasGlobalAugment,
  inBounds,
  isEdgerunnerCharged,
  isPieceUnattackable,
  KNIGHT_BIGFOOT_ID,
  makeSquare,
  ORTHOGONAL_DIRS,
  PAWN_SUICIDE_ID,
  QUEEN_PRODUCE_ID,
  rankOf,
  ROOK_GAZE_ID,
  type CandidateMove,
  type Color,
  type DomainEvent,
  type GameState,
  type MoveVariant,
  type PieceEntity,
  type PieceId,
  type PromotionType,
  type Square,
} from '@chesu/engine';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { sfx } from '../audio/sfx.js';
import { BoardFxEngine } from '../motion/particles.js';
import {
  calcMoveDurationSec,
  easeOutPower,
  prefersReducedMotion,
  Spring1D,
  type MoveSpeed,
} from '../motion/spring.js';
import { PieceSvg, type PieceSetId } from './PieceSvg.js';

interface ChessBoardProps {
  state: GameState;
  lastEvents: DomainEvent[];
  flipped: boolean;
  interactive: boolean;
  allowedColor: Color | 'both' | null;
  viewerColor: Color | null;
  legalDestinations: Record<Square, CandidateMove[]>;
  pieceSet: PieceSetId;
  moveSpeed: MoveSpeed;
  disableAnimation: boolean;
  targetingAugmentId?: string | null;
  eligibleTargetIds?: PieceId[];
  pickedTargetIds?: PieceId[];
  onSelectAugmentTarget?: (pieceId: PieceId) => void;
  onHoverPiece?: (pieceId: PieceId | null) => void;
  onMove: (
    pieceId: PieceId,
    to: Square,
    promotion?: PromotionType,
    variant?: MoveVariant
  ) => void;
}

interface MoveTravel {
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  viaCol?: number;
  viaRow?: number;
  viaProgress?: number;
  wrapDir?: -1 | 1;
  wrapFired?: boolean;
  ricochetFired?: boolean;
  liftScale?: number;
  delay: number;
  elapsed: number;
  duration: number;
  isDragDrop: boolean;
  isReturn: boolean;
  isKnight: boolean;
  soundAt: number;
  soundFired: boolean;
  yieldAt: number;
  yieldFired: boolean;
  onSound?: () => void;
  onWrap?: () => void;
  onRicochet?: () => void;
  onYield?: () => void;
  onLand?: () => void;
}

interface PieceAnimEntry {
  homeCol: number;
  homeRow: number;
  col: Spring1D;
  row: Spring1D;
  recoilX: Spring1D;
  recoilY: Spring1D;
  scale: Spring1D;
  squashX: Spring1D;
  squashY: Spring1D;
  opacity: number;
  travel: MoveTravel | null;
}

interface FadingVictim {
  key: string;
  owner: Color;
  type: PieceEntity['type'];
  augmentId?: string;
  disguiseType?: PieceEntity['type'];
  disguiseTurnsLeft?: number;
  isMiniBishop?: boolean;
  riderType?: PieceEntity['type'];
  col: number;
  row: number;
  dirX: number;
  dirY: number;
  waitingForContact: boolean;
  elapsed: number;
  duration: number;
}

interface AnnotationArrow {
  from: Square;
  to: Square;
}

interface DragSession {
  pointerId: number;
  pieceId: PieceId;
  fromSq: Square;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  active: boolean;
  observedNonZeroButtons: boolean;
  wasAlreadySelected: boolean;
}

interface RightDragSession {
  fromSq: Square;
}

interface PendingPromotion {
  pieceId: PieceId;
  fromSq: Square;
  toSq: Square;
  owner: Color;
  fromDrag: boolean;
}

interface PendingActionChoice {
  pieceId: PieceId;
  fromSq: Square;
  toSq: Square;
  options: CandidateMove[];
}

const PROMO_ORDER: readonly PromotionType[] = ['Q', 'N', 'R', 'B'];

function sqToDisplay(sq: Square, flipped: boolean): { col: number; row: number } {
  const f = fileOf(sq);
  const r = rankOf(sq);
  return {
    col: flipped ? 7 - f : f,
    row: flipped ? r : 7 - r,
  };
}

function displayToSq(col: number, row: number, flipped: boolean): Square {
  const f = flipped ? 7 - col : col;
  const r = flipped ? row : 7 - row;
  return r * 8 + f;
}

export const ChessBoard: React.FC<ChessBoardProps> = React.memo(({
  state,
  lastEvents,
  flipped,
  interactive,
  allowedColor,
  viewerColor,
  legalDestinations,
  pieceSet,
  moveSpeed,
  disableAnimation,
  targetingAugmentId = null,
  eligibleTargetIds = [],
  pickedTargetIds = [],
  onSelectAugmentTarget,
  onHoverPiece,
  onMove,
}) => {
  const isMiniBishop = hasGlobalAugment(state, GLOBAL_MINI_BISHOP_ID);
  const eligibleTargetSet = useMemo(() => new Set(eligibleTargetIds), [eligibleTargetIds]);
  const lastHoveredPieceIdRef = useRef<PieceId | null>(null);
  const [hoverTargetSq, setHoverTargetSq] = useState<Square | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pieceNodeRefs = useRef(new Map<PieceId, HTMLDivElement>());
  const pieceBodyRefs = useRef(new Map<PieceId, HTMLDivElement>());
  const pieceShadowRefs = useRef(new Map<PieceId, HTMLDivElement>());
  const pieceAnimsRef = useRef(new Map<PieceId, PieceAnimEntry>());
  const victimNodeRefs = useRef(new Map<string, HTMLDivElement>());
  const fxEngineRef = useRef(new BoardFxEngine());
  const shakeRef = useRef<{ mag: number; time: number }>({ mag: 0, time: 0 });

  const prevVersionRef = useRef<number>(state.version);
  const prevFlippedRef = useRef<boolean>(flipped);
  const lastCommitWasDragRef = useRef<boolean>(false);
  const moveSpeedRef = useRef<MoveSpeed>(moveSpeed);
  moveSpeedRef.current = moveSpeed;

  const [selectedSq, setSelectedSq] = useState<Square | null>(null);
  const [hoverSq, setHoverSq] = useState<Square | null>(null);
  const [hoveredSquare, setHoveredSquare] = useState<Square | null>(null);
  const [pendingActionChoice, setPendingActionChoice] = useState<PendingActionChoice | null>(null);
  const [hoveredChoiceIdx, setHoveredChoiceIdx] = useState<number | null>(null);
  const [cursorMode, setCursorMode] = useState<'default' | 'grab' | 'grabbing' | 'pointer'>('default');
  const [draggingId, setDraggingId] = useState<PieceId | null>(null);
  const [dragOriginSq, setDragOriginSq] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(null);
  const [circles, setCircles] = useState<Set<Square>>(new Set());
  const [arrows, setArrows] = useState<AnnotationArrow[]>([]);
  const [fadingVictims, setFadingVictims] = useState<FadingVictim[]>([]);
  const fadingVictimsRef = useRef<FadingVictim[]>([]);
  fadingVictimsRef.current = fadingVictims;

  const dragRef = useRef<DragSession | null>(null);
  const rightDragRef = useRef<RightDragSession | null>(null);
  const flippedRef = useRef(flipped);
  flippedRef.current = flipped;

  useEffect(() => {
    setPendingActionChoice(null);
    setHoveredChoiceIdx(null);
  }, [selectedSq, state.version]);

  const flushPendingTravels = useCallback(() => {
    for (const anim of pieceAnimsRef.current.values()) {
      if (anim.travel) {
        anim.col.snap(anim.homeCol);
        anim.row.snap(anim.homeRow);
        anim.travel = null;
      }
    }
    fadingVictimsRef.current = [];
    setFadingVictims([]);
  }, []);

  const restorePieceHome = useCallback((pieceId: PieceId, animateReturn: boolean) => {
    const anim = pieceAnimsRef.current.get(pieceId);
    if (!anim) return;
    if (animateReturn && moveSpeedRef.current !== 'off' && !prefersReducedMotion()) {
      anim.travel = {
        fromCol: anim.col.x,
        fromRow: anim.row.x,
        toCol: anim.homeCol,
        toRow: anim.homeRow,
        delay: 0,
        elapsed: 0,
        duration: 0.14,
        isDragDrop: false,
        isReturn: true,
        isKnight: false,
        soundAt: 2,
        soundFired: true,
        yieldAt: 2,
        yieldFired: true,
      };
    } else {
      anim.travel = null;
      anim.col.snap(anim.homeCol);
      anim.row.snap(anim.homeRow);
    }
    anim.scale.target = 1;
  }, []);

  const cancelDrag = useCallback(() => {
    const active = dragRef.current;
    dragRef.current = null;
    rightDragRef.current = null;
    setDraggingId(null);
    setDragOriginSq(null);
    setHoverSq(null);
    setCursorMode('default');
    if (active) {
      restorePieceHome(active.pieceId, true);
      setSelectedSq(null);
    }
  }, [restorePieceHome]);

  useEffect(() => {
    if (state.phase !== 'MAIN_TURN') {
      cancelDrag();
      setPendingPromo(null);
      setPendingActionChoice(null);
      setHoveredChoiceIdx(null);
      setSelectedSq(null);
    }
  }, [state.phase, cancelDrag]);

  useEffect(() => {
    if (!targetingAugmentId) {
      setHoverTargetSq(null);
    }
  }, [targetingAugmentId]);

  useEffect(() => {
    if (state.version === 0) {
      dragRef.current = null;
      rightDragRef.current = null;
      lastCommitWasDragRef.current = false;
      setDraggingId(null);
      setDragOriginSq(null);
      setSelectedSq(null);
      setHoverSq(null);
      setHoveredSquare(null);
      setPendingActionChoice(null);
      setHoveredChoiceIdx(null);
      setPendingPromo(null);
      setCircles(new Set());
      setArrows([]);
      fadingVictimsRef.current = [];
      setFadingVictims([]);
      fxEngineRef.current.clear();
    }
  }, [state.version]);

  // Choreograph springs & tactile animations BEFORE paint
  useLayoutEffect(() => {
    const speed = moveSpeedRef.current;
    const noAnim = prefersReducedMotion() || disableAnimation || speed === 'off';
    const anims = pieceAnimsRef.current;
    const boardFlipped = flipped;
    const flipChanged = prevFlippedRef.current !== flipped;
    prevFlippedRef.current = flipped;

    const prevVersion = prevVersionRef.current;
    const versionChanged = prevVersion !== state.version;
    const isSequentialStep = versionChanged && state.version === prevVersion + 1;
    prevVersionRef.current = state.version;

    const wasDragDrop = lastCommitWasDragRef.current;
    lastCommitWasDragRef.current = false;

    if (versionChanged) {
      flushPendingTravels();
    }

    const liveIds = new Set<PieceId>();
    for (const piece of Object.values(state.pieces)) {
      if (piece.square === null) continue;
      liveIds.add(piece.id);
      const { col, row } = sqToDisplay(piece.square, boardFlipped);
      let entry = anims.get(piece.id);
      if (!entry) {
        entry = {
          homeCol: col,
          homeRow: row,
          col: new Spring1D(col, { stiffness: 720, damping: 48 }),
          row: new Spring1D(row, { stiffness: 720, damping: 48 }),
          recoilX: new Spring1D(0, { stiffness: 680, damping: 32 }),
          recoilY: new Spring1D(0, { stiffness: 680, damping: 32 }),
          scale: new Spring1D(1, { stiffness: 520, damping: 38 }),
          squashX: new Spring1D(1, { stiffness: 900, damping: 60 }),
          squashY: new Spring1D(1, { stiffness: 900, damping: 60 }),
          opacity: 1,
          travel: null,
        };
        anims.set(piece.id, entry);
      } else {
        entry.homeCol = col;
        entry.homeRow = row;
        entry.opacity = 1;
        if (noAnim || flipChanged || !isSequentialStep) {
          entry.col.snap(col);
          entry.row.snap(row);
          entry.recoilX.snap(0);
          entry.recoilY.snap(0);
          entry.scale.snap(1);
          entry.squashX.snap(1);
          entry.squashY.snap(1);
          entry.travel = null;
        } else {
          entry.col.target = col;
          entry.row.target = row;
        }
      }
    }

    for (const id of anims.keys()) {
      if (!liveIds.has(id)) {
        anims.delete(id);
      }
    }

    if (!versionChanged) return;

    // Auto-select chain piece when an activeChain takes control
    if (state.activeChain && state.activeChain.owner === state.turn) {
      const chainSq =
        state.activeChain.kind === 'LEADERSHIP_PUSH'
          ? state.activeChain.originSquare
          : state.pieces[state.activeChain.pieceId]?.square ?? null;
      setSelectedSq(chainSq);
    } else {
      setSelectedSq(null);
    }
    setHoverSq(null);
    setHoveredSquare(null);
    setPendingPromo(null);

    if (!isSequentialStep) {
      fxEngineRef.current.clear();
      fadingVictimsRef.current = [];
      setFadingVictims([]);
      return;
    }

    const moveEv = lastEvents.find((e) => e.type === 'PIECE_MOVED');
    const castleEv = lastEvents.find((e) => e.type === 'CASTLED');
    const switchEv = lastEvents.find((e) => e.type === 'PIECES_SWITCHED');
    const produceEv = lastEvents.find((e) => e.type === 'QUEEN_PRODUCE_QUEUED');
    const chargeEv = lastEvents.find((e) => e.type === 'EDGERUNNER_CHARGED');
    const igniteEv = lastEvents.find((e) => e.type === 'SUICIDE_IGNITED');
    const charmEv = lastEvents.find((e) => e.type === 'QUEEN_CHARMED');
    const necromanceEv = lastEvents.find((e) => e.type === 'NECROMANCE_TRIGGERED');
    const cowboyShotEv = lastEvents.find((e) => e.type === 'COWBOY_SHOT_FIRED');
    const shotgunEv = lastEvents.find((e) => e.type === 'SHOTGUN_FIRED');
    const leadershipEv = lastEvents.find((e) => e.type === 'LEADERSHIP_STARTED');
    const boardShuffledEv = lastEvents.find((e) => e.type === 'BOARD_SHUFFLED');

    const bigfootEv = lastEvents.find((e) => e.type === 'BIGFOOT_TRAMPLED');
    const gazeExecEvs = lastEvents.filter((e) => e.type === 'ROOK_GAZE_EXECUTED');
    const suicideExplodeEvs = lastEvents.filter((e) => e.type === 'SUICIDE_EXPLODED');
    const pawnSpawnEvs = lastEvents.filter((e) => e.type === 'PAWN_SPAWNED');
    const dismountEvs = lastEvents.filter((e) => e.type === 'PIECE_DISMOUNTED');
    const uprisingEv = lastEvents.find((e) => e.type === 'PIECE_TRANSFORMED');
    const crownedEv = lastEvents.find((e) => e.type === 'QUEEN_CROWNED_KING');
    const cowboyReloadEv = lastEvents.find((e) => e.type === 'COWBOY_RELOADED');

    const excludeFromLanding = new Set<PieceId>([
      ...(bigfootEv?.trampledPieceIds ?? []),
      ...gazeExecEvs.map((e) => e.targetId),
      ...suicideExplodeEvs.flatMap((e) => e.killedPieceIds),
      ...(shotgunEv?.killedPieceIds ?? []),
      ...(cowboyShotEv ? [cowboyShotEv.targetId] : []),
      ...(necromanceEv ? [necromanceEv.killerId] : []),
    ]);

    const captureEv = lastEvents.find(
      (e): e is Extract<DomainEvent, { type: 'PIECE_CAPTURED' }> =>
        e.type === 'PIECE_CAPTURED' && !excludeFromLanding.has(e.pieceId)
    );
    const advisoryCheckEv = lastEvents.find((e) => e.type === 'ADVISORY_CHECK');
    const augAppliedEv = lastEvents.find((e) => e.type === 'AUGMENT_APPLIED');
    const globalResolvedEv = lastEvents.find(
      (e): e is Extract<DomainEvent, { type: 'GLOBAL_AUGMENT_RESOLVED' }> =>
        e.type === 'GLOBAL_AUGMENT_RESOLVED' && e.accepted
    );
    const boardedEv = lastEvents.find((e) => e.type === 'PIECE_BOARDED');
    const expressEv = lastEvents.find((e) => e.type === 'PAWN_EXPRESS_TRIGGERED');
    const spyDisguisedEv = lastEvents.find((e) => e.type === 'SPY_DISGUISED');
    const spyRevealedEv = lastEvents.find((e) => e.type === 'SPY_REVEALED');

    const isSelfSound = (actor: Color) =>
      viewerColor === null ? true : actor === viewerColor;

    const getSqSize = () => {
      const rect = gridRef.current?.getBoundingClientRect();
      return rect && rect.width > 0 ? rect.width / 8 : 64;
    };

    const playCheckIfNeeded = (capturedIsKing: boolean) => {
      if (advisoryCheckEv && !capturedIsKing) {
        setTimeout(() => sfx.playAdvisoryCheck(), 55);
      }
    };

    if (noAnim || flipChanged) {
      if (boardShuffledEv) sfx.playShuffle();
      else if (globalResolvedEv || augAppliedEv) sfx.playAugmentApply();
      else if (boardedEv) sfx.playBoardMount();
      else if (chargeEv) sfx.playCharge();
      else if (igniteEv) sfx.playIgnite();
      else if (charmEv) sfx.playCharm();
      else if (necromanceEv) sfx.playNecromance();
      else if (cowboyShotEv) sfx.playCowboyShot();
      else if (shotgunEv) sfx.playShotgun();
      else if (leadershipEv || switchEv) sfx.playSwitch();
      else if (produceEv) sfx.playProduceQueue();
      else if (expressEv) sfx.playExpressKnockback();
      else if (castleEv) sfx.playCastle();
      else if (captureEv) sfx.playCapture(captureEv.pieceType === 'K');
      else if (moveEv) {
        if (moveEv.wrapDir) sfx.playHorizonWrap();
        else if (moveEv.bounceSquare !== undefined) sfx.playBounce();
        else sfx.playMove(moveEv.pieceType, isSelfSound(moveEv.owner));
      }
      if (cowboyReloadEv) sfx.playReload();
      if (uprisingEv) sfx.playTransform();
      if (dismountEvs.length > 0) sfx.playDismount();
      if (bigfootEv) sfx.playBigfootStomp();
      if (gazeExecEvs.length > 0) sfx.playGazeExecute();
      if (suicideExplodeEvs.length > 0) sfx.playExplosion();
      if (crownedEv) sfx.playCrownKing();
      if (pawnSpawnEvs.length > 0) sfx.playPawnSpawn();
      return;
    }

    const addedVictims: FadingVictim[] = [];
    const sqSize = getSqSize();

    // Phase 1: Primary Action Choreography
    if (boardShuffledEv) {
      sfx.playShuffle();
      for (const m of boardShuffledEv.moves) {
        const anim = anims.get(m.pieceId);
        if (!anim) continue;
        const fromPos = sqToDisplay(m.from, boardFlipped);
        const toPos = sqToDisplay(m.to, boardFlipped);
        const radialDist = Math.hypot(toPos.col - 3.5, toPos.row - 3.5);
        anim.col.snap(fromPos.col);
        anim.row.snap(fromPos.row);
        anim.travel = {
          fromCol: fromPos.col,
          fromRow: fromPos.row,
          toCol: toPos.col,
          toRow: toPos.row,
          delay: radialDist * 0.024,
          elapsed: 0,
          duration: 0.34,
          isDragDrop: false,
          isReturn: false,
          isKnight: true,
          liftScale: 0.72,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
          onLand: () => {
            anim.squashX.x = 1.035;
            anim.squashY.x = 0.965;
          },
        };
      }
    } else if (globalResolvedEv) {
      sfx.playAugmentApply();
      if (globalResolvedEv.augmentId === GLOBAL_MINI_BISHOP_ID) {
        for (const p of Object.values(state.pieces)) {
          if (p.type === 'P' && p.square !== null) {
            const anim = anims.get(p.id);
            if (anim) {
              anim.squashX.x = 1.06;
              anim.squashY.x = 0.94;
            }
            if (fileOf(p.square) === 3 || fileOf(p.square) === 4) {
              const pos = sqToDisplay(p.square, boardFlipped);
              fxEngineRef.current.spawnAccentRing(
                (pos.col + 0.5) * sqSize,
                (pos.row + 0.5) * sqSize,
                '#559E77'
              );
            }
          }
        }
        fxEngineRef.current.spawnBoardWave(4 * sqSize, 4 * sqSize, 8 * sqSize, '#559E77', 'ripple');
      } else if (globalResolvedEv.augmentId === 'global-friendly-fire') {
        fxEngineRef.current.spawnBoardWave(4 * sqSize, 4 * sqSize, 8 * sqSize, '#E0912B', 'frame');
      } else if (globalResolvedEv.augmentId === 'global-true-equality') {
        for (const p of Object.values(state.pieces)) {
          if (p.type === 'P' && p.square !== null && (fileOf(p.square) === 0 || fileOf(p.square) === 7 || fileOf(p.square) === 3)) {
            const pos = sqToDisplay(p.square, boardFlipped);
            fxEngineRef.current.spawnAccentRing(
              (pos.col + 0.5) * sqSize,
              (pos.row + 0.5) * sqSize,
              '#DBA94C'
            );
          }
        }
        fxEngineRef.current.spawnBoardWave(4 * sqSize, 4 * sqSize, 8 * sqSize, '#DBA94C', 'ripple');
      } else if (globalResolvedEv.augmentId === 'global-uprising') {
        fxEngineRef.current.spawnBoardWave(4 * sqSize, 4 * sqSize, 8 * sqSize, '#DBA94C', 'diamond');
      }
    } else if (augAppliedEv) {
      sfx.playAugmentApply();
      for (const pid of augAppliedEv.targetPieceIds) {
        const p = state.pieces[pid];
        if (p && p.square !== null) {
          const pos = sqToDisplay(p.square, boardFlipped);
          fxEngineRef.current.spawnAccentRing(
            (pos.col + 0.5) * sqSize,
            (pos.row + 0.5) * sqSize
          );
          const anim = anims.get(pid);
          if (anim) {
            anim.squashX.x = 1.06;
            anim.squashY.x = 0.94;
          }
        }
      }
    } else if (chargeEv) {
      sfx.playCharge();
      const pos = sqToDisplay(chargeEv.square, boardFlipped);
      fxEngineRef.current.spawnChargeSurge(
        (pos.col + 0.5) * sqSize,
        (pos.row + 0.5) * sqSize,
        sqSize,
        '#49D88D'
      );
      const anim = anims.get(chargeEv.pieceId);
      if (anim) {
        anim.squashX.x = 1.09;
        anim.squashY.x = 0.91;
      }
    } else if (igniteEv) {
      sfx.playIgnite();
      const pos = sqToDisplay(igniteEv.square, boardFlipped);
      fxEngineRef.current.spawnFuseIgnite(
        (pos.col + 0.5) * sqSize,
        (pos.row + 0.5) * sqSize,
        sqSize
      );
      const anim = anims.get(igniteEv.pieceId);
      if (anim) {
        anim.squashX.x = 1.08;
        anim.squashY.x = 0.92;
      }
    } else if (boardedEv) {
      sfx.playBoardMount();
      const fromPos = sqToDisplay(boardedEv.from, boardFlipped);
      const carPos = sqToDisplay(boardedEv.carrierSquare, boardFlipped);
      const dirX = carPos.col - fromPos.col;
      const dirY = carPos.row - fromPos.row;
      const dist = Math.hypot(dirX, dirY) || 1;
      const boardedRider = state.pieces[boardedEv.riderId];

      addedVictims.push({
        key: `board-${boardedEv.riderId}-${state.version}`,
        owner: boardedEv.owner,
        type: boardedEv.riderType,
        augmentId: boardedRider?.augment?.augmentId,
        isMiniBishop,
        col: fromPos.col,
        row: fromPos.row,
        dirX: dirX / dist,
        dirY: dirY / dist,
        waitingForContact: false,
        elapsed: 0,
        duration: 0.16,
      });

      const carrierAnim = anims.get(boardedEv.carrierId);
      if (carrierAnim) {
        carrierAnim.squashX.x = 1.07;
        carrierAnim.squashY.x = 0.93;
      }
      fxEngineRef.current.spawnTether(
        (fromPos.col + 0.5) * sqSize,
        (fromPos.row + 0.5) * sqSize,
        (carPos.col + 0.5) * sqSize,
        (carPos.row + 0.5) * sqSize,
        '#66B089'
      );
      fxEngineRef.current.spawnAccentRing(
        (carPos.col + 0.5) * sqSize,
        (carPos.row + 0.5) * sqSize,
        '#66B089'
      );
    } else if (charmEv) {
      sfx.playCharm();
      const qPiece = state.pieces[charmEv.queenId];
      const fromPos = sqToDisplay(charmEv.from, boardFlipped);
      const toPos = sqToDisplay(charmEv.to, boardFlipped);
      const tAnim = anims.get(charmEv.targetId);
      const qAnim = anims.get(charmEv.queenId);
      if (qAnim) {
        qAnim.squashX.x = 1.06;
        qAnim.squashY.x = 0.94;
      }
      if (qPiece?.square != null) {
        const qPos = sqToDisplay(qPiece.square, boardFlipped);
        if (qAnim) {
          qAnim.col.snap(qPos.col);
          qAnim.row.snap(qPos.row);
        }
        fxEngineRef.current.spawnCharmPull(
          (qPos.col + 0.5) * sqSize,
          (qPos.row + 0.5) * sqSize,
          (fromPos.col + 0.5) * sqSize,
          (fromPos.row + 0.5) * sqSize,
          (toPos.col + 0.5) * sqSize,
          (toPos.row + 0.5) * sqSize,
          sqSize
        );
      } else {
        fxEngineRef.current.spawnAccentRing(
          (toPos.col + 0.5) * sqSize,
          (toPos.row + 0.5) * sqSize,
          '#D64B7A'
        );
      }
      if (tAnim) {
        tAnim.col.snap(fromPos.col);
        tAnim.row.snap(fromPos.row);
        tAnim.travel = {
          fromCol: fromPos.col,
          fromRow: fromPos.row,
          toCol: toPos.col,
          toRow: toPos.row,
          delay: 0,
          elapsed: 0,
          duration: 0.2,
          isDragDrop: false,
          isReturn: false,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
        };
      }
    } else if (necromanceEv) {
      sfx.playNecromance();
      const kPiece = state.pieces[necromanceEv.kingId];
      const pos = sqToDisplay(necromanceEv.square, boardFlipped);
      if (kPiece?.square != null) {
        const kPos = sqToDisplay(kPiece.square, boardFlipped);
        const kAnim = anims.get(necromanceEv.kingId);
        if (kAnim) {
          kAnim.col.snap(kPos.col);
          kAnim.row.snap(kPos.row);
        }
        fxEngineRef.current.spawnNecromance(
          (kPos.col + 0.5) * sqSize,
          (kPos.row + 0.5) * sqSize,
          (pos.col + 0.5) * sqSize,
          (pos.row + 0.5) * sqSize,
          sqSize
        );
      } else {
        fxEngineRef.current.spawnKingCaptureRing(
          (pos.col + 0.5) * sqSize,
          (pos.row + 0.5) * sqSize
        );
      }
      addedVictims.push({
        key: `necro-${necromanceEv.killerId}-${state.version}`,
        owner: necromanceEv.owner === 'w' ? 'b' : 'w',
        type: necromanceEv.killerType,
        isMiniBishop,
        col: pos.col,
        row: pos.row,
        dirX: 0,
        dirY: 0,
        waitingForContact: false,
        elapsed: 0,
        duration: 0.16,
      });
      const revAnim = anims.get(necromanceEv.revivedPieceId);
      if (revAnim) {
        revAnim.scale.snap(0.4);
        revAnim.scale.target = 1;
        revAnim.squashX.x = 1.09;
        revAnim.squashY.x = 0.91;
      }
    } else if (cowboyShotEv) {
      sfx.playCowboyShot();
      const fromPos = sqToDisplay(cowboyShotEv.from, boardFlipped);
      const toPos = sqToDisplay(cowboyShotEv.to, boardFlipped);
      const fromX = (fromPos.col + 0.5) * sqSize;
      const fromY = (fromPos.row + 0.5) * sqSize;
      const toX = (toPos.col + 0.5) * sqSize;
      const toY = (toPos.row + 0.5) * sqSize;
      fxEngineRef.current.spawnCowboyShot(fromX, fromY, toX, toY, sqSize);
      const nAnim = anims.get(cowboyShotEv.knightId);
      if (nAnim) {
        nAnim.col.snap(fromPos.col);
        nAnim.row.snap(fromPos.row);
        const dx = toPos.col - fromPos.col;
        const dy = toPos.row - fromPos.row;
        const d = Math.hypot(dx, dy) || 1;
        nAnim.recoilX.x = -(dx / d) * 0.22;
        nAnim.recoilY.x = -(dy / d) * 0.22;
        nAnim.squashX.x = 1.07;
        nAnim.squashY.x = 0.93;
      }
      shakeRef.current = { mag: 2.2, time: 0 };
      addedVictims.push({
        key: `cowboy-${cowboyShotEv.targetId}-${state.version}`,
        owner: cowboyShotEv.owner === 'w' ? 'b' : 'w',
        type: cowboyShotEv.targetType,
        isMiniBishop,
        col: toPos.col,
        row: toPos.row,
        dirX: (toPos.col - fromPos.col) / (Math.hypot(toPos.col - fromPos.col, toPos.row - fromPos.row) || 1),
        dirY: (toPos.row - fromPos.row) / (Math.hypot(toPos.col - fromPos.col, toPos.row - fromPos.row) || 1),
        waitingForContact: false,
        elapsed: 0,
        duration: 0.16,
      });
    } else if (shotgunEv) {
      sfx.playShotgun();
      const fromPos = sqToDisplay(shotgunEv.from, boardFlipped);
      const tgtPos = sqToDisplay(shotgunEv.targetSquare, boardFlipped);
      const fromX = (fromPos.col + 0.5) * sqSize;
      const fromY = (fromPos.row + 0.5) * sqSize;
      const targets = shotgunEv.blastSquares.map((bSq) => {
        const p = sqToDisplay(bSq, boardFlipped);
        return { x: (p.col + 0.5) * sqSize, y: (p.row + 0.5) * sqSize };
      });
      fxEngineRef.current.spawnShotgunBlast(fromX, fromY, targets, sqSize);
      shakeRef.current = { mag: 3.8, time: 0 };
      const kAnim = anims.get(shotgunEv.kingId);
      if (kAnim) {
        kAnim.col.snap(fromPos.col);
        kAnim.row.snap(fromPos.row);
        kAnim.scale.snap(1);
        const dx = tgtPos.col - fromPos.col;
        const dy = tgtPos.row - fromPos.row;
        const d = Math.hypot(dx, dy) || 1;
        kAnim.recoilX.x = -(dx / d) * 0.26;
        kAnim.recoilY.x = -(dy / d) * 0.26;
        kAnim.squashX.x = 1.09;
        kAnim.squashY.x = 0.91;
      }
      for (const kid of shotgunEv.killedPieceIds) {
        const kp = state.pieces[kid];
        const kCap = lastEvents.find(
          (e): e is Extract<DomainEvent, { type: 'PIECE_CAPTURED' }> =>
            e.type === 'PIECE_CAPTURED' && e.pieceId === kid
        );
        if (kCap) {
          const capPos = sqToDisplay(kCap.square, boardFlipped);
          addedVictims.push({
            key: `shotgun-${kid}-${state.version}`,
            owner: kCap.owner,
            type: kCap.pieceType,
            augmentId: kp?.augment?.augmentId,
            isMiniBishop,
            col: capPos.col,
            row: capPos.row,
            dirX: 0,
            dirY: 0,
            waitingForContact: false,
            elapsed: 0,
            duration: 0.16,
          });
        }
      }
      for (const riderId of shotgunEv.survivedRiderIds) {
        const rAnim = anims.get(riderId);
        if (rAnim) {
          rAnim.squashX.x = 1.06;
          rAnim.squashY.x = 0.94;
        }
      }
      playCheckIfNeeded(
        shotgunEv.killedPieceIds.some((id) => state.pieces[id]?.type === 'K')
      );
    } else if (leadershipEv) {
      sfx.playSwitch();
      const kAnim = anims.get(leadershipEv.kingId);
      const fromPos = sqToDisplay(leadershipEv.kingFrom, boardFlipped);
      const toPos = sqToDisplay(leadershipEv.allySquare, boardFlipped);
      fxEngineRef.current.spawnCommandPulse(
        (fromPos.col + 0.5) * sqSize,
        (fromPos.row + 0.5) * sqSize,
        (toPos.col + 0.5) * sqSize,
        (toPos.row + 0.5) * sqSize,
        sqSize
      );
      if (kAnim) {
        kAnim.col.snap(fromPos.col);
        kAnim.row.snap(fromPos.row);
        kAnim.travel = {
          fromCol: fromPos.col,
          fromRow: fromPos.row,
          toCol: toPos.col,
          toRow: toPos.row,
          delay: 0,
          elapsed: 0,
          duration: 0.16,
          isDragDrop: false,
          isReturn: false,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
        };
      }
    } else if (switchEv) {
      const bAnim = anims.get(switchEv.bishopId);
      const aAnim = anims.get(switchEv.allyId);
      const fromPos = sqToDisplay(switchEv.from, boardFlipped);
      const toPos = sqToDisplay(switchEv.to, boardFlipped);
      const dist = Math.hypot(toPos.col - fromPos.col, toPos.row - fromPos.row) || 1;
      const dur = calcMoveDurationSec(dist, false, speed);

      fxEngineRef.current.spawnTether(
        (fromPos.col + 0.5) * sqSize,
        (fromPos.row + 0.5) * sqSize,
        (toPos.col + 0.5) * sqSize,
        (toPos.row + 0.5) * sqSize,
        '#66B089'
      );
      fxEngineRef.current.spawnAccentRing(
        (fromPos.col + 0.5) * sqSize,
        (fromPos.row + 0.5) * sqSize
      );
      fxEngineRef.current.spawnAccentRing(
        (toPos.col + 0.5) * sqSize,
        (toPos.row + 0.5) * sqSize
      );

      if (wasDragDrop) sfx.playSwitch();

      if (bAnim) {
        const startC = wasDragDrop ? bAnim.col.x : fromPos.col;
        const startR = wasDragDrop ? bAnim.row.x : fromPos.row;
        if (!wasDragDrop) {
          bAnim.col.snap(fromPos.col);
          bAnim.row.snap(fromPos.row);
        }
        bAnim.travel = {
          fromCol: startC,
          fromRow: startR,
          toCol: toPos.col,
          toRow: toPos.row,
          delay: 0,
          elapsed: 0,
          duration: wasDragDrop ? 0.042 : dur,
          isDragDrop: wasDragDrop,
          isReturn: false,
          isKnight: false,
          soundAt: wasDragDrop ? 0 : 0.86,
          soundFired: wasDragDrop,
          yieldAt: 2,
          yieldFired: true,
          onSound: () => sfx.playSwitch(),
          onLand: () => {
            bAnim.squashX.x = 1.028;
            bAnim.squashY.x = 0.972;
            playCheckIfNeeded(false);
          },
        };
      }

      if (aAnim) {
        aAnim.col.snap(toPos.col);
        aAnim.row.snap(toPos.row);
        aAnim.travel = {
          fromCol: toPos.col,
          fromRow: toPos.row,
          toCol: fromPos.col,
          toRow: fromPos.row,
          delay: 0.02,
          elapsed: 0,
          duration: dur,
          isDragDrop: false,
          isReturn: false,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
          onLand: () => {
            aAnim.squashX.x = 1.028;
            aAnim.squashY.x = 0.972;
          },
        };
      }
    } else if (produceEv) {
      sfx.playProduceQueue();
      const kPos = sqToDisplay(produceEv.kingSquare, boardFlipped);
      const qPos = sqToDisplay(produceEv.queenSquare, boardFlipped);
      fxEngineRef.current.spawnAccentRing(
        (qPos.col + 0.5) * sqSize,
        (qPos.row + 0.5) * sqSize
      );

      const kAnim = anims.get(produceEv.kingId);
      if (kAnim) {
        const startC = kPos.col + (qPos.col - kPos.col) * 0.45;
        const startR = kPos.row + (qPos.row - kPos.row) * 0.45;
        kAnim.col.snap(startC);
        kAnim.row.snap(startR);
        kAnim.travel = {
          fromCol: startC,
          fromRow: startR,
          toCol: kPos.col,
          toRow: kPos.row,
          delay: 0,
          elapsed: 0,
          duration: 0.16,
          isDragDrop: false,
          isReturn: true,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
          onLand: () => {
            kAnim.squashX.x = 1.04;
            kAnim.squashY.x = 0.96;
            playCheckIfNeeded(false);
          },
        };
      }

      const qAnim = anims.get(produceEv.queenId);
      if (qAnim) {
        const qStartC = qPos.col + (kPos.col - qPos.col) * 0.2;
        const qStartR = qPos.row + (kPos.row - qPos.row) * 0.2;
        qAnim.col.snap(qStartC);
        qAnim.row.snap(qStartR);
        qAnim.travel = {
          fromCol: qStartC,
          fromRow: qStartR,
          toCol: qPos.col,
          toRow: qPos.row,
          delay: 0,
          elapsed: 0,
          duration: 0.16,
          isDragDrop: false,
          isReturn: true,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
          onLand: () => {
            qAnim.squashX.x = 1.04;
            qAnim.squashY.x = 0.96;
          },
        };
      }
    } else if (castleEv) {
      const kAnim = anims.get(castleEv.kingId);
      const rAnim = anims.get(castleEv.rookId);
      const kFrom = sqToDisplay(castleEv.kingFrom, boardFlipped);
      const kTo = sqToDisplay(castleEv.kingTo, boardFlipped);
      const rFrom = sqToDisplay(castleEv.rookFrom, boardFlipped);
      const rTo = sqToDisplay(castleEv.rookTo, boardFlipped);

      const kDur = wasDragDrop
        ? 0.042
        : calcMoveDurationSec(Math.hypot(kTo.col - kFrom.col, kTo.row - kFrom.row), false, speed);
      const rDur = calcMoveDurationSec(
        Math.hypot(rTo.col - rFrom.col, rTo.row - rFrom.row),
        false,
        speed
      );

      if (wasDragDrop) sfx.playCastle();

      if (kAnim) {
        const startC = wasDragDrop ? kAnim.col.x : kFrom.col;
        const startR = wasDragDrop ? kAnim.row.x : kFrom.row;
        if (!wasDragDrop) {
          kAnim.col.snap(kFrom.col);
          kAnim.row.snap(kFrom.row);
        }
        kAnim.travel = {
          fromCol: startC,
          fromRow: startR,
          toCol: kTo.col,
          toRow: kTo.row,
          delay: 0,
          elapsed: 0,
          duration: kDur,
          isDragDrop: wasDragDrop,
          isReturn: false,
          isKnight: false,
          soundAt: wasDragDrop ? 0 : 0.9,
          soundFired: wasDragDrop,
          yieldAt: 2,
          yieldFired: true,
          onSound: () => sfx.playMove('K', isSelfSound(castleEv.owner)),
          onLand: () => {
            kAnim.squashX.x = 1.022;
            kAnim.squashY.x = 0.978;
            playCheckIfNeeded(false);
          },
        };
      }

      if (rAnim) {
        rAnim.col.snap(rFrom.col);
        rAnim.row.snap(rFrom.row);
        rAnim.travel = {
          fromCol: rFrom.col,
          fromRow: rFrom.row,
          toCol: rTo.col,
          toRow: rTo.row,
          delay: 0.04,
          elapsed: 0,
          duration: rDur,
          isDragDrop: false,
          isReturn: false,
          isKnight: false,
          soundAt: 0.9,
          soundFired: wasDragDrop,
          yieldAt: 2,
          yieldFired: true,
          onSound: () => sfx.playMove('R', isSelfSound(castleEv.owner)),
          onLand: () => {
            rAnim.squashX.x = 1.022;
            rAnim.squashY.x = 0.978;
          },
        };
      }
    } else if (expressEv && moveEv) {
      sfx.playExpressKnockback();
      const survivePos = sqToDisplay(expressEv.surviveSquare, boardFlipped);
      fxEngineRef.current.spawnAccentRing(
        (survivePos.col + 0.5) * sqSize,
        (survivePos.row + 0.5) * sqSize
      );

      const riderAnim = anims.get(expressEv.riderId);
      if (riderAnim) {
        riderAnim.squashX.x = 1.05;
        riderAnim.squashY.x = 0.95;
      }

      const attackerAnim = anims.get(expressEv.knockedBackAttackerId);
      const fromPos = sqToDisplay(expressEv.attackerFrom, boardFlipped);
      if (attackerAnim) {
        const startC = wasDragDrop
          ? attackerAnim.col.x
          : fromPos.col + (survivePos.col - fromPos.col) * 0.62;
        const startR = wasDragDrop
          ? attackerAnim.row.x
          : fromPos.row + (survivePos.row - fromPos.row) * 0.62;
        attackerAnim.col.snap(startC);
        attackerAnim.row.snap(startR);
        attackerAnim.travel = {
          fromCol: startC,
          fromRow: startR,
          toCol: fromPos.col,
          toRow: fromPos.row,
          delay: 0,
          elapsed: 0,
          duration: 0.16,
          isDragDrop: false,
          isReturn: true,
          isKnight: false,
          soundAt: 2,
          soundFired: true,
          yieldAt: 2,
          yieldFired: true,
          onLand: () => {
            attackerAnim.squashX.x = 1.03;
            attackerAnim.squashY.x = 0.97;
            playCheckIfNeeded(false);
          },
        };
      }

      if (captureEv) {
        const capPos = sqToDisplay(captureEv.square, boardFlipped);
        const capPiece = state.pieces[captureEv.pieceId];
        addedVictims.push({
          key: `${captureEv.pieceId}-${state.version}`,
          owner: captureEv.owner,
          type: captureEv.pieceType,
          augmentId: capPiece?.augment?.augmentId,
          isMiniBishop,
          col: capPos.col,
          row: capPos.row,
          dirX: 0,
          dirY: 0,
          waitingForContact: false,
          elapsed: 0,
          duration: 0.11,
        });
      }
    } else if (moveEv) {
      const anim = anims.get(moveEv.pieceId);
      const fromPos = sqToDisplay(moveEv.from, boardFlipped);
      const toPos = sqToDisplay(moveEv.to, boardFlipped);
      const dirX = toPos.col - fromPos.col;
      const dirY = toPos.row - fromPos.row;
      const dist = Math.hypot(dirX, dirY) || 1;
      const isKnight = moveEv.pieceType === 'N';
      const isKingCapture = captureEv?.pieceType === 'K';
      const captureKey = captureEv ? `${captureEv.pieceId}-${state.version}` : null;
      const displayWrapDir: -1 | 1 | undefined = moveEv.wrapDir
        ? ((boardFlipped ? -moveEv.wrapDir : moveEv.wrapDir) as -1 | 1)
        : undefined;
      const isJumperLeap =
        isKnight &&
        Math.max(
          Math.abs(fileOf(moveEv.to) - fileOf(moveEv.from)),
          Math.abs(rankOf(moveEv.to) - rankOf(moveEv.from))
        ) >= 3;
      const isAssassinBreakthrough = Boolean(
        captureEv && captureEv.square !== moveEv.to
      );

      let viaCol: number | undefined;
      let viaRow: number | undefined;
      let viaProgress: number | undefined;
      if (moveEv.bounceSquare !== undefined) {
        const viaPos = sqToDisplay(moveEv.bounceSquare, boardFlipped);
        if (wasDragDrop) {
          fxEngineRef.current.spawnBounceRicochet(
            (viaPos.col + 0.5) * sqSize,
            (viaPos.row + 0.5) * sqSize,
            sqSize
          );
        } else {
          const d1 = Math.hypot(viaPos.col - fromPos.col, viaPos.row - fromPos.row);
          const d2 = Math.hypot(toPos.col - viaPos.col, toPos.row - viaPos.row);
          if (d1 + d2 > 0) {
            viaCol = viaPos.col;
            viaRow = viaPos.row;
            viaProgress = d1 / (d1 + d2);
          }
        }
      }

      const fireWrapPortal = () => {
        if (!displayWrapDir) return;
        const exitX = displayWrapDir > 0 ? sqSize * 8 - 2 : 2;
        const enterX = displayWrapDir > 0 ? 2 : sqSize * 8 - 2;
        const yExit = (fromPos.row + 0.5) * sqSize;
        const yEnter = (toPos.row + 0.5) * sqSize;
        fxEngineRef.current.spawnWrapPortal(exitX, yExit, enterX, yEnter, sqSize);
        sfx.playHorizonWrap();
      };

      const fireRicochet = () => {
        if (viaCol === undefined || viaRow === undefined) return;
        fxEngineRef.current.spawnBounceRicochet(
          (viaCol + 0.5) * sqSize,
          (viaRow + 0.5) * sqSize,
          sqSize
        );
        sfx.playBounce();
      };

      const triggerYield = () => {
        if (!captureEv || !captureKey) return;
        fadingVictimsRef.current = fadingVictimsRef.current.map((v) =>
          v.key === captureKey ? { ...v, waitingForContact: false, elapsed: 0 } : v
        );
        setFadingVictims((prev) =>
          prev.map((v) =>
            v.key === captureKey ? { ...v, waitingForContact: false, elapsed: 0 } : v
          )
        );
        if (isKingCapture) {
          const capPos = sqToDisplay(captureEv.square, boardFlipped);
          fxEngineRef.current.spawnKingCaptureRing(
            (capPos.col + 0.5) * sqSize,
            (capPos.row + 0.5) * sqSize
          );
        } else if (isAssassinBreakthrough) {
          const aPos = sqToDisplay(captureEv.square, boardFlipped);
          fxEngineRef.current.spawnSlashPierce(
            (fromPos.col + 0.5) * sqSize,
            (fromPos.row + 0.5) * sqSize,
            (aPos.col + 0.5) * sqSize,
            (aPos.row + 0.5) * sqSize,
            (toPos.col + 0.5) * sqSize,
            (toPos.row + 0.5) * sqSize,
            sqSize
          );
        }
      };

      const triggerAudio = () => {
        if (captureEv) {
          sfx.playCapture(isKingCapture);
        } else if (moveEv.wrapDir) {
          sfx.playMove(moveEv.pieceType, isSelfSound(moveEv.owner));
        } else if (moveEv.bounceSquare !== undefined) {
          sfx.playMove(moveEv.pieceType, isSelfSound(moveEv.owner));
        } else {
          sfx.playMove(moveEv.pieceType, isSelfSound(moveEv.owner));
        }
        playCheckIfNeeded(isKingCapture);
      };

      const triggerLand = () => {
        if (anim) {
          if (captureEv || bigfootEv) {
            anim.squashX.x = 1.05;
            anim.squashY.x = 0.95;
          } else {
            anim.squashX.x = 1.024;
            anim.squashY.x = 0.976;
          }
        }
        if (isJumperLeap) {
          fxEngineRef.current.spawnAccentRing(
            (toPos.col + 0.5) * sqSize,
            (toPos.row + 0.5) * sqSize,
            '#DBA94C'
          );
        }
        if (spyDisguisedEv) {
          sfx.playTransform();
          fxEngineRef.current.spawnDisguiseVeil(
            (toPos.col + 0.5) * sqSize,
            (toPos.row + 0.5) * sqSize,
            sqSize
          );
        }
        if (spyRevealedEv) {
          const sp = state.pieces[spyRevealedEv.pieceId];
          if (sp?.square != null) {
            const sPos = sqToDisplay(sp.square, boardFlipped);
            fxEngineRef.current.spawnAccentRing(
              (sPos.col + 0.5) * sqSize,
              (sPos.row + 0.5) * sqSize
            );
          }
        }
        if (bigfootEv) {
          sfx.playBigfootStomp();
          const targets = bigfootEv.trampledSquares.map((sq) => {
            const p = sqToDisplay(sq, boardFlipped);
            return { x: (p.col + 0.5) * sqSize, y: (p.row + 0.5) * sqSize };
          });
          fxEngineRef.current.spawnBigfootStomp(
            (toPos.col + 0.5) * sqSize,
            (toPos.row + 0.5) * sqSize,
            targets,
            sqSize
          );
          shakeRef.current = { mag: 3.2, time: 0 };
          bigfootEv.trampledSquares.forEach((trSq, idx) => {
            const trPos = sqToDisplay(trSq, boardFlipped);
            const trPid = bigfootEv.trampledPieceIds[idx];
            const trPiece = trPid ? state.pieces[trPid] : undefined;
            if (trPiece) {
              const v: FadingVictim = {
                key: `bigfoot-${trPiece.id}-${state.version}`,
                owner: trPiece.owner,
                type: trPiece.type,
                augmentId: trPiece.augment?.augmentId,
                isMiniBishop,
                col: trPos.col,
                row: trPos.row,
                dirX: trPos.col - toPos.col,
                dirY: trPos.row - toPos.row,
                waitingForContact: false,
                elapsed: 0,
                duration: 0.16,
              };
              fadingVictimsRef.current = [...fadingVictimsRef.current, v];
              setFadingVictims((prev) => [...prev, v]);
            }
          });
          for (const riderId of bigfootEv.survivedRiderIds) {
            const rAnim = anims.get(riderId);
            if (rAnim) {
              rAnim.squashX.x = 1.06;
              rAnim.squashY.x = 0.94;
            }
          }
        }
        if (uprisingEv) {
          sfx.playTransform();
          const uPos = sqToDisplay(uprisingEv.square, boardFlipped);
          fxEngineRef.current.spawnCoronation(
            (uPos.col + 0.5) * sqSize,
            (uPos.row + 0.5) * sqSize,
            sqSize
          );
          const uAnim = anims.get(uprisingEv.pieceId);
          if (uAnim) {
            uAnim.scale.snap(1.22);
            uAnim.scale.target = 1;
          }
        }
        if (cowboyReloadEv) {
          sfx.playReload();
          const rPos = sqToDisplay(cowboyReloadEv.square, boardFlipped);
          fxEngineRef.current.spawnCylinderClick(
            (rPos.col + 0.5) * sqSize,
            (rPos.row + 0.5) * sqSize,
            sqSize
          );
        }
      };

      if (captureEv && captureKey) {
        const capPos = sqToDisplay(captureEv.square, boardFlipped);
        const capPiece = state.pieces[captureEv.pieceId];
        const capDisguise = capPiece ? getSpyDisguise(capPiece) : null;
        addedVictims.push({
          key: captureKey,
          owner: captureEv.owner,
          type: captureEv.pieceType,
          augmentId: capPiece?.augment?.augmentId,
          disguiseType: capDisguise?.disguisedAs,
          disguiseTurnsLeft: capDisguise?.turnsLeft,
          isMiniBishop,
          riderType: capPiece?.riderPieceId ? state.pieces[capPiece.riderPieceId]?.type : undefined,
          col: capPos.col,
          row: capPos.row,
          dirX: dirX / dist,
          dirY: dirY / dist,
          waitingForContact: !wasDragDrop,
          elapsed: 0,
          duration: isKingCapture ? 0.18 : 0.1,
        });
      }

      if (wasDragDrop) {
        triggerAudio();
        if (displayWrapDir) fireWrapPortal();
        if (captureEv && isKingCapture) {
          const capPos = sqToDisplay(captureEv.square, boardFlipped);
          fxEngineRef.current.spawnKingCaptureRing(
            (capPos.col + 0.5) * sqSize,
            (capPos.row + 0.5) * sqSize
          );
        }
        triggerLand();
      }

      if (anim) {
        const startC = wasDragDrop ? anim.col.x : fromPos.col;
        const startR = wasDragDrop ? anim.row.x : fromPos.row;
        if (!wasDragDrop) {
          anim.col.snap(fromPos.col);
          anim.row.snap(fromPos.row);
        }
        const totalDist = displayWrapDir
          ? 2.8
          : viaCol !== undefined && viaRow !== undefined
            ? Math.hypot(viaCol - fromPos.col, viaRow - fromPos.row) +
              Math.hypot(toPos.col - viaCol, toPos.row - viaRow)
            : dist;
        const dur = wasDragDrop
          ? 0.042
          : displayWrapDir
            ? Math.max(0.24, calcMoveDurationSec(totalDist, false, speed))
            : calcMoveDurationSec(totalDist, isKnight, speed);

        anim.travel = {
          fromCol: startC,
          fromRow: startR,
          toCol: toPos.col,
          toRow: toPos.row,
          viaCol,
          viaRow,
          viaProgress,
          wrapDir: wasDragDrop ? undefined : displayWrapDir,
          wrapFired: wasDragDrop,
          ricochetFired: wasDragDrop,
          liftScale: bigfootEv ? 1.48 : isJumperLeap ? 1.35 : 1,
          delay: 0,
          elapsed: 0,
          duration: dur,
          isDragDrop: wasDragDrop,
          isReturn: false,
          isKnight: !wasDragDrop && isKnight,
          soundAt: wasDragDrop ? 0 : 0.9,
          soundFired: wasDragDrop,
          yieldAt: wasDragDrop ? 0 : isAssassinBreakthrough ? 0.42 : 0.82,
          yieldFired: wasDragDrop,
          onSound: triggerAudio,
          onWrap: fireWrapPortal,
          onRicochet: fireRicochet,
          onYield: triggerYield,
          onLand: wasDragDrop ? undefined : triggerLand,
        };
      }
    }

    // Phase 2: Secondary & Turn-End Triggers (Gaze, Suicide, Coronations, Dismount, Spawns)
    if (dismountEvs.length > 0) {
      sfx.playDismount();
      for (const dmEv of dismountEvs) {
        const rAnim = anims.get(dmEv.riderId);
        const fPos = sqToDisplay(dmEv.from, boardFlipped);
        const tPos = sqToDisplay(dmEv.to, boardFlipped);
        fxEngineRef.current.spawnDismountArc(
          (fPos.col + 0.5) * sqSize,
          (fPos.row + 0.5) * sqSize,
          (tPos.col + 0.5) * sqSize,
          (tPos.row + 0.5) * sqSize,
          sqSize
        );
        if (rAnim) {
          rAnim.col.snap(fPos.col);
          rAnim.row.snap(fPos.row);
          rAnim.travel = {
            fromCol: fPos.col,
            fromRow: fPos.row,
            toCol: tPos.col,
            toRow: tPos.row,
            delay: 0.04,
            elapsed: 0,
            duration: 0.16,
            isDragDrop: false,
            isReturn: false,
            isKnight: false,
            soundAt: 2,
            soundFired: true,
            yieldAt: 2,
            yieldFired: true,
          };
        }
      }
    }

    if (gazeExecEvs.length > 0) {
      sfx.playGazeExecute();
      for (const gazeEv of gazeExecEvs) {
        const rookPiece = state.pieces[gazeEv.rookId];
        const gPos = sqToDisplay(gazeEv.square, boardFlipped);
        if (rookPiece?.square != null) {
          const rPos = sqToDisplay(rookPiece.square, boardFlipped);
          fxEngineRef.current.spawnGazeExecution(
            (rPos.col + 0.5) * sqSize,
            (rPos.row + 0.5) * sqSize,
            (gPos.col + 0.5) * sqSize,
            (gPos.row + 0.5) * sqSize,
            sqSize
          );
        } else {
          fxEngineRef.current.spawnKingCaptureRing(
            (gPos.col + 0.5) * sqSize,
            (gPos.row + 0.5) * sqSize
          );
        }
        const tPiece = state.pieces[gazeEv.targetId];
        addedVictims.push({
          key: `gaze-${gazeEv.targetId}-${state.version}`,
          owner: gazeEv.targetOwner,
          type: gazeEv.targetType,
          augmentId: tPiece?.augment?.augmentId,
          isMiniBishop,
          col: gPos.col,
          row: gPos.row,
          dirX: 0,
          dirY: 0,
          waitingForContact: false,
          elapsed: 0,
          duration: 0.18,
        });
        if (gazeEv.survivedRiderId) {
          const rAnim = anims.get(gazeEv.survivedRiderId);
          if (rAnim) {
            rAnim.squashX.x = 1.06;
            rAnim.squashY.x = 0.94;
          }
        }
      }
    }

    if (suicideExplodeEvs.length > 0) {
      sfx.playExplosion();
      shakeRef.current = { mag: 4.8, time: 0 };
      for (const expEv of suicideExplodeEvs) {
        const cPos = sqToDisplay(expEv.centerSquare, boardFlipped);
        fxEngineRef.current.spawnSuicideExplosion(
          (cPos.col + 0.5) * sqSize,
          (cPos.row + 0.5) * sqSize,
          sqSize
        );
        for (const kid of expEv.killedPieceIds) {
          const kCap = lastEvents.find(
            (e): e is Extract<DomainEvent, { type: 'PIECE_CAPTURED' }> =>
              e.type === 'PIECE_CAPTURED' && e.pieceId === kid
          );
          if (kCap) {
            const capPos = sqToDisplay(kCap.square, boardFlipped);
            addedVictims.push({
              key: `boom-${kid}-${state.version}`,
              owner: kCap.owner,
              type: kCap.pieceType,
              isMiniBishop,
              col: capPos.col,
              row: capPos.row,
              dirX: (capPos.col - cPos.col) * 0.4,
              dirY: (capPos.row - cPos.row) * 0.4,
              waitingForContact: false,
              elapsed: 0,
              duration: 0.2,
            });
          }
        }
      }
    }

    if (crownedEv) {
      sfx.playCrownKing();
      const cPos = sqToDisplay(crownedEv.square, boardFlipped);
      fxEngineRef.current.spawnCoronation(
        (cPos.col + 0.5) * sqSize,
        (cPos.row + 0.5) * sqSize,
        sqSize
      );
      const qAnim = anims.get(crownedEv.queenId);
      if (qAnim) {
        qAnim.scale.snap(1.26);
        qAnim.scale.target = 1;
      }
    }

    if (pawnSpawnEvs.length > 0) {
      sfx.playPawnSpawn();
      for (const spEv of pawnSpawnEvs) {
        const pAnim = anims.get(spEv.pawnId);
        if (pAnim) {
          pAnim.scale.snap(0.45);
          pAnim.scale.target = 1;
          pAnim.squashX.x = 1.07;
          pAnim.squashY.x = 0.93;
        }
        const spPos = sqToDisplay(spEv.square, boardFlipped);
        fxEngineRef.current.spawnPawnBirth(
          (spPos.col + 0.5) * sqSize,
          (spPos.row + 0.5) * sqSize,
          sqSize
        );
      }
    }

    if (addedVictims.length > 0) {
      fadingVictimsRef.current = addedVictims;
      setFadingVictims(addedVictims);
    }
  }, [
    state.version,
    state.pieces,
    state.activeChain,
    state.turn,
    flipped,
    lastEvents,
    disableAnimation,
    viewerColor,
    flushPendingTravels,
    isMiniBishop,
  ]);

  // Persistent rAF loop
  useEffect(() => {
    let rafId = 0;
    let lastAt = performance.now();

    const tick = (now: number) => {
      try {
        const dt = Math.min(0.04, Math.max(0.001, (now - lastAt) / 1000));
        lastAt = now;

        const gridEl = gridRef.current;
        const canvasEl = fxCanvasRef.current;

        if (gridEl) {
          const rect = gridEl.getBoundingClientRect();
          const boardWidth = rect.width;
          const sqSize = boardWidth / 8;

          if (canvasEl && boardWidth > 0) {
            const dpr = window.devicePixelRatio || 1;
            const targetW = Math.round(boardWidth * dpr);
            const targetH = Math.round(rect.height * dpr);
            if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
              canvasEl.width = targetW;
              canvasEl.height = targetH;
            }
            const ctx = canvasEl.getContext('2d');
            if (ctx) {
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              if (fxEngineRef.current.isActive) {
                fxEngineRef.current.stepAndDraw(ctx, boardWidth, rect.height, dt);
              } else {
                ctx.clearRect(0, 0, boardWidth, rect.height);
              }
            }
          }

          const sh = shakeRef.current;
          if (sh.mag > 0.08 && !prefersReducedMotion()) {
            sh.time += dt;
            const decay = Math.exp(-16 * dt);
            sh.mag *= decay;
            const ox = Math.sin(sh.time * 78) * sh.mag;
            const oy = Math.cos(sh.time * 63) * sh.mag * 0.7;
            gridEl.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0)`;
          } else if (sh.mag > 0) {
            sh.mag = 0;
            gridEl.style.transform = 'none';
          }

          const drag = dragRef.current;
          const knightLiftMax = Math.max(9, Math.min(14, Math.round(sqSize * 0.16)));

          for (const [pieceId, anim] of pieceAnimsRef.current.entries()) {
            const node = pieceNodeRefs.current.get(pieceId);
            if (!node) continue;

            const isDragged = Boolean(drag && drag.active && drag.pieceId === pieceId);
            let c = anim.col.x;
            let r = anim.row.x;
            let liftOffsetY = 0;
            let heightRatio = 0;
            let pieceOpacity = 1;

            if (isDragged && drag && sqSize > 0) {
              anim.travel = null;
              c = (drag.currX - rect.left) / sqSize - 0.5;
              r = (drag.currY - rect.top) / sqSize - 0.5;
              anim.col.snap(c);
              anim.row.snap(r);
              anim.scale.target = 1.055;
              liftOffsetY = -5;
              heightRatio = 0.85;
            } else if (anim.travel) {
              const tr = anim.travel;
              if (tr.delay > 0) {
                tr.delay = Math.max(0, tr.delay - dt);
              } else {
                tr.elapsed += dt;
              }

              if (tr.delay <= 0) {
                const rawT = Math.min(1, tr.elapsed / Math.max(0.001, tr.duration));
                const eased = easeOutPower(rawT);

                if (tr.wrapDir) {
                  const split = 0.48;
                  const exitCol = tr.wrapDir > 0 ? 7.72 : -0.72;
                  const enterCol = tr.wrapDir > 0 ? -0.72 : 7.72;
                  const midRow = tr.fromRow + (tr.toRow - tr.fromRow) * 0.5;
                  if (eased < split) {
                    const localT = eased / split;
                    c = tr.fromCol + (exitCol - tr.fromCol) * localT;
                    r = tr.fromRow + (midRow - tr.fromRow) * localT;
                    pieceOpacity = localT > 0.55 ? Math.max(0.08, 1 - (localT - 0.55) / 0.45) : 1;
                  } else {
                    if (!tr.wrapFired) {
                      tr.wrapFired = true;
                      try {
                        tr.onWrap?.();
                      } catch {}
                    }
                    const localT = (eased - split) / (1 - split);
                    c = enterCol + (tr.toCol - enterCol) * localT;
                    r = midRow + (tr.toRow - midRow) * localT;
                    pieceOpacity = localT < 0.45 ? Math.max(0.08, localT / 0.45) : 1;
                  }
                } else if (
                  tr.viaCol !== undefined &&
                  tr.viaRow !== undefined &&
                  tr.viaProgress
                ) {
                  const vp = tr.viaProgress;
                  if (eased < vp) {
                    const localT = eased / vp;
                    c = tr.fromCol + (tr.viaCol - tr.fromCol) * localT;
                    r = tr.fromRow + (tr.viaRow - tr.fromRow) * localT;
                  } else {
                    if (!tr.ricochetFired) {
                      tr.ricochetFired = true;
                      try {
                        tr.onRicochet?.();
                      } catch {}
                    }
                    const localT = (eased - vp) / Math.max(0.001, 1 - vp);
                    c = tr.viaCol + (tr.toCol - tr.viaCol) * localT;
                    r = tr.viaRow + (tr.toRow - tr.viaRow) * localT;
                  }
                } else {
                  c = tr.fromCol + (tr.toCol - tr.fromCol) * eased;
                  r = tr.fromRow + (tr.toRow - tr.fromRow) * eased;
                }
                anim.col.snap(c);
                anim.row.snap(r);

                if (tr.isDragDrop) {
                  liftOffsetY = -5 * (1 - eased);
                  heightRatio = 0.85 * (1 - eased);
                } else if (tr.isReturn) {
                  liftOffsetY = -4 * (1 - eased);
                  heightRatio = 0.4 * (1 - eased);
                } else if (tr.isKnight) {
                  const arc = Math.sin(Math.PI * Math.pow(rawT, 0.88));
                  const ls = tr.liftScale ?? 1;
                  liftOffsetY = -arc * knightLiftMax * ls;
                  heightRatio = Math.min(1, arc * ls);
                  anim.scale.snap(1 + arc * 0.045 * ls);
                } else {
                  const arc = Math.sin(Math.PI * rawT);
                  liftOffsetY = -arc * 2;
                  heightRatio = arc * 0.16;
                }

                if (!tr.yieldFired && rawT >= tr.yieldAt) {
                  tr.yieldFired = true;
                  try {
                    tr.onYield?.();
                  } catch {}
                }

                if (!tr.soundFired && rawT >= tr.soundAt) {
                  tr.soundFired = true;
                  try {
                    tr.onSound?.();
                  } catch {}
                }

                if (rawT >= 1) {
                  anim.col.snap(tr.toCol);
                  anim.row.snap(tr.toRow);
                  c = tr.toCol;
                  r = tr.toRow;
                  pieceOpacity = 1;
                  anim.travel = null;
                  anim.scale.target = 1;
                  try {
                    tr.onLand?.();
                  } catch {}
                }
              } else {
                c = tr.fromCol;
                r = tr.fromRow;
              }
            } else {
              anim.col.target = anim.homeCol;
              anim.row.target = anim.homeRow;
              anim.scale.target = 1;
              c = anim.col.step(dt);
              r = anim.row.step(dt);
            }

            const rx = anim.recoilX.step(dt);
            const ry = anim.recoilY.step(dt);
            const sc = anim.travel?.isKnight ? anim.scale.x : anim.scale.step(dt);
            const sx = anim.squashX.step(dt);
            const sy = anim.squashY.step(dt);

            const dpr = window.devicePixelRatio || 1;
            const isIdleSettled =
              !isDragged &&
              !anim.travel &&
              Math.abs(rx) < 0.001 &&
              Math.abs(ry) < 0.001 &&
              Math.abs(c - anim.homeCol) < 0.002 &&
              Math.abs(r - anim.homeRow) < 0.002;
            const rawPx = (c + rx) * sqSize;
            const rawPy = (r + ry) * sqSize;
            const px = isIdleSettled ? Math.round(rawPx * dpr) / dpr : rawPx;
            const py = isIdleSettled ? Math.round(rawPy * dpr) / dpr : rawPy;
            node.style.transform = `translate3d(${px}px, ${py}px, 0)`;
            node.style.zIndex = isDragged ? '30' : anim.travel ? '22' : '5';
            if (Math.abs(anim.opacity - pieceOpacity) > 0.02 || pieceOpacity === 1) {
              anim.opacity = pieceOpacity;
              if (node.dataset.promoHidden !== '1') {
                node.style.opacity = String(pieceOpacity);
              }
            }

            const bodyEl = pieceBodyRefs.current.get(pieceId);
            if (bodyEl) {
              const scaleX = sc * sx;
              const scaleY = sc * sy;
              if (
                Math.abs(liftOffsetY) < 0.05 &&
                Math.abs(scaleX - 1) < 0.001 &&
                Math.abs(scaleY - 1) < 0.001
              ) {
                bodyEl.style.transform = 'none';
              } else {
                bodyEl.style.transform = `translate3d(0, ${liftOffsetY.toFixed(2)}px, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
              }
            }

            const shadowEl = pieceShadowRefs.current.get(pieceId);
            if (shadowEl) {
              const shScale = 1 + heightRatio * 0.16;
              const shY = heightRatio * 5;
              const shOpacity = Math.max(0.18, 0.48 - heightRatio * 0.22);
              shadowEl.style.transform = `translate3d(0, ${shY.toFixed(1)}px, 0) scale(${shScale.toFixed(3)})`;
              shadowEl.style.opacity = shOpacity.toFixed(2);
            }
          }

          const victims = fadingVictimsRef.current;
          if (victims.length > 0 && sqSize > 0) {
            let anyFinished = false;
            for (const victim of victims) {
              const vEl = victimNodeRefs.current.get(victim.key);
              if (!vEl) continue;
              if (victim.waitingForContact) {
                vEl.style.transform = `translate3d(${(victim.col * sqSize).toFixed(2)}px, ${(victim.row * sqSize).toFixed(2)}px, 0) scale(1)`;
                vEl.style.opacity = '1';
              } else {
                victim.elapsed += dt;
                const t = Math.min(1, victim.elapsed / victim.duration);
                const eased = easeOutPower(t);
                const nudgePx = 4 * eased;
                const vx = victim.col * sqSize + victim.dirX * nudgePx;
                const vy = victim.row * sqSize + victim.dirY * nudgePx;
                const vScale = 1 - 0.14 * eased;
                vEl.style.transform = `translate3d(${vx.toFixed(2)}px, ${vy.toFixed(2)}px, 0) scale(${vScale.toFixed(3)})`;
                vEl.style.opacity = String(Math.max(0, 1 - eased));
                if (t >= 1) {
                  anyFinished = true;
                }
              }
            }
            if (anyFinished) {
              const remaining = victims.filter(
                (v) => v.waitingForContact || v.elapsed < v.duration
              );
              fadingVictimsRef.current = remaining;
              setFadingVictims(remaining);
            }
          }
        }
      } finally {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const canControlPiece = useCallback(
    (owner: Color, pieceId?: PieceId): boolean => {
      if (!interactive || state.phase !== 'MAIN_TURN') return false;
      if (state.turn !== owner) return false;
      if (state.activeChain && pieceId && state.activeChain.pieceId !== pieceId) {
        return false;
      }
      if (allowedColor === 'both') return true;
      return allowedColor === owner;
    },
    [interactive, state.phase, state.turn, state.activeChain, allowedColor]
  );

  const tryCommitMove = useCallback(
    (pieceId: PieceId, fromSq: Square, toSq: Square, fromDrag: boolean) => {
      const candidates = (legalDestinations[fromSq] ?? []).filter(
        (m) => m.pieceId === pieceId && (m.to === toSq || m.captureSquare === toSq)
      );
      if (candidates.length === 0) return false;

      const normalOpt = candidates.find((m) => !m.variant);
      const variantOpt = candidates.find(
        (m) => m.variant === 'CHARM' || m.variant === 'SHOTGUN'
      );

      if (normalOpt && variantOpt) {
        if (fromDrag) {
          restorePieceHome(pieceId, false);
        }
        setHoveredChoiceIdx(null);
        setPendingActionChoice({
          pieceId,
          fromSq,
          toSq: normalOpt.to,
          options: [normalOpt, variantOpt],
        });
        return true;
      }

      const match =
        candidates.find((m) => m.to === toSq) ?? candidates[0]!;
      const piece = state.pieces[pieceId];
      if (!piece) return false;

      if (match.promotionRequired) {
        if (fromDrag) {
          restorePieceHome(pieceId, false);
        }
        setPendingPromo({ pieceId, fromSq, toSq: match.to, owner: piece.owner, fromDrag });
        return true;
      }

      lastCommitWasDragRef.current = fromDrag;
      setSelectedSq(null);
      setHoverSq(null);
      setPendingActionChoice(null);
      setHoveredChoiceIdx(null);
      onMove(pieceId, match.to, undefined, match.variant);
      return true;
    },
    [legalDestinations, onMove, restorePieceHome, state.pieces]
  );

  const clientPointToSquare = useCallback((clientX: number, clientY: number): Square | null => {
    const grid = gridRef.current;
    if (!grid) return null;
    const rect = grid.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col >= 8 || row < 0 || row >= 8) return null;
    return displayToSq(col, row, flippedRef.current);
  }, []);

  useEffect(() => {
    const onBlur = () => cancelDrag();
    const onVis = () => {
      if (document.hidden) cancelDrag();
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (dragRef.current) cancelDrag();
        if (pendingActionChoice) {
          setPendingActionChoice(null);
          setHoveredChoiceIdx(null);
        } else if (pendingPromo) {
          restorePieceHome(pendingPromo.pieceId, true);
          setPendingPromo(null);
          setSelectedSq(null);
        } else if (selectedSq !== null && !state.activeChain) {
          setSelectedSq(null);
        }
        if (circles.size > 0 || arrows.length > 0) {
          setCircles(new Set());
          setArrows([]);
        }
      } else if (pendingActionChoice) {
        if (ev.key === '1' || ev.key === '2') {
          const opt = pendingActionChoice.options[ev.key === '1' ? 0 : 1];
          if (opt) {
            ev.preventDefault();
            const choice = pendingActionChoice;
            setPendingActionChoice(null);
            setHoveredChoiceIdx(null);
            setSelectedSq(null);
            lastCommitWasDragRef.current = false;
            onMove(choice.pieceId, opt.to, undefined, opt.variant);
          }
        }
      } else if (pendingPromo) {
        const keyMap: Record<string, PromotionType> = {
          q: 'Q',
          Q: 'Q',
          n: 'N',
          N: 'N',
          r: 'R',
          R: 'R',
          b: 'B',
          B: 'B',
          '1': 'Q',
          '2': 'N',
          '3': 'R',
          '4': 'B',
        };
        const chosen = keyMap[ev.key];
        if (chosen) {
          ev.preventDefault();
          const p = pendingPromo;
          setPendingPromo(null);
          setSelectedSq(null);
          lastCommitWasDragRef.current = false;
          onMove(p.pieceId, p.toSq, chosen);
        }
      }
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cancelDrag, pendingPromo, pendingActionChoice, restorePieceHome, onMove, selectedSq, state.activeChain, circles.size, arrows.length]);

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (pendingPromo || pendingActionChoice) return;

    if (ev.button === 2 && dragRef.current) {
      ev.preventDefault();
      cancelDrag();
      return;
    }

    const sq = clientPointToSquare(ev.clientX, ev.clientY);
    if (sq === null) return;

    if (ev.button === 2) {
      rightDragRef.current = { fromSq: sq };
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {}
      return;
    }

    if (ev.button !== 0) return;

    if (circles.size > 0 || arrows.length > 0) {
      setCircles(new Set());
      setArrows([]);
    }

    if (targetingAugmentId) {
      const pid = state.board[sq];
      if (pid && eligibleTargetSet.has(pid)) {
        setHoverTargetSq(null);
        onSelectAugmentTarget?.(pid);
      }
      return;
    }

    const leadershipActive = state.activeChain?.kind === 'LEADERSHIP_PUSH';

    if (selectedSq !== null && selectedSq !== sq) {
      const selPieceId =
        leadershipActive &&
        state.activeChain?.kind === 'LEADERSHIP_PUSH' &&
        selectedSq === state.activeChain.originSquare
          ? state.activeChain.pieceId
          : state.board[selectedSq];
      if (selPieceId) {
        const candidates = legalDestinations[selectedSq] ?? [];
        const matchesSelected = candidates.some(
          (m) => m.to === sq || m.captureSquare === sq
        );
        if (matchesSelected) {
          tryCommitMove(selPieceId, selectedSq, sq, false);
          return;
        }
      }
    }

    const isLeadershipOriginClick =
      leadershipActive &&
      state.activeChain?.kind === 'LEADERSHIP_PUSH' &&
      sq === state.activeChain.originSquare;

    const pieceId = isLeadershipOriginClick
      ? state.activeChain!.pieceId
      : state.board[sq];
    const piece = pieceId ? state.pieces[pieceId] : undefined;

    if (piece && canControlPiece(piece.owner, piece.id)) {
      const wasAlreadySelected = selectedSq === sq;
      if (!wasAlreadySelected && piece.augment) {
        const augDef = getAugment(piece.augment.augmentId);
        if (augDef?.tier === 'PRISM') {
          sfx.playPrismSelect(piece.augment.augmentId, {
            onCooldown: getAugmentCooldown(piece) > 0,
            chambered:
              state.activeChain?.kind === 'COWBOY_SHOT' &&
              state.activeChain.pieceId === piece.id,
          });
        }
      }
      setSelectedSq(sq);
      dragRef.current = {
        pointerId: ev.pointerId,
        pieceId: piece.id,
        fromSq: sq,
        startX: ev.clientX,
        startY: ev.clientY,
        currX: ev.clientX,
        currY: ev.clientY,
        active: false,
        observedNonZeroButtons: (ev.buttons & 1) !== 0,
        wasAlreadySelected,
      };
      try {
        ev.currentTarget.setPointerCapture(ev.pointerId);
      } catch {}
    } else if (!state.activeChain) {
      setSelectedSq(null);
    }
  };

  const finishLeftPointer = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDraggingId(null);
    setDragOriginSq(null);
    setHoverSq(null);
    setCursorMode('default');

    if (drag.active) {
      const targetSq = clientPointToSquare(clientX, clientY);
      if (targetSq !== null && targetSq !== drag.fromSq) {
        const committed = tryCommitMove(drag.pieceId, drag.fromSq, targetSq, true);
        if (!committed) {
          restorePieceHome(drag.pieceId, true);
          if (!state.activeChain) setSelectedSq(null);
        }
      } else if (targetSq === drag.fromSq) {
        restorePieceHome(drag.pieceId, true);
        setSelectedSq(drag.fromSq);
      } else {
        restorePieceHome(drag.pieceId, true);
        if (!state.activeChain) setSelectedSq(null);
      }
    } else if (drag.wasAlreadySelected) {
      const targetSq = clientPointToSquare(clientX, clientY);
      if (targetSq === drag.fromSq) {
        const selfMove = (legalDestinations[drag.fromSq] ?? []).find(
          (m) =>
            m.pieceId === drag.pieceId &&
            m.to === drag.fromSq &&
            (m.kind === 'CHARGE' || m.kind === 'IGNITE')
        );
        if (selfMove) {
          lastCommitWasDragRef.current = false;
          setSelectedSq(null);
          setHoverSq(null);
          onMove(selfMove.pieceId, selfMove.to);
        } else if (!state.activeChain) {
          setSelectedSq(null);
        }
      }
    }
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) {
      const sq = clientPointToSquare(ev.clientX, ev.clientY);
      const pid = sq !== null ? state.board[sq] ?? null : null;

      if (sq !== hoveredSquare) {
        setHoveredSquare(sq);
      }

      if (pid !== lastHoveredPieceIdRef.current) {
        lastHoveredPieceIdRef.current = pid;
        onHoverPiece?.(pid);
      }

      if (targetingAugmentId) {
        if (pid && eligibleTargetSet.has(pid) && sq !== null) {
          setHoverTargetSq(sq);
          setCursorMode('pointer');
        } else {
          setHoverTargetSq(null);
          setCursorMode('default');
        }
        return;
      }

      if (hoverTargetSq !== null) {
        setHoverTargetSq(null);
      }

      if (sq === null) {
        setCursorMode('default');
        return;
      }
      if (
        selectedSq !== null &&
        (legalDestinations[selectedSq] ?? []).some(
          (m) => m.to === sq || m.captureSquare === sq
        )
      ) {
        setCursorMode('pointer');
        return;
      }
      const p = pid ? state.pieces[pid] : undefined;
      setCursorMode(p && canControlPiece(p.owner, p.id) ? 'grab' : 'default');
      return;
    }

    if (drag.pointerId !== ev.pointerId) return;

    if ((ev.buttons & 1) !== 0) {
      drag.observedNonZeroButtons = true;
    } else if (drag.observedNonZeroButtons) {
      finishLeftPointer(ev.clientX, ev.clientY);
      return;
    }

    drag.currX = ev.clientX;
    drag.currY = ev.clientY;
    if (!drag.active) {
      const dist = Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY);
      if (dist > 4) {
        drag.active = true;
        setDraggingId(drag.pieceId);
        setDragOriginSq(drag.fromSq);
        setCursorMode('grabbing');
      }
    }

    if (drag.active) {
      const sq = clientPointToSquare(ev.clientX, ev.clientY);
      const legalForPiece = legalDestinations[drag.fromSq] ?? [];
      if (
        sq !== null &&
        legalForPiece.some((m) => m.to === sq || m.captureSquare === sq)
      ) {
        setHoverSq(sq);
      } else {
        setHoverSq(null);
      }
    }
  };

  const handlePointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button === 2 && rightDragRef.current) {
      const startSq = rightDragRef.current.fromSq;
      rightDragRef.current = null;
      const endSq = clientPointToSquare(ev.clientX, ev.clientY);
      if (endSq === null) return;
      if (endSq === startSq) {
        setCircles((prev) => {
          const next = new Set(prev);
          if (next.has(endSq)) next.delete(endSq);
          else next.add(endSq);
          return next;
        });
      } else {
        setArrows((prev) => {
          const idx = prev.findIndex((a) => a.from === startSq && a.to === endSq);
          if (idx >= 0) return prev.filter((_, i) => i !== idx);
          return [...prev, { from: startSq, to: endSq }];
        });
      }
      return;
    }

    if (dragRef.current && dragRef.current.pointerId === ev.pointerId) {
      finishLeftPointer(ev.clientX, ev.clientY);
    }
  };

  type SquareMarkerKind =
    | 'quiet'
    | 'capture'
    | 'ff_capture'
    | 'reload'
    | 'wrap'
    | 'bounce'
    | 'passthrough'
    | 'board'
    | 'switch'
    | 'produce'
    | 'charm'
    | 'capture_or_charm'
    | 'necromance'
    | 'shotgun'
    | 'capture_or_shotgun'
    | 'leadership'
    | 'self_charge'
    | 'self_ignite';

  const selectedSquareMarkers = useMemo(() => {
    const map = new Map<Square, SquareMarkerKind>();
    if (selectedSq === null) return map;
    const allMoves = legalDestinations[selectedSq] ?? [];
    const selOwner = state.pieces[allMoves[0]?.pieceId ?? '']?.owner ?? state.turn;
    const bySq = new Map<Square, CandidateMove[]>();

    for (const m of allMoves) {
      if (m.kind === 'CHARGE') {
        map.set(m.to, 'self_charge');
        continue;
      }
      if (m.kind === 'IGNITE') {
        map.set(m.to, 'self_ignite');
        continue;
      }
      const list = bySq.get(m.to);
      if (list) list.push(m);
      else bySq.set(m.to, [m]);

      if (m.captureSquare !== undefined && m.captureSquare !== m.to) {
        map.set(m.captureSquare, 'capture');
      }
    }

    for (const [toSq, list] of bySq.entries()) {
      const hasDefault = list.some((m) => !m.variant);
      const hasCharmVar = list.some((m) => m.variant === 'CHARM');
      const hasShotgunVar = list.some((m) => m.variant === 'SHOTGUN');

      if (hasDefault && hasCharmVar) {
        map.set(toSq, 'capture_or_charm');
        continue;
      }
      if (hasDefault && hasShotgunVar) {
        map.set(toSq, 'capture_or_shotgun');
        continue;
      }

      const m = list[0]!;
      if (m.kind === 'BOARD') {
        map.set(toSq, 'board');
      } else if (m.kind === 'SWITCH') {
        map.set(toSq, 'switch');
      } else if (m.kind === 'PRODUCE') {
        map.set(toSq, 'produce');
      } else if (m.kind === 'CHARM') {
        map.set(toSq, 'charm');
      } else if (m.kind === 'NECROMANCE') {
        map.set(toSq, 'necromance');
      } else if (m.kind === 'SHOTGUN' || m.kind === 'COWBOY_SHOOT') {
        map.set(toSq, 'shotgun');
      } else if (m.kind === 'LEADERSHIP') {
        map.set(toSq, 'leadership');
      } else if (m.wrapDir) {
        map.set(toSq, 'wrap');
      } else if (m.bounceSquare !== undefined) {
        map.set(toSq, 'bounce');
      } else if (m.captureSquare !== undefined && m.captureSquare !== m.to) {
        map.set(toSq, 'passthrough');
      } else if (m.kind === 'CAPTURE' || m.kind === 'EN_PASSANT') {
        const capTarget = m.capturedPieceId ? state.pieces[m.capturedPieceId] : undefined;
        if (capTarget && capTarget.owner === selOwner) {
          const mover = state.pieces[m.pieceId];
          map.set(
            toSq,
            mover?.augment?.augmentId === 'knight-cowboy' && capTarget.type === 'P'
              ? 'reload'
              : 'ff_capture'
          );
        } else {
          map.set(toSq, 'capture');
        }
      } else {
        map.set(toSq, 'quiet');
      }
    }
    return map;
  }, [selectedSq, legalDestinations, state.pieces, state.turn]);

  const activeDestSq = draggingId ? hoverSq : hoveredSquare;

  // Bigfoot cross shockwave hover preview
  const bigfootPreviewSquares = useMemo(() => {
    const map = new Map<Square, boolean>();
    if (selectedSq === null || activeDestSq === null) return map;
    const selPieceId = state.board[selectedSq];
    if (!selPieceId) return map;
    const selPiece = state.pieces[selPieceId];
    if (
      !selPiece ||
      selPiece.augment?.augmentId !== KNIGHT_BIGFOOT_ID ||
      getAugmentCooldown(selPiece) > 0
    ) {
      return map;
    }
    const legalForSelected = legalDestinations[selectedSq] ?? [];
    const matchingMove = legalForSelected.find(
      (m) =>
        m.pieceId === selPieceId &&
        m.kind !== 'BOARD' &&
        (m.to === activeDestSq || m.captureSquare === activeDestSq)
    );
    if (!matchingMove) return map;
    for (const pathSq of getBigfootPathSquares(matchingMove.from, matchingMove.to)) {
      const occId = state.board[pathSq] ?? null;
      const occ = occId ? state.pieces[occId] : undefined;
      const willHit = Boolean(occ && occ.owner !== selPiece.owner && !isPieceUnattackable(occ));
      map.set(pathSq, willHit);
    }
    return map;
  }, [selectedSq, activeDestSq, state.board, state.pieces, legalDestinations]);

  // Shotgun spread preview (dist 2-3 hover, OR dist-1 hover on Shotgun option in chooser)
  const shotgunPreview = useMemo(() => {
    const map = new Map<Square, 'enemy' | 'ally' | 'empty'>();
    const lines: { fromSq: Square; toSq: Square }[] = [];
    if (selectedSq === null) return { map, lines };

    let match: CandidateMove | undefined;
    if (pendingActionChoice && hoveredChoiceIdx !== null) {
      const opt = pendingActionChoice.options[hoveredChoiceIdx];
      if (opt?.kind === 'SHOTGUN') match = opt;
    } else if (!pendingActionChoice && activeDestSq !== null) {
      match = (legalDestinations[selectedSq] ?? []).find(
        (m) => m.kind === 'SHOTGUN' && !m.variant && m.to === activeDestSq
      );
    }
    if (!match?.shotgunSpreadSquares) return { map, lines };

    const selId = state.board[selectedSq];
    const selOwner = selId ? state.pieces[selId]?.owner ?? state.turn : state.turn;
    const allBlast = [match.to, ...match.shotgunSpreadSquares];
    for (const sq of allBlast) {
      lines.push({ fromSq: selectedSq, toSq: sq });
      if (sq === match.to) continue;
      const occId = state.board[sq] ?? null;
      const occ = occId ? state.pieces[occId] : undefined;
      if (!occ) map.set(sq, 'empty');
      else if (occ.owner === selOwner && occ.type !== 'K') map.set(sq, 'ally');
      else if (occ.owner !== selOwner) map.set(sq, 'enemy');
      else map.set(sq, 'empty');
    }
    return { map, lines };
  }, [
    selectedSq,
    activeDestSq,
    pendingActionChoice,
    hoveredChoiceIdx,
    legalDestinations,
    state.board,
    state.pieces,
    state.turn,
  ]);

  // Queen Charm pull-to preview (when hovering Charm square or hovering Charm option in chooser)
  const charmPreview = useMemo(() => {
    if (selectedSq === null) return null;
    let match: CandidateMove | undefined;
    if (pendingActionChoice && hoveredChoiceIdx !== null) {
      const opt = pendingActionChoice.options[hoveredChoiceIdx];
      if (opt?.kind === 'CHARM') match = opt;
    } else if (!pendingActionChoice && activeDestSq !== null) {
      match = (legalDestinations[selectedSq] ?? []).find(
        (m) => m.kind === 'CHARM' && m.to === activeDestSq
      );
    }
    if (!match || match.charmPullTo === undefined) return null;
    return { targetSq: match.to, pullTo: match.charmPullTo };
  }, [selectedSq, activeDestSq, pendingActionChoice, hoveredChoiceIdx, legalDestinations]);

  // Bishop Bounce 2-segment preview line + wall diamond vertex
  const bouncePreview = useMemo(() => {
    if (selectedSq === null || activeDestSq === null) return null;
    const match = (legalDestinations[selectedSq] ?? []).find(
      (m) => m.to === activeDestSq && m.bounceSquare !== undefined
    );
    if (!match || match.bounceSquare === undefined) return null;
    return {
      from: match.from,
      via: match.bounceSquare,
      to: match.to,
    };
  }, [selectedSq, activeDestSq, legalDestinations]);

  // Over The Horizon & Loop The Board 2-part border wrap preview
  const wrapPreview = useMemo(() => {
    if (selectedSq === null || activeDestSq === null) return null;
    const match = (legalDestinations[selectedSq] ?? []).find(
      (m) => m.to === activeDestSq && m.wrapDir !== undefined
    );
    if (!match || match.wrapDir === undefined) return null;
    return { from: match.from, to: match.to, dir: match.wrapDir };
  }, [selectedSq, activeDestSq, legalDestinations]);

  // Necromancer revive ghost + Cowboy shot sightline + Assassin pierce arrow + Switch swap + Produce front spawn + LOOK hover sightlines
  const tacticalHoverOverlay = useMemo(() => {
    let cowboyLine: { fromSq: Square; toSq: Square } | null = null;
    let necroPreview: { fromSq: Square; toSq: Square; victim: PieceEntity } | null = null;
    let assassinLine: { fromSq: Square; capSq: Square; toSq: Square } | null = null;
    let switchLine: { fromSq: Square; toSq: Square } | null = null;
    let produceFront: { sq: Square; blocked: boolean } | null = null;
    const gazePreviewLines: { fromSq: Square; toSq: Square }[] = [];

    if (selectedSq !== null && activeDestSq !== null && !pendingActionChoice) {
      const selPid = state.board[selectedSq];
      const selPiece = selPid ? state.pieces[selPid] : undefined;
      const list = legalDestinations[selectedSq] ?? [];
      const match =
        list.find((m) => !m.variant && m.to === activeDestSq) ??
        list.find((m) => !m.variant && m.captureSquare === activeDestSq) ??
        list.find((m) => m.to === activeDestSq || m.captureSquare === activeDestSq);

      if (match) {
        if (match.kind === 'COWBOY_SHOOT') {
          cowboyLine = { fromSq: match.from, toSq: match.to };
        } else if (match.kind === 'NECROMANCE' && match.necromanceVictimId) {
          const v = state.pieces[match.necromanceVictimId];
          if (v) necroPreview = { fromSq: match.from, toSq: match.to, victim: v };
        } else if (match.captureSquare !== undefined && match.captureSquare !== match.to) {
          assassinLine = { fromSq: match.from, capSq: match.captureSquare, toSq: match.to };
        } else if (match.kind === 'SWITCH') {
          switchLine = { fromSq: match.from, toSq: match.to };
        } else if (match.kind === 'PRODUCE' && match.produceQueenId) {
          const q = state.pieces[match.produceQueenId];
          if (q?.square != null) {
            const frontR = rankOf(q.square) + (q.owner === 'w' ? 1 : -1);
            if (inBounds(fileOf(q.square), frontR)) {
              const fSq = makeSquare(fileOf(q.square), frontR);
              produceFront = { sq: fSq, blocked: (state.board[fSq] ?? null) !== null };
            }
          }
        }
      }

      // Hovering destination with a LOOK Rook previews enemies visible on new orthogonal rays
      if (
        selPiece?.augment?.augmentId === ROOK_GAZE_ID &&
        list.some(
          (m) =>
            m.to === activeDestSq &&
            m.kind !== 'BOARD' &&
            m.kind !== 'CHARGE' &&
            m.kind !== 'IGNITE'
        )
      ) {
        const destF = fileOf(activeDestSq);
        const destR = rankOf(activeDestSq);
        for (const [df, dr] of ORTHOGONAL_DIRS) {
          let f = destF + df;
          let r = destR + dr;
          while (inBounds(f, r)) {
            const sq = makeSquare(f, r);
            if (sq !== selectedSq) {
              const occId = state.board[sq] ?? null;
              if (occId) {
                const occ = state.pieces[occId];
                if (occ && occ.owner !== selPiece.owner && !isPieceUnattackable(occ)) {
                  gazePreviewLines.push({ fromSq: activeDestSq, toSq: sq });
                }
                break;
              }
            }
            f += df;
            r += dr;
          }
        }
      }
    }

    return {
      cowboyLine,
      necroPreview,
      assassinLine,
      switchLine,
      produceFront,
      gazePreviewLines,
    };
  }, [selectedSq, activeDestSq, pendingActionChoice, state.board, state.pieces, legalDestinations]);

  const suicideBlastZones = useMemo(() => {
    const set = new Set<Square>();
    const add3x3 = (center: Square) => {
      const cf = fileOf(center);
      const cr = rankOf(center);
      for (let dr = -1; dr <= 1; dr++) {
        for (let df = -1; df <= 1; df++) {
          const nf = cf + df;
          const nr = cr + dr;
          if (inBounds(nf, nr)) set.add(nr * 8 + nf);
        }
      }
    };

    for (const p of Object.values(state.pieces)) {
      if (p.square !== null && typeof p.suicideFuse === 'number' && p.suicideFuse > 0) {
        add3x3(p.square);
      }
    }
    if (selectedSq !== null) {
      const pid = state.board[selectedSq];
      const p = pid ? state.pieces[pid] : undefined;
      if (p?.augment?.augmentId === PAWN_SUICIDE_ID) {
        if (!(p.suicideFuse && p.suicideFuse > 0) && !draggingId && hoveredSquare === selectedSq) {
          add3x3(selectedSq);
        } else if (
          typeof p.suicideFuse === 'number' &&
          p.suicideFuse > 0 &&
          activeDestSq !== null &&
          (legalDestinations[selectedSq] ?? []).some((m) => m.to === activeDestSq)
        ) {
          add3x3(activeDestSq);
        }
      }
    }
    return set;
  }, [state.pieces, state.board, selectedSq, draggingId, hoveredSquare, activeDestSq, legalDestinations]);

  const gazeTargetSquares = useMemo(() => {
    const map = new Map<Square, number>();
    for (const lock of state.gazeLocks) {
      const t = state.pieces[lock.targetId];
      if (!t || t.square === null) continue;
      const prev = map.get(t.square) ?? -1;
      if (lock.exposedTurns > prev) {
        map.set(t.square, lock.exposedTurns);
      }
    }
    return map;
  }, [state.gazeLocks, state.pieces]);

  const gazeLines = useMemo(() => {
    const lines: { fromSq: Square; toSq: Square; urgent: boolean }[] = [];
    for (const lock of state.gazeLocks) {
      const rook = state.pieces[lock.rookId];
      const target = state.pieces[lock.targetId];
      if (rook?.square == null || target?.square == null) continue;
      lines.push({
        fromSq: rook.square,
        toSq: target.square,
        urgent: lock.exposedTurns >= 1,
      });
    }
    return lines;
  }, [state.gazeLocks, state.pieces]);

  const pendingSpawnSquares = useMemo(() => {
    const set = new Set<Square>();
    for (const sp of state.pendingSpawns) {
      const queen = state.pieces[sp.queenId];
      if (!queen || queen.square === null) continue;
      const f = fileOf(queen.square);
      const r = rankOf(queen.square) + (sp.owner === 'w' ? 1 : -1);
      if (r >= 0 && r < 8) {
        set.add(r * 8 + f);
      }
    }
    return set;
  }, [state.pendingSpawns, state.pieces]);

  const eligibleTargetSquares = useMemo(() => {
    const set = new Set<Square>();
    if (!targetingAugmentId) return set;
    for (const pid of eligibleTargetIds) {
      const p = state.pieces[pid];
      if (p && p.square !== null) set.add(p.square);
    }
    return set;
  }, [targetingAugmentId, eligibleTargetIds, state.pieces]);

  const pickedTargetSquares = useMemo(() => {
    const set = new Set<Square>();
    if (!targetingAugmentId || pickedTargetIds.length === 0) return set;
    for (const pid of pickedTargetIds) {
      const p = state.pieces[pid];
      if (p && p.square !== null) set.add(p.square);
    }
    return set;
  }, [targetingAugmentId, pickedTargetIds, state.pieces]);

  const previewTargetSquares = useMemo(() => {
    const set = new Set<Square>();
    if (!targetingAugmentId || hoverTargetSq === null) return set;
    const pid = state.board[hoverTargetSq];
    if (!pid || !eligibleTargetSet.has(pid)) return set;
    const p = state.pieces[pid];
    if (!p || p.square === null) return set;
    set.add(p.square);
    return set;
  }, [targetingAugmentId, hoverTargetSq, state, eligibleTargetSet]);

  const orderedSquares = useMemo(() => {
    const list: { sq: Square; col: number; row: number; isLight: boolean }[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = displayToSq(col, row, flipped);
        const f = fileOf(sq);
        const r = rankOf(sq);
        const isLight = (f + r) % 2 === 1;
        list.push({ sq, col, row, isLight });
      }
    }
    return list;
  }, [flipped]);

  const livePieces = useMemo(
    () =>
      Object.values(state.pieces)
        .filter((p) => p.square !== null)
        .sort((a, b) => a.id.localeCompare(b.id)),
    [state.pieces]
  );

  const leadershipAllyFloating = useMemo(() => {
    if (state.activeChain?.kind !== 'LEADERSHIP_PUSH') return null;
    const ally = state.pieces[state.activeChain.pieceId];
    if (!ally) return null;
    const pos = sqToDisplay(state.activeChain.originSquare, flipped);
    return { ally, pos };
  }, [state.activeChain, state.pieces, flipped]);

  const threatenedSquares = useMemo(() => {
    const set = new Set<Square>();
    for (const p of livePieces) {
      if (p.type === 'K' && p.square !== null && state.advisoryInCheck[p.owner]) {
        set.add(p.square);
      }
    }
    return set;
  }, [livePieces, state.advisoryInCheck]);

  const promoLayout = useMemo(() => {
    if (!pendingPromo) return null;
    const { col, row } = sqToDisplay(pendingPromo.toSq, flipped);
    const isTop = row === 0;
    return { col, isTop };
  }, [pendingPromo, flipped]);

  const actionChoiceLayout = useMemo(() => {
    if (!pendingActionChoice) return null;
    const { col, row } = sqToDisplay(pendingActionChoice.toSq, flipped);
    const leftPct = Math.min(89, Math.max(11, col * 12.5 + 6.25));
    const placeBelow = row === 0;
    const topPct = placeBelow ? (row + 1) * 12.5 : row * 12.5;
    return { leftPct, topPct, placeBelow };
  }, [pendingActionChoice, flipped]);

  const dragOriginPiece = useMemo(() => {
    if (dragOriginSq === null || !draggingId) return null;
    const piece = state.pieces[draggingId];
    if (!piece) return null;
    const { col, row } = sqToDisplay(dragOriginSq, flipped);
    return { piece, col, row };
  }, [dragOriginSq, draggingId, state.pieces, flipped]);

  return (
    <div className="board-frame">
      <div
        ref={gridRef}
        className="board-grid-wrap"
        style={{ cursor: cursorMode }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
        onPointerLeave={() => {
          if (!dragRef.current) setCursorMode('default');
          setHoverTargetSq(null);
          setHoveredSquare(null);
          if (lastHoveredPieceIdRef.current !== null) {
            lastHoveredPieceIdRef.current = null;
            onHoverPiece?.(null);
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="board-squares">
          {orderedSquares.map(({ sq, col, row, isLight }) => {
            const isSelected = selectedSq === sq;
            const isHover = hoverSq === sq;
            const isLastFrom = state.lastMove?.from === sq;
            const isLastTo = state.lastMove?.to === sq;
            const markerKind = selectedSquareMarkers.get(sq);
            const isThreatenedKing = threatenedSquares.has(sq);
            const isPickedTarget = pickedTargetSquares.has(sq);
            const isEligibleTarget = eligibleTargetSquares.has(sq);
            const isPreviewTarget = previewTargetSquares.has(sq);
            const bigfootHit = bigfootPreviewSquares.get(sq);
            const shotgunKind = shotgunPreview.map.get(sq);
            const isCharmPullTo = charmPreview?.pullTo === sq;
            const gazeExposure = gazeTargetSquares.get(sq);
            const isPendingSpawn = pendingSpawnSquares.has(sq);
            const isSuicideZone = suicideBlastZones.has(sq);
            const produceSpawnPreview =
              tacticalHoverOverlay.produceFront?.sq === sq
                ? tacticalHoverOverlay.produceFront.blocked
                : null;

            const fileChar = 'abcdefgh'[fileOf(sq)] ?? '';
            const rankChar = String(rankOf(sq) + 1);

            const sqPieceId = state.board[sq];
            const sqPiece = sqPieceId ? state.pieces[sqPieceId] : undefined;
            const sqAugTier =
              sqPiece?.augment && !getSpyDisguise(sqPiece)
                ? getAugment(sqPiece.augment.augmentId)?.tier?.toLowerCase()
                : undefined;

            const cls = [
              'board-sq',
              isLight ? 'is-light' : 'is-dark',
              sqAugTier ? `is-aug-${sqAugTier}` : '',
              isSelected ? 'is-selected' : '',
              isHover ? 'is-hover-target' : '',
              isLastFrom ? 'is-last-from' : '',
              isLastTo ? 'is-last-to' : '',
              isPreviewTarget ? 'is-augment-preview' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div key={sq} className={cls} data-square={sq}>
                {col === 0 && <span className="sq-coord is-rank">{rankChar}</span>}
                {row === 7 && <span className="sq-coord is-file">{fileChar}</span>}
                {isThreatenedKing && <div className="king-threat-vignette" />}
                {isSuicideZone && <div className="suicide-zone-preview" />}
                {gazeExposure !== undefined && (
                  <>
                    <div
                      className={`gaze-highlight ${gazeExposure >= 1 ? 'is-stage-2' : 'is-stage-1'}`}
                    />
                    <span className="gaze-countdown tnum">
                      {gazeExposure >= 1 ? '1' : '2'}
                    </span>
                  </>
                )}
                {isPendingSpawn && <div className="produce-pending-marker" />}
                {produceSpawnPreview !== null && (
                  <div
                    className={
                      produceSpawnPreview
                        ? 'produce-preview-blocked'
                        : 'produce-pending-marker'
                    }
                  />
                )}
                {shotgunKind === 'enemy' && <div className="bigfoot-path-preview is-enemy-hit" />}
                {shotgunKind === 'ally' && <div className="bigfoot-path-preview is-ally-hit" />}
                {shotgunKind === 'empty' && <div className="bigfoot-path-preview" />}
                {isCharmPullTo && <div className="legal-charm-pull" />}
                {bigfootHit !== undefined && (
                  <div className={`bigfoot-path-preview${bigfootHit ? ' is-enemy-hit' : ''}`} />
                )}
                {markerKind === 'quiet' && <div className="legal-dot" />}
                {markerKind === 'capture' && <div className="legal-ring" />}
                {markerKind === 'ff_capture' && <div className="legal-ff-ring" />}
                {markerKind === 'reload' && <div className="legal-reload-ring" />}
                {markerKind === 'wrap' && <div className="legal-wrap-ring" />}
                {markerKind === 'bounce' && <div className="legal-bounce-ring" />}
                {markerKind === 'passthrough' && <div className="legal-passthrough-dot" />}
                {markerKind === 'board' && <div className="legal-board-ring" />}
                {markerKind === 'switch' && <div className="legal-switch-ring" />}
                {markerKind === 'produce' && <div className="legal-produce-ring" />}
                {markerKind === 'charm' && <div className="legal-charm-ring" />}
                {markerKind === 'capture_or_charm' && (
                  <>
                    <div className="legal-ring" />
                    <div className="legal-dual-charm-ring" />
                  </>
                )}
                {markerKind === 'necromance' && <div className="legal-necro-ring" />}
                {markerKind === 'shotgun' && <div className="legal-shotgun-ring" />}
                {markerKind === 'capture_or_shotgun' && (
                  <>
                    <div className="legal-ring" />
                    <div className="legal-dual-shotgun-ring" />
                  </>
                )}
                {markerKind === 'leadership' && <div className="legal-leadership-ring" />}
                {markerKind === 'self_charge' && (
                  <>
                    <div className="legal-self-ring is-charge" />
                    <svg className="self-action-glyph is-charge" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M9.5 1.5L3.5 9H8L6.5 14.5L12.5 7H8L9.5 1.5Z" fill="currentColor" />
                    </svg>
                  </>
                )}
                {markerKind === 'self_ignite' && (
                  <>
                    <div className="legal-self-ring is-ignite" />
                    <svg className="self-action-glyph is-ignite" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="7" cy="9.5" r="4" fill="currentColor" />
                      <path d="M9.5 5.5L12.5 2.5M11.5 2L13.5 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </>
                )}
                {isPickedTarget ? (
                  <div className="augment-target-ring is-picked" />
                ) : isEligibleTarget ? (
                  <div className="augment-target-ring" />
                ) : null}
              </div>
            );
          })}
        </div>

        {/* SVG Tactical Annotations + Gaze + Ricochet + Hover Trajectory Previews */}
        <svg viewBox="0 0 800 800" className="annotation-svg">
          <defs>
            <marker
              id="chesu-arrow-head"
              markerWidth="4"
              markerHeight="4"
              refX="2.4"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill="var(--arrow-color)" />
            </marker>
          </defs>
          {wrapPreview && (() => {
            const a = sqToDisplay(wrapPreview.from, flipped);
            const b = sqToDisplay(wrapPreview.to, flipped);
            const dDir = flipped ? -wrapPreview.dir : wrapPreview.dir;
            const exitX = dDir > 0 ? 800 : 0;
            const enterX = dDir > 0 ? 0 : 800;
            const midY = (a.row * 100 + 50 + b.row * 100 + 50) * 0.5;
            return (
              <g>
                <line
                  x1={a.col * 100 + 50}
                  y1={a.row * 100 + 50}
                  x2={exitX}
                  y2={midY}
                  stroke="#49D88D"
                  strokeWidth="5"
                  strokeDasharray="10 7"
                  strokeLinecap="round"
                />
                <line
                  x1={enterX}
                  y1={midY}
                  x2={b.col * 100 + 50}
                  y2={b.row * 100 + 50}
                  stroke="#49D88D"
                  strokeWidth="5"
                  strokeDasharray="10 7"
                  strokeLinecap="round"
                />
              </g>
            );
          })()}
          {shotgunPreview.lines.map((ln, idx) => {
            const a = sqToDisplay(ln.fromSq, flipped);
            const b = sqToDisplay(ln.toSq, flipped);
            return (
              <line
                key={`sg-${ln.toSq}-${idx}`}
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="rgba(214, 59, 48, 0.55)"
                strokeWidth="4.5"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />
            );
          })}
          {charmPreview && (() => {
            const a = sqToDisplay(charmPreview.targetSq, flipped);
            const b = sqToDisplay(charmPreview.pullTo, flipped);
            return (
              <line
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="#F07FA8"
                strokeWidth="7"
                strokeDasharray="8 5"
                strokeLinecap="round"
              />
            );
          })()}
          {tacticalHoverOverlay.cowboyLine && (() => {
            const a = sqToDisplay(tacticalHoverOverlay.cowboyLine.fromSq, flipped);
            const b = sqToDisplay(tacticalHoverOverlay.cowboyLine.toSq, flipped);
            return (
              <line
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="#F3D28B"
                strokeWidth="5.5"
                strokeDasharray="10 6"
                strokeLinecap="round"
              />
            );
          })()}
          {tacticalHoverOverlay.assassinLine && (() => {
            const a = sqToDisplay(tacticalHoverOverlay.assassinLine.fromSq, flipped);
            const c = sqToDisplay(tacticalHoverOverlay.assassinLine.capSq, flipped);
            const b = sqToDisplay(tacticalHoverOverlay.assassinLine.toSq, flipped);
            return (
              <polyline
                points={`${a.col * 100 + 50},${a.row * 100 + 50} ${c.col * 100 + 50},${c.row * 100 + 50} ${b.col * 100 + 50},${b.row * 100 + 50}`}
                fill="none"
                stroke="#E55A4F"
                strokeWidth="6"
                strokeDasharray="9 6"
                strokeLinecap="round"
              />
            );
          })()}
          {tacticalHoverOverlay.switchLine && (() => {
            const a = sqToDisplay(tacticalHoverOverlay.switchLine.fromSq, flipped);
            const b = sqToDisplay(tacticalHoverOverlay.switchLine.toSq, flipped);
            return (
              <line
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="#66B089"
                strokeWidth="5.5"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />
            );
          })()}
          {tacticalHoverOverlay.necroPreview && (() => {
            const a = sqToDisplay(tacticalHoverOverlay.necroPreview.fromSq, flipped);
            const b = sqToDisplay(tacticalHoverOverlay.necroPreview.toSq, flipped);
            return (
              <line
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="#B997FF"
                strokeWidth="5.5"
                strokeDasharray="9 6"
                strokeLinecap="round"
              />
            );
          })()}
          {tacticalHoverOverlay.gazePreviewLines.map((gl, idx) => {
            const a = sqToDisplay(gl.fromSq, flipped);
            const b = sqToDisplay(gl.toSq, flipped);
            return (
              <line
                key={`gph-${gl.toSq}-${idx}`}
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke="rgba(214, 59, 48, 0.55)"
                strokeWidth="4.5"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />
            );
          })}
          {bouncePreview && (() => {
            const a = sqToDisplay(bouncePreview.from, flipped);
            const v = sqToDisplay(bouncePreview.via, flipped);
            const b = sqToDisplay(bouncePreview.to, flipped);
            const vx = v.col * 100 + 50;
            const vy = v.row * 100 + 50;
            return (
              <g>
                <polyline
                  points={`${a.col * 100 + 50},${a.row * 100 + 50} ${vx},${vy} ${b.col * 100 + 50},${b.row * 100 + 50}`}
                  fill="none"
                  stroke="rgba(219, 169, 76, 0.78)"
                  strokeWidth="5.5"
                  strokeDasharray="10 7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polygon
                  points={`${vx},${vy - 12} ${vx + 12},${vy} ${vx},${vy + 12} ${vx - 12},${vy}`}
                  fill="#DBA94C"
                />
              </g>
            );
          })()}
          {gazeLines.map((gl, idx) => {
            const a = sqToDisplay(gl.fromSq, flipped);
            const b = sqToDisplay(gl.toSq, flipped);
            return (
              <line
                key={`gl-${gl.fromSq}-${gl.toSq}-${idx}`}
                x1={a.col * 100 + 50}
                y1={a.row * 100 + 50}
                x2={b.col * 100 + 50}
                y2={b.row * 100 + 50}
                stroke={gl.urgent ? 'rgba(214, 59, 48, 0.56)' : 'rgba(214, 59, 48, 0.34)'}
                strokeWidth={gl.urgent ? 5.5 : 3.5}
                strokeDasharray="10 8"
                strokeLinecap="round"
              />
            );
          })}
          {Array.from(circles).map((sq) => {
            const { col, row } = sqToDisplay(sq, flipped);
            return (
              <circle
                key={`c-${sq}`}
                cx={col * 100 + 50}
                cy={row * 100 + 50}
                r={42}
                fill="none"
                stroke="var(--arrow-color)"
                strokeWidth="4.5"
              />
            );
          })}
          {arrows.map((ar, idx) => {
            const a = sqToDisplay(ar.from, flipped);
            const b = sqToDisplay(ar.to, flipped);
            const x1 = a.col * 100 + 50;
            const y1 = a.row * 100 + 50;
            const x2 = b.col * 100 + 50;
            const y2 = b.row * 100 + 50;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const shorten = 22;
            const ex = x2 - (dx / len) * shorten;
            const ey = y2 - (dy / len) * shorten;
            return (
              <line
                key={`a-${ar.from}-${ar.to}-${idx}`}
                x1={x1}
                y1={y1}
                x2={ex}
                y2={ey}
                stroke="var(--arrow-color)"
                strokeWidth="11"
                strokeLinecap="round"
                markerEnd="url(#chesu-arrow-head)"
              />
            );
          })}
        </svg>

        {/* Piece Layer */}
        <div className="piece-layer">
          {dragOriginPiece && (
            <div
              className="piece-node"
              style={{
                transform: `translate3d(${dragOriginPiece.col * 100}%, ${dragOriginPiece.row * 100}%, 0)`,
                opacity: 0.22,
                zIndex: 3,
              }}
            >
              <div className="piece-body">
                <PieceSvg
                  owner={dragOriginPiece.piece.owner}
                  type={dragOriginPiece.piece.type}
                  pieceSet={pieceSet}
                  augmentId={dragOriginPiece.piece.augment?.augmentId}
                  disguiseType={getSpyDisguise(dragOriginPiece.piece)?.disguisedAs}
                  isMiniBishop={isMiniBishop}
                  suicideFuse={dragOriginPiece.piece.suicideFuse}
                  isCharged={isEdgerunnerCharged(dragOriginPiece.piece)}
                  cooldownLeft={getAugmentCooldown(dragOriginPiece.piece)}
                  riderType={
                    dragOriginPiece.piece.riderPieceId
                      ? state.pieces[dragOriginPiece.piece.riderPieceId]?.type
                      : undefined
                  }
                />
              </div>
            </div>
          )}

          {fadingVictims.map((victim) => (
            <div
              key={victim.key}
              ref={(el) => {
                if (el) victimNodeRefs.current.set(victim.key, el);
                else victimNodeRefs.current.delete(victim.key);
              }}
              className="piece-node"
              style={{
                transform: `translate3d(${victim.col * 100}%, ${victim.row * 100}%, 0)`,
                zIndex: 4,
              }}
            >
              <div className="piece-body">
                <PieceSvg
                  owner={victim.owner}
                  type={victim.type}
                  pieceSet={pieceSet}
                  augmentId={victim.augmentId}
                  disguiseType={victim.disguiseType}
                  disguiseTurnsLeft={victim.disguiseTurnsLeft}
                  isMiniBishop={victim.isMiniBishop}
                  riderType={victim.riderType}
                />
              </div>
            </div>
          ))}

          {livePieces.map((piece) => {
            const pos = sqToDisplay(piece.square!, flipped);
            const hideDuringPromo = pendingPromo?.pieceId === piece.id;
            const spyDisguise = getSpyDisguise(piece);
            return (
              <div
                key={piece.id}
                ref={(el) => {
                  if (el) {
                    const isNew = !pieceNodeRefs.current.has(piece.id);
                    pieceNodeRefs.current.set(piece.id, el);
                    if (isNew) {
                      const a = pieceAnimsRef.current.get(piece.id);
                      const c = a ? a.col.x : pos.col;
                      const r = a ? a.row.x : pos.row;
                      const w = gridRef.current?.getBoundingClientRect().width ?? 0;
                      el.style.transform =
                        w > 0
                          ? `translate3d(${(c * w) / 8}px, ${(r * w) / 8}px, 0)`
                          : `translate3d(${c * 100}%, ${r * 100}%, 0)`;
                    }
                  } else {
                    pieceNodeRefs.current.delete(piece.id);
                  }
                }}
                className={`piece-node${draggingId === piece.id ? ' is-dragging' : ''}`}
                data-piece-id={piece.id}
                data-promo-hidden={hideDuringPromo ? '1' : '0'}
                style={hideDuringPromo ? { opacity: 0 } : undefined}
              >
                <div
                  ref={(el) => {
                    if (el) pieceShadowRefs.current.set(piece.id, el);
                    else pieceShadowRefs.current.delete(piece.id);
                  }}
                  className="piece-shadow"
                />
                <div
                  ref={(el) => {
                    if (el) pieceBodyRefs.current.set(piece.id, el);
                    else pieceBodyRefs.current.delete(piece.id);
                  }}
                  className="piece-body"
                >
                  <PieceSvg
                    owner={piece.owner}
                    type={piece.type}
                    pieceSet={pieceSet}
                    augmentId={piece.augment?.augmentId}
                    augmentLevel={piece.augment?.level}
                    disguiseType={spyDisguise?.disguisedAs}
                    disguiseTurnsLeft={spyDisguise?.turnsLeft}
                    isMiniBishop={isMiniBishop}
                    suicideFuse={piece.suicideFuse}
                    isCharged={isEdgerunnerCharged(piece)}
                    cooldownLeft={getAugmentCooldown(piece)}
                    riderType={
                      piece.riderPieceId ? state.pieces[piece.riderPieceId]?.type : undefined
                    }
                  />
                </div>
              </div>
            );
          })}

          {/* Necromancer fallen-ally revive ghost preview */}
          {tacticalHoverOverlay.necroPreview && (() => {
            const np = tacticalHoverOverlay.necroPreview;
            const nPos = sqToDisplay(np.toSq, flipped);
            return (
              <div
                className="piece-node"
                style={{
                  transform: `translate3d(${nPos.col * 100}%, ${nPos.row * 100}%, 0) scale(0.86)`,
                  opacity: 0.56,
                  zIndex: 24,
                }}
              >
                <div className="piece-body">
                  <PieceSvg
                    owner={np.victim.owner}
                    type={np.victim.type}
                    pieceSet={pieceSet}
                    augmentId={np.victim.augment?.augmentId}
                    isMiniBishop={isMiniBishop}
                  />
                </div>
              </div>
            );
          })()}

          {/* Leadership displaced ally floating ready to move */}
          {leadershipAllyFloating && (
            <div
              className="piece-node"
              style={{
                transform: `translate3d(${(leadershipAllyFloating.pos.col + 0.16) * 100}%, ${(leadershipAllyFloating.pos.row - 0.16) * 100}%, 0) scale(0.76)`,
                opacity: 0.94,
                zIndex: 25,
              }}
            >
              <div className="piece-body">
                <PieceSvg
                  owner={leadershipAllyFloating.ally.owner}
                  type={leadershipAllyFloating.ally.type}
                  pieceSet={pieceSet}
                  augmentId={leadershipAllyFloating.ally.augment?.augmentId}
                  isMiniBishop={isMiniBishop}
                />
              </div>
            </div>
          )}
        </div>

        <canvas ref={fxCanvasRef} className="fx-canvas" />

        {pendingActionChoice && actionChoiceLayout && (
          <>
            <div
              className="promo-backdrop"
              onPointerDown={(e) => {
                e.stopPropagation();
                setPendingActionChoice(null);
                setHoveredChoiceIdx(null);
              }}
            />
            <div
              className={`action-choice-dock${actionChoiceLayout.placeBelow ? ' is-below' : ''}`}
              style={{
                left: `${actionChoiceLayout.leftPct}%`,
                top: `${actionChoiceLayout.topPct}%`,
              }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {pendingActionChoice.options.map((opt, idx) => {
                const isCharm = opt.variant === 'CHARM';
                const isShotgun = opt.variant === 'SHOTGUN';
                return (
                  <button
                    key={`${opt.kind}-${opt.variant ?? 'default'}`}
                    type="button"
                    className={`action-choice-btn${isCharm ? ' is-charm' : isShotgun ? ' is-shotgun' : ''}`}
                    aria-label={isCharm ? '매혹 끌어당기기' : isShotgun ? '샷건 사격' : '일반 포획'}
                    title={isCharm ? '매혹' : isShotgun ? '샷건 사격' : '일반 포획'}
                    onMouseEnter={() => setHoveredChoiceIdx(idx)}
                    onMouseLeave={() => setHoveredChoiceIdx(null)}
                    onClick={() => {
                      const choice = pendingActionChoice;
                      setPendingActionChoice(null);
                      setHoveredChoiceIdx(null);
                      setSelectedSq(null);
                      lastCommitWasDragRef.current = false;
                      onMove(choice.pieceId, opt.to, undefined, opt.variant);
                    }}
                  >
                    {isCharm ? (
                      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                        <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeDasharray="3.2 2.2" />
                        <path d="M10 14V6M10 6L6.8 9.2M10 6L13.2 9.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : isShotgun ? (
                      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                        <path d="M4 15L10 9M4 15L6 6M4 15L14 13" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        <circle cx="10.5" cy="8.5" r="1.5" fill="currentColor" />
                        <circle cx="6.2" cy="5.5" r="1.5" fill="currentColor" />
                        <circle cx="14.5" cy="13.2" r="1.5" fill="currentColor" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                        <circle cx="10" cy="10" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
                        <path d="M10 2.5V5.5M10 14.5V17.5M2.5 10H5.5M14.5 10H17.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {pendingPromo && promoLayout && (
          <>
            <div
              className="promo-backdrop"
              onPointerDown={(e) => {
                e.stopPropagation();
                restorePieceHome(pendingPromo.pieceId, true);
                setPendingPromo(null);
                setSelectedSq(null);
              }}
            />
            <div
              className={`promo-column ${promoLayout.isTop ? 'is-top' : 'is-bottom'}`}
              style={{ left: `${promoLayout.col * 12.5}%` }}
            >
              {PROMO_ORDER.map((promoType) => (
                <button
                  key={promoType}
                  type="button"
                  className="promo-cell"
                  aria-label={`승진: ${promoType}`}
                  onClick={() => {
                    const p = pendingPromo;
                    setPendingPromo(null);
                    setSelectedSq(null);
                    lastCommitWasDragRef.current = false;
                    onMove(p.pieceId, p.toSq, promoType);
                  }}
                >
                  <PieceSvg
                    owner={pendingPromo.owner}
                    type={promoType}
                    pieceSet={pieceSet}
                  />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
});
