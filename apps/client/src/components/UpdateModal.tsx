import React from 'react';
import type { UpdateInfo, UpdateProgress, UpdateState } from '../net/updater.js';
import { IconClose } from './icons.js';

interface UpdateModalProps {
  open: boolean;
  info: UpdateInfo | null;
  state: UpdateState;
  progress: UpdateProgress | null;
  errorMsg: string | null;
  mandatory: boolean;
  onStartUpdate: () => void;
  onClose: () => void;
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  info,
  state,
  progress,
  errorMsg,
  mandatory,
  onStartUpdate,
  onClose,
}) => {
  if (!open || !info) return null;

  const isBusy = state === 'downloading' || state === 'installing';
  const pct = progress?.percent ?? 0;

  return (
    <div
      className="update-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="런처 업데이트"
    >
      <div className="update-modal">
        <div className="update-header">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span className="setting-label">Chesu 런처 업데이트</span>
            <h2 className="update-title">
              {mandatory ? '최신 버전 업데이트 필요' : '새 업데이트가 준비되었습니다'}
            </h2>
          </div>
          {!isBusy && (
            <button
              type="button"
              className="btn-tactile btn-icon"
              aria-label="닫기"
              onClick={onClose}
            >
              <IconClose />
            </button>
          )}
        </div>

        <div className="update-version-row tnum">
          <span>v{info.currentVersion}</span>
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <span className="update-version-next">v{info.version}</span>
        </div>

        {mandatory && (
          <p className="update-mandatory-note">
            멀티플레이 서버와 버전이 달라 업데이트 후 바로 재접속할 수 있습니다.
          </p>
        )}

        {info.body && info.body.trim().length > 0 && (
          <div className="update-notes">{info.body.trim()}</div>
        )}

        {isBusy && (
          <div className="update-progress-block">
            <div className="update-progress-meta tnum">
              <span>
                {state === 'installing' ? '설치 및 재시작 준비 중...' : '업데이트 다운로드 중...'}
              </span>
              <span>
                {progress?.contentLength
                  ? `${formatMb(progress.downloadedBytes)} / ${formatMb(progress.contentLength)} MB (${pct}%)`
                  : progress
                    ? `${formatMb(progress.downloadedBytes)} MB`
                    : '0%'}
              </span>
            </div>
            <div className="update-progress-track">
              <div
                className="update-progress-fill"
                style={{ width: `${state === 'installing' ? 100 : Math.max(4, pct)}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && <div className="update-error-msg">{errorMsg}</div>}

        <div className="update-actions">
          {!isBusy && (
            <button
              type="button"
              className="btn-tactile btn-secondary"
              onClick={onClose}
            >
              나중에
            </button>
          )}
          <button
            type="button"
            className="btn-tactile btn-primary"
            disabled={isBusy}
            onClick={onStartUpdate}
          >
            {isBusy
              ? state === 'installing'
                ? '설치 중...'
                : '다운로드 중...'
              : state === 'error'
                ? '다시 시도'
                : '업데이트 후 재시작'}
          </button>
        </div>
      </div>
    </div>
  );
};
