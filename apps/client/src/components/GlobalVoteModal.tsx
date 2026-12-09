import {
  getAugment,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  type Color,
  type GlobalVoteState,
} from '@chesu/engine';
import React from 'react';
import { sfx } from '../audio/sfx.js';
import { IconCheck } from './icons.js';
import { MonolithPiece } from './MonolithPiece.js';

interface GlobalVoteModalProps {
  globalVote: GlobalVoteState;
  isOnline: boolean;
  localSeat: Color | null;
  onVote: (actor: Color, agree: boolean) => void;
}

export const GlobalVoteModal: React.FC<GlobalVoteModalProps> = ({
  globalVote,
  isOnline,
  localSeat,
  onVote,
}) => {
  const augId = globalVote.augmentId;
  const def = getAugment(augId);
  const isMiniBishop = augId === GLOBAL_MINI_BISHOP_ID;
  const anyAgreed = globalVote.votes.w === true || globalVote.votes.b === true;

  const renderHeroSculpture = (side: Color) => {
    if (augId === GLOBAL_UPRISING_ID) {
      return <MonolithPiece owner={side} type="P" augmentId={GLOBAL_UPRISING_ID} />;
    }
    if (augId === GLOBAL_FRIENDLY_FIRE_ID) {
      return <MonolithPiece owner={side} type="N" augmentId={GLOBAL_FRIENDLY_FIRE_ID} />;
    }
    if (augId === GLOBAL_CHESS960_ID) {
      return <MonolithPiece owner={side} type="R" augmentId={GLOBAL_CHESS960_ID} />;
    }
    if (augId === GLOBAL_TRUE_EQUALITY_ID) {
      return <MonolithPiece owner={side} type="P" augmentId={GLOBAL_TRUE_EQUALITY_ID} />;
    }
    return <MonolithPiece owner={side} type="P" isMiniBishop={isMiniBishop} />;
  };

  const renderChamberSide = (color: Color) => {
    const val = globalVote.votes[color];
    const canControl = !isOnline || localSeat === color;
    const title = !isOnline
      ? color === 'w'
        ? '백'
        : '흑'
      : localSeat === color
        ? `나 (${color === 'w' ? '백' : '흑'})`
        : `상대 (${color === 'w' ? '백' : '흑'})`;

    return (
      <div
        key={color}
        className={`decree-side${val === true ? ' is-agreed' : ''}`}
      >
        <div className="decree-side-head">
          <div className="decree-side-id">
            <span className={`color-pip is-${color}`} />
            <span className="decree-side-name">{title}</span>
          </div>
          {val === true ? (
            <span className="decree-seal is-yes">
              <IconCheck size={11} />
              동의
            </span>
          ) : (
            <span className="decree-seal">대기 중</span>
          )}
        </div>

        {canControl ? (
          <div className="decree-actions">
            <button
              type="button"
              className={`btn-tactile decree-btn ${
                val === true ? 'btn-primary' : 'btn-secondary'
              }`}
              onClick={() => {
                sfx.playCardSelect();
                onVote(color, true);
              }}
            >
              동의
            </button>
            <button
              type="button"
              className="btn-tactile btn-secondary decree-btn"
              onClick={() => {
                sfx.playCardSelect();
                onVote(color, false);
              }}
            >
              반대
            </button>
          </div>
        ) : (
          <div className="decree-wait-bar">
            {val === true ? '상대가 동의했습니다' : '상대 선택 대기 중'}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="board-modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="글로벌 증강 투표"
    >
      <div className="decree-slab">
        {/* Two-Tone Split Monolith Hero Stage */}
        <div className="decree-hero">
          <div className="decree-half is-ivory">
            <span className="decree-corner-tag">GLOBAL RULE</span>
            <div className="decree-sculpture is-left">
              {renderHeroSculpture('w')}
              <div className="decree-plinth" />
            </div>
          </div>

          <div className="decree-half is-obsidian">
            <span className="decree-corner-tag">양측 동의 시 적용</span>
            <div className="decree-sculpture is-right">
              {renderHeroSculpture('b')}
              <div className="decree-plinth" />
            </div>
          </div>

          <div className="decree-seam" aria-hidden="true">
            <span className={`decree-keystone${anyAgreed ? ' is-lit' : ''}`} />
          </div>
        </div>

        {/* Center Editorial Band */}
        <div className="decree-copy-band">
          <h2 className="decree-title">{def?.name ?? augId}</h2>
          <p className="decree-desc">{def?.description}</p>
        </div>

        {/* Bottom Split Vote Chamber */}
        <div className="decree-chamber">
          {renderChamberSide('w')}
          {renderChamberSide('b')}
        </div>
      </div>
    </div>
  );
};
