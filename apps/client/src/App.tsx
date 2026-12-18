import {
  countLivingPawns,
  createInitialState,
  fileOf,
  getAugment,
  getAugmentCooldown,
  getDestinationsMap,
  getEligibleAugmentTargets,
  getEligibleDraftAugmentIds,
  getGameMode,
  getSpyDisguise,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  hasGlobalAugment,
  isEdgerunnerCharged,
  PAWN_SUICIDE_ID,
  QUEEN_PRODUCE_ID,
  reduceGameState,
  replayActions,
  rollDraftOffers,
  ROOK_GAZE_ID,
  roundsUntilNextTicket,
  squareToAlgebraic,
  type AuthoritativeAction,
  type AugmentTier,
  type Color,
  type DomainEvent,
  type GameState,
  type MoveVariant,
  type PieceId,
  type PromotionType,
  type Square,
} from '@chesu/engine';
import {
  DEFAULT_SERVER_URL,
  type ChatMessage,
  type ClockSnapshot,
  type PlayerProfile,
  type ServerMessage,
  type TimeControlId,
} from '@chesu/protocol';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { sfx } from './audio/sfx.js';
import { AugmentDraftOverlay } from './components/AugmentDraftOverlay.js';
import { ChessBoard } from './components/ChessBoard.js';
import { getResultCopy } from './components/CompanionPanel.js';
import { FirstLaunchProfile } from './components/FirstLaunchProfile.js';
import {
  IconCheck,
  IconFlip,
  IconNavFirst,
  IconSettings,
  IconSoundOff,
  IconSoundOn,
} from './components/icons.js';
import {
  LobbyShell,
  type MatchFoundSignal,
  type OnlineErrorSignal,
} from './components/LobbyShell.js';
import {
  MatchEndingOverlay,
  type EndingOutcome,
} from './components/MatchEndingOverlay.js';
import {
  MatchFrontView,
  type FrontSpeechBubble,
  type OpponentMoveSignal,
} from './components/MatchFrontView.js';
import { MonolithPiece } from './components/MonolithPiece.js';
import type { PieceSetId } from './components/PieceSvg.js';
import { getCapturedPiecesSummary, PlayerBar } from './components/PlayerBar.js';
import { ShowcaseGallery } from './components/ShowcaseGallery.js';
import {
  SettingsPopover,
  type BoardThemeId,
  type SurfaceMode,
} from './components/SettingsPopover.js';
import { UpdateModal } from './components/UpdateModal.js';
import type { MoveSpeed } from './motion/spring.js';
import {
  checkForLauncherUpdate,
  downloadAndInstallUpdate,
  isDesktopRuntime,
  type UpdateInfo,
  type UpdateProgress,
  type UpdateState,
} from './net/updater.js';
import { ChesuWsClient, type WsConnectionStatus } from './net/wsClient.js';
import { createHoverStore, type HoverStore } from './state/hoverStore.js';
import {
  applyEloOutcome,
  loadPlayerProfile,
  savePlayerProfile,
  type PlayerProfileData,
} from './state/profileStore.js';

const BUILT_IN_SERVER_URL =
  import.meta.env.VITE_CHESU_SERVER_URL?.trim() || DEFAULT_SERVER_URL;

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const val = window.localStorage.getItem(key);
    if (val && (allowed as readonly string[]).includes(val)) return val as T;
  } catch {}
  return fallback;
}

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return Math.max(0, Math.min(1, n));
    }
  } catch {}
  return fallback;
}

const TIER_LABEL_MAP: Record<AugmentTier, string> = {
  SILVER: 'SILVER',
  GOLD: 'GOLD',
  PRISM: 'PRISM',
};

interface DeskHoverCardSlotProps {
  boardState: GameState;
  hoverStore: HoverStore;
}

