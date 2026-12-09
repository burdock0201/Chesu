import type { Color } from '@chesu/engine';
import { TIME_CONTROLS, type TimeControlId } from '@chesu/protocol';
import React, { useState } from 'react';
import type { WsConnectionStatus } from '../net/wsClient.js';
import { IconChevronDown, IconClose, IconCopy } from './icons.js';

interface OnlinePopoverProps {
  open: boolean;
  wsUrl: string;
  defaultWsUrl: string;
  wsStatus: WsConnectionStatus;
  wsDetail: string | null;
  selectedTimeControl: TimeControlId;
  roomCode: string | null;
  localSeat: Color | null;
  opponentConnected: boolean;
  isQueued: boolean;
  joinCodeInput: string;
  onClose: () => void;
  onChangeWsUrl: (url: string) => void;
  onConnectWs: () => void;
  onDisconnectWs: () => void;
  onChangeTimeControl: (tc: TimeControlId) => void;
  onQuickMatch: () => void;
  onCancelQuickMatch: () => void;
  onCreateRoom: () => void;
  onChangeJoinCodeInput: (v: string) => void;
  onJoinRoom: () => void;
  onLeaveRoom: () => void;
}

export const OnlinePopover: React.FC<OnlinePopoverProps> = ({
  open,
  wsUrl,
  defaultWsUrl,
  wsStatus,
  wsDetail,
  selectedTimeControl,
  roomCode,
  localSeat,
  opponentConnected,
  isQueued,
  joinCodeInput,
  onClose,
  onChangeWsUrl,
  onConnectWs,
  onDisconnectWs,
  onChangeTimeControl,
  onQuickMatch,
  onCancelQuickMatch,
  onCreateRoom,
  onChangeJoinCodeInput,
  onJoinRoom,
  onLeaveRoom,
}) => {
  const [showUrl, setShowUrl] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const statusDotClass =
    wsStatus === 'connected'
      ? 'is-ok'
      : wsStatus === 'connecting'
        ? 'is-warn'
        : wsStatus === 'rejected' || wsStatus === 'error'
          ? 'is-err'
          : '';

  const statusText =
    wsStatus === 'connected'
      ? '서버 연결됨'
      : wsStatus === 'connecting'
        ? '서버 연결 중...'
        : wsStatus === 'rejected'
          ? '버전 불일치'
          : wsStatus === 'error'
            ? '연결 실패'
            : '연결 안 됨';

  return (
    <>
      <div className="popover-backdrop" onClick={onClose} />
      <div
        className="popover-card"
        style={{ width: '312px' }}
        role="dialog"
        aria-label="온라인 대국"
      >
        <div className="popover-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
            <span className={`status-dot ${statusDotClass}`} />
            <span>{statusText}</span>
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {wsStatus === 'connected' ? (
              <button
                type="button"
                className="btn-tactile btn-secondary"
                style={{ padding: '3px 8px', fontSize: '11.5px' }}
                onClick={onDisconnectWs}
              >
                연결 해제
              </button>
            ) : (
              <button
                type="button"
                className="btn-tactile btn-primary"
                style={{ padding: '3px 9px', fontSize: '11.5px' }}
                onClick={onConnectWs}
              >
                접속
              </button>
            )}
            <button
              type="button"
              className="btn-tactile btn-icon"
              aria-label="닫기"
              onClick={onClose}
            >
              <IconClose />
            </button>
          </div>
        </div>

        {wsDetail && <div className="alert-banner">{wsDetail}</div>}

        {wsStatus === 'connected' && !roomCode && (
          <>
            <div className="setting-group">
              <span className="setting-label">시간 제한</span>
              <div
                className="seg-row"
                style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
              >
                {TIME_CONTROLS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    className={`seg-btn${tc.id === selectedTimeControl ? ' is-active' : ''}`}
                    onClick={() => onChangeTimeControl(tc.id)}
                  >
                    {tc.id === 'unlimited' ? '무제한' : tc.id === '10+0' ? '10분' : tc.id}
                  </button>
                ))}
              </div>
            </div>

            {isQueued ? (
              <button
                type="button"
                className="btn-tactile btn-danger"
                onClick={onCancelQuickMatch}
              >
                상대 찾는 중... (취소)
              </button>
            ) : (
              <button
                type="button"
                className="btn-tactile btn-primary"
                onClick={onQuickMatch}
              >
                빠른 매칭
              </button>
            )}

            <div
              style={{
                borderTop: '1px solid var(--line-hair)',
                paddingTop: '10px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div className="field-row">
                <input
                  type="text"
                  className="text-input code-input"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => onChangeJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="방 코드 입력"
                />
                <button
                  type="button"
                  className="btn-tactile btn-secondary"
                  disabled={joinCodeInput.trim().length < 4}
                  onClick={onJoinRoom}
                >
                  참가
                </button>
              </div>
              <button
                type="button"
                className="btn-tactile btn-secondary"
                onClick={onCreateRoom}
              >
                비공개 방 만들기
              </button>
            </div>
          </>
        )}

        {wsStatus === 'connected' && roomCode && (
          <div className="room-badge">
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                {localSeat === 'w' ? '백' : '흑'} · {opponentConnected ? '대국 중' : '상대 대기 중'}
              </div>
              <div className="room-code-txt">{roomCode}</div>
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn-tactile btn-secondary"
                style={{ padding: '4px 8px', fontSize: '11.5px' }}
                onClick={() => {
                  void navigator.clipboard?.writeText(roomCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
              >
                <IconCopy size={12} />
                {copied ? '복사됨' : '복사'}
              </button>
              <button
                type="button"
                className="btn-tactile btn-danger"
                style={{ padding: '4px 8px', fontSize: '11.5px' }}
                onClick={onLeaveRoom}
              >
                나가기
              </button>
            </div>
          </div>
        )}

        {/* Hidden collapsible server URL disclosure */}
        <div style={{ borderTop: '1px solid var(--line-hair)', paddingTop: '8px' }}>
          <button
            type="button"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              fontSize: '11.5px',
              color: 'var(--text-muted)',
            }}
            onClick={() => setShowUrl((v) => !v)}
          >
            <span>서버 주소</span>
            <IconChevronDown />
          </button>
          <div className="drawer" data-open={showUrl ? 'true' : 'false'}>
            <div className="drawer-clip">
              <div className="drawer-inner" style={{ paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div className="field-row">
                  <input
                    type="text"
                    className="text-input"
                    aria-label="서버 WebSocket 주소"
                    value={wsUrl}
                    onChange={(e) => onChangeWsUrl(e.target.value)}
                    placeholder={defaultWsUrl}
                  />
                  <button
                    type="button"
                    className="btn-tactile btn-secondary"
                    onClick={onConnectWs}
                  >
                    연결
                  </button>
                </div>
                {wsUrl !== defaultWsUrl && (
                  <button
                    type="button"
                    style={{
                      alignSelf: 'flex-start',
                      fontSize: '11px',
                      color: 'var(--text-muted)',
                      textDecoration: 'underline',
                    }}
                    onClick={() => onChangeWsUrl(defaultWsUrl)}
                  >
                    기본 서버 주소로 복원
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
