import React, { useState } from 'react';
import type { WsConnectionStatus } from '../net/wsClient.js';
import {
  IconCopy,
  IconFlip,
  IconOnline,
  IconSettings,
  IconSoundOff,
  IconSoundOn,
  IconZen,
} from './icons.js';

interface TopBarProps {
  isOnlineMatch: boolean;
  roomCode: string | null;
  wsStatus: WsConnectionStatus;
  flipped: boolean;
  soundEnabled: boolean;
  zenMode: boolean;
  onlineOpen: boolean;
  settingsOpen: boolean;
  onReturnToLobby?: () => void;
  onToggleOnline: () => void;
  onFlipBoard: () => void;
  onToggleSound: () => void;
  onToggleZen: () => void;
  onToggleSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  isOnlineMatch,
  roomCode,
  wsStatus,
  flipped,
  soundEnabled,
  zenMode,
  onlineOpen,
  settingsOpen,
  onReturnToLobby,
  onToggleOnline,
  onFlipBoard,
  onToggleSound,
  onToggleZen,
  onToggleSettings,
}) => {
  const [copied, setCopied] = useState(false);

  const dotClass =
    wsStatus === 'connected'
      ? 'is-ok'
      : wsStatus === 'connecting'
        ? 'is-warn'
        : wsStatus === 'rejected' || wsStatus === 'error'
          ? 'is-err'
          : '';

  return (
    <header className="chesu-topbar">
      <div className="topbar-left">
        {onReturnToLobby && (
          <button
            type="button"
            className="btn-tactile btn-secondary"
            id="returnToLobbyBtn"
            style={{ padding: '4px 10px', fontSize: '11.5px' }}
            onClick={onReturnToLobby}
          >
            ← 로비
          </button>
        )}
        <span className="brand-wordmark">Chesu</span>
        {isOnlineMatch && roomCode ? (
          <button
            type="button"
            className="session-pill is-clickable tnum"
            title="방 코드 복사"
            onClick={() => {
              void navigator.clipboard?.writeText(roomCode);
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            <span className={`status-dot ${dotClass}`} />
            <span>{copied ? '복사됨' : `온라인 · ${roomCode}`}</span>
            <IconCopy size={11} />
          </button>
        ) : (
          <span className="session-pill">로컬</span>
        )}
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className={`btn-tactile online-pill-btn${onlineOpen || isOnlineMatch ? ' is-active' : ''}`}
          aria-expanded={onlineOpen}
          onClick={onToggleOnline}
        >
          {wsStatus !== 'disconnected' && <span className={`status-dot ${dotClass}`} />}
          <IconOnline size={14} />
          <span>온라인</span>
        </button>

        <button
          type="button"
          className={`btn-tactile btn-icon${flipped ? ' is-active' : ''}`}
          title="보드 회전 (F)"
          aria-label="보드 회전"
          onClick={onFlipBoard}
        >
          <IconFlip />
        </button>

        <button
          type="button"
          className={`btn-tactile btn-icon${!soundEnabled ? ' is-active' : ''}`}
          title="사운드 전환 (M)"
          aria-label="사운드 전환"
          onClick={onToggleSound}
        >
          {soundEnabled ? <IconSoundOn /> : <IconSoundOff />}
        </button>

        <button
          type="button"
          className={`btn-tactile btn-icon${zenMode ? ' is-active' : ''}`}
          title="집중 모드 (Z)"
          aria-label="집중 모드"
          onClick={onToggleZen}
        >
          <IconZen />
        </button>

        <button
          type="button"
          className={`btn-tactile btn-icon${settingsOpen ? ' is-active' : ''}`}
          title="설정"
          aria-label="설정"
          aria-expanded={settingsOpen}
          onClick={onToggleSettings}
        >
          <IconSettings />
        </button>
      </div>
    </header>
  );
};
