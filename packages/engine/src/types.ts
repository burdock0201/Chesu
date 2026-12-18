export type Color = 'w' | 'b';

export type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';

export type PromotionType = 'Q' | 'R' | 'B' | 'N';

/** 0..63 where a1 = 0, h1 = 7, a8 = 56, h8 = 63 */
export type Square = number;

/** Unique per-piece entity identifier (preserved across moves & promotion) */
export type PieceId = string;

export type AugmentTier = 'SILVER' | 'GOLD' | 'PRISM';

export type MoveVariant = 'CHARM' | 'SHOTGUN';

export interface PieceAugmentState {
  augmentId: string;
  level: 1 | 2;
  data?: Record<string, number | boolean | string>;
}

export interface PieceEntity {
  id: PieceId;
  owner: Color;
  type: PieceType;
  square: Square | null;
  hasMoved: boolean;
  augment: PieceAugmentState | null;
  riderPieceId?: PieceId | null;
  mountedOnPieceId?: PieceId | null;
  suicideFuse?: number | null;
}

export type TurnPhase =
  | 'GLOBAL_VOTE'
  | 'MAIN_TURN'
  | 'TICKET_CHOICE'
  | 'GAME_OVER';

export type MoveKind =
  | 'QUIET'
  | 'CAPTURE'
  | 'EN_PASSANT'
  | 'CASTLE_K'
  | 'CASTLE_Q'
  | 'BOARD'
  | 'SWITCH'
  | 'PRODUCE'
  | 'CHARGE'
  | 'IGNITE'
  | 'CHARM'
  | 'NECROMANCE'
  | 'COWBOY_SHOOT'
  | 'SHOTGUN'
  | 'LEADERSHIP';

export interface CandidateMove {
  pieceId: PieceId;
  from: Square;
  to: Square;
  kind: MoveKind;
  variant?: MoveVariant;
  wrapDir?: -1 | 1;
  capturedPieceId?: PieceId;
  captureSquare?: Square;
  bounceSquare?: Square;
  boardTargetId?: PieceId;
  switchTargetId?: PieceId;
  produceQueenId?: PieceId;
  charmTargetId?: PieceId;
  charmPullTo?: Square;
  necromanceKillerId?: PieceId;
  necromanceVictimId?: PieceId;
  leadershipAllyId?: PieceId;
  shotgunSpreadSquares?: Square[];
  promotionRequired?: boolean;
  rookId?: PieceId;
  rookFrom?: Square;
  rookTo?: Square;
}

export type AugmentScope = 'PIECE' | 'GLOBAL';

export interface GlobalVoteState {
  augmentId: string;
  votes: Record<Color, boolean | null>;
}

export interface AugmentOffer {
  augmentId: string;
  scope: AugmentScope;
  tier?: AugmentTier;
  targetPieceType?: PieceType;
}

export type ClientCommand =
  | {
      type: 'VOTE_GLOBAL_AUGMENT';
      agree: boolean;
      actor?: Color;
    }
  | {
      type: 'MOVE';
      pieceId: PieceId;
      to: Square;
      promotion?: PromotionType;
      variant?: MoveVariant;
      sacrificePieceId?: PieceId;
    }
  | { type: 'START_TICKET_DRAFT' }
  | {
      type: 'PICK_AUGMENT';
      choiceIndex: 0 | 1 | 2;
      targetPieceId: PieceId;
      secondaryTargetPieceId?: PieceId;
      sacrificePieceId?: PieceId;
    }
  | { type: 'PASS_DRAFT' }
  | { type: 'RESIGN' }
  | { type: 'OFFER_DRAW' }
  | { type: 'ACCEPT_DRAW' };

export type AuthoritativeAction =
  | {
      type: 'VOTE_GLOBAL_AUGMENT';
      actor: Color;
      agree: boolean;
    }
  | {
      type: 'MOVE';
      actor: Color;
      pieceId: PieceId;
      to: Square;
      promotion?: PromotionType;
      variant?: MoveVariant;
      sacrificePieceId?: PieceId;
    }
  | {
      type: 'OPEN_DRAFT';
      actor: Color;
      source: 'OPENING_FREE' | 'TICKET';
      offers: AugmentOffer[];
    }
  | {
      type: 'APPLY_AUGMENT';
      actor: Color;
      choiceIndex: 0 | 1 | 2;
      targetPieceId: PieceId;
      secondaryTargetPieceId?: PieceId;
      sacrificePieceId?: PieceId;
    }
  | {
      type: 'PASS_DRAFT';
      actor: Color;
    }
  | { type: 'RESIGN'; actor: Color }
  | { type: 'OFFER_DRAW'; actor: Color }
  | { type: 'DRAW_AGREED' }
  | { type: 'TIMEOUT'; loser: Color }
  | { type: 'DISCONNECT_FORFEIT'; loser: Color };

