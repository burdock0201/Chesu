import { CLIENT_VERSION } from '@chesu/protocol';
import React, { useRef } from 'react';
import type { MoveSpeed } from '../motion/spring.js';
import type { UpdateState } from '../net/updater.js';
import type { PlayerProfileData } from '../state/profileStore.js';
import { IconClose } from './icons.js';
import type { PieceSetId } from './PieceSvg.js';

export type SurfaceMode = 'gray' | 'light' | 'dark';
export type BoardThemeId = 'walnut' | 'sage' | 'slate';

interface SettingsPopoverProps {
  open: boolean;
  profile?: PlayerProfileData;
  surface: SurfaceMode;
  boardTheme: BoardThemeId;
  pieceSet: PieceSetId;
  moveSpeed: MoveSpeed;
  soundVolume: number;
  autoFlipLocal: boolean;
  isDesktop: boolean;
  updateState: UpdateState;
  updateStatusNote: string | null;
  onClose: () => void;
  onChangeSurface: (s: SurfaceMode) => void;
  onChangeBoardTheme: (b: BoardThemeId) => void;
  onChangePieceSet: (p: PieceSetId) => void;
  onChangeMoveSpeed: (m: MoveSpeed) => void;
  onChangeSoundVolume: (v: number) => void;
  onToggleAutoFlipLocal: () => void;
  onCheckUpdates: () => void;
}

const BOARD_SWATCHES: { id: BoardThemeId; label: string; light: string; dark: string }[] = [
  { id: 'walnut', label: '월넛', light: '#F0D9B5', dark: '#B58863' },
  { id: 'sage', label: '토너먼트', light: '#EEEED2', dark: '#769656' },
  { id: 'slate', label: '슬레이트', light: '#E6ECF0', dark: '#7D99AA' },
];

const PIECE_SETS: { id: PieceSetId; label: string }[] = [
  { id: 'monolith', label: '모놀리스' },
  { id: 'chessnut', label: 'Chessnut' },
  { id: 'cburnett', label: 'Cburnett' },
  { id: 'kosal', label: 'Kosal' },
];

const MOVE_SPEEDS: { id: MoveSpeed; label: string }[] = [
  { id: 'fast', label: '빠름' },
  { id: 'normal', label: '표준' },
  { id: 'smooth', label: '여유' },
  { id: 'off', label: '끄기' },
];

