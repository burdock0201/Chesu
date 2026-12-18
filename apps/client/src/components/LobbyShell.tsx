import {
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  listAugments,
  type AugmentDefinition,
  type Color,
  type PieceType,
} from '@chesu/engine';
import { CLIENT_VERSION, type PlayerAvatar, type PlayerProfile } from '@chesu/protocol';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MoveSpeed } from '../motion/spring.js';
import type { UpdateState } from '../net/updater.js';
import type { WsConnectionStatus } from '../net/wsClient.js';
import {
  cropImageToSquareDataUrl,
  randomPieceAvatar,
  sanitizeProfileId,
  type PlayerProfileData,
} from '../state/profileStore.js';
import { AvatarSquare } from './AvatarSquare.js';
import { MonolithPiece } from './MonolithPiece.js';
import { PieceSvg, type PieceSetId } from './PieceSvg.js';
import type { BoardThemeId, SurfaceMode } from './SettingsPopover.js';

export type LobbyView = 'main' | 'play' | 'codex' | 'settings';
export type ModeChoice = 'augment' | 'classic';
export type DeskMode = 'augment' | 'classic' | 'local';
export type MatchPhase = 'idle' | 'searching' | 'joining' | 'found' | 'entering';

export interface MatchFoundSignal {
  seq: number;
  opponent: PlayerProfile;
  modeId: string;
}

export interface OnlineErrorSignal {
  seq: number;
  message: string;
}

export interface LobbyShellProps {
  profile: PlayerProfileData;
  onChangeProfileId: (nextId: string) => void;
  onChangeProfileAvatar: (nextAvatar: PlayerAvatar) => void;

  surface: SurfaceMode;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  moveSpeed: MoveSpeed;
  soundVolume: number;
  soundEnabled: boolean;
  autoFlipLocal: boolean;
  motionReduced: boolean;
  onChangeSurface: (s: SurfaceMode) => void;
  onChangeBoardTheme: (b: BoardThemeId) => void;
  onChangePieceSet: (p: PieceSetId) => void;
  onChangeMoveSpeed: (m: MoveSpeed) => void;
  onChangeSoundVolume: (v: number) => void;
  onToggleSoundEnabled: () => void;
  onToggleAutoFlipLocal: () => void;
  onToggleMotionReduced: () => void;
  onResetSettings: () => void;

  wsUrl: string;
  defaultWsUrl: string;
  wsStatus: WsConnectionStatus;
  roomCode: string | null;
  matchFoundSignal: MatchFoundSignal | null;
  onlineErrorSignal: OnlineErrorSignal | null;
  isDesktop: boolean;
  updateState: UpdateState;
  updateStatusNote: string | null;
  isPoweringOff: boolean;
  onChangeWsUrl: (url: string) => void;
  onCheckUpdates: () => void;

  onStartLocal: (modeId: string) => void;
  onQuickMatch: (modeId: string) => void;
  onCancelQuickMatch: () => void;
  onCreateRoom: (modeId: string) => void;
  onJoinRoom: (roomCode: string) => void;
  onCancelRoom: () => void;
  onCompleteMatchReveal: () => void;
}

type PawnPose = 'idle' | 'look-eye' | 'uprising-crown' | 'rare-hollow';

const PIECE_LABELS: Record<PieceType, string> = {
  P: '폰',
  N: '나이트',
  B: '비숍',
  R: '룩',
  Q: '퀸',
  K: '킹',
};

const TIER_LABELS: Record<string, string> = {
  SILVER: '실버',
  GOLD: '골드',
  PRISM: '프리즘',
  GLOBAL: '글로벌',
};

const TIER_DOT_CLASS: Record<string, string> = {
  SILVER: 'silver',
  GOLD: 'gold',
  PRISM: 'prism',
  GLOBAL: 'global',
};

const BOARD_PALETTES: Record<BoardThemeId, { light: string; dark: string; label: string }> = {
  walnut: { light: '#F0D9B5', dark: '#B58863', label: '월넛' },
  sage: { light: '#EEEED2', dark: '#769656', label: '토너먼트' },
  slate: { light: '#E6ECF0', dark: '#7D99AA', label: '슬레이트' },
};

const SURFACE_PALETTES: Record<SurfaceMode, { bg: string; label: string }> = {
  gray: { bg: '#2f3136', label: '그레이' },
  light: { bg: '#eaecef', label: '라이트' },
  dark: { bg: '#1e2023', label: '다크' },
};

const PIECE_LABELS_MAP: Record<PieceSetId, string> = {
  monolith: '모놀리스',
  chessnut: 'Chessnut',
  cburnett: 'Cburnett',
  kosal: 'Kosal',
};

const SPEED_LABELS: Record<MoveSpeed, string> = {
  fast: '빠름',
  normal: '표준',
  smooth: '여유',
  off: '끄기',
};

const MOUND_PIECES: ReadonlyArray<{
  type: PieceType;
  x: number;
  y: number;
  scale: number;
  rot: number;
  shade: number;
  rim: number;
}> = [
  { type: 'R', x: 525, y: 472, scale: 2.3, rot: -52, shade: 0.42, rim: 0.14 },
  { type: 'Q', x: 615, y: 482, scale: 2.45, rot: 48, shade: 0.44, rim: 0.14 },
  { type: 'B', x: 435, y: 520, scale: 2.35, rot: -68, shade: 0.48, rim: 0.16 },
  { type: 'P', x: 695, y: 535, scale: 2.25, rot: 66, shade: 0.45, rim: 0.15 },
  { type: 'K', x: 510, y: 558, scale: 2.85, rot: -74, shade: 0.65, rim: 0.24 },
  { type: 'N', x: 618, y: 568, scale: 2.75, rot: 68, shade: 0.68, rim: 0.25 },
  { type: 'R', x: 382, y: 605, scale: 2.65, rot: -84, shade: 0.60, rim: 0.22 },
  { type: 'B', x: 725, y: 615, scale: 2.65, rot: 82, shade: 0.62, rim: 0.22 },
  { type: 'P', x: 575, y: 618, scale: 2.5, rot: -42, shade: 0.72, rim: 0.24 },
  { type: 'P', x: 245, y: 725, scale: 2.65, rot: -88, shade: 0.72, rim: 0.26 },
  { type: 'N', x: 350, y: 698, scale: 2.95, rot: 92, shade: 0.85, rim: 0.30 },
  { type: 'Q', x: 472, y: 710, scale: 2.95, rot: -96, shade: 0.88, rim: 0.30 },
  { type: 'K', x: 675, y: 702, scale: 3.05, rot: 84, shade: 0.90, rim: 0.32 },
  { type: 'B', x: 795, y: 718, scale: 2.85, rot: 98, shade: 0.80, rim: 0.28 },
  { type: 'P', x: 865, y: 748, scale: 2.6, rot: -82, shade: 0.68, rim: 0.22 },
  { type: 'R', x: 398, y: 765, scale: 2.9, rot: -102, shade: 0.78, rim: 0.25 },
  { type: 'P', x: 742, y: 768, scale: 2.75, rot: 104, shade: 0.76, rim: 0.24 },
];

function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number): (t: number) => number {
  const sampleX = (t: number) => {
    const it = 1 - t;
    return 3 * it * it * t * p1x + 3 * it * t * t * p2x + t * t * t;
  };
  const sampleY = (t: number) => {
    const it = 1 - t;
    return 3 * it * it * t * p1y + 3 * it * t * t * p2y + t * t * t;
  };
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) * 0.5;
      if (sampleX(mid) < x) lo = mid;
      else hi = mid;
    }
    return sampleY((lo + hi) * 0.5);
  };
}

const elevEase = cubicBezier(0.32, 0, 0.08, 1);
const pitchEase = cubicBezier(0.28, 0, 0.10, 1);

function getPieceTags(aug: AugmentDefinition): string[] {
  const tags: string[] = [];
  if (aug.symmetricPair) tags.push('자유 2기');
  if (aug.id === 'pawn-suicide' || aug.oneShot) tags.push('1기 한정');
  if (aug.id === 'queen-produce' || aug.id === 'knight-bigfoot' || aug.id === 'king-shotgun') {
    tags.push('쿨타임');
  }
  if (aug.id === 'bishop-edgerunner') tags.push('1턴 충전');
  if (aug.id === 'global-chess960') tags.push('왕 보호 배치');
  return tags;
}

function renderCodexPiece(aug: AugmentDefinition, owner: Color): React.ReactNode {
  if (aug.scope === 'GLOBAL') {
    if (aug.id === GLOBAL_MINI_BISHOP_ID) {
      return <MonolithPiece owner={owner} type="P" isMiniBishop />;
    }
    if (aug.id === GLOBAL_UPRISING_ID) {
      return <MonolithPiece owner={owner} type="P" augmentId={GLOBAL_UPRISING_ID} />;
    }
    if (aug.id === GLOBAL_FRIENDLY_FIRE_ID) {
      return <MonolithPiece owner={owner} type="N" augmentId={GLOBAL_FRIENDLY_FIRE_ID} />;
    }
    if (aug.id === GLOBAL_CHESS960_ID) {
      return <MonolithPiece owner={owner} type="R" augmentId={GLOBAL_CHESS960_ID} />;
    }
    if (aug.id === GLOBAL_TRUE_EQUALITY_ID) {
      return <MonolithPiece owner={owner} type="P" augmentId={GLOBAL_TRUE_EQUALITY_ID} />;
    }
    return <MonolithPiece owner={owner} type="P" augmentId={aug.id} />;
  }
  return <MonolithPiece owner={owner} type={aug.pieceType ?? 'P'} augmentId={aug.id} />;
}

