import {
  getAugment,
  getEligibleAugmentTargets,
  PAWN_SUICIDE_ID,
  type AugmentTier,
  type GameState,
  type PieceId,
  type PendingDraft,
  type PieceType,
} from '@chesu/engine';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.js';
import { prefersReducedMotion } from '../motion/spring.js';
import { IconBoard } from './icons.js';
import { MonolithPiece } from './MonolithPiece.js';

const PIECE_KO_ACCUSATIVE: Record<PieceType, string> = {
  P: '폰을',
  N: '나이트를',
  B: '비숍을',
  R: '룩을',
  Q: '퀸을',
  K: '킹을',
};

const TIER_LABEL: Record<AugmentTier, string> = {
  SILVER: 'SILVER',
  GOLD: 'GOLD',
  PRISM: 'PRISM',
};

interface AugmentDraftOverlayProps {
  state: GameState;
  pendingDraft: PendingDraft;
  canControl: boolean;
  selectedChoiceIndex: 0 | 1 | 2 | null;
  eligibleTargetIds: PieceId[];
  pickedTargetIds?: PieceId[];
  deckAnchorRef?: React.RefObject<HTMLButtonElement | null>;
  isMiniBishopActive: boolean;
  onSelectChoice: (choiceIndex: 0 | 1 | 2) => void;
  onSelectTarget: (targetPieceId: PieceId) => void;
  onClearChoice: () => void;
  onPassDraft: () => void;
}

const FAN_LAYOUT = [
  { startRot: -14, midRot: -6, fanRot: '-2.2deg', fanY: '8px', delayMs: 90 },
  { startRot: -4, midRot: 0, fanRot: '0deg', fanY: '0px', delayMs: 280 },
  { startRot: 12, midRot: 6, fanRot: '2.2deg', fanY: '8px', delayMs: 470 },
] as const;