export const SettingsPopover: React.FC<SettingsPopoverProps> = ({
  open,
  profile,
  surface,
  boardTheme,
  pieceSet,
  moveSpeed,
  soundVolume,
  autoFlipLocal,
  isDesktop,
  updateState,
  updateStatusNote,
  onClose,
  onChangeSurface,
  onChangeBoardTheme,
  onChangePieceSet,
  onChangeMoveSpeed,
  onChangeSoundVolume,
  onToggleAutoFlipLocal,
  onCheckUpdates,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  if (!open) return null;

  const updateVolumeFromX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const snapped = Math.round(ratio / 0.05) * 0.05;
    onChangeSoundVolume(Number(snapped.toFixed(2)));
  };

  return (
    <>
      <div className="popover-backdrop" onClick={onClose} />
      <div
        className="popover-card"
        style={{ width: '296px' }}
        role="dialog"
        aria-label="설정"
      >
        <div className="popover-title">
          <span>설정</span>
          <button
            type="button"
            className="btn-tactile btn-icon"
            aria-label="닫기"
            onClick={onClose}
          >
            <IconClose />
          </button>
        </div>

        {/* Profile Summary */}
        {profile && (
          <div className="setting-group" style={{ paddingBottom: '6px', borderBottom: '1px solid var(--line-hair)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="setting-label">프로필</span>
              <span className="tnum" style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--hi)' }}>
                {profile.id} · {profile.rating}
              </span>
            </div>
          </div>
        )}

        {/* Surface Theme */}
        <div className="setting-group">
          <span className="setting-label">화면 분위기</span>
          <div className="seg-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <button
              type="button"
              className={`seg-btn${surface === 'gray' ? ' is-active' : ''}`}
              onClick={() => onChangeSurface('gray')}
            >
              그레이
            </button>
            <button
              type="button"
              className={`seg-btn${surface === 'light' ? ' is-active' : ''}`}
              onClick={() => onChangeSurface('light')}
            >
              라이트
            </button>
            <button
              type="button"
              className={`seg-btn${surface === 'dark' ? ' is-active' : ''}`}
              onClick={() => onChangeSurface('dark')}
            >
              다크
            </button>
          </div>
        </div>

        {/* Board Swatches */}
        <div className="setting-group">
          <span className="setting-label">체스판</span>
          <div className="swatch-grid">
            {BOARD_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                className={`swatch-btn${boardTheme === sw.id ? ' is-active' : ''}`}
                onClick={() => onChangeBoardTheme(sw.id)}
              >
                <div className="swatch-preview">
                  <span style={{ backgroundColor: sw.light }} />
                  <span style={{ backgroundColor: sw.dark }} />
                </div>
                <span>{sw.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Piece Set */}
        <div className="setting-group">
          <span className="setting-label">기물 세트</span>
          <div className="seg-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {PIECE_SETS.map((ps) => (
              <button
                key={ps.id}
                type="button"
                className={`seg-btn${pieceSet === ps.id ? ' is-active' : ''}`}
                onClick={() => onChangePieceSet(ps.id)}
              >
                {ps.label}
              </button>
            ))}
          </div>
        </div>

        {/* Move Animation Speed */}
        <div className="setting-group">
          <span className="setting-label">이동 속도</span>
          <div className="seg-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {MOVE_SPEEDS.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`seg-btn${moveSpeed === sp.id ? ' is-active' : ''}`}
                onClick={() => onChangeMoveSpeed(sp.id)}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sound Volume */}
        <div className="setting-group">
          <div
            ref={trackRef}
            className="scrubber-track"
            role="slider"
            aria-label="효과음 음량"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(soundVolume * 100)}
            tabIndex={0}
            onPointerDown={(ev) => {
              draggingRef.current = true;
              try {
                ev.currentTarget.setPointerCapture(ev.pointerId);
              } catch {}
              updateVolumeFromX(ev.clientX);
            }}
            onPointerMove={(ev) => {
              if (!draggingRef.current) return;
              updateVolumeFromX(ev.clientX);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          >
            <div className="scrubber-fill" style={{ transform: `scaleX(${soundVolume})` }} />
            <div className="scrubber-label">
              <span>효과음 음량</span>
              <span className="tnum" style={{ fontFamily: 'var(--font-mono)' }}>
                {Math.round(soundVolume * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Local Auto Flip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span className="setting-label">로컬 턴 자동 회전</span>
          <button
            type="button"
            className="btn-tactile btn-secondary"
            style={{
              padding: '4px 10px',
              fontSize: '11.5px',
              borderColor: autoFlipLocal ? 'var(--hi)' : undefined,
              color: autoFlipLocal ? 'var(--hi)' : undefined,
            }}
            onClick={onToggleAutoFlipLocal}
          >
            {autoFlipLocal ? '켜짐' : '꺼짐'}
          </button>
        </div>

        <div className="settings-version-row">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <span className="setting-label tnum" style={{ fontFamily: 'var(--font-mono)' }}>
              Chesu v{CLIENT_VERSION}
            </span>
            {updateStatusNote && (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {updateStatusNote}
              </span>
            )}
          </div>
          <button
            type="button"
            className="btn-tactile btn-secondary"
            style={{ padding: '4px 10px', fontSize: '11.5px' }}
            disabled={!isDesktop || updateState === 'checking' || updateState === 'downloading'}
            onClick={onCheckUpdates}
            title={isDesktop ? '최신 업데이트 확인' : '데스크톱 런처(.exe)에서 지원'}
          >
            {updateState === 'checking'
              ? '확인 중...'
              : isDesktop
                ? '업데이트 확인'
                : '데스크톱 전용'}
          </button>
        </div>

        <div className="shortcut-strip">← → 기보 · F 회전 · Z 집중 · M 음소거</div>
      </div>
    </>
  );
};