function RawMonolithBody({
  type,
  fillL,
  fillR,
  fillC,
  stroke,
  strokeWidth,
}: {
  type: PieceType;
  fillL: string;
  fillR: string;
  fillC: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  const common =
    stroke && stroke !== 'none'
      ? {
          stroke,
          strokeWidth: strokeWidth ?? 2,
          strokeLinejoin: 'round' as const,
          strokeLinecap: 'round' as const,
        }
      : {
          stroke: 'none' as const,
        };
  if (type === 'P') {
    return (
      <g {...common}>
        <path d="M19.5 53L25.5 31H32V53Z" fill={fillL} />
        <path d="M32 14.5A7.8 7.8 0 0 0 32 30Z" fill={fillL} />
        <path d="M32 31H38.5L44.5 53H32Z" fill={fillR} />
        <path d="M32 14.5A7.8 7.8 0 0 1 32 30Z" fill={fillR} />
      </g>
    );
  }
  if (type === 'R') {
    return (
      <g {...common}>
        <polygon points="18,53 20.5,24 32,24 32,53" fill={fillL} />
        <polygon points="17.5,24 17.5,14.5 22.5,14.5 22.5,18.2 28.5,18.2 28.5,14.5 32,14.5 32,24" fill={fillL} />
        <polygon points="32,24 43.5,24 46,53 32,53" fill={fillR} />
        <polygon points="32,14.5 35.5,14.5 35.5,18.2 41.5,18.2 41.5,14.5 46.5,14.5 46.5,24 32,24" fill={fillR} />
      </g>
    );
  }
  if (type === 'N') {
    return (
      <g {...common}>
        <polygon points="17,53 20.5,35.5 32,27.5 32,53" fill={fillL} />
        <polygon points="20,25.5 14,22 25.5,11.5 32,10.5 32,28" fill={fillL} />
        <polygon points="32,27.5 41.5,29 47,53 32,53" fill={fillR} />
        <polygon points="32,10.5 39,11.5 44,21.5 42,29 32,28" fill={fillR} />
        <polygon points="27,7 31.5,11 26.5,13" fill={fillC} />
      </g>
    );
  }
  if (type === 'B') {
    return (
      <g {...common}>
        <path d="M20.5 53L25 32.5H32V53Z" fill={fillL} />
        <path d="M32 10L21 24.5L24.5 32H32Z" fill={fillL} />
        <path d="M32 32.5H39L43.5 53H32Z" fill={fillR} />
        <path d="M32 10L43 24.5L39.5 32H32Z" fill={fillR} />
        <circle cx="32" cy="8.5" r="2.6" fill={fillC} />
      </g>
    );
  }
  if (type === 'Q') {
    return (
      <g {...common}>
        <polygon points="17,53 21,29.5 32,29.5 32,53" fill={fillL} />
        <polygon points="14.5,16 20,29.5 32,29.5 32,13 27.5,21.5 22,12.5 20,21.5" fill={fillL} />
        <polygon points="32,29.5 43,29.5 47,53 32,53" fill={fillR} />
        <polygon points="32,13 32,29.5 44,29.5 49.5,16 44,21.5 42,12.5 36.5,21.5" fill={fillR} />
        <circle cx="32" cy="10.2" r="2.2" fill={fillC} />
      </g>
    );
  }
  return (
    <g {...common}>
      <rect x="30.2" y="6.2" width="3.6" height="9.2" rx="0.9" fill={fillC} />
      <rect x="27.2" y="8.8" width="9.6" height="3.2" rx="0.9" fill={fillC} />
      <polygon points="18,53 21.5,27 32,27 32,53" fill={fillL} />
      <path d="M16.5 18.5Q24 14.5 32 16V26.5H20.5Z" fill={fillL} />
      <polygon points="32,27 42.5,27 46,53 32,53" fill={fillR} />
      <path d="M32 16Q40 14.5 47.5 18.5L43.5 26.5H32Z" fill={fillR} />
    </g>
  );
}

const MiniBoardPreview: React.FC<{
  boardTheme: BoardThemeId;
  surface: SurfaceMode;
  pieceSet: PieceSetId;
}> = ({ boardTheme, surface, pieceSet }) => {
  const palette = BOARD_PALETTES[boardTheme];
  const surf = SURFACE_PALETTES[surface];
  const layout: Record<number, { owner: Color; type: PieceType }> = {
    1: { owner: 'b', type: 'R' },
    2: { owner: 'b', type: 'K' },
    6: { owner: 'b', type: 'P' },
    9: { owner: 'w', type: 'P' },
    13: { owner: 'w', type: 'N' },
    14: { owner: 'w', type: 'Q' },
  };
  return (
    <div className="board-preview-wrap" style={{ backgroundColor: surf.bg }}>
      <div className="mini-board" aria-hidden="true">
        {Array.from({ length: 16 }).map((_, idx) => {
          const r = Math.floor(idx / 4);
          const c = idx % 4;
          const isLight = (r + c) % 2 === 0;
          const piece = layout[idx];
          return (
            <div
              key={idx}
              className="mini-sq"
              style={{ backgroundColor: isLight ? palette.light : palette.dark }}
            >
              {piece && (
                <PieceSvg pieceSet={pieceSet} owner={piece.owner} type={piece.type} />
              )}
            </div>
          );
        })}
      </div>
      <div className="preview-meta" style={{ color: surface === 'light' ? '#1f2125' : '#efece6' }}>
        <div className="preview-meta-row">
          <span>테마</span>
          <strong>{surf.label}</strong>
        </div>
        <div className="preview-meta-row">
          <span>체스판</span>
          <strong>{palette.label}</strong>
        </div>
        <div className="preview-meta-row">
          <span>기물</span>
          <strong>{PIECE_LABELS_MAP[pieceSet]}</strong>
        </div>
      </div>
    </div>
  );
};

export const LobbyShell: React.FC<LobbyShellProps> = ({
  profile,
  onChangeProfileId,
  onChangeProfileAvatar,
  surface,
  boardTheme,
  pieceSet,
  moveSpeed,
  soundVolume,
  soundEnabled,
  autoFlipLocal,
  motionReduced,
  onChangeSurface,
  onChangeBoardTheme,
  onChangePieceSet,
  onChangeMoveSpeed,
  onChangeSoundVolume,
  onToggleSoundEnabled,
  onToggleAutoFlipLocal,
  onToggleMotionReduced,
  onResetSettings,
  wsUrl,
  defaultWsUrl,
  wsStatus,
  roomCode,
  matchFoundSignal,
  onlineErrorSignal,
  isDesktop,
  updateState,
  updateStatusNote,
  isPoweringOff,
  onChangeWsUrl,
  onCheckUpdates,
  onStartLocal,
  onQuickMatch,
  onCancelQuickMatch,
  onCreateRoom,
  onJoinRoom,
  onCancelRoom,
  onCompleteMatchReveal,
}) => {
  const [view, setView] = useState<LobbyView>('main');
  const [activeNav, setActiveNav] = useState<'start' | 'codex' | 'settings'>('start');
  const [lit, setLit] = useState(false);
  const [pawnPose, setPawnPose] = useState<PawnPose>('idle');
  const [burst, setBurst] = useState(false);
  const [blipSlice, setBlipSlice] = useState<{ top: number; opacity: number }>({
    top: 30,
    opacity: 0,
  });

  // 1F Desk Mode State
  const [selectedMode, setSelectedMode] = useState<ModeChoice | null>(null);
  const [localEnabled, setLocalEnabled] = useState(false);
  const [hoverMode, setHoverMode] = useState<DeskMode | null>(null);
  const [flashMode, setFlashMode] = useState<DeskMode | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const [dialDeg, setDialDeg] = useState<Record<DeskMode, number>>({
    augment: 0,
    classic: 0,
    local: 0,
  });
  const [animEpoch, setAnimEpoch] = useState<Record<DeskMode, number>>({
    augment: 1,
    classic: 1,
    local: 1,
  });
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [lobbyError, setLobbyError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Matchmaking sequential CRT states
  const [matchPhase, setMatchPhase] = useState<MatchPhase>('idle');
  const [foundLit, setFoundLit] = useState<Record<DeskMode, boolean>>({
    augment: false,
    classic: false,
    local: false,
  });
  const [foundOpponent, setFoundOpponent] = useState<PlayerProfile>({
    name: 'OPPONENT',
    rating: 1200,
  });

  // Codex State
  const allAugments = useMemo(() => listAugments(), []);
  const [codexScope, setCodexScope] = useState<'ALL' | 'PIECE' | 'GLOBAL'>('ALL');
  const [codexPiece, setCodexPiece] = useState<'ALL' | PieceType>('ALL');
  const [codexIndex, setCodexIndex] = useState(0);
  const [codexColor, setCodexColor] = useState<Color>('w');

  // B2 Settings note, tabs & Profile draft
  const [settingsTab, setSettingsTab] = useState<'general' | 'profile'>('general');
  const [settingsNote, setSettingsNote] = useState('');
  const [profileDraft, setProfileDraft] = useState(profile.id);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const volumeDragRef = useRef(false);

  useEffect(() => {
    setProfileDraft(profile.id);
  }, [profile.id]);

  // DOM refs for rAF elevator & parallax
  const rigRef = useRef<HTMLDivElement | null>(null);
  const deepShaftRef = useRef<HTMLDivElement | null>(null);
  const shaftWorldRef = useRef<HTMLDivElement | null>(null);
  const fgGirderRef = useRef<HTMLDivElement | null>(null);
  const fallenPileRef = useRef<HTMLDivElement | null>(null);
  const spotlightBeamRef = useRef<HTMLDivElement | null>(null);
  const leftAxisRef = useRef<HTMLElement | null>(null);
  const mainRoomRef = useRef<HTMLElement | null>(null);
  const deskPlaneRef = useRef<HTMLDivElement | null>(null);
  const obsWindowRef = useRef<HTMLDivElement | null>(null);
  const obsDepthRef = useRef<HTMLDivElement | null>(null);
  const glassGlareRef = useRef<HTMLDivElement | null>(null);
  const grainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanSweepRef = useRef<HTMLDivElement | null>(null);

  const cameraRef = useRef({ y: 0, pitch: 0 });
  const litRef = useRef(false);
  const viewRef = useRef<LobbyView>('main');
  const motionRef = useRef(motionReduced);
  viewRef.current = view;
  motionRef.current = motionReduced;

  const lightTimersRef = useRef<number[]>([]);
  const liveFlickerRef = useRef<number | null>(null);
  const burstTimersRef = useRef<number[]>([]);
  const matchTimersRef = useRef<number[]>([]);
  const joinStartedAtRef = useRef<number>(0);
  const matchPhaseRef = useRef<MatchPhase>('idle');
  matchPhaseRef.current = matchPhase;

  const clearMatchTimers = useCallback(() => {
    matchTimersRef.current.forEach((id) => window.clearTimeout(id));
    matchTimersRef.current = [];
  }, []);

  const clearLightTimers = useCallback(() => {
    lightTimersRef.current.forEach((id) => window.clearTimeout(id));
    lightTimersRef.current = [];
    if (liveFlickerRef.current !== null) {
      window.clearInterval(liveFlickerRef.current);
      liveFlickerRef.current = null;
    }
  }, []);

  const clearBurstTimers = useCallback(() => {
    burstTimersRef.current.forEach((id) => window.clearTimeout(id));
    burstTimersRef.current = [];
    setBurst(false);
    setBlipSlice({ top: 30, opacity: 0 });
  }, []);

  const setBeamValues = useCallback((beamAlpha: number, pileAlpha: number) => {
    if (spotlightBeamRef.current) spotlightBeamRef.current.style.opacity = String(beamAlpha);
    if (fallenPileRef.current) fallenPileRef.current.style.opacity = String(pileAlpha);
  }, []);

  const turnLightOn = useCallback(() => {
    if (litRef.current) return;
    litRef.current = true;
    setLit(true);
    clearBurstTimers();
    setPawnPose('idle');

    clearLightTimers();
    if (motionRef.current) {
      setBeamValues(1, 0.96);
      return;
    }

    const seq = [
      { at: 0, beam: 0.88, pile: 0.78 },
      { at: 50, beam: 0.24, pile: 0.04 },
      { at: 100, beam: 1.0, pile: 0.96 },
      { at: 150, beam: 0.44, pile: 0.26 },
      { at: 200, beam: 1.0, pile: 0.96 },
    ];
    for (const kf of seq) {
      lightTimersRef.current.push(
        window.setTimeout(() => {
          if (litRef.current) setBeamValues(kf.beam, kf.pile);
        }, kf.at)
      );
    }

    liveFlickerRef.current = window.setInterval(() => {
      if (!litRef.current || viewRef.current !== 'main') return;
      setBeamValues(
        Number((0.9 + Math.random() * 0.1).toFixed(2)),
        Number((0.86 + Math.random() * 0.12).toFixed(2))
      );
    }, 95);
  }, [clearBurstTimers, clearLightTimers, setBeamValues]);

  const turnLightOff = useCallback(() => {
    if (!litRef.current) return;
    litRef.current = false;
    setLit(false);
    clearLightTimers();

    if (motionRef.current) {
      setBeamValues(0.26, 0.012);
      return;
    }

    setBeamValues(0.55, 0.25);
    lightTimersRef.current.push(
      window.setTimeout(() => {
        if (!litRef.current) setBeamValues(0.26, 0.012);
      }, 55)
    );
  }, [clearLightTimers, setBeamValues]);

  const applySpatialTransforms = useCallback(() => {
    const { y, pitch: p } = cameraRef.current;

    if (rigRef.current) {
      const originY = Math.max(12, Math.min(88, 50 - y * 0.12));
      rigRef.current.style.perspectiveOrigin = `50% ${originY.toFixed(1)}%`;
    }
    if (deepShaftRef.current) {
      deepShaftRef.current.style.transform = `translate3d(0, ${(-y * 0.42).toFixed(2)}vh, 0)`;
    }
    if (shaftWorldRef.current) {
      shaftWorldRef.current.style.transform = `translate3d(0, ${(-y).toFixed(2)}vh, 0)`;
    }
    if (fgGirderRef.current) {
      fgGirderRef.current.style.transform = `translate3d(0, ${(-y * 1.45).toFixed(2)}vh, 0)`;
    }
    if (fallenPileRef.current) {
      fallenPileRef.current.style.transform = `translate3d(0, ${(y * 0.22).toFixed(2)}vh, 0)`;
    }
    if (spotlightBeamRef.current) {
      spotlightBeamRef.current.style.transform = `translate3d(0, ${(y * 0.16).toFixed(2)}vh, 0)`;
    }
    if (leftAxisRef.current) {
      leftAxisRef.current.style.transform = `translate3d(0, ${(-y * 0.16).toFixed(2)}vh, 0)`;
    }

    if (mainRoomRef.current && deskPlaneRef.current) {
      if (p > 0.001) {
        const roomTilt = 26 * p;
        const roomUpVh = -66 * p;
        const roomScale = 1 + 0.04 * p;
        mainRoomRef.current.style.transform = `translate3d(0, ${roomUpVh.toFixed(2)}vh, ${(-70 * p).toFixed(1)}px) rotateX(${roomTilt.toFixed(2)}deg) scale(${roomScale.toFixed(3)})`;
        mainRoomRef.current.style.opacity = String((1 - p * 0.72).toFixed(3));

        const deskY = 90 * (1 - p);
        const deskTilt = -28 * (1 - p);
        deskPlaneRef.current.style.transform = `translate3d(0, ${deskY.toFixed(2)}vh, 0) rotateX(${deskTilt.toFixed(2)}deg)`;
        deskPlaneRef.current.style.opacity = String(Math.min(1, p * 1.45).toFixed(3));
      } else {
        mainRoomRef.current.style.transform = '';
        mainRoomRef.current.style.opacity = '1';
        deskPlaneRef.current.style.transform = 'translate3d(0, 90vh, 0) rotateX(-28deg)';
        deskPlaneRef.current.style.opacity = '0';
      }
    }
  }, []);

  const elevRafRef = useRef<number | null>(null);
  const pitchRafRef = useRef<number | null>(null);

  const animateElevatorTo = useCallback(
    (targetY: number) => {
      if (elevRafRef.current) cancelAnimationFrame(elevRafRef.current);
      const startY = cameraRef.current.y;
      if (motionRef.current || Math.abs(targetY - startY) < 0.05) {
        cameraRef.current.y = targetY;
        applySpatialTransforms();
        return;
      }
      const startAt = performance.now();
      const duration = 920;
      const tick = (now: number) => {
        const t = Math.min(1, (now - startAt) / duration);
        cameraRef.current.y = startY + (targetY - startY) * elevEase(t);
        applySpatialTransforms();
        if (t < 1) {
          elevRafRef.current = requestAnimationFrame(tick);
        } else {
          elevRafRef.current = null;
        }
      };
      elevRafRef.current = requestAnimationFrame(tick);
    },
    [applySpatialTransforms]
  );

  const animatePitchTo = useCallback(
    (targetPitch: number) => {
      if (pitchRafRef.current) cancelAnimationFrame(pitchRafRef.current);
      const startP = cameraRef.current.pitch;
      if (motionRef.current || Math.abs(targetPitch - startP) < 0.005) {
        cameraRef.current.pitch = targetPitch;
        applySpatialTransforms();
        return;
      }
      const startAt = performance.now();
      const duration = 380;
      const tick = (now: number) => {
        const t = Math.min(1, (now - startAt) / duration);
        cameraRef.current.pitch = startP + (targetPitch - startP) * pitchEase(t);
        applySpatialTransforms();
        if (t < 1) {
          pitchRafRef.current = requestAnimationFrame(tick);
        } else {
          pitchRafRef.current = null;
        }
      };
      pitchRafRef.current = requestAnimationFrame(tick);
    },
    [applySpatialTransforms]
  );

  const cancelAllOnlineFlows = useCallback(() => {
    clearMatchTimers();
    if (matchPhaseRef.current === 'searching') {
      onCancelQuickMatch();
    } else if (roomCode) {
      onCancelRoom();
    }
    setMatchPhase('idle');
    setFoundLit({ augment: false, classic: false, local: false });
  }, [clearMatchTimers, onCancelQuickMatch, onCancelRoom, roomCode]);

  const navigateTo = useCallback(
    (nextView: LobbyView) => {
      const prevView = viewRef.current;
      if (nextView === prevView) return;
      setView(nextView);
      viewRef.current = nextView;

      if (nextView !== 'main') {
        turnLightOff();
        clearBurstTimers();
        setPawnPose('idle');
      }

      if (nextView !== 'play' && (matchPhaseRef.current !== 'idle' || roomCode)) {
        cancelAllOnlineFlows();
      }

      if (nextView === 'codex') {
        if (cameraRef.current.y !== 0) {
          cameraRef.current.y = 0;
          applySpatialTransforms();
        }
        animatePitchTo(1);
        return;
      }
      if (prevView === 'codex' && nextView === 'main') {
        animatePitchTo(0);
        return;
      }

      if (cameraRef.current.pitch > 0) {
        cameraRef.current.pitch = 0;
        applySpatialTransforms();
      }

      const floorY: Record<LobbyView, number> = {
        play: -210,
        main: 0,
        codex: 0,
        settings: 210,
      };
      animateElevatorTo(floorY[nextView]);
    },
    [
      animateElevatorTo,
      animatePitchTo,
      applySpatialTransforms,
      cancelAllOnlineFlows,
      clearBurstTimers,
      roomCode,
      turnLightOff,
    ]
  );

  // Pointer parallax & main window spotlight
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      if (!motionRef.current) {
        const nx = (e.clientX / w - 0.5) * 2;
        const ny = (e.clientY / h - 0.5) * 2;
        if (glassGlareRef.current) {
          glassGlareRef.current.style.transform = `translate3d(${(-nx * 22).toFixed(1)}px, ${(-ny * 9).toFixed(1)}px, 0)`;
        }
        if (obsDepthRef.current) {
          obsDepthRef.current.style.transform = `translate3d(${(nx * 6).toFixed(1)}px, ${(ny * 2.5).toFixed(1)}px, 0)`;
        }
      } else {
        if (glassGlareRef.current) glassGlareRef.current.style.transform = '';
        if (obsDepthRef.current) obsDepthRef.current.style.transform = '';
      }

      if (viewRef.current !== 'main' || !obsWindowRef.current) {
        turnLightOff();
        return;
      }
      const r = obsWindowRef.current.getBoundingClientRect();
      const inside =
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (inside) turnLightOn();
      else turnLightOff();
    };
    const onMouseLeave = () => turnLightOff();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onMouseLeave);
    };
  }, [turnLightOff, turnLightOn]);

  // Idle dark Pawn twitches
  useEffect(() => {
    let cancelled = false;
    let nextTimer: number | null = null;
    const schedule = () => {
      if (cancelled) return;
      nextTimer = window.setTimeout(() => {
        if (!litRef.current && viewRef.current === 'main' && !motionRef.current) {
          clearBurstTimers();
          const steps: Array<{ at: number; pose: PawnPose; blip: number | null }> = [
            {
              at: 0,
              pose: Math.random() < 0.16 ? 'rare-hollow' : Math.random() < 0.5 ? 'look-eye' : 'uprising-crown',
              blip: 28 + Math.random() * 44,
            },
            { at: 95, pose: 'idle', blip: null },
            {
              at: 165,
              pose: Math.random() < 0.5 ? 'uprising-crown' : 'look-eye',
              blip: 24 + Math.random() * 50,
            },
            { at: 250, pose: 'idle', blip: null },
          ];
          setBurst(true);
          for (const s of steps) {
            burstTimersRef.current.push(
              window.setTimeout(() => {
                if (litRef.current || viewRef.current !== 'main') return;
                setPawnPose(s.pose);
                setBlipSlice(
                  s.blip !== null ? { top: s.blip, opacity: 1 } : { top: 30, opacity: 0 }
                );
                setBurst(s.pose !== 'idle');
              }, s.at)
            );
          }
        }
        schedule();
      }, 2400 + Math.random() * 2600);
    };
    schedule();
    return () => {
      cancelled = true;
      if (nextTimer) window.clearTimeout(nextTimer);
    };
  }, [clearBurstTimers]);

  // Analog film grain & horizontal sweep
  useEffect(() => {
    const canvas = grainCanvasRef.current;
    if (!canvas) return;
    const off = document.createElement('canvas');
    off.width = 160;
    off.height = 160;
    const offCtx = off.getContext('2d');
    const gCtx = canvas.getContext('2d');
    if (!offCtx || !gCtx) return;

    const paint = () => {
      const img = offCtx.createImageData(160, 160);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random() > 0.5 ? 242 : 12;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
      offCtx.putImageData(img, 0, 0);
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
      const pat = gCtx.createPattern(off, 'repeat');
      if (pat) {
        gCtx.fillStyle = pat;
        gCtx.fillRect(0, 0, canvas.width, canvas.height);
      }
    };

    paint();
    let rafId = 0;
    let lastGrain = 0;
    let sweepY = -80;
    const loop = (now: number) => {
      if (!motionRef.current) {
        if (now - lastGrain > 62) {
          lastGrain = now;
          paint();
        }
        sweepY = (sweepY + 1.3) % (window.innerHeight + 160);
        if (scanSweepRef.current) {
          scanSweepRef.current.style.transform = `translate3d(0, ${(sweepY - 80).toFixed(1)}px, 0)`;
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Match Found unified sequential 1s/1s/1s ignition (works for QuickMatch, Join Room, & Room Host)
  const lastSeqHandledRef = useRef<number>(0);
  useEffect(() => {
    if (!matchFoundSignal || matchFoundSignal.seq === lastSeqHandledRef.current) return;
    lastSeqHandledRef.current = matchFoundSignal.seq;
    clearMatchTimers();

    const startSequentialFound = () => {
      setFoundOpponent(matchFoundSignal.opponent);
      setMatchPhase('found');
      setFoundLit({ augment: true, classic: false, local: false });

      matchTimersRef.current.push(
        window.setTimeout(() => {
          setFoundLit({ augment: true, classic: true, local: false });
        }, 1000)
      );
      matchTimersRef.current.push(
        window.setTimeout(() => {
          setFoundLit({ augment: true, classic: true, local: true });
        }, 2000)
      );
      matchTimersRef.current.push(
        window.setTimeout(() => {
          setMatchPhase('entering');
          onCompleteMatchReveal();
        }, 4000)
      );
    };

    if (matchPhaseRef.current === 'joining') {
      const elapsed = Date.now() - joinStartedAtRef.current;
      const remaining = Math.max(0, 1000 - elapsed);
      if (remaining > 0) {
        matchTimersRef.current.push(window.setTimeout(startSequentialFound, remaining));
      } else {
        startSequentialFound();
      }
    } else if (matchPhaseRef.current === 'idle') {
      // Room host was waiting idle with roomCode -> trigger 1s 타다닥 spinner before reveal
      setMatchPhase('joining');
      matchTimersRef.current.push(window.setTimeout(startSequentialFound, 1000));
    } else {
      startSequentialFound();
    }
  }, [clearMatchTimers, matchFoundSignal, onCompleteMatchReveal]);

  // Reset joining/searching if server reports error
  const lastErrSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!onlineErrorSignal || onlineErrorSignal.seq === lastErrSeqRef.current) return;
    lastErrSeqRef.current = onlineErrorSignal.seq;
    clearMatchTimers();
    setMatchPhase('idle');
    setFoundLit({ augment: false, classic: false, local: false });
    setLobbyError(onlineErrorSignal.message);
  }, [clearMatchTimers, onlineErrorSignal]);

  // Codex filtered items
  const filteredAugments = useMemo(() => {
    return allAugments.filter((a) => {
      if (codexScope === 'GLOBAL' && a.scope !== 'GLOBAL') return false;
      if (codexScope === 'PIECE' && a.scope !== 'PIECE') return false;
      if (codexPiece !== 'ALL' && a.pieceType !== codexPiece) return false;
      return true;
    });
  }, [allAugments, codexPiece, codexScope]);

  const safeCodexIdx = filteredAugments.length > 0 ? Math.min(codexIndex, filteredAugments.length - 1) : 0;
  const activeAugment = filteredAugments[safeCodexIdx] ?? null;

  // Global keyboard shortcuts inside lobby
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === 'Escape') {
        if (matchPhaseRef.current === 'searching') {
          cancelAllOnlineFlows();
          return;
        }
        if (viewRef.current !== 'main' && matchPhaseRef.current === 'idle') {
          navigateTo('main');
          return;
        }
      }
      if (viewRef.current === 'codex') {
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          setCodexIndex((prev) => Math.max(0, prev - 1));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          setCodexIndex((prev) => Math.min(Math.max(0, filteredAugments.length - 1), prev + 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelAllOnlineFlows, filteredAugments.length, navigateTo]);

  useEffect(() => {
    applySpatialTransforms();
  }, [applySpatialTransforms]);

  useEffect(() => {
    return () => {
      clearMatchTimers();
      clearLightTimers();
      clearBurstTimers();
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      if (elevRafRef.current) cancelAnimationFrame(elevRafRef.current);
      if (pitchRafRef.current) cancelAnimationFrame(pitchRafRef.current);
    };
  }, [clearBurstTimers, clearLightTimers, clearMatchTimers]);

  const activeEngineModeId =
    selectedMode === 'classic' ? 'classic-standard' : 'classic-king-capture';

  const triggerSelectFlash = useCallback((m: DeskMode) => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    setFlashMode(null);
    window.requestAnimationFrame(() => {
      setFlashMode(m);
      flashTimerRef.current = window.setTimeout(() => {
        setFlashMode((cur) => (cur === m ? null : cur));
        flashTimerRef.current = null;
      }, 340);
    });
  }, []);

  const handleCrtHoverEnter = (m: DeskMode) => {
    setHoverMode(m);
    const alreadyLit =
      (m === 'augment' && selectedMode === 'augment') ||
      (m === 'classic' && selectedMode === 'classic') ||
      (m === 'local' && localEnabled);
    if (!alreadyLit && matchPhase === 'idle') {
      setAnimEpoch((prev) => ({ ...prev, [m]: prev[m] + 1 }));
    }
  };

  const handleCrtClick = (m: DeskMode) => {
    if (matchPhase !== 'idle') return;
    setDialDeg((prev) => ({ ...prev, [m]: prev[m] + 45 }));
    setLobbyError('');

    if (m === 'local') {
      const next = !localEnabled;
      setLocalEnabled(next);
      if (next) {
        triggerSelectFlash('local');
      } else if (flashMode === 'local') {
        setFlashMode(null);
      }
      return;
    }

    if (selectedMode === m) {
      if (roomCode) onCancelRoom();
      setSelectedMode(null);
      if (flashMode === m) setFlashMode(null);
      return;
    }

    if (roomCode) onCancelRoom();
    setSelectedMode(m);
    triggerSelectFlash(m);
  };

  const handleVolumeX = (clientX: number) => {
    const track = volumeTrackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const snapped = Number((Math.round(ratio / 0.05) * 0.05).toFixed(2));
    onChangeSoundVolume(snapped);
  };

  const pawnTransform =
    pawnPose === 'look-eye'
      ? 'translate3d(-9px, -3px, 0) rotate(-4.5deg) scale(1.015)'
      : pawnPose === 'uprising-crown'
        ? 'translate3d(7px, -4px, 0) rotate(4.8deg) scale(1.02)'
        : pawnPose === 'rare-hollow'
          ? 'translate3d(0px, -7px, 0) rotate(1.5deg) scale(1.035)'
          : 'translate3d(0, 0, 0) rotate(0deg) scale(1)';

  const controlsLocked = matchPhase !== 'idle' || Boolean(roomCode);
  const matchBtnLocked = matchPhase === 'found' || matchPhase === 'entering';

  const isAugmentLit = matchPhase === 'idle' && (selectedMode === 'augment' || hoverMode === 'augment');
  const isClassicLit = matchPhase === 'idle' && (selectedMode === 'classic' || hoverMode === 'classic');
  const isLocalLit = matchPhase === 'idle' && (localEnabled || hoverMode === 'local');

  const isAugmentPreview = matchPhase === 'idle' && hoverMode === 'augment' && selectedMode !== 'augment';
  const isClassicPreview = matchPhase === 'idle' && hoverMode === 'classic' && selectedMode !== 'classic';
  const isLocalPreview = matchPhase === 'idle' && hoverMode === 'local' && !localEnabled;

  return (
    <div
      className={`chesu-lobby${burst ? ' is-burst' : ''}${motionReduced ? ' is-motion-reduced' : ''}${isPoweringOff ? ' is-poweroff' : ''}`}
      data-view={view}
      data-lit={lit ? 'true' : 'false'}
    >
      <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
        <defs>
          <clipPath id="crtTubeClip" clipPathUnits="objectBoundingBox">
            <path d="M 0.032,0.052 Q 0.5,0.008 0.968,0.052 Q 0.994,0.5 0.968,0.948 Q 0.5,0.992 0.032,0.948 Q 0.006,0.5 0.032,0.052 Z" />
          </clipPath>
        </defs>
      </svg>

      <div className="viewport-rig" ref={rigRef}>
        {/* LAYER 0 */}
        <div className="deep-shaft-layer" ref={deepShaftRef} aria-hidden="true">
          <div className="deep-cable c1" />
          <div className="deep-cable c2" />
          <div className="deep-cable c3" />
          <div className="deep-cable c4" />
        </div>

        {/* LAYER 1 */}
        <div className="shaft-world" ref={shaftWorldRef}>
          {/* 1F: MODE SELECTION (-210vh) */}
          <section className="floor-room floor-1f" aria-label="모드 선택">
            <div
              className="desk-stage"
              id="deskStage"
              data-match-phase={matchPhase}
              data-local={localEnabled ? 'true' : 'false'}
              data-active-mode={matchPhase === 'idle' ? (hoverMode ?? selectedMode ?? undefined) : undefined}
            >
              <button
                type="button"
                className="back-btn mode-back-btn"
                disabled={matchPhase === 'found' || matchPhase === 'entering'}
                onClick={() => navigateTo('main')}
              >
                ← 뒤로
              </button>
              <div className="desk-ambient-wash" aria-hidden="true" />

              <svg className="desk-wall-cables" viewBox="0 0 1280 800" preserveAspectRatio="none" aria-hidden="true">
                <path d="M 380 420 C 370 510, 445 535, 452 630" fill="none" stroke="rgba(0,0,0,0.65)" strokeWidth="7" />
                <path d="M 380 420 C 370 510, 445 535, 452 630" fill="none" stroke="rgba(239,236,230,0.035)" strokeWidth="2" />
                <path d="M 710 230 C 745 340, 815 410, 845 620" fill="none" stroke="rgba(0,0,0,0.65)" strokeWidth="6" />
                <path d="M 710 230 C 745 340, 815 410, 845 620" fill="none" stroke="rgba(239,236,230,0.03)" strokeWidth="1.5" />
              </svg>

              <div className="desk-surface" aria-hidden="true">
                <div className="desk-front-lip" />
              </div>

              <div className="desk-rig">
                {/* 1. 증강 체스 CRT */}
                <button
                  type="button"
                  className={`crt-unit mode-augment${selectedMode === 'augment' ? ' is-selected' : ''}${isAugmentLit ? ' is-lit' : ''}${isAugmentPreview ? ' is-preview' : ''}${flashMode === 'augment' ? ' is-select-flash' : ''}${foundLit.augment ? ' is-found-lit' : ''}`}
                  data-mode="augment"
                  onMouseEnter={() => handleCrtHoverEnter('augment')}
                  onMouseLeave={() => setHoverMode((cur) => (cur === 'augment' ? null : cur))}
                  onClick={() => handleCrtClick('augment')}
                >
                  <div className="desk-shadow" />
                  <div className="crt-feet"><span className="crt-foot" /><span className="crt-foot" /></div>
                  <div className="crt-front">
                    <div className="crt-bezel-well">
                      <div className="crt-screen">
                        <div className="crt-phosphor-bg" />
                        <div className="crt-diorama" key={`aug-${animEpoch.augment}`}>
                          <svg className="crt-hero-bg" viewBox="0 0 414 295" preserveAspectRatio="xMidYMid slice">
                            <polygon className="aug-slab" points="-20,0 198,0 132,295 -20,295" fill="#1e4d37" />
                            <polygon className="aug-slab" points="168,0 198,0 132,295 102,295" fill="rgba(255,255,255,0.08)" />
                            <g className="aug-muzzle-arc">
                              <path d="M 184 94 A 78 78 0 0 1 206 200" fill="none" stroke="#16181c" strokeWidth="3.2" strokeLinecap="round" />
                              <path d="M 198 112 A 54 54 0 0 1 212 184" fill="none" stroke="#559e77" strokeWidth="2.4" strokeLinecap="round" />
                            </g>
                          </svg>
                          <div className="aug-card c-silver" style={{ left: '204px', top: '82px' }}>
                            <div className="aug-card-bar" style={{ background: '#a4acb8' }} />
                            <div className="aug-card-icon">
                              <MonolithPiece owner="w" type="P" augmentId="pawn-spy" />
                            </div>
                            <div className="aug-card-tier" style={{ color: '#a4acb8' }}>SILVER</div>
                          </div>
                          <div className="aug-card c-gold" style={{ left: '266px', top: '64px' }}>
                            <div className="aug-card-bar" style={{ background: '#d1a14c' }} />
                            <div className="aug-card-icon">
                              <MonolithPiece owner="w" type="N" augmentId="knight-bigfoot" />
                            </div>
                            <div className="aug-card-tier" style={{ color: '#d1a14c' }}>GOLD</div>
                          </div>
                          <div className="aug-card c-prism" style={{ left: '326px', top: '88px' }}>
                            <div className="aug-card-bar" style={{ background: '#9f89d6' }} />
                            <div className="aug-card-icon">
                              <MonolithPiece owner="b" type="K" augmentId="king-necromancer" />
                            </div>
                            <div className="aug-card-tier" style={{ color: '#9f89d6' }}>PRISM</div>
                          </div>
                          <div className="crt-actor aug-hero-king" style={{ left: '10px', top: '28px', width: '214px', height: '214px' }}>
                            <MonolithPiece owner="w" type="K" augmentId="king-shotgun" />
                          </div>
                        </div>
                        <div className="crt-ignition-flash" />
                        <div className="crt-select-bloom" />
                        <div className="crt-glass-overlay" />
                        <svg className="crt-rim-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                          <path className="crt-rim-path" d="M 3.2,5.2 Q 50,0.8 96.8,5.2 Q 99.4,50 96.8,94.8 Q 50,99.2 3.2,94.8 Q 0.6,50 3.2,5.2 Z" />
                          <path d="M 8,15 Q 34,8 58,10" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
                        </svg>
                        <div className="crt-label">
                          <div className="tile-title" style={{ fontSize: '22px' }}>증강 체스</div>
                        </div>
                        <div className="crt-search-spinner" aria-hidden="true">
                          <svg className="search-ring-svg" width="44" height="44" viewBox="0 0 44 44" fill="none">
                            <circle cx="22" cy="22" r="17" stroke="rgba(239,236,230,0.16)" strokeWidth="2.5" />
                            <path d="M 22 5 A 17 17 0 0 1 39 22" stroke="#f4f1ea" strokeWidth="2.5" strokeLinecap="round" />
                          </svg>
                        </div>
                        <div className="crt-found-layer" aria-hidden="true">
                          <div className="found-headline">상대 발견</div>
                        </div>
                      </div>
                    </div>
                    <div className="crt-chin">
                      <div className="crt-chin-vents" />
                      <div className="crt-chin-knobs">
                        <span className="crt-tally-bar" />
                        <span className="crt-dial" style={{ transform: `rotate(${dialDeg.augment}deg)` }} />
                        <span className="crt-led" />
                      </div>
                    </div>
                  </div>
                </button>

                {/* 2. 일반 체스 CRT */}
                <button
                  type="button"
                  className={`crt-unit mode-classic${selectedMode === 'classic' ? ' is-selected' : ''}${isClassicLit ? ' is-lit' : ''}${isClassicPreview ? ' is-preview' : ''}${flashMode === 'classic' ? ' is-select-flash' : ''}${foundLit.classic ? ' is-found-lit' : ''}`}
                  data-mode="classic"
                  onMouseEnter={() => handleCrtHoverEnter('classic')}
                  onMouseLeave={() => setHoverMode((cur) => (cur === 'classic' ? null : cur))}
                  onClick={() => handleCrtClick('classic')}
                >
                  <div className="desk-shadow" />
                  <div className="crt-feet"><span className="crt-foot" /><span className="crt-foot" /></div>
                  <div className="crt-front">
                    <div className="crt-bezel-well">
                      <div className="crt-screen">
                        <div className="crt-phosphor-bg" />
                        <div className="crt-diorama" key={`cls-${animEpoch.classic}`}>
                          <svg className="crt-hero-bg" viewBox="0 0 304 203" preserveAspectRatio="xMidYMid slice">
                            <rect x="34" y="0" width="96" height="162" fill="rgba(27, 34, 46, 0.14)" />
                            <line x1="82" y1="8" x2="82" y2="152" stroke="rgba(200, 150, 78, 0.45)" strokeWidth="1.5" strokeDasharray="4 4" />
                            <rect x="-10" y="146" width="324" height="66" fill="#4f3622" />
                            <rect x="-10" y="146" width="324" height="4" fill="#c8964e" opacity="0.82" />
                            <ellipse className="cls-check-ring" cx="212" cy="144" rx="54" ry="12" fill="none" stroke="#c8964e" strokeWidth="2" />
                          </svg>
                          <div className="crt-actor cls-rook-slam" style={{ left: '16px', top: '14px', width: '144px', height: '144px' }}>
                            <MonolithPiece owner="w" type="R" />
                          </div>
                          <div className="crt-actor cls-king-fall" style={{ left: '148px', top: '14px', width: '136px', height: '136px' }}>
                            <MonolithPiece owner="b" type="K" />
                          </div>
                        </div>
                        <div className="crt-ignition-flash" />
                        <div className="crt-select-bloom" />
                        <div className="crt-glass-overlay" />
                        <svg className="crt-rim-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                          <path className="crt-rim-path" d="M 3.2,5.2 Q 50,0.8 96.8,5.2 Q 99.4,50 96.8,94.8 Q 50,99.2 3.2,94.8 Q 0.6,50 3.2,5.2 Z" />
                          <path d="M 8,15 Q 34,8 58,10" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
                        </svg>
                        <div className="crt-label">
                          <div className="tile-title" style={{ fontSize: '19px' }}>일반 체스</div>
                        </div>
                        <div className="crt-search-spinner" aria-hidden="true">
                          <svg className="search-ring-svg" width="44" height="44" viewBox="0 0 44 44" fill="none">
                            <circle cx="22" cy="22" r="17" stroke="rgba(239,236,230,0.16)" strokeWidth="2.5" />
                            <path d="M 22 5 A 17 17 0 0 1 39 22" stroke="#f4f1ea" strokeWidth="2.5" strokeLinecap="round" />
                          </svg>
                        </div>
                        <div className="crt-found-layer" aria-hidden="true">
                          <div className="found-kicker">ID</div>
                          <div className="found-value" id="foundOpponentId">{foundOpponent.name}</div>
                        </div>
                      </div>
                    </div>
                    <div className="crt-chin">
                      <div className="crt-chin-vents" />
                      <div className="crt-chin-knobs">
                        <span className="crt-tally-bar" />
                        <span className="crt-dial" style={{ transform: `rotate(${dialDeg.classic}deg)` }} />
                        <span className="crt-led" />
                      </div>
                    </div>
                  </div>
                </button>

                {/* 3. 로컬 토글 CRT */}
                <button
                  type="button"
                  className={`crt-unit mode-local${localEnabled ? ' is-local-on' : ''}${isLocalLit ? ' is-lit' : ''}${isLocalPreview ? ' is-preview' : ''}${flashMode === 'local' ? ' is-select-flash' : ''}${foundLit.local ? ' is-found-lit' : ''}`}
                  data-mode="local"
                  onMouseEnter={() => handleCrtHoverEnter('local')}
                  onMouseLeave={() => setHoverMode((cur) => (cur === 'local' ? null : cur))}
                  onClick={() => handleCrtClick('local')}
                >
                  <div className="desk-shadow" style={{ bottom: '-10px', height: '14px' }} />
                  <div className="crt-feet"><span className="crt-foot" /><span className="crt-foot" /></div>
                  <div className="crt-front" style={{ padding: '11px 12px 26px 12px' }}>
                    <div className="crt-bezel-well" style={{ padding: '5px' }}>
                      <div className="crt-screen">
                        <div className="crt-phosphor-bg" />
                        <div className="crt-diorama" key={`loc-${animEpoch.local}`}>
                          <svg className="crt-hero-bg" viewBox="0 0 268 167" preserveAspectRatio="xMidYMid slice">
                            <rect x="0" y="0" width="134" height="167" fill="#f3eee3" />
                            <rect x="134" y="0" width="134" height="167" fill="#1b1f27" />
                            <rect x="226" y="0" width="42" height="167" fill="#9c322b" opacity="0.85" />
                            <line x1="134" y1="0" x2="134" y2="167" stroke="#c94a3f" strokeWidth="2.2" />
                            <g transform="translate(62, 12)">
                              <rect className="loc-plunger-l" x="26" y="-2" width="22" height="8" rx="2" fill="#e6e1d6" stroke="#181a1f" strokeWidth="1.4" />
                              <rect className="loc-plunger-r" x="96" y="-2" width="22" height="8" rx="2" fill="#c94a3f" stroke="#181a1f" strokeWidth="1.4" />
                              <rect x="10" y="6" width="124" height="52" rx="8" fill="#15181e" stroke="#424752" strokeWidth="1.5" />
                              <circle cx="44" cy="32" r="17" fill="#f5f1e8" stroke="#2c3038" strokeWidth="1.5" />
                              <line x1="44" y1="32" x2="44" y2="19" stroke="#15181e" strokeWidth="2" strokeLinecap="round" className="loc-clock-hand" />
                              <circle cx="44" cy="32" r="2.2" fill="#c94a3f" />
                              <circle cx="100" cy="32" r="17" fill="#f5f1e8" stroke="#2c3038" strokeWidth="1.5" />
                              <line x1="100" y1="32" x2="108" y2="22" stroke="#15181e" strokeWidth="2" strokeLinecap="round" />
                              <circle cx="100" cy="32" r="2.2" fill="#15181e" />
                            </g>
                          </svg>
                          <div className="crt-actor loc-pawn-w" style={{ left: '26px', top: '44px', width: '92px', height: '92px' }}>
                            <MonolithPiece owner="w" type="P" />
                          </div>
                          <div className="crt-actor loc-pawn-b" style={{ left: '150px', top: '44px', width: '92px', height: '92px' }}>
                            <MonolithPiece owner="b" type="P" />
                          </div>
                        </div>
                        <div className="crt-ignition-flash" />
                        <div className="crt-select-bloom" />
                        <div className="crt-glass-overlay" />
                        <svg className="crt-rim-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                          <path className="crt-rim-path" d="M 3.2,5.2 Q 50,0.8 96.8,5.2 Q 99.4,50 96.8,94.8 Q 50,99.2 3.2,94.8 Q 0.6,50 3.2,5.2 Z" />
                          <path d="M 8,15 Q 34,8 58,10" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />
                        </svg>
                        <div className="crt-label" style={{ left: '20px', bottom: '13px' }}>
                          <div className="tile-title-row">
                            <span className="tile-title" style={{ fontSize: '17px' }}>로컬</span>
                            <span className="local-state-tag" id="localStateTag">{localEnabled ? 'ON' : 'OFF'}</span>
                          </div>
                        </div>
                        <div className="crt-search-spinner" aria-hidden="true">
                          <svg className="search-ring-svg" width="44" height="44" viewBox="0 0 44 44" fill="none">
                            <circle cx="22" cy="22" r="17" stroke="rgba(239,236,230,0.16)" strokeWidth="2.5" />
                            <path d="M 22 5 A 17 17 0 0 1 39 22" stroke="#f4f1ea" strokeWidth="2.5" strokeLinecap="round" />
                          </svg>
                        </div>
                        <div className="crt-found-layer" aria-hidden="true">
                          <div className="found-kicker">레이팅</div>
                          <div className="found-value" id="foundOpponentRating">{foundOpponent.rating}</div>
                        </div>
                      </div>
                    </div>
                    <div className="crt-chin">
                      <div className="crt-chin-vents" style={{ width: '34px' }} />
                      <div className="crt-chin-knobs">
                        <span className="crt-tally-bar" style={{ width: '26px' }} />
                        <span className="crt-dial" style={{ transform: `rotate(${dialDeg.local}deg)` }} />
                        <span className="crt-led" />
                      </div>
                    </div>
                  </div>
                </button>

                {/* Right Desk Console (Hovering never wakes or replays any CRT) */}
                <div
                  className="mode-action-panel"
                  id="modeActionPanel"
                  data-selected-mode={selectedMode ?? 'none'}
                  data-local={localEnabled ? 'true' : 'false'}
                >
                  <div className="console-accent-bar" aria-hidden="true" />
                  {localEnabled ? (
                    <>
                      <div>
                        <div className="action-head-row">
                          <div className="action-head-title">
                            {selectedMode === 'augment'
                              ? '증강 체스'
                              : selectedMode === 'classic'
                                ? '일반 체스'
                                : '모드 선택'}
                          </div>
                          <span className="console-local-pill">로컬</span>
                        </div>
                      </div>
                      <div className="action-controls">
                        <button
                          type="button"
                          className="btn-flat is-hi"
                          id="startLocalBtn"
                          disabled={!selectedMode || matchPhase !== 'idle'}
                          onClick={() => {
                            if (!selectedMode || matchPhase !== 'idle') return;
                            onStartLocal(activeEngineModeId);
                          }}
                        >
                          시작
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <div className="action-head-title">
                          {selectedMode === 'augment'
                            ? '증강 체스'
                            : selectedMode === 'classic'
                              ? '일반 체스'
                              : '모드 선택'}
                        </div>
                        {roomCode && matchPhase === 'idle' ? (
                          <div className="lobby-status" id="lobbyStatus">
                            <span>방 코드 <strong>{roomCode}</strong></span>
                            <div style={{ display: 'flex', gap: '4px' }}>
                              <button
                                type="button"
                                className="btn-mini"
                                id="copyCodeBtn"
                                onClick={() => {
                                  try { void navigator.clipboard?.writeText(roomCode); } catch {}
                                  setCopiedCode(true);
                                  window.setTimeout(() => setCopiedCode(false), 1200);
                                }}
                              >
                                {copiedCode ? '복사됨' : '복사'}
                              </button>
                              <button
                                type="button"
                                className="btn-mini"
                                id="cancelRoomBtn"
                                onClick={() => onCancelRoom()}
                              >
                                취소
                              </button>
                            </div>
                          </div>
                        ) : lobbyError ? (
                          <div className="lobby-status" id="lobbyStatus">
                            <span>{lobbyError}</span>
                          </div>
                        ) : null}
                      </div>

                      <div className="action-controls">
                        <div className="action-row">
                          <input
                            type="text"
                            className="code-field"
                            id="roomCodeInput"
                            maxLength={6}
                            placeholder="방 코드"
                            value={joinCodeInput}
                            disabled={controlsLocked}
                            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                          />
                          <button
                            type="button"
                            className="btn-flat"
                            id="joinRoomBtn"
                            disabled={controlsLocked}
                            onClick={() => {
                              const cleaned = joinCodeInput.trim().toUpperCase();
                              if (!cleaned) {
                                setLobbyError('방 코드를 입력하세요');
                                return;
                              }
                              setLobbyError('');
                              joinStartedAtRef.current = Date.now();
                              setMatchPhase('joining');
                              onJoinRoom(cleaned);
                            }}
                          >
                            입장
                          </button>
                        </div>
                        <div className="action-row">
                          <button
                            type="button"
                            className="btn-flat"
                            id="createRoomBtn"
                            style={{ flex: 1 }}
                            disabled={controlsLocked || !selectedMode}
                            onClick={() => {
                              if (!selectedMode) return;
                              setLobbyError('');
                              onCreateRoom(activeEngineModeId);
                            }}
                          >
                            방 만들기
                          </button>
                          <button
                            type="button"
                            className="btn-flat is-hi"
                            id="quickMatchBtn"
                            style={{ flex: 1 }}
                            disabled={matchBtnLocked || Boolean(roomCode) || (matchPhase === 'idle' && !selectedMode)}
                            onClick={() => {
                              setLobbyError('');
                              if (matchPhase === 'idle') {
                                if (!selectedMode) return;
                                setMatchPhase('searching');
                                onQuickMatch(activeEngineModeId);
                              } else if (matchPhase === 'searching') {
                                clearMatchTimers();
                                setMatchPhase('idle');
                                onCancelQuickMatch();
                              }
                            }}
                          >
                            {matchPhase === 'searching' ? '취소' : '게임 찾기'}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* UPPER SHAFT GAP */}
          <div className="shaft-gap gap-upper" aria-hidden="true">
            <div className="gap-back-wall" />
            <div className="gap-wall-left" />
            <div className="gap-wall-right" />
            <div className="gap-slab top" />
            <div className="gap-rib" style={{ top: '18%' }} />
            <div className="gap-rib" style={{ top: '38%' }} />
            <div className="gap-rib" style={{ top: '62%' }} />
            <div className="gap-rib" style={{ top: '82%' }} />
            <div className="gap-slit-light" style={{ top: '25%' }} />
            <div className="gap-slit-light right" style={{ top: '48%' }} />
            <div className="gap-slit-light" style={{ top: '72%' }} />
            <div className="gap-conduit p1" />
            <div className="gap-conduit p2" />
            <div className="gap-conduit p3" />
            <div className="gap-ladder" />
            <div className="gap-slab bot" />
          </div>

          {/* MAIN OBSERVATION ROOM (0vh) */}
          <section className="floor-room floor-b1" ref={mainRoomRef} aria-label="메인 화면">
            <div className="obs-window-assembly" ref={obsWindowRef}>
              <div className="obs-window-reveal">
                <svg className="obs-rivet tl" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="currentColor" opacity="0.45" /><line x1="2" y1="4" x2="6" y2="4" stroke="#090a0d" strokeWidth="1" /></svg>
                <svg className="obs-rivet tr" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="currentColor" opacity="0.45" /><line x1="2" y1="4" x2="6" y2="4" stroke="#090a0d" strokeWidth="1" /></svg>
                <svg className="obs-rivet bl" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="currentColor" opacity="0.45" /><line x1="2" y1="4" x2="6" y2="4" stroke="#090a0d" strokeWidth="1" /></svg>
                <svg className="obs-rivet br" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="currentColor" opacity="0.45" /><line x1="2" y1="4" x2="6" y2="4" stroke="#090a0d" strokeWidth="1" /></svg>

                <div className="obs-chamber">
                  <div className="spotlight-beam" ref={spotlightBeamRef} />
                  <div className="obs-depth-wrap" ref={obsDepthRef}>
                    <div className="fallen-pile-wrap" ref={fallenPileRef}>
                      <svg className="fallen-pile-svg" viewBox="0 0 920 800" preserveAspectRatio="xMidYMax slice">
                        <defs>
                          <filter id="pileDepth" x="-15%" y="-15%" width="130%" height="130%">
                            <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.88" />
                          </filter>
                          <radialGradient id="moundBase" cx="54%" cy="88%" r="55%">
                            <stop offset="0%" stopColor="#11100f" />
                            <stop offset="72%" stopColor="#060607" />
                            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
                          </radialGradient>
                        </defs>
                        <path d="M 130 800 C 210 660, 390 455, 565 445 C 745 455, 865 655, 920 800 Z" fill="url(#moundBase)" />
                        {MOUND_PIECES.map((p, idx) => {
                          const f = Math.max(0.35, Math.min(1.0, p.shade));
                          const ch = (hi: number, lo: number) => Math.round(hi * f + lo * (1 - f));
                          const fillL = `rgb(${ch(72, 16)}, ${ch(67, 15)}, ${ch(61, 14)})`;
                          const fillR = `rgb(${ch(32, 8)}, ${ch(30, 7)}, ${ch(28, 7)})`;
                          const fillC = `rgb(${ch(90, 20)}, ${ch(84, 19)}, ${ch(76, 18)})`;
                          return (
                            <g
                              key={idx}
                              filter="url(#pileDepth)"
                              transform={`translate(${p.x}, ${p.y}) rotate(${p.rot}) scale(${p.scale}) translate(-32, -32)`}
                            >
                              <RawMonolithBody
                                type={p.type}
                                fillL="#060607"
                                fillR="#060607"
                                fillC="#060607"
                                stroke="#060607"
                                strokeWidth={2.8}
                              />
                              <RawMonolithBody
                                type={p.type}
                                fillL="none"
                                fillR="none"
                                fillC="none"
                                stroke={`rgba(214, 206, 192, ${p.rim})`}
                                strokeWidth={1.6}
                              />
                              <RawMonolithBody
                                type={p.type}
                                fillL={fillL}
                                fillR={fillR}
                                fillC={fillC}
                                stroke="none"
                              />
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    <div className="pawn-anchor" style={{ transform: pawnTransform }}>
                      <svg className="pawn-svg" viewBox="0 0 64 64">
                        <defs>
                          <linearGradient id="pawnGradL" x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0%" stopColor="#F2EDE3" />
                            <stop offset="100%" stopColor="#C5BCB0" />
                          </linearGradient>
                        </defs>
                        <RawMonolithBody
                          type="P"
                          fillL={pawnPose === 'rare-hollow' ? '#EFECE6' : '#060607'}
                          fillR={pawnPose === 'rare-hollow' ? '#EFECE6' : '#060607'}
                          fillC={pawnPose === 'rare-hollow' ? '#EFECE6' : '#060607'}
                          stroke={pawnPose === 'rare-hollow' ? '#EFECE6' : '#060607'}
                          strokeWidth={pawnPose === 'rare-hollow' ? 3.2 : 3.6}
                        />
                        <RawMonolithBody
                          type="P"
                          fillL={pawnPose === 'rare-hollow' ? '#060607' : 'url(#pawnGradL)'}
                          fillR={pawnPose === 'rare-hollow' ? '#020203' : '#585349'}
                          fillC="#FFFFFF"
                          stroke="none"
                        />
                        {pawnPose === 'look-eye' && (
                          <>
                            <path d="M24.2 22.5 Q32 17.8 39.8 22.5 Q32 27.2 24.2 22.5 Z" fill="#070708" stroke="#efece6" strokeWidth="0.85" />
                            <circle cx="31.7" cy="22.5" r="2.3" fill="#efece6" />
                            <circle cx="31.5" cy="22.5" r="1.05" fill="#000000" />
                          </>
                        )}
                        {pawnPose === 'uprising-crown' && (
                          <>
                            <path d="M23.5 16L25.8 9.2L29.2 12.8L32.2 7.2V16Z" fill="#060607" stroke="#060607" strokeWidth="2.6" strokeLinejoin="round" />
                            <path d="M32 7.2L34.8 12.8L38.2 9.2L40.5 16H32Z" fill="#060607" stroke="#060607" strokeWidth="2.6" strokeLinejoin="round" />
                            <path d="M23.5 16L25.8 9.2L29.2 12.8L32.2 7.2V16Z" fill="#F0EBE1" />
                            <path d="M32 7.2L34.8 12.8L38.2 9.2L40.5 16H32Z" fill="#686258" />
                          </>
                        )}
                        {pawnPose === 'rare-hollow' && (
                          <>
                            <circle cx="28.5" cy="22.5" r="2.2" fill="#000000" />
                            <circle cx="35.5" cy="22.5" r="2.2" fill="#000000" />
                            <circle cx="28.4" cy="22.5" r="0.92" fill="#ffffff" />
                            <circle cx="35.4" cy="22.5" r="0.92" fill="#ffffff" />
                          </>
                        )}
                      </svg>
                    </div>
                  </div>
                  <div className="bottom-abyss" />
                  <div className="obs-glass-pane">
                    <div className="obs-mullion" />
                    <div className="obs-glare" ref={glassGlareRef} />
                    <svg className="obs-scratches" viewBox="0 0 800 600" preserveAspectRatio="none">
                      <g stroke="rgba(239, 236, 230, 0.085)" strokeWidth="0.75" strokeLinecap="round" fill="none">
                        <path d="M36 42 L68 58" />
                        <path d="M44 60 L60 66" />
                        <path d="M520 96 L544 108" />
                        <path d="M718 52 L750 76" />
                        <path d="M680 546 L724 526" />
                        <path d="M54 532 L86 518" />
                      </g>
                      <g fill="rgba(239, 236, 230, 0.14)">
                        <circle cx="144" cy="136" r="0.85" />
                        <circle cx="496" cy="168" r="0.7" />
                        <circle cx="670" cy="422" r="0.9" />
                        <circle cx="192" cy="470" r="0.8" />
                        <circle cx="576" cy="492" r="0.7" />
                      </g>
                    </svg>
                  </div>
                </div>
                <div className="obs-sill" />
              </div>
            </div>

            <aside className="left-axis" ref={leftAxisRef}>
              <div>
                <h1 className="brand-title">Chesu</h1>
              </div>

              <nav className="nav-list" aria-label="메인 메뉴">
                <button
                  type="button"
                  className={`nav-btn is-primary${activeNav === 'start' ? ' is-selected' : ''}`}
                  data-nav="start"
                  onMouseEnter={() => setActiveNav('start')}
                  onClick={() => {
                    setActiveNav('start');
                    navigateTo('play');
                  }}
                >
                  <span className="nav-cursor">&gt;&gt;</span>시작하기
                </button>
                <button
                  type="button"
                  className={`nav-btn${activeNav === 'codex' ? ' is-selected' : ''}`}
                  data-nav="codex"
                  onMouseEnter={() => setActiveNav('codex')}
                  onClick={() => {
                    setActiveNav('codex');
                    navigateTo('codex');
                  }}
                >
                  <span className="nav-cursor">&gt;&gt;</span>증강 도감
                </button>
                <button
                  type="button"
                  className={`nav-btn${activeNav === 'settings' ? ' is-selected' : ''}`}
                  data-nav="settings"
                  onMouseEnter={() => setActiveNav('settings')}
                  onClick={() => {
                    setActiveNav('settings');
                    navigateTo('settings');
                  }}
                >
                  <span className="nav-cursor">&gt;&gt;</span>설정
                </button>
              </nav>

              <div className="footer-meta tnum">
                v{CLIENT_VERSION} {profile.id} ({profile.rating})
              </div>
            </aside>
          </section>

          {/* LOWER SHAFT GAP */}
          <div className="shaft-gap gap-lower" aria-hidden="true">
            <div className="gap-back-wall" />
            <div className="gap-wall-left" />
            <div className="gap-wall-right" />
            <div className="gap-slab top" />
            <div className="gap-rib" style={{ top: '18%' }} />
            <div className="gap-rib" style={{ top: '38%' }} />
            <div className="gap-rib" style={{ top: '62%' }} />
            <div className="gap-rib" style={{ top: '82%' }} />
            <div className="gap-slit-light amber" style={{ top: '26%' }} />
            <div className="gap-slit-light right amber" style={{ top: '50%' }} />
            <div className="gap-slit-light amber" style={{ top: '74%' }} />
            <div className="gap-conduit p1" />
            <div className="gap-conduit p2" />
            <div className="gap-conduit p3" />
            <div className="gap-ladder" />
            <div className="gap-slab bot" />
          </div>

          {/* B2: SETTINGS + PROFILE (+210vh) */}
          <section className="floor-room floor-b2" aria-label="설정">
            <div className="settings-shell">
              <header className="settings-header">
                <div className="settings-h-left">
                  <button type="button" className="back-btn" onClick={() => navigateTo('main')}>
                    ← 뒤로
                  </button>
                  <h2 className="settings-heading">설정</h2>
                  <div className="settings-tab-row" role="tablist" aria-label="설정 탭">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={settingsTab === 'general'}
                      className={`settings-tab-btn${settingsTab === 'general' ? ' is-active' : ''}`}
                      onClick={() => setSettingsTab('general')}
                    >
                      일반
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={settingsTab === 'profile'}
                      className={`settings-tab-btn${settingsTab === 'profile' ? ' is-active' : ''}`}
                      onClick={() => setSettingsTab('profile')}
                    >
                      프로필
                    </button>
                  </div>
                </div>
                <div className="settings-h-right">
                  <span className="settings-note" aria-live="polite">{settingsNote}</span>
                  {settingsTab === 'general' && (
                    <button
                      type="button"
                      className="reset-btn"
                      onClick={() => {
                        onResetSettings();
                        setSettingsNote('기본값으로 되돌렸습니다');
                        window.setTimeout(() => setSettingsNote(''), 1800);
                      }}
                    >
                      초기화
                    </button>
                  )}
                </div>
              </header>

              {settingsTab === 'profile' ? (
                <div className="profile-studio-card">
                  <div className="profile-avatar-col">
                    <AvatarSquare avatar={profile.avatar} size={124} owner="w" />
                    <div className="profile-avatar-btns">
                      <button
                        type="button"
                        className="profile-mini-btn"
                        onClick={() => {
                          onChangeProfileAvatar(
                            randomPieceAvatar(
                              profile.avatar.kind === 'piece' ? profile.avatar.pieceType : undefined
                            )
                          );
                          setSettingsNote('프로필 기물을 변경했습니다');
                          window.setTimeout(() => setSettingsNote(''), 1800);
                        }}
                      >
                        랜덤 기물
                      </button>
                      <button
                        type="button"
                        className="profile-mini-btn"
                        onClick={() => avatarFileInputRef.current?.click()}
                      >
                        사진 올리기
                      </button>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          void cropImageToSquareDataUrl(f, 160)
                            .then((dataUrl) => {
                              onChangeProfileAvatar({ kind: 'image', dataUrl });
                              setSettingsNote('프로필 사진을 적용했습니다');
                              window.setTimeout(() => setSettingsNote(''), 1800);
                            })
                            .catch((err) => {
                              setSettingsNote(
                                err instanceof Error ? err.message : '이미지 변환에 실패했습니다'
                              );
                            });
                        }}
                      />
                    </div>
                  </div>

                  <div className="profile-studio-fields">
                    <div className="setting-group">
                      <span className="setting-label">플레이어 아이디</span>
                      <input
                        type="text"
                        className="profile-id-field"
                        id="profileIdInput"
                        maxLength={16}
                        placeholder="PLAYER"
                        value={profileDraft}
                        onChange={(e) => {
                          const next = sanitizeProfileId(e.target.value);
                          setProfileDraft(next);
                          if (next.length > 0) {
                            onChangeProfileId(next);
                          }
                        }}
                        onBlur={() => {
                          const finalized = sanitizeProfileId(profileDraft) || profile.id;
                          setProfileDraft(finalized);
                          onChangeProfileId(finalized);
                        }}
                      />
                    </div>

                    <div className="profile-rating-strip">
                      <div>
                        <span className="setting-label">레이팅</span>
                        <div className="profile-rating-val tnum" id="profileRatingVal">
                          {profile.rating}
                        </div>
                      </div>
                      <div className="profile-record tnum">
                        {profile.wins}승 {profile.losses}패 {profile.draws}무
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="settings-grid">
                  {/* Left Panel: Display & Board */}
                  <div className="settings-panel">
                    <div className="panel-caption">화면 및 보드</div>
                    <MiniBoardPreview boardTheme={boardTheme} surface={surface} pieceSet={pieceSet} />

                    <div className="setting-group">
                      <span className="setting-label">테마</span>
                      <div className="seg-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                        {(['gray', 'light', 'dark'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`seg-btn${surface === s ? ' is-active' : ''}`}
                            onClick={() => onChangeSurface(s)}
                          >
                            {SURFACE_PALETTES[s].label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="setting-group">
                      <span className="setting-label">체스판</span>
                      <div className="swatch-grid">
                        {(['walnut', 'sage', 'slate'] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            className={`swatch-btn${boardTheme === b ? ' is-active' : ''}`}
                            onClick={() => onChangeBoardTheme(b)}
                          >
                            <span className="swatch-preview">
                              <span style={{ background: BOARD_PALETTES[b].light }} />
                              <span style={{ background: BOARD_PALETTES[b].dark }} />
                            </span>
                            <span>{BOARD_PALETTES[b].label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="setting-group">
                      <span className="setting-label">기물</span>
                      <div className="seg-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                        {(['monolith', 'chessnut', 'cburnett', 'kosal'] as const).map((ps) => (
                          <button
                            key={ps}
                            type="button"
                            className={`seg-btn${pieceSet === ps ? ' is-active' : ''}`}
                            onClick={() => onChangePieceSet(ps)}
                          >
                            {PIECE_LABELS_MAP[ps]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="setting-group">
                      <span className="setting-label">이동 속도</span>
                      <div className="seg-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                        {(['fast', 'normal', 'smooth', 'off'] as const).map((sp) => (
                          <button
                            key={sp}
                            type="button"
                            className={`seg-btn${moveSpeed === sp ? ' is-active' : ''}`}
                            onClick={() => onChangeMoveSpeed(sp)}
                          >
                            {SPEED_LABELS[sp]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Right Panel: Audio, Controls & Network/Updater */}
                  <div className="settings-panel">
                    <div className="panel-caption">오디오 및 조작</div>

                    <div className="setting-group">
                      <div className="vol-row">
                        <div
                          ref={volumeTrackRef}
                          className="scrubber-track"
                          role="slider"
                          aria-label="효과음 음량"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(soundVolume * 100)}
                          tabIndex={0}
                          onPointerDown={(e) => {
                            volumeDragRef.current = true;
                            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
                            handleVolumeX(e.clientX);
                          }}
                          onPointerMove={(e) => {
                            if (volumeDragRef.current) handleVolumeX(e.clientX);
                          }}
                          onPointerUp={() => { volumeDragRef.current = false; }}
                          onPointerCancel={() => { volumeDragRef.current = false; }}
                        >
                          <div className="scrubber-fill" style={{ transform: `scaleX(${soundEnabled ? soundVolume : 0})` }} />
                          <div className="scrubber-label">
                            <span>효과음 음량</span>
                            <span className="tnum" style={{ fontFamily: 'var(--font-mono)' }}>
                              {soundEnabled ? `${Math.round(soundVolume * 100)}%` : '음소거'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`mute-btn${!soundEnabled || soundVolume === 0 ? ' is-muted' : ''}`}
                          onClick={onToggleSoundEnabled}
                        >
                          {soundEnabled ? '음소거' : '해제'}
                        </button>
                      </div>
                    </div>

                    <div className="toggle-row">
                      <span className="setting-label">로컬 턴 자동 회전</span>
                      <button
                        type="button"
                        className={`toggle-pill${autoFlipLocal ? ' is-on' : ''}`}
                        onClick={onToggleAutoFlipLocal}
                      >
                        {autoFlipLocal ? '켜짐' : '꺼짐'}
                      </button>
                    </div>

                    <div className="toggle-row">
                      <span className="setting-label">전환 모션</span>
                      <button
                        type="button"
                        className={`toggle-pill${!motionReduced ? ' is-on' : ''}`}
                        onClick={onToggleMotionReduced}
                      >
                        {motionReduced ? '최소' : '표준'}
                      </button>
                    </div>

                    <div className="setting-group">
                      <span className="setting-label">서버 주소</span>
                      <div className="server-url-row">
                        <input
                          type="text"
                          className="server-url-input"
                          id="lobbyWsUrlInput"
                          value={wsUrl}
                          placeholder={defaultWsUrl}
                          onChange={(e) => onChangeWsUrl(e.target.value)}
                        />
                        {wsUrl !== defaultWsUrl && (
                          <button
                            type="button"
                            className="btn-mini"
                            onClick={() => onChangeWsUrl(defaultWsUrl)}
                          >
                            기본
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="settings-version-row">
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span className="setting-label tnum" style={{ fontFamily: 'var(--font-mono)' }}>
                          Chesu v{CLIENT_VERSION} {wsStatus === 'connected' ? '서버 연결됨' : '대기'}
                        </span>
                        {updateStatusNote && (
                          <span style={{ fontSize: '11px', color: 'var(--lobby-ink-soft)' }}>
                            {updateStatusNote}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="reset-btn"
                        disabled={!isDesktop || updateState === 'checking' || updateState === 'downloading'}
                        onClick={onCheckUpdates}
                      >
                        {updateState === 'checking'
                          ? '확인 중...'
                          : isDesktop
                            ? '업데이트 확인'
                            : '데스크톱 전용'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* LAYER 3 */}
        <div className="fg-girder-layer" ref={fgGirderRef} aria-hidden="true">
          <div className="fg-beam upper-1" />
          <div className="fg-beam upper-2" />
          <div className="fg-beam upper-3" />
          <div className="fg-beam lower-1" />
          <div className="fg-beam lower-2" />
          <div className="fg-beam lower-3" />
        </div>
      </div>

      {/* CODEX FIELD NOTEBOOK OVERLAY */}
      <div className="desk-upper-exit" onClick={() => navigateTo('main')} aria-hidden="true" />
      <div className="desk-plane" ref={deskPlaneRef} role="dialog" aria-label="증강 도감">
        <div className="codex-notebook">
          <div className="codex-ribbon" aria-hidden="true" />
          <div className="nb-page is-left">
            <div className="codex-head">
              <div className="codex-title">증강 도감</div>
              <div className="codex-count tnum">{filteredAugments.length} / {allAugments.length}</div>
            </div>
            <div className="codex-filters">
              <div className="chip-row">
                {(['ALL', 'PIECE', 'GLOBAL'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`filter-chip${codexScope === sc ? ' is-active' : ''}`}
                    onClick={() => {
                      setCodexScope(sc);
                      if (sc === 'GLOBAL') setCodexPiece('ALL');
                      setCodexIndex(0);
                    }}
                  >
                    {sc === 'ALL' ? '전체' : sc === 'PIECE' ? '기물' : '글로벌'}
                  </button>
                ))}
              </div>
              <div className="chip-row">
                {(['ALL', 'P', 'N', 'B', 'R', 'Q', 'K'] as const).map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    className={`filter-chip${codexPiece === pt ? ' is-active' : ''}`}
                    onClick={() => {
                      setCodexPiece(pt);
                      if (pt !== 'ALL') setCodexScope('PIECE');
                      setCodexIndex(0);
                    }}
                  >
                    {pt === 'ALL' ? '전체' : PIECE_LABELS[pt]}
                  </button>
                ))}
              </div>
            </div>
            <div className="codex-list">
              {filteredAugments.map((aug, idx) => {
                const pType: PieceType = aug.pieceType ?? 'P';
                const tierKey = aug.scope === 'GLOBAL' ? 'GLOBAL' : aug.tier ?? 'SILVER';
                const typeText = aug.scope === 'GLOBAL' ? '글로벌' : PIECE_LABELS[pType];
                return (
                  <button
                    key={aug.id}
                    type="button"
                    className={`codex-row${idx === safeCodexIdx ? ' is-active' : ''}`}
                    onClick={() => setCodexIndex(idx)}
                  >
                    <span className="codex-thumb">
                      {renderCodexPiece(aug, 'w')}
                    </span>
                    <span className="codex-row-name">{aug.name}</span>
                    <span className="codex-row-meta">
                      <span className={`tier-dot ${TIER_DOT_CLASS[tierKey] ?? 'silver'}`} />
                      {typeText}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="codex-left-foot">
              <button type="button" className="back-btn" onClick={() => navigateTo('main')}>
                ← 닫기
              </button>
            </div>
          </div>

          <div className="nb-page is-right">
            {activeAugment && (
              <>
                <div className="specimen-stage">
                  <div className="color-toggle-btn">
                    <button
                      type="button"
                      className={`color-toggle-seg${codexColor === 'w' ? ' is-active' : ''}`}
                      onClick={() => setCodexColor('w')}
                    >
                      백
                    </button>
                    <button
                      type="button"
                      className={`color-toggle-seg${codexColor === 'b' ? ' is-active' : ''}`}
                      onClick={() => setCodexColor('b')}
                    >
                      흑
                    </button>
                  </div>
                  <div className="specimen-svg-wrap">
                    {renderCodexPiece(activeAugment, codexColor)}
                  </div>
                </div>
                <div className="detail-body">
                  <div className="detail-class">
                    <span
                      className={`tier-dot ${TIER_DOT_CLASS[activeAugment.scope === 'GLOBAL' ? 'GLOBAL' : activeAugment.tier ?? 'SILVER'] ?? 'silver'}`}
                    />
                    <span>
                      {activeAugment.scope === 'GLOBAL'
                        ? '글로벌'
                        : `${TIER_LABELS[activeAugment.tier ?? 'SILVER']} ${PIECE_LABELS[activeAugment.pieceType ?? 'P']}`}
                    </span>
                  </div>
                  <h2 className="detail-name">{activeAugment.name}</h2>
                  <p className="detail-desc">{activeAugment.description}</p>
                  <div className="detail-tags">
                    {getPieceTags(activeAugment).map((t) => (
                      <span key={t} className="detail-tag">{t}</span>
                    ))}
                  </div>
                </div>
                <div className="detail-foot">
                  <button
                    type="button"
                    className="page-btn"
                    disabled={safeCodexIdx <= 0}
                    onClick={() => setCodexIndex((p) => Math.max(0, p - 1))}
                  >
                    이전
                  </button>
                  <span className="page-counter tnum">
                    {String(safeCodexIdx + 1).padStart(2, '0')} / {String(filteredAugments.length).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    className="page-btn"
                    disabled={safeCodexIdx >= filteredAugments.length - 1}
                    onClick={() => setCodexIndex((p) => Math.min(filteredAugments.length - 1, p + 1))}
                  >
                    다음
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Grain & Scanlines */}
      <canvas className="lobby-grain-canvas" ref={grainCanvasRef} aria-hidden="true" />
      <div className="scan-lines" aria-hidden="true" />
      <div className="scan-sweep" ref={scanSweepRef} aria-hidden="true" />
      <div className="blip-slice" style={{ top: `${blipSlice.top}%`, opacity: blipSlice.opacity }} aria-hidden="true" />
    </div>
  );
};
