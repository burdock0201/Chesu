import type { PlayerAvatar } from '@chesu/protocol';
import React, { useRef, useState } from 'react';
import { sfx } from '../audio/sfx.js';
import {
  cropImageToSquareDataUrl,
  randomPieceAvatar,
  sanitizeProfileId,
  type PlayerProfileData,
} from '../state/profileStore.js';
import { AvatarSquare } from './AvatarSquare.js';

interface FirstLaunchProfileProps {
  initialProfile: PlayerProfileData;
  onComplete: (completed: PlayerProfileData) => void;
}

export const FirstLaunchProfile: React.FC<FirstLaunchProfileProps> = ({
  initialProfile,
  onComplete,
}) => {
  const [nameInput, setNameInput] = useState(initialProfile.id);
  const [avatar, setAvatar] = useState<PlayerAvatar>(initialProfile.avatar);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const dataUrl = await cropImageToSquareDataUrl(file, 160);
      setAvatar({ kind: 'image', dataUrl });
      sfx.playCardSelect();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '이미지를 불러올 수 없습니다');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeProfileId(nameInput);
    if (!cleaned) {
      setErrorMsg('아이디를 입력해 주세요');
      return;
    }
    sfx.playAugmentApply();
    onComplete({
      ...initialProfile,
      id: cleaned,
      avatar,
      profileCreated: true,
    });
  };

  return (
    <div className="first-profile-stage" role="dialog" aria-modal="true" aria-label="프로필 설정">
      <div className="first-profile-wash" aria-hidden="true" />
      <form className="first-profile-card" onSubmit={handleSubmit}>
        <div className="first-profile-header">
          <div className="first-profile-brand">Chesu</div>
          <h1 className="first-profile-title">프로필 설정</h1>
          <p className="first-profile-sub">대국에 사용할 아이디와 정사각형 프로필을 정하세요</p>
        </div>

        <div className="first-profile-body">
          <div className="first-avatar-col">
            <AvatarSquare avatar={avatar} size={118} owner="w" className="first-avatar-frame" />
            <div className="first-avatar-actions">
              <button
                type="button"
                className="first-ghost-btn"
                onClick={() => {
                  sfx.playCardSelect();
                  setAvatar(randomPieceAvatar(avatar.kind === 'piece' ? avatar.pieceType : undefined));
                }}
              >
                랜덤 기물
              </button>
              <button
                type="button"
                className="first-ghost-btn"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? '처리 중' : '사진 올리기'}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => void handleUpload(e)}
              />
            </div>
          </div>

          <div className="first-field-col">
            <label className="first-field-label" htmlFor="firstLaunchIdInput">
              아이디
            </label>
            <input
              id="firstLaunchIdInput"
              type="text"
              className="first-id-input"
              maxLength={16}
              autoFocus
              placeholder="플레이어 아이디"
              value={nameInput}
              onChange={(e) => {
                setErrorMsg('');
                setNameInput(sanitizeProfileId(e.target.value));
              }}
            />
            <span className="first-field-hint">최대 16자 한글·영문·숫자</span>
            {errorMsg && <span className="first-field-error">{errorMsg}</span>}
          </div>
        </div>

        <div className="first-profile-footer">
          <button type="submit" className="first-submit-btn">
            시작하기
          </button>
        </div>
      </form>
    </div>
  );
};
