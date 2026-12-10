import {
  countLivingPawns,
  createInitialState,
  getDestinationsMap,
  getEligibleAugmentTargets,
  getEligibleDraftAugmentIds,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  hasGlobalAugment,
  reduceGameState,
  replayActions,
  rollDraftOffers,
  type AuthoritativeAction,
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
  type ClockSnapshot,
  type PlayerProfile,
  type ServerMessage,
  type TimeControlId,
} from '@chesu/protocol';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from './audio/sfx.js';
import { AugmentDraftOverlay } from './components/AugmentDraftOverlay.js';
import { ChessBoard } from './components/ChessBoard.js';
import { CompanionPanel, getResultCopy } from './components/CompanionPanel.js';
import { GlobalVoteModal } from './components/GlobalVoteModal.js';
import {
  LobbyShell,
  type MatchFoundSignal,
  type OnlineErrorSignal,
} from './components/LobbyShell.js';
import { OnlinePopover } from './components/OnlinePopover.js';
import type { PieceSetId } from './components/PieceSvg.js';
import { getCapturedPiecesSummary, PlayerBar } from './components/PlayerBar.js';
import { ShowcaseGallery } from './components/ShowcaseGallery.js';
import {
  SettingsPopover,
  type BoardThemeId,
  type SurfaceMode,
} from './components/SettingsPopover.js';
import { TopBar } from './components/TopBar.js';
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
import { createHoverStore } from './state/hoverStore.js';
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
  const [zenMode, setZenMode] = useState(false);

  const [onlineOpen, setOnlineOpen] = useState(false);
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
  const [onlineSeat, setOnlineSeat] = useState<Color | null>(null);
  const onlineSeatRef = useRef<Color | null>(null);
  onlineSeatRef.current = onlineSeat;
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [isQueued, setIsQueued] = useState(false);
  const isQueuedRef = useRef(false);
  isQueuedRef.current = isQueued;
  const [opponentConnected, setOpponentConnected] = useState(false);
  const [onlineState, setOnlineState] = useState<GameState>(() =>
    createInitialState('classic-king-capture')
  );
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
  const hoverStoreRef = useRef<ReturnType<typeof createHoverStore> | null>(null);
  if (!hoverStoreRef.current) {
    hoverStoreRef.current = createHoverStore();
  }
  const hoverStore = hoverStoreRef.current;
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isOnlineMatch = roomCode !== null && onlineSeat !== null;

  // History scrubbing index (null = live)
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);

  // Delayed non-obscuring result banner so King Capture resolves visibly first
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
    savePlayerProfile(profile);
    wsClientRef.current?.setProfile({ name: profile.id, rating: profile.rating });
  }, [profile]);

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
    client.setProfile({ name: profileRef.current.id, rating: profileRef.current.rating });
    wsClientRef.current = client;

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
          setRematchStatusText(null);
          setHistoryIndex(null);
          setWsDetail(null);
          setOnlineOpen(false);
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
        case 'STATE_HYDRATE':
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
          setHistoryIndex(null);
          break;
        case 'CLOCK_TICK':
          setClocks(msg.clocks);
          setClockSyncAtMs(performance.now());
          break;
        case 'OPPONENT_STATUS':
          setOpponentConnected(msg.connected);
          break;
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
  }, [activeLiveState.version, activeLiveState.phase]);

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
    setProfile((prev) => applyEloOutcome(prev, opponentProfile?.rating ?? 1200, outcome));
  }, [isOnlineMatch, roomCode, onlineSeat, onlineState.phase, onlineState.result, onlineState.rngSeed, opponentProfile?.rating]);

  // Global desktop shortcuts (ignore while typing in inputs or while in lobby)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (screenRef.current === 'lobby') return;
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (ev.key === 'Escape') {
        setOnlineOpen(false);
        setSettingsOpen(false);
        return;
      }

      if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        setManualFlip((v) => !v);
        return;
      }
      if (ev.key === 'z' || ev.key === 'Z') {
        ev.preventDefault();
        setZenMode((v) => !v);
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

      if (!isOnlineMatch) {
        if (!localState.pendingDraft) return;
        const action: AuthoritativeAction = {
          type: 'APPLY_AUGMENT',
          actor: localState.pendingDraft.player,
          choiceIndex: selectedChoiceIndex,
          targetPieceId,
        };
        const res = reduceGameState(localState, action);
        if (res.ok) {
          setLocalState(res.state);
          setLocalActions((prev) => [...prev, action]);
          setLocalEvents(res.events);
          setSelectedChoiceIndex(null);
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
          targetPieceId,
        },
      });
    },
    [isOnlineMatch, localState, roomCode, selectedChoiceIndex]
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
  }, [localState.modeId]);

  const dispatchLobbyOnlineOp = useCallback(
    (op: {
      type: 'QUICK_MATCH' | 'CREATE_ROOM' | 'JOIN_ROOM';
      modeId?: string;
      roomCode?: string;
    }) => {
      const client = wsClientRef.current;
      if (!client) return;
      client.setProfile({ name: profileRef.current.id, rating: profileRef.current.rating });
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
    setIsQueued(false);
    setOnlineState(createInitialState('classic-king-capture'));
    setOnlineActions([]);
    setOnlineEvents([]);
    setRematchStatusText(null);
    setMatchFoundSignal(null);
    setOnlineOpen(false);
    setSettingsOpen(false);
    setScreen('lobby');
  }, [roomCode]);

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

  const labelForColor = (c: Color) => {
    if (!isOnlineMatch) return c === 'w' ? '백' : '흑';
    if (c === onlineSeat) return `${profile.id} (${profile.rating})`;
    return `${opponentProfile?.name ?? '상대'} (${opponentProfile?.rating ?? 1200})`;
  };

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
  const zenIncomingDrawOffer =
    zenMode &&
    !isScrubbing &&
    activeLiveState.phase === 'MAIN_TURN' &&
    activeLiveState.drawOfferFrom !== null &&
    (!isOnlineMatch || activeLiveState.drawOfferFrom !== onlineSeat);
  const zenResult =
    zenMode && activeLiveState.phase === 'GAME_OVER' && showResultBanner
      ? getResultCopy(activeLiveState.result)
      : null;
  const handleHoverPiece = useCallback(
    (pid: PieceId | null) => {
      hoverStore.set(pid);
    },
    [hoverStore]
  );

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
      {screen === 'lobby' ? (
        <LobbyShell
          profile={profile}
          onChangeProfileId={(nextId) => setProfile((prev) => ({ ...prev, id: nextId }))}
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
        <div className={`chesu-app${crtTransition === 'opening' ? ' is-poweron' : ''}`}>
          <TopBar
            isOnlineMatch={isOnlineMatch}
            roomCode={roomCode}
            wsStatus={wsStatus}
            flipped={flipped}
            soundEnabled={soundEnabled}
            zenMode={zenMode}
            onlineOpen={onlineOpen}
            settingsOpen={settingsOpen}
            onReturnToLobby={handleReturnToLobby}
            onToggleOnline={() => {
              setSettingsOpen(false);
              setOnlineOpen((prev) => {
                const next = !prev;
                if (next && wsStatus === 'disconnected') {
                  wsClientRef.current?.connect(wsUrl);
                }
                return next;
              });
            }}
            onFlipBoard={() => setManualFlip((v) => !v)}
            onToggleSound={() => setSoundEnabled((v) => !v)}
            onToggleZen={() => setZenMode((v) => !v)}
            onToggleSettings={() => {
              setOnlineOpen(false);
              setSettingsOpen((v) => !v);
            }}
          />

      <main className={`chesu-stage${zenMode ? ' is-zen' : ''}`}>
        <div className="stage-cluster">
          <div className="board-column">
            <PlayerBar
              color={topColor}
              label={labelForColor(topColor)}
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
              pawnCount={isTrueEquality ? countLivingPawns(displayedState, topColor) : undefined}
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

            <div className="board-stage-box">
              {activePendingDraft && (
                <AugmentDraftOverlay
                  state={activeLiveState}
                  pendingDraft={activePendingDraft}
                  canControl={canControlDraft}
                  selectedChoiceIndex={selectedChoiceIndex}
                  eligibleTargetIds={eligibleTargetIds}
                  isMiniBishopActive={hasGlobalAugment(
                    activeLiveState,
                    GLOBAL_MINI_BISHOP_ID
                  )}
                  onSelectChoice={setSelectedChoiceIndex}
                  onSelectTarget={handleSelectAugmentTarget}
                  onClearChoice={() => setSelectedChoiceIndex(null)}
                  onPassDraft={handlePassDraft}
                />
              )}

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
                onSelectAugmentTarget={handleSelectAugmentTarget}
                onHoverPiece={handleHoverPiece}
                onMove={handleMove}
              />

              {!isScrubbing &&
                activeLiveState.phase === 'GLOBAL_VOTE' &&
                activeLiveState.globalVote && (
                  <GlobalVoteModal
                    globalVote={activeLiveState.globalVote}
                    isOnline={isOnlineMatch}
                    localSeat={onlineSeat}
                    onVote={handleVoteGlobal}
                  />
                )}
            </div>

            <PlayerBar
              color={bottomColor}
              label={labelForColor(bottomColor)}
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
              pawnCount={isTrueEquality ? countLivingPawns(displayedState, bottomColor) : undefined}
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

            {zenIncomingDrawOffer && (
              <div className="zen-result-bar">
                <div className="result-headline">
                  <strong style={{ fontSize: '13px' }}>무승부 제안</strong>
                  <span className="result-reason">상대가 무승부를 요청했습니다</span>
                </div>
                <button
                  type="button"
                  className="btn-tactile btn-primary"
                  style={{ padding: '5px 11px' }}
                  onClick={handleAcceptDraw}
                >
                  수락
                </button>
              </div>
            )}

            {zenResult && (
              <div className="zen-result-bar">
                <div className="result-headline">
                  <strong style={{ fontSize: '14px' }}>{zenResult.title}</strong>
                  <span className="result-reason">{zenResult.reason}</span>
                </div>
                {!isOnlineMatch ? (
                  <button
                    type="button"
                    className="btn-tactile btn-primary"
                    style={{ padding: '5px 11px' }}
                    onClick={handleNewLocalGame}
                  >
                    새 게임
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-tactile btn-primary"
                    style={{ padding: '5px 11px' }}
                    onClick={() => {
                      if (roomCode && wsClientRef.current) {
                        setRematchStatusText('재대국 수락 대기 중');
                        wsClientRef.current.send({ type: 'REQUEST_REMATCH', roomCode });
                      }
                    }}
                  >
                    재대국
                  </button>
                )}
              </div>
            )}
          </div>

          {!zenMode && (
            <CompanionPanel
              state={activeLiveState}
              boardState={displayedState}
              isOnline={isOnlineMatch}
              localSeat={onlineSeat}
              roomCode={roomCode}
              historyIndex={historyIndex}
              showResultBanner={showResultBanner}
              rematchStatusText={isOnlineMatch ? rematchStatusText : null}
              hoverStore={hoverStore}
              canOpenDraft={canOpenDraft}
              hasFreeTicketReady={hasFreeTicketReady}
              onStartDraft={handleStartDraft}
              onSelectHistoryIndex={setHistoryIndex}
              onNewLocalGame={handleNewLocalGame}
              onResign={handleResign}
              onOfferDraw={handleOfferDraw}
              onAcceptDraw={handleAcceptDraw}
              onRequestRematch={() => {
                if (roomCode && wsClientRef.current) {
                  setRematchStatusText('재대국 수락 대기 중');
                  wsClientRef.current.send({ type: 'REQUEST_REMATCH', roomCode });
                }
              }}
            />
          )}
        </div>
      </main>

      <OnlinePopover
        open={onlineOpen}
        wsUrl={wsUrl}
        defaultWsUrl={BUILT_IN_SERVER_URL}
        wsStatus={wsStatus}
        wsDetail={wsDetail}
        selectedTimeControl={selectedTc}
        roomCode={roomCode}
        localSeat={onlineSeat}
        opponentConnected={opponentConnected}
        isQueued={isQueued}
        joinCodeInput={joinCodeInput}
        onClose={() => setOnlineOpen(false)}
        onChangeWsUrl={setWsUrl}
        onConnectWs={() => wsClientRef.current?.connect(wsUrl)}
        onDisconnectWs={() => {
          wsClientRef.current?.disconnect();
          setRoomCode(null);
          setOnlineSeat(null);
          setIsQueued(false);
          setOnlineState(createInitialState('classic-king-capture'));
          setOnlineActions([]);
          setOnlineEvents([]);
        }}
        onChangeTimeControl={setSelectedTc}
        onQuickMatch={() =>
          wsClientRef.current?.send({
            type: 'QUICK_MATCH',
            timeControlId: selectedTc,
            modeId: 'classic-king-capture',
          })
        }
        onCancelQuickMatch={() =>
          wsClientRef.current?.send({ type: 'CANCEL_QUICK_MATCH' })
        }
        onCreateRoom={() =>
          wsClientRef.current?.send({
            type: 'CREATE_ROOM',
            timeControlId: selectedTc,
            modeId: 'classic-king-capture',
          })
        }
        onChangeJoinCodeInput={setJoinCodeInput}
        onJoinRoom={() =>
          wsClientRef.current?.send({
            type: 'JOIN_ROOM',
            roomCode: joinCodeInput,
          })
        }
        onLeaveRoom={() => {
          if (roomCode) {
            wsClientRef.current?.send({ type: 'LEAVE_ROOM', roomCode });
          }
          setRoomCode(null);
          setOnlineSeat(null);
          setOpponentConnected(false);
          setOnlineState(createInitialState('classic-king-capture'));
          setOnlineActions([]);
          setOnlineEvents([]);
          setRematchStatusText(null);
        }}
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