const DeskHoverCardSlot: React.FC<DeskHoverCardSlotProps> = ({ boardState, hoverStore }) => {
  const hoveredPieceId = useSyncExternalStore(
    hoverStore.subscribe,
    hoverStore.getSnapshot,
    hoverStore.getSnapshot
  );

  const piece = hoveredPieceId ? boardState.pieces[hoveredPieceId] : undefined;
  if (!piece || piece.square === null) {
    return (
      <div className="hover-empty">
        <strong>기물 카드 미리보기</strong>
        <span>체스판의 강화 기물에 마우스를 올리면 상세 카드가 표시됩니다</span>
      </div>
    );
  }

  const augId = piece.augment?.augmentId ?? null;
  const augDef = augId ? getAugment(augId) : undefined;
  const isMiniBishop = piece.type === 'P' && hasGlobalAugment(boardState, GLOBAL_MINI_BISHOP_ID);
  const miniDef = isMiniBishop ? getAugment(GLOBAL_MINI_BISHOP_ID) : undefined;
  const disguise = getSpyDisguise(piece);
  const rider = piece.riderPieceId ? boardState.pieces[piece.riderPieceId] : undefined;
  const gazeLocks = boardState.gazeLocks.filter((l) => l.targetId === piece.id);
  const gazeMaxTurns =
    gazeLocks.length > 0 ? Math.max(...gazeLocks.map((l) => l.exposedTurns)) : null;
  const rookLocksCount =
    augId === ROOK_GAZE_ID
      ? boardState.gazeLocks.filter((l) => l.rookId === piece.id).length
      : 0;
  const hasPendingSpawn =
    augId === QUEEN_PRODUCE_ID &&
    boardState.pendingSpawns.some((s) => s.queenId === piece.id);
  const suicideFuse = piece.suicideFuse ?? null;
  const edgerunnerCharged = isEdgerunnerCharged(piece);
  const cooldownLeft = getAugmentCooldown(piece);

  if (
    !augDef &&
    !rider &&
    !miniDef &&
    gazeMaxTurns === null &&
    !(typeof suicideFuse === 'number' && suicideFuse > 0)
  ) {
    return (
      <div className="hover-empty">
        <strong>
          {piece.owner === 'w' ? '백' : '흑'} {squareToAlgebraic(piece.square)} 일반 기물
        </strong>
        <span>강화된 기물에 마우스를 올리면 상세 카드가 표시됩니다</span>
      </div>
    );
  }

  const tier: AugmentTier = augDef?.tier ?? 'SILVER';
  const tierClass = `is-tier-${tier.toLowerCase()}`;
  const stageToneClass = piece.owner === 'w' ? 'is-dark' : 'is-light';
  const statusNotes: string[] = [];
  if (disguise) statusNotes.push(`무적 둔갑 중 (${disguise.turnsLeft}턴 남음)`);
  if (typeof suicideFuse === 'number' && suicideFuse > 0) {
    statusNotes.push(`폭탄 점화 (${suicideFuse}턴 뒤 폭발)`);
  }
  if (edgerunnerCharged) statusNotes.push('충전 완료 (대각선 2연속 이동)');
  if (cooldownLeft > 0) statusNotes.push(`재사용 대기 ${cooldownLeft}턴`);
  if (rider) statusNotes.push('아군 기물 탑승 중');
  if (rookLocksCount > 0) statusNotes.push(`시야 포착 ${rookLocksCount}기`);
  if (hasPendingSpawn) statusNotes.push('다음 턴 폰 생성 예정');
  if (gazeMaxTurns !== null) {
    statusNotes.push(gazeMaxTurns >= 1 ? 'LOOK 위험 (1턴 남음)' : 'LOOK 노출 중 (2턴)');
  }

  return (
    <div className="hover-card-preview-wrap">
      <div className={`spread-face spread-front ${tierClass}`} style={{ position: 'relative', inset: 'auto', flex: 1 }}>
        <div className={`spread-art-stage ${stageToneClass}`}>
          <span className={`spread-tier-bar ${tierClass}`} aria-hidden="true" />
          <span className="spread-corner-piece tnum">{squareToAlgebraic(piece.square)}</span>
          <span className={`spread-tier-pill ${tierClass} tnum`}>
            {augDef ? TIER_LABEL_MAP[tier] : 'GLOBAL'}
          </span>
          <div className="spread-piece-wrap">
            <MonolithPiece
              owner={piece.owner}
              type={piece.type}
              augmentId={augId ?? undefined}
              isMiniBishop={isMiniBishop}
            />
            <div className="spread-piece-shadow" />
          </div>
        </div>
        <div className="spread-divider" aria-hidden="true">
          <span className="spread-notch" />
        </div>
        <div className="spread-copy-stage">
          <div className="spread-name-row">
            <strong className="spread-card-name">
              {augDef?.name ?? miniDef?.name ?? 'LOOK 표적'}
            </strong>
            {augDef?.symmetricPair ? (
              <span className="spread-pair-tag tnum">자유 2기</span>
            ) : augId === PAWN_SUICIDE_ID ? (
              <span className="spread-pair-tag tnum">1기 한정</span>
            ) : null}
          </div>
          <p className="spread-card-desc">
            {augDef?.description ?? miniDef?.description ?? '룩의 직선 감시에 포착된 상태입니다.'}
          </p>
          {statusNotes.length > 0 && (
            <span className="inspector-meta tnum">{statusNotes.join(', ')}</span>
          )}
        </div>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  // Persisted craft preferences
  const [surface, setSurface] = useState<SurfaceMode>(() =>
    readStored('chesu_surface_v2', ['gray', 'light', 'dark'] as const, 'gray')
  );
  const [boardTheme, setBoardTheme] = useState<BoardThemeId>(() =>
    readStored('chesu_board', ['walnut', 'sage', 'slate'] as const, 'walnut')
  );
  const [pieceSet, setPieceSet] = useState<PieceSetId>(() =>
    readStored(
      'chesu_piece_set_v2',
      ['monolith', 'chessnut', 'cburnett', 'kosal'] as const,
      'monolith'
    )
  );
  const [moveSpeed, setMoveSpeed] = useState<MoveSpeed>(() =>
    readStored('chesu_move_speed', ['fast', 'normal', 'smooth', 'off'] as const, 'normal')
  );
  const [soundVolume, setSoundVolume] = useState<number>(() =>
    readStoredNumber('chesu_volume', 0.75)
  );
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoFlipLocal, setAutoFlipLocal] = useState(false);
  const [manualFlip, setManualFlip] = useState(false);

  const [bootRevealed, setBootRevealed] = useState(false);
  const [bootDone, setBootDone] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [screen, setScreen] = useState<'lobby' | 'game'>('lobby');
  const screenRef = useRef<'lobby' | 'game'>('lobby');
  screenRef.current = screen;
  const [crtTransition, setCrtTransition] = useState<'idle' | 'closing' | 'black' | 'opening'>('idle');
  const [motionReduced, setMotionReduced] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [profile, setProfile] = useState<PlayerProfileData>(() => loadPlayerProfile());
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [opponentProfile, setOpponentProfile] = useState<PlayerProfile | null>(null);
  const [matchFoundSignal, setMatchFoundSignal] = useState<MatchFoundSignal | null>(null);
  const [onlineErrorSignal, setOnlineErrorSignal] = useState<OnlineErrorSignal | null>(null);
  const [isShowcase, setIsShowcase] = useState<boolean>(
    () => typeof window !== 'undefined' && window.location.hash === '#showcase'
  );

  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setBootRevealed(true);
      sfx.playBootHum();
    }, 80);
    const t2 = window.setTimeout(() => {
      setBootDone(true);
    }, 820);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    const onHash = () => setIsShowcase(window.location.hash === '#showcase');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Sync theme attributes & localStorage
  useEffect(() => {
    document.documentElement.dataset.surface = surface;
    try {
      window.localStorage.setItem('chesu_surface_v2', surface);
    } catch {}
  }, [surface]);

  useEffect(() => {
    document.documentElement.dataset.board = boardTheme;
    try {
      window.localStorage.setItem('chesu_board', boardTheme);
    } catch {}
  }, [boardTheme]);

  useEffect(() => {
    try {
      window.localStorage.setItem('chesu_piece_set_v2', pieceSet);
    } catch {}
  }, [pieceSet]);

  useEffect(() => {
    try {
      window.localStorage.setItem('chesu_move_speed', moveSpeed);
    } catch {}
  }, [moveSpeed]);

  useEffect(() => {
    sfx.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    sfx.setVolume(soundVolume);
    try {
      window.localStorage.setItem('chesu_volume', String(soundVolume));
    } catch {}
  }, [soundVolume]);

  // Local mode state
  const [localState, setLocalState] = useState<GameState>(() =>
    createInitialState('classic-king-capture')
  );
  const localInitialMetaRef = useRef<{ globalId?: string; rngSeed: string }>({
    globalId: undefined,
    rngSeed: '',
  });
  if (!localInitialMetaRef.current.rngSeed) {
    localInitialMetaRef.current = {
      globalId: localState.globalVote?.augmentId,
      rngSeed: localState.rngSeed,
    };
  }
  const [localActions, setLocalActions] = useState<AuthoritativeAction[]>([]);
  const [localEvents, setLocalEvents] = useState<DomainEvent[]>([]);

  // Online mode state
  const wsClientRef = useRef<ChesuWsClient | null>(null);
  const [wsUrl, setWsUrl] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem('chesu_server_url');
      if (saved && saved.trim().length > 0) return saved.trim();
    } catch {}
    return BUILT_IN_SERVER_URL;
  });

  useEffect(() => {
    try {
      const trimmed = wsUrl.trim();
      if (!trimmed || trimmed === BUILT_IN_SERVER_URL) {
        window.localStorage.removeItem('chesu_server_url');
      } else {
        window.localStorage.setItem('chesu_server_url', trimmed);
      }
    } catch {}
  }, [wsUrl]);

  // Desktop launcher auto-updater state
  const isDesktop = useMemo(() => isDesktopRuntime(), []);
  const [updateState, setUpdateState] = useState<UpdateState>('idle');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateMandatory, setUpdateMandatory] = useState(false);
  const [updateStatusNote, setUpdateStatusNote] = useState<string | null>(null);
  const checkUpdateRef = useRef<
    ((opts?: { silent?: boolean; mandatoryOnFind?: boolean }) => Promise<void>) | null
  >(null);

  const runUpdateCheck = useCallback(
    async (opts?: { silent?: boolean; mandatoryOnFind?: boolean }) => {
      if (!isDesktop) {
        if (!opts?.silent) {
          setUpdateStatusNote('데스크톱 런처(.exe)에서 지원됩니다');
        }
        return;
      }
      setUpdateState('checking');
      setUpdateError(null);
      const res = await checkForLauncherUpdate();
      if (res.available && res.info) {
        setUpdateInfo(res.info);
        setUpdateState('available');
        setUpdateStatusNote(`v${res.info.version} 업데이트 가능`);
        if (opts?.mandatoryOnFind) setUpdateMandatory(true);
        setUpdateModalOpen(true);
        return;
      }
      if (res.reason === 'up-to-date') {
        setUpdateState('up-to-date');
        if (!opts?.silent) setUpdateStatusNote('최신 버전입니다');
      } else if (res.reason === 'error') {
        setUpdateState('error');
        if (!opts?.silent) setUpdateStatusNote('업데이트 서버 확인 실패');
      }
    },
    [isDesktop]
  );
  checkUpdateRef.current = runUpdateCheck;

  useEffect(() => {
    if (!isDesktop) return;
    void runUpdateCheck({ silent: true });
  }, [isDesktop, runUpdateCheck]);

  const handleStartUpdate = useCallback(async () => {
    setUpdateError(null);
    setUpdateProgress(null);
    setUpdateState('downloading');
    try {
      await downloadAndInstallUpdate(
        (prog) => setUpdateProgress(prog),
        () => setUpdateState('installing')
      );
    } catch (err) {
      setUpdateState('error');
      setUpdateError(
        err instanceof Error ? err.message : '업데이트 설치 중 오류가 발생했습니다.'
      );
    }
  }, []);
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('disconnected');
  const wsStatusRef = useRef<WsConnectionStatus>('disconnected');
  wsStatusRef.current = wsStatus;
  const [wsDetail, setWsDetail] = useState<string | null>(null);
  const pendingOnlineOpRef = useRef<{
    type: 'QUICK_MATCH' | 'CREATE_ROOM' | 'JOIN_ROOM';
    modeId?: string;
    roomCode?: string;
  } | null>(null);
  const matchSeqRef = useRef(0);
  const errSeqRef = useRef(0);
  const transitionTimersRef = useRef<number[]>([]);
  const ratedMatchRef = useRef<string | null>(null);
  const [selectedTc, setSelectedTc] = useState<TimeControlId>('5+3');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const roomCodeRef = useRef<string | null>(null);
  roomCodeRef.current = roomCode;
  const [onlineSeat, setOnlineSeat] = useState<Color | null>(null);
  const onlineSeatRef = useRef<Color | null>(null);
  onlineSeatRef.current = onlineSeat;
  const [isQueued, setIsQueued] = useState(false);
  const isQueuedRef = useRef(false);
  isQueuedRef.current = isQueued;
  const [opponentConnected, setOpponentConnected] = useState(false);
  const [opponentGraceEndsAtMs, setOpponentGraceEndsAtMs] = useState<number | null>(null);
  const [graceNowMs, setGraceNowMs] = useState<number>(() => Date.now());
  const [voteDeadlineAtMs, setVoteDeadlineAtMs] = useState<number | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [notebookTab, setNotebookTab] = useState<'moves' | 'chat'>('moves');
  const notebookTabRef = useRef<'moves' | 'chat'>('moves');
  notebookTabRef.current = notebookTab;
  const [unreadChat, setUnreadChat] = useState(false);
  const [deskChatInput, setDeskChatInput] = useState('');
  const [frontSpeechMessage, setFrontSpeechMessage] = useState<FrontSpeechBubble | null>(null);
  const speechTimerRef = useRef<number | null>(null);

  const [cameraView, setCameraView] = useState<'front' | 'desk'>('front');
  const [deskEntering, setDeskEntering] = useState(false);
  const prevCameraViewRef = useRef<'front' | 'desk'>('front');
  const cameraViewRef = useRef<'front' | 'desk'>('front');
  cameraViewRef.current = cameraView;

  useEffect(() => {
    const prev = prevCameraViewRef.current;
    prevCameraViewRef.current = cameraView;
    if (prev === 'front' && cameraView === 'desk') {
      setDeskEntering(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setDeskEntering(false));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setDeskEntering(false);
    return undefined;
  }, [cameraView]);
  const [wakeNonce, setWakeNonce] = useState(0);
  const [opponentLastMove, setOpponentLastMove] = useState<OpponentMoveSignal | null>(null);
  const oppMoveSeqRef = useRef(0);
  const [deskShakeTransform, setDeskShakeTransform] = useState<string | null>(null);
  const [endingRatingDelta, setEndingRatingDelta] = useState<{ from: number; to: number } | null>(
    null
  );
  const [leaveFading, setLeaveFading] = useState(false);
  const [resignArmed, setResignArmed] = useState(false);
  const [newGameArmed, setNewGameArmed] = useState(false);

  const deckAnchorRef = useRef<HTMLButtonElement | null>(null);
  const chatLogRef = useRef<HTMLDivElement | null>(null);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const [onlineState, setOnlineState] = useState<GameState>(() =>
    createInitialState('classic-king-capture')
  );
  const onlineVersionRef = useRef(0);
  onlineVersionRef.current = onlineState.version;
  const onlineInitialMetaRef = useRef<{ globalId?: string; rngSeed: string }>({
    globalId: undefined,
    rngSeed: '',
  });
  const [onlineActions, setOnlineActions] = useState<AuthoritativeAction[]>([]);
  const [onlineEvents, setOnlineEvents] = useState<DomainEvent[]>([]);
  const [clocks, setClocks] = useState<ClockSnapshot>({
    wMs: null,
    bMs: null,
    active: null,
  });
  const [clockSyncAtMs, setClockSyncAtMs] = useState<number>(() => performance.now());
  const [displayClocks, setDisplayClocks] = useState<ClockSnapshot>({
    wMs: null,
    bMs: null,
    active: null,
  });
  const [rematchStatusText, setRematchStatusText] = useState<string | null>(null);

  const [selectedChoiceIndex, setSelectedChoiceIndex] = useState<0 | 1 | 2 | null>(null);
  const [pickedTargetIds, setPickedTargetIds] = useState<PieceId[]>([]);
  const hoverStoreRef = useRef<ReturnType<typeof createHoverStore> | null>(null);
  if (!hoverStoreRef.current) {
    hoverStoreRef.current = createHoverStore();
  }
  const hoverStore = hoverStoreRef.current;
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isOnlineMatch = roomCode !== null && onlineSeat !== null;

  // History scrubbing index (null = live)
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [showResultBanner, setShowResultBanner] = useState(false);

  // Smooth local clock interpolation for active online games
  useEffect(() => {
    if (!isOnlineMatch || clocks.active === null) {
      setDisplayClocks(clocks);
      return;
    }

    const update = () => {
      const elapsed = Math.max(0, performance.now() - clockSyncAtMs);
      setDisplayClocks({
        wMs:
          clocks.wMs === null
            ? null
            : clocks.active === 'w'
              ? Math.max(0, clocks.wMs - elapsed)
              : clocks.wMs,
        bMs:
          clocks.bMs === null
            ? null
            : clocks.active === 'b'
              ? Math.max(0, clocks.bMs - elapsed)
              : clocks.bMs,
        active: clocks.active,
      });
    };

    update();
    const id = setInterval(update, 100);
    return () => clearInterval(id);
  }, [isOnlineMatch, clocks, clockSyncAtMs]);

  useEffect(() => {
    if (profile.profileCreated) {
      savePlayerProfile(profile);
    }
    wsClientRef.current?.setProfile({
      name: profile.id,
      rating: profile.rating,
      avatar: profile.avatar,
    });
  }, [profile]);

  useEffect(() => {
    wsClientRef.current?.setAutoReconnect(isOnlineMatch);
  }, [isOnlineMatch]);

  useEffect(() => {
    if (!opponentGraceEndsAtMs || opponentConnected) return;
    setGraceNowMs(Date.now());
    const id = window.setInterval(() => setGraceNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [opponentGraceEndsAtMs, opponentConnected]);

  const runCrtBoardTransition = useCallback((afterBlackout: () => void) => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    transitionTimersRef.current = [];
    setCrtTransition('closing');
    transitionTimersRef.current.push(
      window.setTimeout(() => {
        setCrtTransition('black');
        afterBlackout();
      }, 560)
    );
    transitionTimersRef.current.push(
      window.setTimeout(() => {
        setCrtTransition('opening');
      }, 800)
    );
    transitionTimersRef.current.push(
      window.setTimeout(() => {
        setCrtTransition('idle');
      }, 1280)
    );
  }, []);

  useEffect(() => {
    return () => {
      transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
      transitionTimersRef.current = [];
    };
  }, []);

  // Initialize WS client once
  useEffect(() => {
    const client = new ChesuWsClient();
    client.setProfile({
      name: profileRef.current.id,
      rating: profileRef.current.rating,
      avatar: profileRef.current.avatar,
    });
    wsClientRef.current = client;

    client.onReconnected = () => {
      if (roomCodeRef.current) {
        client.send({
          type: 'RECONNECT_ROOM',
          roomCode: roomCodeRef.current,
          sessionId: client.sessionId,
          lastVersion: onlineVersionRef.current,
        });
      }
    };

    client.onStatusChange = (status, detail) => {
      setWsStatus(status);
      if (detail) setWsDetail(detail);
      else if (status === 'connected') setWsDetail(null);
      if (status === 'disconnected') {
        const hadActiveQueueOrOp = Boolean(pendingOnlineOpRef.current) || isQueuedRef.current;
        setIsQueued(false);
        if (hadActiveQueueOrOp) {
          pendingOnlineOpRef.current = null;
          setOnlineErrorSignal({
            seq: ++errSeqRef.current,
            message: detail || '서버 연결이 끊어졌습니다.',
          });
        }
      } else if (status === 'error') {
        pendingOnlineOpRef.current = null;
        setOnlineErrorSignal({
          seq: ++errSeqRef.current,
          message: detail || '서버에 연결할 수 없습니다.',
        });
      }
    };

    client.onMessage = (msg: ServerMessage) => {
      switch (msg.type) {
        case 'HELLO_OK':
          setWsDetail(null);
          if (pendingOnlineOpRef.current) {
            const op = pendingOnlineOpRef.current;
            pendingOnlineOpRef.current = null;
            if (op.type === 'QUICK_MATCH' && op.modeId) {
              client.send({
                type: 'QUICK_MATCH',
                timeControlId: selectedTcRef.current,
                modeId: op.modeId,
              });
            } else if (op.type === 'CREATE_ROOM' && op.modeId) {
              client.send({
                type: 'CREATE_ROOM',
                timeControlId: selectedTcRef.current,
                modeId: op.modeId,
              });
            } else if (op.type === 'JOIN_ROOM' && op.roomCode) {
              client.send({ type: 'JOIN_ROOM', roomCode: op.roomCode });
            }
          }
          break;
        case 'HELLO_REJECT':
          pendingOnlineOpRef.current = null;
          setWsDetail(msg.message);
          setToastMsg(msg.message);
          setOnlineErrorSignal({ seq: ++errSeqRef.current, message: msg.message });
          if (
            msg.code === 'CLIENT_UPDATE_REQUIRED' ||
            msg.code === 'RULESET_MISMATCH'
          ) {
            void checkUpdateRef.current?.({
              silent: true,
              mandatoryOnFind: true,
            });
          }
          break;
        case 'ROOM_CREATED':
          setRoomCode(msg.roomCode);
          setOnlineSeat(msg.seat);
          setOpponentProfile(null);
          setOpponentConnected(false);
          setOnlineState(createInitialState('classic-king-capture'));
          setOnlineActions([]);
          setOnlineEvents([]);
          setClocks({ wMs: null, bMs: null, active: null });
          setRematchStatusText(null);
          setHistoryIndex(null);
          setWsDetail(null);
          break;
        case 'QUEUED_FOR_MATCH':
          setIsQueued(true);
          setWsDetail(null);
          break;
        case 'QUICK_MATCH_CANCELLED':
          setIsQueued(false);
          break;
        case 'MATCH_READY': {
          const rawOpp = msg.seat === 'w' ? msg.players.bProfile : msg.players.wProfile;
          const opp: PlayerProfile = rawOpp ?? { name: 'PLAYER', rating: 1200 };
          setIsQueued(false);
          setRoomCode(msg.roomCode);
          setOnlineSeat(msg.seat);
          setOpponentProfile(opp);
          onlineInitialMetaRef.current = {
            globalId: msg.initialState.globalVote?.augmentId,
            rngSeed: msg.initialState.rngSeed,
          };
          setOnlineState(msg.initialState);
          setOnlineActions([]);
          setOnlineEvents([]);
          setClocks(msg.clocks);
          setClockSyncAtMs(performance.now());
          setOpponentConnected(
            msg.seat === 'w' ? msg.players.bConnected : msg.players.wConnected
          );
          setOpponentGraceEndsAtMs(null);
          setVoteDeadlineAtMs(
            msg.voteDeadlineAtMs ??
              (msg.initialState.phase === 'GLOBAL_VOTE' ? Date.now() + 20_000 : null)
          );
          setChatMessages([]);
          setUnreadChat(false);
          setFrontSpeechMessage(null);
          setPickedTargetIds([]);
          setEndingRatingDelta(null);
          setCameraView('front');
          setWakeNonce((n) => n + 1);
          setRematchStatusText(null);
          setHistoryIndex(null);
          setWsDetail(null);
          setManualFlip(false);
          if (screenRef.current === 'lobby') {
            setMatchFoundSignal({
              seq: ++matchSeqRef.current,
              opponent: opp,
              modeId: msg.modeId,
            });
          }
          break;
        }
        case 'ENVELOPE_COMMITTED':
          setOnlineState((prev) => {
            const res = reduceGameState(prev, msg.envelope.action);
            return res.ok ? res.state : prev;
          });
          setOnlineActions((prev) => [...prev, msg.envelope.action]);
          setOnlineEvents(msg.envelope.events);
          setClocks(msg.envelope.clocks);
          setClockSyncAtMs(performance.now());
          setHistoryIndex(null);
          break;
        case 'STATE_HYDRATE': {
          const rawOpp = msg.seat === 'w' ? msg.players.bProfile : msg.players.wProfile;
          if (rawOpp) setOpponentProfile(rawOpp);
          setRoomCode(msg.roomCode);
          setOnlineSeat(msg.seat);
          onlineInitialMetaRef.current = {
            globalId:
              msg.state.usedGlobalAugments[0] ?? msg.state.globalVote?.augmentId,
            rngSeed: msg.state.rngSeed,
          };
          setOnlineState(msg.state);
          setOnlineActions(
            msg.actionLog ??
              msg.state.history.map((h) => ({
                type: 'MOVE' as const,
                actor: h.actor,
                pieceId: h.pieceId,
                to: h.to,
                promotion: h.promotion,
              }))
          );
          setOnlineEvents([]);
          setClocks(msg.clocks);
          setClockSyncAtMs(performance.now());
          setOpponentConnected(
            msg.seat === 'w' ? msg.players.bConnected : msg.players.wConnected
          );
          setOpponentGraceEndsAtMs(msg.opponentGraceEndsAtMs ?? null);
          setVoteDeadlineAtMs(msg.voteDeadlineAtMs ?? null);
          setChatMessages(msg.chatHistory ?? []);
          setHistoryIndex(null);
          break;
        }
        case 'CLOCK_TICK':
          setClocks(msg.clocks);
          setClockSyncAtMs(performance.now());
          break;
        case 'OPPONENT_STATUS':
          setOpponentConnected(msg.connected);
          setOpponentGraceEndsAtMs(msg.connected ? null : (msg.graceEndsAtMs ?? null));
          break;
        case 'CHAT_MESSAGE': {
          const incoming = msg.message;
          setChatMessages((prev) => [...prev.slice(-79), incoming]);
          if (incoming.seat !== onlineSeatRef.current) {
            if (notebookTabRef.current !== 'chat') {
              setUnreadChat(true);
            }
            if (speechTimerRef.current !== null) {
              window.clearTimeout(speechTimerRef.current);
            }
            setFrontSpeechMessage({
              id: incoming.id,
              text: incoming.text,
              senderName: incoming.author,
            });
            speechTimerRef.current = window.setTimeout(() => {
              setFrontSpeechMessage(null);
            }, 4200);
          }
          break;
        }
        case 'REMATCH_STATUS':
          if (msg.requestedBy !== onlineSeatRef.current) {
            setRematchStatusText('상대가 재대국을 요청함');
          } else {
            setRematchStatusText('재대국 수락 대기 중');
          }
          break;
        case 'COMMAND_REJECTED':
          setWsDetail(`요청 거부: ${msg.reason}`);
          setToastMsg(`요청 거부: ${msg.reason}`);
          break;
        case 'ERROR':
          setWsDetail(msg.message);
          setToastMsg(msg.message);
          setOnlineErrorSignal({ seq: ++errSeqRef.current, message: msg.message });
          break;
      }
    };

    return () => {
      client.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  const activeLiveState = isOnlineMatch ? onlineState : localState;
  const activeActions = isOnlineMatch ? onlineActions : localActions;
  const activeEvents = isOnlineMatch ? onlineEvents : localEvents;

  useEffect(() => {
    setSelectedChoiceIndex(null);
    setPickedTargetIds([]);
  }, [activeLiveState.version, activeLiveState.phase]);

  useEffect(() => {
    setPickedTargetIds([]);
  }, [selectedChoiceIndex]);

  useEffect(() => {
    if (!resignArmed) return;
    const t = window.setTimeout(() => setResignArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [resignArmed]);

  useEffect(() => {
    if (!newGameArmed) return;
    const t = window.setTimeout(() => setNewGameArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [newGameArmed]);

  useEffect(() => {
    setResignArmed(false);
    setNewGameArmed(false);
  }, [activeLiveState.phase, activeLiveState.version]);

  // Delay result banner subtly after King Capture so capture fade resolves clearly
  useEffect(() => {
    if (activeLiveState.phase !== 'GAME_OVER') {
      setShowResultBanner(false);
      return;
    }
    const delay = activeLiveState.result?.reason === 'KING_CAPTURED' ? 320 : 100;
    const t = setTimeout(() => setShowResultBanner(true), delay);
    return () => clearTimeout(t);
  }, [activeLiveState.phase, activeLiveState.result?.reason]);

  const isScrubbing =
    historyIndex !== null && historyIndex < activeLiveState.history.length;

  const displayedState = useMemo(() => {
    if (!isScrubbing || historyIndex === null) return activeLiveState;
    const meta = isOnlineMatch ? onlineInitialMetaRef.current : localInitialMetaRef.current;
    const gId = meta.globalId;
    const seed = meta.rngSeed || activeLiveState.rngSeed;
    if (historyIndex === 0) {
      const firstRecord = activeLiveState.history[0];
      const baseVer = firstRecord?.stateVersion ? Math.max(0, firstRecord.stateVersion - 1) : 0;
      if (baseVer > 0 && activeActions.length >= baseVer) {
        const replayed = replayActions(activeLiveState.modeId, activeActions.slice(0, baseVer), gId, seed);
        if (replayed.ok) return replayed.state;
      }
      return createInitialState(activeLiveState.modeId, gId, seed);
    }
    const rec = activeLiveState.history[historyIndex - 1];
    const targetVer = rec?.stateVersion ?? historyIndex;
    if (activeActions.length < targetVer) return activeLiveState;
    const replayed = replayActions(activeLiveState.modeId, activeActions.slice(0, targetVer), gId, seed);
    return replayed.ok ? replayed.state : activeLiveState;
  }, [isScrubbing, historyIndex, isOnlineMatch, activeLiveState, activeActions]);

  const selectedTcRef = useRef<TimeControlId>(selectedTc);
  selectedTcRef.current = selectedTc;

  // Elo Rating update once per finished online match
  useEffect(() => {
    if (!isOnlineMatch || !roomCode || !onlineSeat) return;
    if (onlineState.phase !== 'GAME_OVER' || !onlineState.result) return;
    const key = `${roomCode}:${onlineState.rngSeed}`;
    if (ratedMatchRef.current === key) return;
    ratedMatchRef.current = key;

    const winner = onlineState.result.winner;
    const outcome: 'win' | 'loss' | 'draw' =
      winner === null ? 'draw' : winner === onlineSeat ? 'win' : 'loss';
    setProfile((prev) => {
      const next = applyEloOutcome(prev, opponentProfile?.rating ?? 1200, outcome);
      setEndingRatingDelta({ from: prev.rating, to: next.rating });
      return next;
    });
  }, [isOnlineMatch, roomCode, onlineSeat, onlineState.phase, onlineState.result, onlineState.rngSeed, opponentProfile?.rating]);

  // Global desktop shortcuts (ignore while typing in inputs/contenteditable or while in lobby)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (screenRef.current === 'lobby') return;
      const tgt = ev.target;
      if (
        tgt instanceof HTMLInputElement ||
        tgt instanceof HTMLTextAreaElement ||
        (tgt instanceof HTMLElement && tgt.isContentEditable)
      ) {
        return;
      }

      if (ev.key === 'Escape') {
        setSettingsOpen(false);
        return;
      }

      if (
        (ev.key === 'w' || ev.key === 'W') &&
        activeLiveState.phase !== 'GLOBAL_VOTE' &&
        activeLiveState.phase !== 'GAME_OVER' &&
        activeLiveState.phase !== 'TICKET_CHOICE'
      ) {
        ev.preventDefault();
        setCameraView('front');
        return;
      }

      if (
        (ev.key === 's' || ev.key === 'S') &&
        cameraViewRef.current === 'front' &&
        activeLiveState.phase !== 'GLOBAL_VOTE' &&
        activeLiveState.phase !== 'GAME_OVER'
      ) {
        ev.preventDefault();
        setCameraView('desk');
        return;
      }

      if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        setManualFlip((v) => !v);
        return;
      }
      if (ev.key === 'm' || ev.key === 'M') {
        ev.preventDefault();
        setSoundEnabled((v) => !v);
        return;
      }

      const total = activeLiveState.history.length;
      if (total === 0) return;
      const curr = historyIndex ?? total;

      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setHistoryIndex(Math.max(0, curr - 1));
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        const next = curr + 1;
        setHistoryIndex(next >= total ? null : next);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        setHistoryIndex(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        setHistoryIndex(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLiveState.history.length, historyIndex]);

  const flipped = useMemo(() => {
    if (isOnlineMatch) {
      const baseFlip = onlineSeat === 'b';
      return manualFlip ? !baseFlip : baseFlip;
    }
    const auto = autoFlipLocal && displayedState.turn === 'b';
    return manualFlip ? !auto : auto;
  }, [isOnlineMatch, onlineSeat, manualFlip, autoFlipLocal, displayedState.turn]);

  const legalDestinations = useMemo(
    () => getDestinationsMap(displayedState, displayedState.turn),
    [displayedState]
  );

  const handleMove = useCallback(
    (
      pieceId: PieceId,
      to: Square,
      promotion?: PromotionType,
      variant?: MoveVariant
    ) => {
      if (!isOnlineMatch) {
        const action: AuthoritativeAction = {
          type: 'MOVE',
          actor: localState.turn,
          pieceId,
          to,
          promotion,
          variant,
        };
        const res = reduceGameState(localState, action);
        if (res.ok) {
          setLocalState(res.state);
          setLocalActions((prev) => [...prev, action]);
          setLocalEvents(res.events);
          setHistoryIndex(null);
        }
        return;
      }

      if (!roomCode || !wsClientRef.current) return;
      const client = wsClientRef.current;
      client.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: client.nextAckId(),
        command: { type: 'MOVE', pieceId, to, promotion, variant },
      });
    },
    [isOnlineMatch, localState, roomCode]
  );

  const handleVoteGlobal = useCallback(
    (actor: Color, agree: boolean) => {
      if (!isOnlineMatch) {
        const action: AuthoritativeAction = {
          type: 'VOTE_GLOBAL_AUGMENT',
          actor,
          agree,
        };
        const res = reduceGameState(localState, action);
        if (res.ok) {
          setLocalState(res.state);
          setLocalActions((prev) => [...prev, action]);
          setLocalEvents(res.events);
          setHistoryIndex(null);
        }
        return;
      }
      if (!roomCode || !wsClientRef.current) return;
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: { type: 'VOTE_GLOBAL_AUGMENT', agree, actor },
      });
    },
    [isOnlineMatch, localState, roomCode]
  );

  const handleStartDraft = useCallback(() => {
    if (!isOnlineMatch) {
      if (localState.phase !== 'MAIN_TURN') return;
      const actor = localState.turn;
      const hasFree = localState.freeTickets[actor] > 0;
      const source = hasFree ? 'OPENING_FREE' : 'TICKET';
      const offers = rollDraftOffers(localState, actor, 3, undefined, source);
      if (offers.length === 0) return;

      const action: AuthoritativeAction = {
        type: 'OPEN_DRAFT',
        actor,
        source,
        offers,
      };
      const res = reduceGameState(localState, action);
      if (res.ok) {
        setLocalState(res.state);
        setLocalActions((prev) => [...prev, action]);
        setLocalEvents(res.events);
        setHistoryIndex(null);
      }
      return;
    }

    if (!roomCode || !wsClientRef.current) return;
    wsClientRef.current.send({
      type: 'SEND_COMMAND',
      roomCode,
      ackId: wsClientRef.current.nextAckId(),
      command: { type: 'START_TICKET_DRAFT' },
    });
  }, [isOnlineMatch, localState, roomCode]);

  const handleSelectAugmentTarget = useCallback(
    (targetPieceId: PieceId) => {
      if (selectedChoiceIndex === null) return;
      const pickedOffer = activeLiveState.pendingDraft?.offers[selectedChoiceIndex];
      const def = pickedOffer ? getAugment(pickedOffer.augmentId) : undefined;
      const eligibleCount =
        pickedOffer && activeLiveState.pendingDraft
          ? getEligibleAugmentTargets(
              activeLiveState,
              activeLiveState.pendingDraft.player,
              pickedOffer.augmentId
            ).length
          : 0;

      if (pickedTargetIds.includes(targetPieceId)) {
        sfx.playCardDeal(0);
        setPickedTargetIds((prev) => prev.filter((id) => id !== targetPieceId));
        return;
      }

      if (def?.symmetricPair && eligibleCount >= 2 && pickedTargetIds.length === 0) {
        sfx.playCardSelect();
        setPickedTargetIds([targetPieceId]);
        return;
      }

      const primaryId = pickedTargetIds[0] ?? targetPieceId;
      const secondaryId = pickedTargetIds[0] ? targetPieceId : undefined;

      if (!isOnlineMatch) {
        if (!localState.pendingDraft) return;
        const action: AuthoritativeAction = {
          type: 'APPLY_AUGMENT',
          actor: localState.pendingDraft.player,
          choiceIndex: selectedChoiceIndex,
          targetPieceId: primaryId,
          secondaryTargetPieceId: secondaryId,
        };
        const res = reduceGameState(localState, action);
        if (res.ok) {
          setLocalState(res.state);
          setLocalActions((prev) => [...prev, action]);
          setLocalEvents(res.events);
          setSelectedChoiceIndex(null);
          setPickedTargetIds([]);
          setHistoryIndex(null);
        }
        return;
      }

      if (!roomCode || !wsClientRef.current) return;
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: {
          type: 'PICK_AUGMENT',
          choiceIndex: selectedChoiceIndex,
          targetPieceId: primaryId,
          secondaryTargetPieceId: secondaryId,
        },
      });
      setPickedTargetIds([]);
    },
    [
      activeLiveState,
      isOnlineMatch,
      localState,
      pickedTargetIds,
      roomCode,
      selectedChoiceIndex,
    ]
  );

  const handlePassDraft = useCallback(() => {
    if (!isOnlineMatch) {
      if (!localState.pendingDraft) return;
      const action: AuthoritativeAction = {
        type: 'PASS_DRAFT',
        actor: localState.pendingDraft.player,
      };
      const res = reduceGameState(localState, action);
      if (res.ok) {
        setLocalState(res.state);
        setLocalActions((prev) => [...prev, action]);
        setLocalEvents(res.events);
        setSelectedChoiceIndex(null);
        setPickedTargetIds([]);
      }
      return;
    }

    if (!roomCode || !wsClientRef.current) return;
    wsClientRef.current.send({
      type: 'SEND_COMMAND',
      roomCode,
      ackId: wsClientRef.current.nextAckId(),
      command: { type: 'PASS_DRAFT' },
    });
  }, [isOnlineMatch, localState, roomCode]);

  const handleVoteTimeout = useCallback(() => {
    if (!isOnlineMatch) {
      let curState = localState;
      const addedActions: AuthoritativeAction[] = [];
      let lastEvents: DomainEvent[] = [];
      let changed = false;

      for (const seat of ['w', 'b'] as const) {
        if (
          curState.phase === 'GLOBAL_VOTE' &&
          curState.globalVote &&
          curState.globalVote.votes[seat] === null
        ) {
          const action: AuthoritativeAction = {
            type: 'VOTE_GLOBAL_AUGMENT',
            actor: seat,
            agree: false,
          };
          const res = reduceGameState(curState, action);
          if (res.ok) {
            curState = res.state;
            addedActions.push(action);
            lastEvents = res.events;
            changed = true;
          }
        }
      }
      if (changed) {
        setLocalState(curState);
        setLocalActions((prev) => [...prev, ...addedActions]);
        setLocalEvents(lastEvents);
        setHistoryIndex(null);
      }
      return;
    }

    if (
      roomCode &&
      wsClientRef.current &&
      onlineSeat &&
      onlineState.phase === 'GLOBAL_VOTE' &&
      onlineState.globalVote &&
      onlineState.globalVote.votes[onlineSeat] === null
    ) {
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: { type: 'VOTE_GLOBAL_AUGMENT', agree: false, actor: onlineSeat },
      });
    }
  }, [isOnlineMatch, localState, onlineSeat, onlineState.globalVote, onlineState.phase, roomCode]);

  const handleNewLocalGame = useCallback(() => {
    const nextInit = createInitialState(localState.modeId);
    localInitialMetaRef.current = {
      globalId: nextInit.globalVote?.augmentId,
      rngSeed: nextInit.rngSeed,
    };
    setLocalState(nextInit);
    setLocalActions([]);
    setLocalEvents([]);
    setHistoryIndex(null);
    setShowResultBanner(false);
    setSelectedChoiceIndex(null);
    setPickedTargetIds([]);
    setChatMessages([]);
    setUnreadChat(false);
    setFrontSpeechMessage(null);
    setEndingRatingDelta(null);
    setCameraView('front');
    setWakeNonce((n) => n + 1);
    setVoteDeadlineAtMs(nextInit.phase === 'GLOBAL_VOTE' ? Date.now() + 20_000 : null);
  }, [localState.modeId]);

  const dispatchLobbyOnlineOp = useCallback(
    (op: {
      type: 'QUICK_MATCH' | 'CREATE_ROOM' | 'JOIN_ROOM';
      modeId?: string;
      roomCode?: string;
    }) => {
      const client = wsClientRef.current;
      if (!client) return;
      client.setProfile({
        name: profileRef.current.id,
        rating: profileRef.current.rating,
        avatar: profileRef.current.avatar,
      });
      if (wsStatusRef.current === 'connected') {
        if (op.type === 'QUICK_MATCH' && op.modeId) {
          client.send({
            type: 'QUICK_MATCH',
            timeControlId: selectedTcRef.current,
            modeId: op.modeId,
          });
        } else if (op.type === 'CREATE_ROOM' && op.modeId) {
          client.send({
            type: 'CREATE_ROOM',
            timeControlId: selectedTcRef.current,
            modeId: op.modeId,
          });
        } else if (op.type === 'JOIN_ROOM' && op.roomCode) {
          client.send({ type: 'JOIN_ROOM', roomCode: op.roomCode });
        }
        return;
      }
      if (wsStatusRef.current !== 'connecting') {
        client.connect(wsUrl);
      }
      pendingOnlineOpRef.current = op;
    },
    [wsUrl]
  );

  const handleReturnToLobby = useCallback(() => {
    if (roomCode) {
      wsClientRef.current?.send({ type: 'LEAVE_ROOM', roomCode });
    }
    pendingOnlineOpRef.current = null;
    setRoomCode(null);
    setOnlineSeat(null);
    setOpponentProfile(null);
    setOpponentConnected(false);
    setOpponentGraceEndsAtMs(null);
    setIsQueued(false);
    setOnlineState(createInitialState('classic-king-capture'));
    setOnlineActions([]);
    setOnlineEvents([]);
    setChatMessages([]);
    setUnreadChat(false);
    setFrontSpeechMessage(null);
    setEndingRatingDelta(null);
    setRematchStatusText(null);
    setMatchFoundSignal(null);
    setSettingsOpen(false);
    setScreen('lobby');
  }, [roomCode]);

  const handleLeaveWithFade = useCallback(() => {
    setLeaveFading(true);
    sfx.playLampSwitch(false);
    window.setTimeout(() => {
      handleReturnToLobby();
      setLeaveFading(false);
    }, 460);
  }, [handleReturnToLobby]);

  const handleSendChat = useCallback(
    (rawText: string) => {
      const trimmed = rawText.trim().slice(0, 160);
      if (!trimmed) return;
      if (isOnlineMatch && roomCode && wsClientRef.current) {
        wsClientRef.current.send({
          type: 'CHAT_SEND',
          roomCode,
          text: trimmed,
        });
        return;
      }
      const actor: Color = activeLiveState.turn;
      const author = actor === 'w' ? profileRef.current.id : '상대';
      const msg: ChatMessage = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        author,
        seat: actor,
        text: trimmed,
        timestampMs: Date.now(),
      };
      setChatMessages((prev) => [...prev.slice(-79), msg]);
      if (speechTimerRef.current !== null) {
        window.clearTimeout(speechTimerRef.current);
      }
      setFrontSpeechMessage({
        id: msg.id,
        text: msg.text,
        senderName: msg.author,
      });
      speechTimerRef.current = window.setTimeout(() => {
        setFrontSpeechMessage(null);
      }, 4200);
    },
    [activeLiveState.turn, isOnlineMatch, roomCode]
  );

  const handleResign = useCallback(() => {
    if (!isOnlineMatch) {
      const action: AuthoritativeAction = { type: 'RESIGN', actor: localState.turn };
      const res = reduceGameState(localState, action);
      if (res.ok) {
        setLocalState(res.state);
        setLocalActions((prev) => [...prev, action]);
        setLocalEvents(res.events);
      }
      return;
    }
    if (roomCode && wsClientRef.current) {
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: { type: 'RESIGN' },
      });
    }
  }, [isOnlineMatch, localState, roomCode]);

  const handleOfferDraw = useCallback(() => {
    if (!isOnlineMatch) {
      const action: AuthoritativeAction = { type: 'OFFER_DRAW', actor: localState.turn };
      const res = reduceGameState(localState, action);
      if (res.ok) {
        setLocalState(res.state);
        setLocalActions((prev) => [...prev, action]);
      }
      return;
    }
    if (roomCode && wsClientRef.current) {
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: { type: 'OFFER_DRAW' },
      });
    }
  }, [isOnlineMatch, localState, roomCode]);

  const handleAcceptDraw = useCallback(() => {
    if (!isOnlineMatch) {
      const action: AuthoritativeAction = { type: 'DRAW_AGREED' };
      const res = reduceGameState(localState, action);
      if (res.ok) {
        setLocalState(res.state);
        setLocalActions((prev) => [...prev, action]);
        setLocalEvents(res.events);
      }
      return;
    }
    if (roomCode && wsClientRef.current) {
      wsClientRef.current.send({
        type: 'SEND_COMMAND',
        roomCode,
        ackId: wsClientRef.current.nextAckId(),
        command: { type: 'ACCEPT_DRAW' },
      });
    }
  }, [isOnlineMatch, localState, roomCode]);

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const capturedSummary = useMemo(
    () => getCapturedPiecesSummary(displayedState),
    [displayedState]
  );

  const activePendingDraft =
    !isScrubbing && activeLiveState.phase === 'TICKET_CHOICE'
      ? activeLiveState.pendingDraft
      : null;

  const canControlDraft = Boolean(
    activePendingDraft &&
      (!isOnlineMatch || activePendingDraft.player === onlineSeat)
  );

  const selectedOffer =
    activePendingDraft && selectedChoiceIndex !== null
      ? activePendingDraft.offers[selectedChoiceIndex]
      : null;

  const targetingAugmentId =
    canControlDraft && selectedOffer ? selectedOffer.augmentId : null;

  const eligibleTargetIds = useMemo(() => {
    if (!targetingAugmentId || !activePendingDraft) return [];
    return getEligibleAugmentTargets(
      activeLiveState,
      activePendingDraft.player,
      targetingAugmentId
    );
  }, [targetingAugmentId, activePendingDraft, activeLiveState]);

  const activeTurnPlayer = activeLiveState.turn;
  const hasFreeTicketReady = activeLiveState.freeTickets[activeTurnPlayer] > 0;
  const hasAnyTicketReady =
    hasFreeTicketReady || activeLiveState.tickets[activeTurnPlayer] > 0;

  const canOpenDraft =
    !isScrubbing &&
    activeLiveState.phase === 'MAIN_TURN' &&
    hasAnyTicketReady &&
    (!isOnlineMatch ||
      (wsStatus === 'connected' &&
        roomCode !== null &&
        onlineSeat === activeTurnPlayer &&
        opponentConnected)) &&
    getEligibleDraftAugmentIds(activeLiveState, activeTurnPlayer).length > 0;

  const isBoardInteractive =
    !isScrubbing &&
    !targetingAugmentId &&
    (!isOnlineMatch
      ? localState.phase === 'MAIN_TURN'
      : wsStatus === 'connected' &&
        roomCode !== null &&
        onlineSeat !== null &&
        onlineState.phase === 'MAIN_TURN' &&
        opponentConnected);

  const allowedColor: Color | 'both' | null = isOnlineMatch ? onlineSeat : 'both';
  const activeChain = !isScrubbing ? activeLiveState.activeChain : null;
  const isMyChain = !isOnlineMatch || (activeChain && activeChain.owner === onlineSeat);
  const activeChainCopy =
    activeChain?.kind === 'EDGERUNNER_STEP2'
      ? isMyChain
        ? '엣지러너 · 대각선 2번째 이동을 선택하세요'
        : '상대가 엣지러너 2번째 이동을 선택하는 중...'
      : activeChain?.kind === 'COWBOY_SHOT'
        ? isMyChain
          ? '카우보이 장전 · 제자리 사격 대상을 선택하세요'
          : '상대가 카우보이 사격 대상을 선택하는 중...'
        : activeChain?.kind === 'LEADERSHIP_PUSH'
          ? isMyChain
            ? '리더십 · 아군 기물이 강제 이동할 칸을 선택하세요'
            : '상대가 리더십 강제 이동을 선택하는 중...'
          : null;
  const isTrueEquality = hasGlobalAugment(displayedState, GLOBAL_TRUE_EQUALITY_ID);
  const handleHoverPiece = useCallback(
    (pid: PieceId | null) => {
      hoverStore.set(pid);
    },
    [hoverStore]
  );

  // Track opponent moves while looking at Front View to trigger left/right arm reach
  const lastTrackedPlyRef = useRef<number>(0);
  useEffect(() => {
    const ply = activeLiveState.history.length;
    if (ply <= lastTrackedPlyRef.current) {
      lastTrackedPlyRef.current = ply;
      return;
    }
    lastTrackedPlyRef.current = ply;
    if (screenRef.current !== 'game' || cameraViewRef.current !== 'front') return;
    const rec = activeLiveState.history[ply - 1];
    if (!rec || rec.entryKind !== 'MOVE') return;
    const opponentColor: Color = isOnlineMatch
      ? onlineSeat === 'w'
        ? 'b'
        : 'w'
      : topColor;
    if (rec.actor !== opponentColor) return;
    const f = fileOf(rec.to);
    const col = flipped ? 7 - f : f;
    const side: 'left' | 'right' = col < 4 ? 'left' : 'right';
    const piece = activeLiveState.pieces[rec.pieceId];
    setOpponentLastMove({
      seq: ++oppMoveSeqRef.current,
      side,
      pieceType: piece?.type ?? 'P',
    });
  }, [activeLiveState.history, activeLiveState.pieces, flipped, isOnlineMatch, onlineSeat, topColor]);

  // Auto-scroll chat log when messages arrive on chat tab
  useEffect(() => {
    if (notebookTab === 'chat' && chatLogRef.current) {
      chatLogRef.current.scrollTop = chatLogRef.current.scrollHeight;
    }
  }, [chatMessages.length, notebookTab]);

  // Move pairs for left Stitched Notebook
  const movePairs = useMemo(() => {
    type RowEntry = { ply: number; san: string; isAugment: boolean };
    const pairs: {
      roundNum: number;
      white?: RowEntry;
      black?: RowEntry;
    }[] = [];
    for (const h of activeLiveState.history) {
      const entry: RowEntry = {
        ply: h.ply,
        san: h.san,
        isAugment: h.entryKind === 'AUGMENT',
      };
      const last = pairs[pairs.length - 1];
      if (h.actor === 'w') {
        pairs.push({ roundNum: h.round, white: entry });
      } else if (last && last.roundNum === h.round && !last.black) {
        last.black = entry;
      } else {
        pairs.push({ roundNum: h.round, black: entry });
      }
    }
    return pairs;
  }, [activeLiveState.history]);

  const activeGameMode = useMemo(
    () => getGameMode(activeLiveState.modeId),
    [activeLiveState.modeId]
  );
  const showDeckEconomy = activeGameMode.augmentPool.length > 0;
  const nextTicketRounds = roundsUntilNextTicket(activeLiveState);
  const activeGlobalDef = useMemo(() => {
    const id = displayedState.usedGlobalAugments[0];
    return id ? getAugment(id) : undefined;
  }, [displayedState.usedGlobalAugments]);

  const totalPlies = activeLiveState.history.length;
  const activePly = historyIndex ?? totalPlies;
  const incomingDrawOffer =
    !isScrubbing &&
    activeLiveState.phase === 'MAIN_TURN' &&
    activeLiveState.drawOfferFrom !== null &&
    (!isOnlineMatch || activeLiveState.drawOfferFrom !== onlineSeat);

  const graceRemainingSec =
    opponentGraceEndsAtMs && !opponentConnected
      ? Math.max(0, Math.ceil((opponentGraceEndsAtMs - graceNowMs) / 1000))
      : null;

  const endingMeta = useMemo(() => {
    if (isScrubbing || activeLiveState.phase !== 'GAME_OVER' || !activeLiveState.result || !showResultBanner) {
      return null;
    }
    const result = activeLiveState.result;
    const viewerSide: Color = isOnlineMatch && onlineSeat ? onlineSeat : bottomColor;
    const outcome: EndingOutcome =
      result.winner === null
        ? 'draw'
        : result.winner === viewerSide
          ? 'victory'
          : 'defeat';
    const headline = outcome === 'victory' ? '승리' : outcome === 'defeat' ? '패배' : '무승부';
    const copy = getResultCopy(result);
    return {
      outcome,
      headline,
      reasonLabel: copy?.reason ?? '',
    };
  }, [
    isScrubbing,
    activeLiveState.phase,
    activeLiveState.result,
    showResultBanner,
    isOnlineMatch,
    onlineSeat,
    bottomColor,
  ]);

  if (isShowcase) {
    return (
      <ShowcaseGallery
        onExit={() => {
          window.location.hash = '';
          setIsShowcase(false);
        }}
      />
    );
  }

  return (
    <>
      {!bootDone && (
        <div
          id="bootVeil"
          className={bootRevealed ? 'is-revealed' : undefined}
          aria-hidden="true"
        />
      )}

      {!profile.profileCreated ? (
        <FirstLaunchProfile
          initialProfile={profile}
          onComplete={(completed) => {
            savePlayerProfile(completed);
            setProfile(completed);
            wsClientRef.current?.setProfile({
              name: completed.id,
              rating: completed.rating,
              avatar: completed.avatar,
            });
          }}
        />
      ) : screen === 'lobby' ? (
        <LobbyShell
          profile={profile}
          onChangeProfileId={(nextId) => setProfile((prev) => ({ ...prev, id: nextId }))}
          onChangeProfileAvatar={(nextAvatar) =>
            setProfile((prev) => ({ ...prev, avatar: nextAvatar }))
          }
          surface={surface}
          boardTheme={boardTheme}
          pieceSet={pieceSet}
          moveSpeed={moveSpeed}
          soundVolume={soundVolume}
          soundEnabled={soundEnabled}
          autoFlipLocal={autoFlipLocal}
          motionReduced={motionReduced}
          onChangeSurface={setSurface}
          onChangeBoardTheme={setBoardTheme}
          onChangePieceSet={setPieceSet}
          onChangeMoveSpeed={setMoveSpeed}
          onChangeSoundVolume={(v) => {
            setSoundVolume(v);
            if (v > 0 && !soundEnabled) setSoundEnabled(true);
          }}
          onToggleSoundEnabled={() => setSoundEnabled((v) => !v)}
          onToggleAutoFlipLocal={() => setAutoFlipLocal((v) => !v)}
          onToggleMotionReduced={() => setMotionReduced((v) => !v)}
          onResetSettings={() => {
            setSurface('gray');
            setBoardTheme('walnut');
            setPieceSet('monolith');
            setMoveSpeed('normal');
            setSoundVolume(0.75);
            setSoundEnabled(true);
            setAutoFlipLocal(false);
            setMotionReduced(false);
          }}
          wsUrl={wsUrl}
          defaultWsUrl={BUILT_IN_SERVER_URL}
          wsStatus={wsStatus}
          roomCode={roomCode}
          matchFoundSignal={matchFoundSignal}
          onlineErrorSignal={onlineErrorSignal}
          isDesktop={isDesktop}
          updateState={updateState}
          updateStatusNote={updateStatusNote}
          isPoweringOff={crtTransition === 'closing' || crtTransition === 'black'}
          onChangeWsUrl={setWsUrl}
          onCheckUpdates={() => void runUpdateCheck({ silent: false })}
          onStartLocal={(modeId) => {
            const nextInit = createInitialState(modeId);
            localInitialMetaRef.current = {
              globalId: nextInit.globalVote?.augmentId,
              rngSeed: nextInit.rngSeed,
            };
            setLocalState(nextInit);
            setLocalActions([]);
            setLocalEvents([]);
            setHistoryIndex(null);
            setShowResultBanner(false);
            setSelectedChoiceIndex(null);
            setPickedTargetIds([]);
            setChatMessages([]);
            setUnreadChat(false);
            setFrontSpeechMessage(null);
            setEndingRatingDelta(null);
            setCameraView('front');
            setWakeNonce((n) => n + 1);
            setVoteDeadlineAtMs(
              nextInit.phase === 'GLOBAL_VOTE' ? Date.now() + 20_000 : null
            );
            setRoomCode(null);
            setOnlineSeat(null);
            setOpponentProfile(null);
            setManualFlip(false);
            runCrtBoardTransition(() => setScreen('game'));
          }}
          onQuickMatch={(modeId) => dispatchLobbyOnlineOp({ type: 'QUICK_MATCH', modeId })}
          onCancelQuickMatch={() => {
            pendingOnlineOpRef.current = null;
            wsClientRef.current?.send({ type: 'CANCEL_QUICK_MATCH' });
          }}
          onCreateRoom={(modeId) => dispatchLobbyOnlineOp({ type: 'CREATE_ROOM', modeId })}
          onJoinRoom={(code) => dispatchLobbyOnlineOp({ type: 'JOIN_ROOM', roomCode: code })}
          onCancelRoom={() => {
            pendingOnlineOpRef.current = null;
            if (roomCode) {
              wsClientRef.current?.send({ type: 'LEAVE_ROOM', roomCode });
            }
            setRoomCode(null);
            setOnlineSeat(null);
          }}
          onCompleteMatchReveal={() => runCrtBoardTransition(() => setScreen('game'))}
        />
      ) : (
        <div
          className={`match-unified-stage${crtTransition === 'opening' ? ' is-poweron' : ''}`}
        >
          <MatchFrontView
            active={cameraView === 'front'}
            state={activeLiveState}
            flipped={flipped}
            isOnline={isOnlineMatch}
            localSeat={onlineSeat}
            opponentConnected={opponentConnected}
            opponentProfile={opponentProfile}
            voteDeadlineAtMs={voteDeadlineAtMs}
            wakeNonce={wakeNonce}
            opponentLastMove={opponentLastMove}
            frontSpeechMessage={frontSpeechMessage}
            onVote={handleVoteGlobal}
            onVoteTimeout={handleVoteTimeout}
            onVoteResolvedLookDown={() => setCameraView('desk')}
            onLookDown={() => setCameraView('desk')}
            onSendChat={handleSendChat}
          />

          <div
            className={`desk-scene${cameraView === 'desk' ? ' active-view' : ''}`}
            style={deskShakeTransform ? { transform: deskShakeTransform } : undefined}
          >
            <div className="desk-lamp-pool" aria-hidden="true" />

            {activeLiveState.phase !== 'GLOBAL_VOTE' && !endingMeta && (
              <button
                type="button"
                id="btnLookUp"
                className="look-chevron-btn top"
                aria-label="상대 보기"
                title="상대 올려다보기 (W)"
                onClick={() => setCameraView('front')}
              >
                <svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true">
                  <path
                    d="M2 10L10 2L18 10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}

            <div className="desk-top-utils">
              {!isOnlineMatch && (
                <button
                  type="button"
                  className={`desk-util-chip${newGameArmed ? ' is-armed' : ''}`}
                  onClick={() => {
                    if (!newGameArmed) {
                      setNewGameArmed(true);
                      return;
                    }
                    setNewGameArmed(false);
                    handleNewLocalGame();
                  }}
                >
                  <span>{newGameArmed ? '새 대국 확인' : '재시작'}</span>
                </button>
              )}
              <button
                type="button"
                className="desk-util-chip"
                onClick={() => setManualFlip((v) => !v)}
                title="보드 회전 (F)"
              >
                <IconFlip size={13} />
                <span>회전</span>
              </button>
              <button
                type="button"
                className="desk-util-chip"
                onClick={() => setSoundEnabled((v) => !v)}
                title="효과음 켜기/끄기 (M)"
              >
                {soundEnabled ? <IconSoundOn size={13} /> : <IconSoundOff size={13} />}
                <span>소리</span>
              </button>
              <button
                type="button"
                className="desk-util-chip"
                onClick={() => setSettingsOpen((v) => !v)}
              >
                <IconSettings size={13} />
                <span>설정</span>
              </button>
              <button
                type="button"
                className="desk-util-chip"
                onClick={handleLeaveWithFade}
              >
                <IconNavFirst size={13} />
                <span>로비</span>
              </button>
            </div>

            {activePendingDraft && (
              <AugmentDraftOverlay
                state={activeLiveState}
                pendingDraft={activePendingDraft}
                canControl={canControlDraft}
                selectedChoiceIndex={selectedChoiceIndex}
                eligibleTargetIds={eligibleTargetIds}
                pickedTargetIds={pickedTargetIds}
                deckAnchorRef={deckAnchorRef}
                isMiniBishopActive={hasGlobalAugment(
                  activeLiveState,
                  GLOBAL_MINI_BISHOP_ID
                )}
                onSelectChoice={setSelectedChoiceIndex}
                onSelectTarget={handleSelectAugmentTarget}
                onClearChoice={() => {
                  setSelectedChoiceIndex(null);
                  setPickedTargetIds([]);
                }}
                onPassDraft={handlePassDraft}
              />
            )}

            <div className={`desk-viewport${deskEntering ? ' entering' : ''}`}>
              {/* Left Column: Brass Global Rule Plaque + Stitched Notebook + Bottom Draft Status Pill */}
              <aside className="desk-col-left">
                <div className="desk-plaque">
                  <div className="plaque-head">
                    <span>글로벌 증강</span>
                    <span className={activeGlobalDef ? 'plaque-state is-on' : 'plaque-state'}>
                      {activeGlobalDef ? '적용 중' : '없음'}
                    </span>
                  </div>
                  <div className="plaque-rule">
                    <div className="plaque-rule-icon">
                      {activeGlobalDef?.id === GLOBAL_UPRISING_ID ? (
                        <MonolithPiece owner="w" type="P" augmentId={GLOBAL_UPRISING_ID} />
                      ) : activeGlobalDef?.id === GLOBAL_FRIENDLY_FIRE_ID ? (
                        <MonolithPiece owner="w" type="N" augmentId={GLOBAL_FRIENDLY_FIRE_ID} />
                      ) : activeGlobalDef?.id === GLOBAL_CHESS960_ID ? (
                        <MonolithPiece owner="w" type="R" augmentId={GLOBAL_CHESS960_ID} />
                      ) : activeGlobalDef?.id === GLOBAL_TRUE_EQUALITY_ID ? (
                        <MonolithPiece owner="w" type="P" augmentId={GLOBAL_TRUE_EQUALITY_ID} />
                      ) : (
                        <MonolithPiece
                          owner="w"
                          type="P"
                          isMiniBishop={activeGlobalDef?.id === GLOBAL_MINI_BISHOP_ID}
                        />
                      )}
                    </div>
                    <strong className="plaque-rule-title">
                      {activeGlobalDef ? activeGlobalDef.name : '기본 체스 규칙'}
                    </strong>
                  </div>
                  <p className="plaque-rule-desc">
                    {activeGlobalDef
                      ? activeGlobalDef.description
                      : '이번 대국은 글로벌 규칙 없이 진행됩니다.'}
                  </p>
                </div>

                <div className="notebook-pad">
                  <div className="notebook-stitch" aria-hidden="true" />
                  <div className="notebook-tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notebookTab === 'moves'}
                      className={`notebook-tab-btn${notebookTab === 'moves' ? ' active' : ''}`}
                      onClick={() => setNotebookTab('moves')}
                    >
                      기보
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={notebookTab === 'chat'}
                      className={`notebook-tab-btn${notebookTab === 'chat' ? ' active' : ''}`}
                      onClick={() => {
                        setNotebookTab('chat');
                        setUnreadChat(false);
                      }}
                    >
                      <span>채팅</span>
                      {unreadChat && <span className="chat-unread-dot visible" aria-label="새 메시지" />}
                    </button>
                  </div>

                  {notebookTab === 'moves' ? (
                    <div ref={moveListRef} className="notebook-pane active slim-scroll">
                      {movePairs.length === 0 ? (
                        <div className="move-empty">첫 수를 두세요</div>
                      ) : (
                        <div className="move-list">
                          {movePairs.map((pair) => (
                            <div key={pair.roundNum} className="move-row">
                              <span className="move-ledger-num tnum">{pair.roundNum}.</span>
                              {pair.white ? (
                                <button
                                  type="button"
                                  className={`move-ledger-cell tnum${
                                    activePly === pair.white.ply ? ' is-current' : ''
                                  }`}
                                  onClick={() =>
                                    setHistoryIndex(
                                      pair.white!.ply >= totalPlies ? null : pair.white!.ply
                                    )
                                  }
                                >
                                  {pair.white.san}
                                </button>
                              ) : (
                                <span />
                              )}
                              {pair.black ? (
                                <button
                                  type="button"
                                  className={`move-ledger-cell tnum${
                                    activePly === pair.black.ply ? ' is-current' : ''
                                  }`}
                                  onClick={() =>
                                    setHistoryIndex(
                                      pair.black!.ply >= totalPlies ? null : pair.black!.ply
                                    )
                                  }
                                >
                                  {pair.black.san}
                                </button>
                              ) : (
                                <span />
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="notebook-pane active">
                      <div ref={chatLogRef} id="chatLog" className="chat-log slim-scroll">
                        {chatMessages.length === 0 ? (
                          <p className="chat-empty-note">대화가 아직 없습니다</p>
                        ) : (
                          chatMessages.map((m) => {
                            const isSelfMsg = isOnlineMatch
                              ? m.seat === onlineSeat
                              : m.seat === bottomColor;
                            return (
                              <div
                                key={m.id}
                                className={`chat-msg${isSelfMsg ? ' self' : ''}`}
                              >
                                <div className="chat-msg-author">{m.author}</div>
                                <div className="chat-msg-text">{m.text}</div>
                              </div>
                            );
                          })
                        )}
                      </div>
                      <form
                        id="chatForm"
                        className="chat-form"
                        onSubmit={(ev) => {
                          ev.preventDefault();
                          handleSendChat(deskChatInput);
                          setDeskChatInput('');
                        }}
                      >
                        <input
                          type="text"
                          className="chat-input"
                          maxLength={160}
                          placeholder="메시지 입력"
                          value={deskChatInput}
                          onChange={(e) => setDeskChatInput(e.target.value)}
                        />
                        <button type="submit" className="chat-send-btn">
                          전송
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                <div className="draft-status-pill tnum" id="deskDraftStatus">
                  {!showDeckEconomy
                    ? '일반 체스 대국'
                    : activePendingDraft
                      ? '증강 선택 진행 중'
                      : hasFreeTicketReady
                        ? '시작 증강 드로우 대기'
                        : canOpenDraft
                          ? '강화권 사용 가능'
                          : nextTicketRounds === 0
                            ? '카드 지급 준비 완료'
                            : `다음 카드 ${nextTicketRounds}라운드 후`}
                </div>
              </aside>

              {/* Center Column: Disconnect Grace + Draw Offer + Opponent Bar + Walnut Board + Self Bar */}
              <div className="desk-col-center">
                {isOnlineMatch && !opponentConnected && graceRemainingSec !== null && (
                  <div className="disconnect-grace-banner" role="status">
                    <span>상대 연결이 끊겼습니다</span>
                    <span className="tnum">{graceRemainingSec}초 내 미복귀 시 기권패</span>
                  </div>
                )}

                {isOnlineMatch && wsStatus !== 'connected' && !endingMeta && (
                  <div className="disconnect-grace-banner" role="status">
                    <span>서버와 연결이 끊어졌습니다</span>
                    <button
                      type="button"
                      className="btn-tactile btn-secondary"
                      style={{ padding: '3px 9px', fontSize: '11px' }}
                      onClick={() => wsClientRef.current?.reconnectNow()}
                    >
                      재연결
                    </button>
                  </div>
                )}

                {incomingDrawOffer && (
                  <div className="disconnect-grace-banner" role="status">
                    <span>상대가 무승부를 제안했습니다</span>
                    <button
                      type="button"
                      className="btn-tactile btn-primary"
                      style={{ padding: '3px 9px', fontSize: '11px' }}
                      onClick={handleAcceptDraw}
                    >
                      수락
                    </button>
                  </div>
                )}

                <div className="board-column">
                  <PlayerBar
                    color={topColor}
                    label={
                      isOnlineMatch
                        ? topColor === onlineSeat
                          ? profile.id
                          : opponentProfile?.name ?? '상대'
                        : topColor === 'w'
                          ? profile.id
                          : '상대'
                    }
                    subtitle={
                      isOnlineMatch
                        ? String(
                            topColor === onlineSeat
                              ? profile.rating
                              : opponentProfile?.rating ?? 1200
                          )
                        : topColor === 'w'
                          ? '백'
                          : '흑'
                    }
                    avatar={
                      isOnlineMatch
                        ? topColor === onlineSeat
                          ? profile.avatar
                          : opponentProfile?.avatar
                        : topColor === 'w'
                          ? profile.avatar
                          : undefined
                    }
                    avatarSize={38}
                    pieceSet={pieceSet}
                    isTurn={
                      displayedState.phase === 'MAIN_TURN' &&
                      displayedState.turn === topColor
                    }
                    inThreat={displayedState.advisoryInCheck[topColor]}
                    disconnected={
                      isOnlineMatch && topColor !== onlineSeat && !opponentConnected
                    }
                    clockMs={
                      isOnlineMatch
                        ? topColor === 'w'
                          ? displayClocks.wMs
                          : displayClocks.bMs
                        : null
                    }
                    clockActive={isOnlineMatch && displayClocks.active === topColor}
                    freeTickets={displayedState.freeTickets[topColor]}
                    regularTickets={displayedState.tickets[topColor]}
                    pawnCount={
                      isTrueEquality ? countLivingPawns(displayedState, topColor) : undefined
                    }
                    capturedCounts={
                      topColor === 'w'
                        ? capturedSummary.capturedByWhite
                        : capturedSummary.capturedByBlack
                    }
                    materialLead={
                      topColor === 'w'
                        ? Math.max(0, capturedSummary.whiteAdvantage)
                        : Math.max(0, -capturedSummary.whiteAdvantage)
                    }
                  />

                  <div className="board-stage-box board-walnut-bezel">
                    {!activePendingDraft && activeChainCopy && (
                      <div className="draft-floating-banner is-targeting">
                        <div className="draft-banner-left">
                          <span className="draft-selected-pill">연속 행동</span>
                          <span className="draft-banner-text">{activeChainCopy}</span>
                        </div>
                      </div>
                    )}

                    {toastMsg && (
                      <div className="stage-toast" role="alert">
                        {toastMsg}
                      </div>
                    )}

                    <ChessBoard
                      state={displayedState}
                      lastEvents={activeEvents}
                      flipped={flipped}
                      interactive={isBoardInteractive}
                      allowedColor={allowedColor}
                      viewerColor={isOnlineMatch ? onlineSeat : null}
                      legalDestinations={legalDestinations}
                      pieceSet={pieceSet}
                      moveSpeed={moveSpeed}
                      disableAnimation={isScrubbing}
                      targetingAugmentId={targetingAugmentId}
                      eligibleTargetIds={eligibleTargetIds}
                      pickedTargetIds={pickedTargetIds}
                      onSelectAugmentTarget={handleSelectAugmentTarget}
                      onHoverPiece={handleHoverPiece}
                      onMove={handleMove}
                    />
                  </div>

                  <PlayerBar
                    color={bottomColor}
                    label={
                      isOnlineMatch
                        ? bottomColor === onlineSeat
                          ? profile.id
                          : opponentProfile?.name ?? '상대'
                        : bottomColor === 'w'
                          ? profile.id
                          : '상대'
                    }
                    subtitle={
                      isOnlineMatch
                        ? String(
                            bottomColor === onlineSeat
                              ? profile.rating
                              : opponentProfile?.rating ?? 1200
                          )
                        : bottomColor === 'w'
                          ? '백'
                          : '흑'
                    }
                    avatar={
                      isOnlineMatch
                        ? bottomColor === onlineSeat
                          ? profile.avatar
                          : opponentProfile?.avatar
                        : bottomColor === 'w'
                          ? profile.avatar
                          : undefined
                    }
                    avatarSize={38}
                    pieceSet={pieceSet}
                    isTurn={
                      displayedState.phase === 'MAIN_TURN' &&
                      displayedState.turn === bottomColor
                    }
                    inThreat={displayedState.advisoryInCheck[bottomColor]}
                    disconnected={
                      isOnlineMatch && bottomColor !== onlineSeat && !opponentConnected
                    }
                    clockMs={
                      isOnlineMatch
                        ? bottomColor === 'w'
                          ? displayClocks.wMs
                          : displayClocks.bMs
                        : null
                    }
                    clockActive={isOnlineMatch && displayClocks.active === bottomColor}
                    freeTickets={displayedState.freeTickets[bottomColor]}
                    regularTickets={displayedState.tickets[bottomColor]}
                    pawnCount={
                      isTrueEquality ? countLivingPawns(displayedState, bottomColor) : undefined
                    }
                    capturedCounts={
                      bottomColor === 'w'
                        ? capturedSummary.capturedByWhite
                        : capturedSummary.capturedByBlack
                    }
                    materialLead={
                      bottomColor === 'w'
                        ? Math.max(0, capturedSummary.whiteAdvantage)
                        : Math.max(0, -capturedSummary.whiteAdvantage)
                    }
                  />
                </div>
              </div>

              {/* Right Column: Live Hover Card + Physical Card Deck + Draw/Resign */}
              <aside className="desk-col-right">
                <div className="hover-card-slot">
                  <DeskHoverCardSlot boardState={displayedState} hoverStore={hoverStore} />
                </div>

                {showDeckEconomy && (
                  <div className="deck-dock">
                    <button
                      ref={deckAnchorRef}
                      id="deckStackBtn"
                      type="button"
                      className="deck-stack-btn"
                      disabled={!canOpenDraft}
                      onClick={() => {
                        sfx.playCardSelect();
                        handleStartDraft();
                      }}
                      title={canOpenDraft ? '증강 카드 뽑기' : '현재 뽑을 수 있는 카드 없음'}
                    >
                      <span className="deck-layer l1" aria-hidden="true" />
                      <span className="deck-layer l2" aria-hidden="true" />
                      <span className="deck-layer l3" aria-hidden="true">
                        <span className="deck-frame-inner">
                          <span className="deck-diamond" />
                        </span>
                      </span>
                    </button>

                    <div className="deck-meta">
                      <div className="deck-meta-title">카드 뭉치</div>
                      <div className="deck-meta-sub tnum">
                        보유 {activeLiveState.freeTickets[activeTurnPlayer] + activeLiveState.tickets[activeTurnPlayer]}장
                      </div>
                      <button
                        type="button"
                        className="deck-draw-btn"
                        disabled={!canOpenDraft}
                        onClick={() => {
                          sfx.playCardSelect();
                          handleStartDraft();
                        }}
                      >
                        카드 뽑기
                      </button>
                    </div>
                  </div>
                )}

                <div className="desk-actions-row">
                  <button
                    type="button"
                    className="desk-util-btn"
                    disabled={activeLiveState.phase !== 'MAIN_TURN'}
                    onClick={handleOfferDraw}
                  >
                    무승부
                  </button>
                  <button
                    type="button"
                    className={`desk-util-btn danger${resignArmed ? ' is-armed' : ''}`}
                    disabled={activeLiveState.phase === 'GAME_OVER'}
                    onClick={() => {
                      if (!resignArmed) {
                        setResignArmed(true);
                        return;
                      }
                      setResignArmed(false);
                      handleResign();
                    }}
                  >
                    {resignArmed ? (
                      <>
                        <IconCheck size={12} />
                        확인 기권
                      </>
                    ) : (
                      '기권'
                    )}
                  </button>
                </div>
              </aside>
            </div>
          </div>

          {endingMeta && (
            <MatchEndingOverlay
              outcome={endingMeta.outcome}
              headline={endingMeta.headline}
              reasonLabel={endingMeta.reasonLabel}
              ratingFrom={endingRatingDelta?.from ?? profile.rating}
              ratingTo={endingRatingDelta?.to ?? profile.rating}
              showRating={isOnlineMatch}
              rematchStatusText={isOnlineMatch ? rematchStatusText : null}
              onShakeTransform={setDeskShakeTransform}
              onRematch={() => {
                if (!isOnlineMatch) {
                  handleNewLocalGame();
                } else if (roomCode && wsClientRef.current) {
                  setRematchStatusText('재대국 수락 대기 중');
                  wsClientRef.current.send({ type: 'REQUEST_REMATCH', roomCode });
                }
              }}
              onLeave={handleLeaveWithFade}
            />
          )}

          <div
            className={`leave-fade-veil${leaveFading ? ' is-solid' : ''}`}
            aria-hidden="true"
          />

          <SettingsPopover
            open={settingsOpen}
            profile={profile}
            surface={surface}
            boardTheme={boardTheme}
            pieceSet={pieceSet}
            moveSpeed={moveSpeed}
            soundVolume={soundVolume}
            autoFlipLocal={autoFlipLocal}
            isDesktop={isDesktop}
            updateState={updateState}
            updateStatusNote={updateStatusNote}
            onClose={() => setSettingsOpen(false)}
            onChangeSurface={setSurface}
            onChangeBoardTheme={setBoardTheme}
            onChangePieceSet={setPieceSet}
            onChangeMoveSpeed={setMoveSpeed}
            onChangeSoundVolume={setSoundVolume}
            onToggleAutoFlipLocal={() => setAutoFlipLocal((v) => !v)}
            onCheckUpdates={() => void runUpdateCheck({ silent: false })}
          />
        </div>
      )}

      <UpdateModal
        open={updateModalOpen}
        info={updateInfo}
        state={updateState}
        progress={updateProgress}
        errorMsg={updateError}
        mandatory={updateMandatory}
        onStartUpdate={() => void handleStartUpdate()}
        onClose={() => {
          if (updateState === 'downloading' || updateState === 'installing') return;
          setUpdateModalOpen(false);
          setUpdateMandatory(false);
        }}
      />

      <div
        id="crtTransitionOverlay"
        className={
          crtTransition === 'closing'
            ? 'is-closing'
            : crtTransition === 'black'
              ? 'is-black'
              : crtTransition === 'opening'
                ? 'is-opening'
                : undefined
        }
        aria-hidden="true"
      >
        <div className="crt-off-beam" />
      </div>
    </>
  );
};