export const AugmentDraftOverlay: React.FC<AugmentDraftOverlayProps> = ({
  state,
  pendingDraft,
  canControl,
  selectedChoiceIndex,
  eligibleTargetIds,
  pickedTargetIds = [],
  deckAnchorRef,
  isMiniBishopActive,
  onSelectChoice,
  onSelectTarget,
  onClearChoice,
  onPassDraft,
}) => {
  const [peekingBoard, setPeekingBoard] = useState(false);
  const [flippedMask, setFlippedMask] = useState<boolean[]>([false, false, false]);
  const [peeledCount, setPeeledCount] = useState(0);
  const [deckRectStyle, setDeckRectStyle] = useState<React.CSSProperties | null>(null);
  const [proxyRecoiling, setProxyRecoiling] = useState(false);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const dealtSignatureRef = useRef<string | null>(null);

  const draftSignature = `${pendingDraft.player}-${pendingDraft.source}-${pendingDraft.offers
    .map((o) => o.augmentId)
    .join(',')}`;

  // Staggered deck-origin deal-from-deck + flip reveal (StrictMode-safe)
  useLayoutEffect(() => {
    if (!canControl) {
      setFlippedMask([true, true, true]);
      setDeckRectStyle(null);
      return;
    }

    const prevSig = dealtSignatureRef.current;
    if (prevSig !== draftSignature) {
      setPeekingBoard(false);
    }

    if (peekingBoard || selectedChoiceIndex !== null) {
      setDeckRectStyle(null);
      return;
    }

    if (prevSig === draftSignature) {
      setFlippedMask([true, true, true]);
      return;
    }
    dealtSignatureRef.current = draftSignature;

    let dealCompleted = false;
    if (prefersReducedMotion()) {
      dealCompleted = true;
      setFlippedMask([true, true, true]);
      setPeeledCount(pendingDraft.offers.length);
      setDeckRectStyle(null);
      sfx.playCardDeal(0);
      return;
    }

    setFlippedMask([false, false, false]);
    setPeeledCount(0);

    const scrimEl = scrimRef.current;
    const scrimBox = scrimEl?.getBoundingClientRect();
    const anchorBox = deckAnchorRef?.current?.getBoundingClientRect();
    const hasAnchor = Boolean(anchorBox && anchorBox.width > 8 && anchorBox.height > 8);

    const deckCenterX = hasAnchor && anchorBox
      ? anchorBox.left + anchorBox.width / 2
      : scrimBox
        ? scrimBox.right - 92
        : window.innerWidth - 110;
    const deckCenterY = hasAnchor && anchorBox
      ? anchorBox.top + anchorBox.height / 2
      : scrimBox
        ? scrimBox.bottom - 120
        : window.innerHeight - 130;

    if (scrimBox) {
      const w = hasAnchor && anchorBox ? Math.round(anchorBox.width) : 68;
      const h = hasAnchor && anchorBox ? Math.round(anchorBox.height) : 100;
      setDeckRectStyle({
        left: `${Math.round(deckCenterX - scrimBox.left - w / 2)}px`,
        top: `${Math.round(deckCenterY - scrimBox.top - h / 2)}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
    }

    const timers: ReturnType<typeof setTimeout>[] = [];
    const anims: Animation[] = [];
    const offerCount = pendingDraft.offers.length;

    for (let idx = 0; idx < offerCount; idx++) {
      const slotEl = slotRefs.current[idx];
      const fan = FAN_LAYOUT[idx] ?? FAN_LAYOUT[1];
      const startDelay = fan.delayMs;

      if (slotEl) {
        const slotBox = slotEl.getBoundingClientRect();
        const slotCenterX = slotBox.left + slotBox.width / 2;
        const slotCenterY = slotBox.top + slotBox.height / 2;
        const dx = deckCenterX - slotCenterX;
        const dy = deckCenterY - slotCenterY;

        const anim = slotEl.animate(
          [
            {
              offset: 0,
              opacity: 1,
              transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.333) rotate(-6deg)`,
            },
            {
              offset: 0.42,
              opacity: 1,
              transform: `translate3d(${(dx * 0.46).toFixed(1)}px, ${(dy * 0.3 - 54).toFixed(1)}px, 0) scale(0.78) rotate(-8deg)`,
            },
            {
              offset: 1,
              opacity: 1,
              transform: `translate3d(0px, ${fan.fanY}, 0) scale(1) rotate(${fan.fanRot})`,
            },
          ],
          {
            duration: 340,
            delay: startDelay,
            easing: 'cubic-bezier(0.2, 0.9, 0.24, 1)',
            fill: 'backwards',
          }
        );
        anims.push(anim);
      }

      timers.push(
        setTimeout(() => {
          sfx.playCardDeal(idx);
          setPeeledCount(idx + 1);
          setProxyRecoiling(true);
          timers.push(setTimeout(() => setProxyRecoiling(false), 100));
        }, startDelay)
      );

      timers.push(
        setTimeout(() => {
          sfx.playCardSnap(idx);
          setFlippedMask((prev) => {
            const next = [...prev];
            next[idx] = true;
            return next;
          });
          if (idx === offerCount - 1) {
            dealCompleted = true;
            timers.push(setTimeout(() => setDeckRectStyle(null), 260));
          }
        }, startDelay + 230)
      );
    }

    return () => {
      for (const t of timers) clearTimeout(t);
      for (const a of anims) a.cancel();
      if (!dealCompleted) {
        dealtSignatureRef.current = prevSig;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftSignature, canControl, peekingBoard, selectedChoiceIndex]);

  const allFlipped =
    pendingDraft.offers.length === 0 ||
    pendingDraft.offers.every((_, idx) => flippedMask[idx] ?? false);

  // Keyboard shortcuts: 1/2/3 to pick card, Enter to confirm single target, Esc to clear or toggle board peek
  useEffect(() => {
    if (!canControl) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (ev.key === 'Escape') {
        ev.preventDefault();
        if (selectedChoiceIndex !== null) {
          onClearChoice();
        } else {
          setPeekingBoard((p) => !p);
        }
        return;
      }
      if (ev.key === 'Enter' && selectedChoiceIndex !== null && eligibleTargetIds.length === 1) {
        ev.preventDefault();
        onSelectTarget(eligibleTargetIds[0]!);
        return;
      }
      if (selectedChoiceIndex === null && !peekingBoard && allFlipped) {
        if (ev.key === '1' && pendingDraft.offers[0]) {
          ev.preventDefault();
          sfx.playCardSelect();
          onSelectChoice(0);
        } else if (ev.key === '2' && pendingDraft.offers[1]) {
          ev.preventDefault();
          sfx.playCardSelect();
          onSelectChoice(1);
        } else if (ev.key === '3' && pendingDraft.offers[2]) {
          ev.preventDefault();
          sfx.playCardSelect();
          onSelectChoice(2);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canControl,
    allFlipped,
    peekingBoard,
    pendingDraft.offers,
    selectedChoiceIndex,
    eligibleTargetIds,
    onClearChoice,
    onSelectChoice,
    onSelectTarget,
  ]);

  if (!canControl) {
    return (
      <div className="draft-floating-banner" role="status">
        <span className="draft-banner-text">
          {pendingDraft.player === 'w' ? '백' : '흑'}이 증강 카드를 선택하는 중...
        </span>
      </div>
    );
  }

  // Non-obscuring targeting bar floating inside board frame (zero layout shift!)
  if (selectedChoiceIndex !== null) {
    const picked = pendingDraft.offers[selectedChoiceIndex];
    const def = picked ? getAugment(picked.augmentId) : undefined;
    const targetType: PieceType = picked?.targetPieceType ?? def?.pieceType ?? 'P';
    const pickedCount = pickedTargetIds.length;
    const isFreeDual = Boolean(def?.symmetricPair && eligibleTargetIds.length >= 2);
    return (
      <div className="draft-floating-banner is-targeting">
        <div className="draft-banner-left">
          {picked && (
            <span className="draft-mini-piece">
              <MonolithPiece
                owner={pendingDraft.player}
                type={targetType}
                augmentId={picked.augmentId}
                isMiniBishop={isMiniBishopActive && targetType === 'P'}
              />
            </span>
          )}
          <span className="draft-selected-pill">{def?.name ?? picked?.augmentId}</span>
          <span className="draft-banner-text">
            {isFreeDual
              ? `적용할 폰을 순서대로 2기 선택하세요 (${pickedCount}/2)`
              : `적용할 ${PIECE_KO_ACCUSATIVE[targetType]} 선택하세요${
                  eligibleTargetIds.length === 1 && pickedCount === 0
                    ? ' (Enter 즉시 적용)'
                    : ''
                }`}
          </span>
        </div>
        <div className="draft-banner-actions">
          {eligibleTargetIds.length === 1 && !isFreeDual && pickedCount === 0 && (
            <button
              type="button"
              className="btn-tactile btn-primary"
              style={{ padding: '4px 10px', fontSize: '11.5px' }}
              onClick={() => onSelectTarget(eligibleTargetIds[0]!)}
            >
              즉시 적용
            </button>
          )}
          <button
            type="button"
            className="btn-tactile btn-secondary"
            style={{ padding: '4px 10px', fontSize: '11.5px' }}
            onClick={onClearChoice}
          >
            {pickedCount > 0 ? '선택 초기화' : '다시 선택'}
          </button>
        </div>
      </div>
    );
  }

  // Minimized board-peek mode
  if (peekingBoard) {
    return (
      <div className="draft-floating-banner">
        <span className="draft-banner-text">
          {pendingDraft.player === 'w' ? '백' : '흑'} 증강 카드 {pendingDraft.offers.length}장 대기 중
        </span>
        <div className="draft-banner-actions">
          <button
            type="button"
            className="btn-tactile btn-primary"
            style={{ padding: '4px 10px', fontSize: '11.5px' }}
            onClick={() => setPeekingBoard(false)}
          >
            카드 다시 보기
          </button>
          <button
            type="button"
            className="btn-tactile btn-secondary"
            style={{ padding: '4px 10px', fontSize: '11.5px' }}
            onClick={() => {
              sfx.playCardSelect();
              onPassDraft();
            }}
          >
            건너뛰기
          </button>
        </div>
      </div>
    );
  }

  const isFree = pendingDraft.source === 'OPENING_FREE';
  const stageToneClass = pendingDraft.player === 'w' ? 'is-dark' : 'is-light';
  const sharedTier: AugmentTier =
    pendingDraft.tier ?? pendingDraft.offers[0]?.tier ?? 'SILVER';

  return (
    <div
      ref={scrimRef}
      className="board-modal-scrim"
      role="dialog"
      aria-modal="true"
      aria-label="증강 선택"
    >
      {deckRectStyle && (
        <div
          className={`draft-deck-proxy visible${proxyRecoiling ? ' recoil' : ''}`}
          style={deckRectStyle}
          aria-hidden="true"
        >
          {(['l3', 'l2', 'l1'] as const).map((cls, peelOrder) => (
            <div
              key={cls}
              className={`deck-layer ${cls}${peeledCount > peelOrder ? ' dealt' : ''}`}
            >
              <div className="deck-frame-inner">
                <div className="deck-diamond" />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="draft-tabletop">
        {/* Frameless Header */}
        <div className="spread-topbar">
          <div className="spread-heading">
            <div className="spread-eyebrow-row">
              <span className={`color-pip is-${pendingDraft.player}`} />
              <span className="spread-eyebrow tnum">
                {pendingDraft.player === 'w' ? '백' : '흑'}{' '}
                {isFree ? '첫 증강 (턴 미소모)' : '정기 증강 (턴 소모)'}
              </span>
              <span
                className={`inspector-tier is-tier-${sharedTier.toLowerCase()} tnum`}
              >
                {TIER_LABEL[sharedTier]} (양측 동일 등급)
              </span>
            </div>
            <h2 className="spread-title">증강 선택</h2>
          </div>

          <button
            type="button"
            className="btn-tactile spread-peek-btn"
            onClick={() => setPeekingBoard(true)}
          >
            <IconBoard size={13} />
            <span>보드 보기</span>
          </button>
        </div>

        {/* Fanned 3-Card Tabletop Spread */}
        <div className="spread-cards">
          {pendingDraft.offers.map((offer, idx) => {
            const def = getAugment(offer.augmentId);
            const tier: AugmentTier = offer.tier ?? def?.tier ?? sharedTier;
            const tierClass = `is-tier-${tier.toLowerCase()}`;
            const isFlipped = flippedMask[idx] ?? true;
            const choiceIdx = idx as 0 | 1 | 2;
            const fan = FAN_LAYOUT[idx] ?? FAN_LAYOUT[1];
            const eligibleCount = getEligibleAugmentTargets(
              state,
              pendingDraft.player,
              offer.augmentId
            ).length;

            const slotStyle = {
              '--fan-rot': fan.fanRot,
              '--fan-y': fan.fanY,
            } as React.CSSProperties;

            return (
              <div
                key={`${offer.augmentId}-${idx}`}
                ref={(el) => {
                  slotRefs.current[idx] = el;
                }}
                className={`spread-card-slot${isFlipped ? ' is-flipped' : ''}`}
                style={slotStyle}
              >
                <div className="spread-card-inner">
                  {/* Monolith Geometric Card Back */}
                  <div className="spread-face spread-back" aria-hidden="true">
                    <div className="spread-back-split" />
                    <div className="spread-back-frame">
                      <span className="spread-back-diamond" />
                    </div>
                  </div>

                  {/* Card Front */}
                  <button
                    type="button"
                    className={`spread-face spread-front ${tierClass}`}
                    disabled={!isFlipped}
                    onClick={() => {
                      if (!isFlipped) return;
                      sfx.playCardSelect();
                      onSelectChoice(choiceIdx);
                    }}
                  >
                    <div className={`spread-art-stage ${stageToneClass}`}>
                      <span className={`spread-tier-bar ${tierClass}`} aria-hidden="true" />
                      <span className="spread-corner-piece tnum">
                        {offer.targetPieceType ?? 'P'} {eligibleCount}기
                      </span>
                      <span className={`spread-tier-pill ${tierClass} tnum`}>
                        {TIER_LABEL[tier]}
                      </span>
                      <span className="spread-corner-key tnum">{idx + 1}</span>
                      <div className="spread-piece-wrap">
                        <MonolithPiece
                          owner={pendingDraft.player}
                          type={offer.targetPieceType ?? def?.pieceType ?? 'P'}
                          augmentId={offer.augmentId}
                          isMiniBishop={
                            isMiniBishopActive &&
                            (offer.targetPieceType ?? def?.pieceType ?? 'P') === 'P'
                          }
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
                          {def?.name ?? offer.augmentId}
                        </strong>
                        {def?.symmetricPair ? (
                          <span className="spread-pair-tag tnum">자유 2기</span>
                        ) : offer.augmentId === PAWN_SUICIDE_ID ? (
                          <span className="spread-pair-tag tnum">1기 한정</span>
                        ) : null}
                      </div>
                      <p className="spread-card-desc">{def?.description}</p>
                    </div>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Frameless Footer */}
        <div className="spread-bottombar">
          <span className="spread-note">
            {isFree
              ? '양측 동일 등급 카드가 지급되며, 첫 증강은 양측 완료 후 대국이 시작됩니다.'
              : '양측 동일 등급 카드가 지급됩니다. 건너뛰기를 누르면 턴 소모 없이 바로 착수합니다.'}
          </span>
          <button
            type="button"
            className="btn-tactile btn-secondary"
            style={{ padding: '7px 14px', fontSize: '12px', flexShrink: 0 }}
            onClick={() => {
              sfx.playCardSelect();
              onPassDraft();
            }}
          >
            {isFree ? '건너뛰기' : '건너뛰기 (바로 착수)'}
          </button>
        </div>
      </div>
    </div>
  );
};