export type GameEndReason =
  | 'KING_CAPTURED'
  | 'PAWNS_ELIMINATED'
  | 'RESIGNATION'
  | 'TIMEOUT'
  | 'DISCONNECT_FORFEIT'
  | 'DRAW_AGREED'
  | 'STALEMATE';

export interface GameResult {
  winner: Color | null;
  reason: GameEndReason;
}

export type DomainEvent =
  | {
      type: 'PIECE_MOVED';
      pieceId: PieceId;
      pieceType: PieceType;
      owner: Color;
      from: Square;
      to: Square;
      kind: MoveKind;
      bounceSquare?: Square;
      wrapDir?: -1 | 1;
    }
  | {
      type: 'PIECE_CAPTURED';
      pieceId: PieceId;
      pieceType: PieceType;
      owner: Color;
      square: Square;
      byPieceId: PieceId;
      isEnPassant: boolean;
    }
  | {
      type: 'CASTLED';
      owner: Color;
      side: 'K' | 'Q';
      kingId: PieceId;
      kingFrom: Square;
      kingTo: Square;
      rookId: PieceId;
      rookFrom: Square;
      rookTo: Square;
    }
  | {
      type: 'PIECE_PROMOTED';
      pieceId: PieceId;
      owner: Color;
      square: Square;
      fromType: 'P';
      toType: PromotionType;
    }
  | {
      type: 'ADVISORY_CHECK';
      threatenedColor: Color;
      kingSquare: Square;
      attackerIds: PieceId[];
    }
  | {
      type: 'ROUND_ADVANCED';
      round: number;
    }
  | {
      type: 'TICKET_GRANTED';
      round: number;
      amount: number;
    }
  | {
      type: 'GLOBAL_AUGMENT_VOTED';
      actor: Color;
      augmentId: string;
      agree: boolean;
    }
  | {
      type: 'GLOBAL_AUGMENT_RESOLVED';
      augmentId: string;
      accepted: boolean;
    }
  | {
      type: 'DRAFT_OPENED';
      actor: Color;
      source: 'OPENING_FREE' | 'TICKET';
      tier?: AugmentTier;
      offers: AugmentOffer[];
    }
  | {
      type: 'AUGMENT_APPLIED';
      actor: Color;
      augmentId: string;
      targetPieceIds: PieceId[];
      consumedTurn: boolean;
    }
  | {
      type: 'DRAFT_PASSED';
      actor: Color;
    }
  | {
      type: 'SPY_DISGUISED';
      pieceId: PieceId;
      owner: Color;
      disguisedAs: PieceType;
      turns: number;
    }
  | {
      type: 'SPY_REVEALED';
      pieceId: PieceId;
      owner: Color;
    }
  | {
      type: 'PIECE_BOARDED';
      riderId: PieceId;
      riderType: PieceType;
      carrierId: PieceId;
      owner: Color;
      from: Square;
      carrierSquare: Square;
    }
  | {
      type: 'PAWN_EXPRESS_TRIGGERED';
      carrierId: PieceId;
      riderId: PieceId;
      riderType: PieceType;
      carrierOwner: Color;
      surviveSquare: Square;
      knockedBackAttackerId: PieceId;
      attackerFrom: Square;
    }
  | {
      type: 'BIGFOOT_TRAMPLED';
      knightId: PieceId;
      owner: Color;
      from: Square;
      to: Square;
      trampledPieceIds: PieceId[];
      trampledSquares: Square[];
      survivedRiderIds: PieceId[];
    }
  | {
      type: 'ROOK_GAZE_EXECUTED';
      rookId: PieceId;
      rookOwner: Color;
      targetId: PieceId;
      targetType: PieceType;
      targetOwner: Color;
      square: Square;
      survivedRiderId?: PieceId;
    }
  | {
      type: 'PIECES_SWITCHED';
      bishopId: PieceId;
      allyId: PieceId;
      allyType: PieceType;
      owner: Color;
      from: Square;
      to: Square;
    }
  | {
      type: 'QUEEN_PRODUCE_QUEUED';
      kingId: PieceId;
      queenId: PieceId;
      owner: Color;
      kingSquare: Square;
      queenSquare: Square;
    }
  | {
      type: 'PAWN_SPAWNED';
      pawnId: PieceId;
      queenId: PieceId;
      owner: Color;
      square: Square;
    }
  | {
      type: 'PIECE_DISMOUNTED';
      carrierId: PieceId;
      riderId: PieceId;
      riderType: PieceType;
      owner: Color;
      from: Square;
      to: Square;
    }
  | {
      type: 'EDGERUNNER_CHARGED';
      pieceId: PieceId;
      owner: Color;
      square: Square;
    }
  | {
      type: 'SUICIDE_IGNITED';
      pieceId: PieceId;
      owner: Color;
      square: Square;
      fuseTurns: number;
    }
  | {
      type: 'SUICIDE_EXPLODED';
      pieceId: PieceId;
      owner: Color;
      centerSquare: Square;
      affectedSquares: Square[];
      killedPieceIds: PieceId[];
    }
  | {
      type: 'QUEEN_CHARMED';
      queenId: PieceId;
      targetId: PieceId;
      targetType: PieceType;
      owner: Color;
      from: Square;
      to: Square;
    }
  | {
      type: 'NECROMANCE_TRIGGERED';
      kingId: PieceId;
      killerId: PieceId;
      killerType: PieceType;
      revivedPieceId: PieceId;
      revivedPieceType: PieceType;
      owner: Color;
      square: Square;
    }
  | {
      type: 'COWBOY_RELOADED';
      knightId: PieceId;
      sacrificedPawnId: PieceId;
      owner: Color;
      square: Square;
    }
  | {
      type: 'COWBOY_SHOT_FIRED';
      knightId: PieceId;
      targetId: PieceId;
      targetType: PieceType;
      owner: Color;
      from: Square;
      to: Square;
      survivedRiderId?: PieceId;
    }
  | {
      type: 'QUEEN_CROWNED_KING';
      queenId: PieceId;
      owner: Color;
      square: Square;
    }
  | {
      type: 'SHOTGUN_FIRED';
      kingId: PieceId;
      owner: Color;
      from: Square;
      targetSquare: Square;
      blastSquares: Square[];
      killedPieceIds: PieceId[];
      survivedRiderIds: PieceId[];
    }
  | {
      type: 'LEADERSHIP_STARTED';
      kingId: PieceId;
      allyId: PieceId;
      allyType: PieceType;
      owner: Color;
      kingFrom: Square;
      allySquare: Square;
    }
  | {
      type: 'PIECE_TRANSFORMED';
      pieceId: PieceId;
      owner: Color;
      square: Square;
      fromType: PieceType;
      toType: PieceType;
      reason: 'UPRISING';
    }
  | {
      type: 'BOARD_SHUFFLED';
      moves: { pieceId: PieceId; from: Square; to: Square }[];
    }
  | {
      type: 'GLOBAL_VOTE_OPENED';
      augmentId: string;
      round: number;
    }
  | {
      type: 'GAME_ENDED';
      winner: Color | null;
      reason: GameEndReason;
    };

export interface MoveRecord {
  ply: number;
  round: number;
  actor: Color;
  entryKind?: 'MOVE' | 'AUGMENT';
  stateVersion?: number;
  augmentId?: string;
  affectedPieceIds?: PieceId[];
  san: string;
  pieceId: PieceId;
  pieceType: PieceType;
  from: Square;
  to: Square;
  capturedType?: PieceType;
  promotion?: PromotionType;
  isCastle?: 'K' | 'Q';
  events: DomainEvent[];
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface PendingDraft {
  player: Color;
  source: 'OPENING_FREE' | 'TICKET';
  tier?: AugmentTier;
  offers: AugmentOffer[];
}

export interface GazeLock {
  rookId: PieceId;
  rookOwner: Color;
  targetId: PieceId;
  exposedTurns: number;
}

export interface PendingPawnSpawn {
  queenId: PieceId;
  owner: Color;
}

export type ActiveChainState =
  | {
      kind: 'EDGERUNNER_STEP2';
      pieceId: PieceId;
      owner: Color;
    }
  | {
      kind: 'COWBOY_SHOT';
      pieceId: PieceId;
      owner: Color;
    }
  | {
      kind: 'LEADERSHIP_PUSH';
      pieceId: PieceId;
      owner: Color;
      originSquare: Square;
      vacatedKingSquare: Square;
    };

export interface BlockedZone {
  squares: Square[];
  owner: Color;
  turnsLeft: number;
}

export interface LastCaptureRecord {
  killerId: PieceId;
  victimId: PieceId;
  victimType: PieceType;
  square: Square;
  ply: number;
}

export interface GameState {
  version: number;
  modeId: string;
  phase: TurnPhase;
  turn: Color;
  ply: number;
  /** 1-indexed full round counter; advances after Black completes a turn */
  round: number;
  /** Seed for deterministic auto-rolled drafts & replay consistency */
  rngSeed: string;
  /** Shared tier rolled once per draft cycle so both players draw equal-tier cards */
  sharedDraftTier: AugmentTier | null;
  draftRollSeq: number;
  /** 64-square mailbox mapping Square -> PieceId | null */
  board: (PieceId | null)[];
  pieces: Record<PieceId, PieceEntity>;
  castling: CastlingRights;
  enPassantTarget: Square | null;
  enPassantPawnId: PieceId | null;
  halfMoveClock: number;
  freeTickets: Record<Color, number>;
  tickets: Record<Color, number>;
  globalVote: GlobalVoteState | null;
  activeGlobalAugments: string[];
  usedGlobalAugments: string[];
  pendingDraft: PendingDraft | null;
  activeChain: ActiveChainState | null;
  blockedZones: BlockedZone[];
  lastCaptureByColor: Record<Color, LastCaptureRecord | null>;
  gazeLocks: GazeLock[];
  pendingSpawns: PendingPawnSpawn[];
  spawnSeq: number;
  advisoryInCheck: Record<Color, boolean>;
  lastMove: {
    from: Square;
    to: Square;
    pieceId: PieceId;
  } | null;
  history: MoveRecord[];
  drawOfferFrom: Color | null;
  result: GameResult | null;
}

export interface MutationContext {
  state: GameState;
  emit: (event: DomainEvent) => void;
}

export interface ResolvedMove {
  actor: Color;
  pieceId: PieceId;
  from: Square;
  to: Square;
  kind: MoveKind;
  variant?: MoveVariant;
  wrapDir?: -1 | 1;
  promotion?: PromotionType;
  capturedPieceId?: PieceId;
  captureSquare?: Square;
  bounceSquare?: Square;
  boardTargetId?: PieceId;
  switchTargetId?: PieceId;
  produceQueenId?: PieceId;
  charmTargetId?: PieceId;
  charmPullTo?: Square;
  necromanceKillerId?: PieceId;
  necromanceVictimId?: PieceId;
  leadershipAllyId?: PieceId;
  shotgunSpreadSquares?: Square[];
  sacrificePieceId?: PieceId;
}

export interface AugmentDefinition {
  id: string;
  version: number;
  scope: AugmentScope;
  tier?: AugmentTier;
  oneShot?: boolean;
  pieceType?: PieceType;
  symmetricPair?: boolean;
  name: string;
  description: string;
  priority?: number;
  canApply?: (state: GameState, piece: PieceEntity, nextLevel: 1 | 2) => boolean;
  getRequiredCostTargets?: (
    state: GameState,
    piece: PieceEntity,
    level: 1 | 2
  ) => PieceId[];
  onEquip?: (
    ctx: MutationContext,
    piece: PieceEntity,
    level: 1 | 2,
    costTarget?: PieceId
  ) => void;
  modifyCandidateMoves?: (
    state: GameState,
    piece: PieceEntity,
    baseMoves: CandidateMove[],
    level: 1 | 2
  ) => CandidateMove[];
  modifyAttackSquares?: (
    state: GameState,
    piece: PieceEntity,
    baseAttacks: Square[],
    level: 1 | 2
  ) => Square[];
  onBeforeMove?: (
    ctx: MutationContext,
    move: ResolvedMove,
    level: 1 | 2
  ) => void;
  onAfterMove?: (
    ctx: MutationContext,
    move: ResolvedMove,
    level: 1 | 2
  ) => void;
  onCapture?: (
    ctx: MutationContext,
    move: ResolvedMove,
    captured: PieceEntity,
    level: 1 | 2
  ) => void;
  onCaptured?: (
    ctx: MutationContext,
    move: ResolvedMove,
    attacker: PieceEntity,
    level: 1 | 2
  ) => void;
  onRoundEnd?: (
    ctx: MutationContext,
    piece: PieceEntity,
    level: 1 | 2
  ) => void;
}

export type MoveFilter = (
  state: GameState,
  piece: PieceEntity,
  moves: CandidateMove[]
) => CandidateMove[];

export type WinChecker = (state: GameState) => GameResult | null;

export interface GameMode {
  id: string;
  name: string;
  enforceCheckLegality: boolean;
  castlingThroughCheckAllowed: boolean;
  ticketIntervalRounds: number;
  globalVoteIntervalRounds: number;
  preMatchFreeDrafts: number;
  midGameTicketConsumesTurn: boolean;
  globalAugmentPool: string[];
  augmentPool: string[];
  moveFilters: MoveFilter[];
  winCheckers: WinChecker[];
}

export interface ReduceSuccess {
  ok: true;
  state: GameState;
  events: DomainEvent[];
}

export interface ReduceFailure {
  ok: false;
  error: string;
}

export type ReduceResult = ReduceSuccess | ReduceFailure;
