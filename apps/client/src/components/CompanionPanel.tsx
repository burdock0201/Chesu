import {
  getAugment,
  getAugmentCooldown,
  getGameMode,
  getSpyDisguise,
  GLOBAL_MINI_BISHOP_ID,
  hasGlobalAugment,
  isEdgerunnerCharged,
  QUEEN_PRODUCE_ID,
  ROOK_GAZE_ID,
  roundsUntilNextTicket,
  squareToAlgebraic,
  type AugmentTier,
  type Color,
  type GameState,
  type PieceId,
  type PieceType,
} from '@chesu/engine';

const PIECE_KO_NAME: Record<PieceType, string> = {
  P: '폰',
  N: '나이트',
  B: '비숍',
  R: '룩',
  Q: '퀸',
  K: '킹',
};
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { HoverStore } from '../state/hoverStore.js';
import {
  IconFlag,
  IconNavFirst,
  IconNavLast,
  IconNavNext,
  IconNavPrev,
} from './icons.js';

interface CompanionPanelProps {
  state: GameState;
  boardState?: GameState;
  isOnline: boolean;
  localSeat: Color | null;
  roomCode: string | null;
  historyIndex: number | null;
  showResultBanner: boolean;
  rematchStatusText: string | null;
  hoverStore: HoverStore;
  canOpenDraft: boolean;
  hasFreeTicketReady: boolean;
  onStartDraft: () => void;
  onSelectHistoryIndex: (idx: number | null) => void;
  onNewLocalGame: () => void;
  onResign: () => void;
  onOfferDraw: () => void;
  onAcceptDraw: () => void;
  onRequestRematch: () => void;
}

export function getResultCopy(result: GameState['result']) {
  if (!result) return null;
  const title =
    result.winner === 'w' ? '백 승' : result.winner === 'b' ? '흑 승' : '무승부';
  const reasonMap: Record<NonNullable<GameState['result']>['reason'], string> = {
    KING_CAPTURED: '킹 포획',
    PAWNS_ELIMINATED: '폰 전멸',
    RESIGNATION: '기권',
    TIMEOUT: '시간 초과',
    DRAW_AGREED: '합의 무승부',
    STALEMATE: '스테일메이트',
    DISCONNECT_FORFEIT: '연결 끊김',
  };
  return { title, reason: reasonMap[result.reason] };
}

export const CompanionPanel: React.FC<CompanionPanelProps> = ({
  state,
  boardState,
  isOnline,
  localSeat,
  roomCode,
  historyIndex,
  showResultBanner,
  rematchStatusText,
  hoverStore,
  canOpenDraft,
  hasFreeTicketReady,
  onStartDraft,
  onSelectHistoryIndex,
  onNewLocalGame,
  onResign,
  onOfferDraw,
  onAcceptDraw,
  onRequestRematch,
}) => {
  const hoveredPieceId = useSyncExternalStore(
    hoverStore.subscribe,
    hoverStore.getSnapshot,
    hoverStore.getSnapshot
  );
  const [resignArmed, setResignArmed] = useState(false);
  const [newGameArmed, setNewGameArmed] = useState(false);
  const activePlyRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const mode = useMemo(() => getGameMode(state.modeId), [state.modeId]);
  const showEconomy = mode.augmentPool.length > 0;
  const roundsLeft = roundsUntilNextTicket(state);

  const movePairs = useMemo(() => {
    type RowEntry = { ply: number; san: string; isAugment: boolean };
    const pairs: {
      roundNum: number;
      white?: RowEntry;
      black?: RowEntry;
    }[] = [];

    for (const h of state.history) {
      const entry: RowEntry = {
        ply: h.ply,
        san: h.san,
        isAugment: h.entryKind === 'AUGMENT',
      };
      const last = pairs[pairs.length - 1];
      if (h.actor === 'w') {
        pairs.push({
          roundNum: h.round,
          white: entry,
        });
      } else if (last && last.roundNum === h.round && !last.black) {
        last.black = entry;
      } else {
        pairs.push({
          roundNum: h.round,
          black: entry,
        });
      }
    }
    return pairs;
  }, [state.history]);

  const totalPlies = state.history.length;
  const activePly = historyIndex ?? totalPlies;
  const isScrubbing = historyIndex !== null && historyIndex < totalPlies;

  useEffect(() => {
    if (activePly === 0 && listRef.current) {
      listRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    activePlyRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activePly, totalPlies]);

  useEffect(() => {
    if (!resignArmed) return;
    const t = setTimeout(() => setResignArmed(false), 3500);
    return () => clearTimeout(t);
  }, [resignArmed]);

  useEffect(() => {
    if (!newGameArmed) return;
    const t = setTimeout(() => setNewGameArmed(false), 3500);
    return () => clearTimeout(t);
  }, [newGameArmed]);

  useEffect(() => {
    setResignArmed(false);
    setNewGameArmed(false);
  }, [state.phase, state.version]);

  const canAct =
    state.phase === 'MAIN_TURN' &&
    (!isOnline || (roomCode !== null && localSeat !== null));

  const incomingDrawOffer =
    state.phase === 'MAIN_TURN' &&
    state.drawOfferFrom !== null &&
    (!isOnline || (localSeat !== null && state.drawOfferFrom !== localSeat));

  const waitingOpponentDraft =
    isOnline &&
    state.phase === 'TICKET_CHOICE' &&
    state.pendingDraft !== null &&
    state.pendingDraft.player !== localSeat;

  const resultCopy =
    state.phase === 'GAME_OVER' && showResultBanner
      ? getResultCopy(state.result)
      : null;

  const hasContext = Boolean(resultCopy || incomingDrawOffer || waitingOpponentDraft);

  // Live hover inspector for augmented / rider / mini-bishop / gaze-locked pieces
  const inspectedInfo = useMemo(() => {
    if (!hoveredPieceId) return null;
    const inspectSource = boardState ?? state;
    const piece = inspectSource.pieces[hoveredPieceId];
    if (!piece || piece.square === null) return null;

    const sqAlg = squareToAlgebraic(piece.square);
    const augDef = piece.augment ? getAugment(piece.augment.augmentId) : undefined;
    const disguise = getSpyDisguise(piece);
    const rider = piece.riderPieceId ? inspectSource.pieces[piece.riderPieceId] : undefined;
    const miniBishop =
      piece.type === 'P' && hasGlobalAugment(inspectSource, GLOBAL_MINI_BISHOP_ID)
        ? getAugment(GLOBAL_MINI_BISHOP_ID)
        : undefined;
    const gazeTargetLocks = inspectSource.gazeLocks.filter((l) => l.targetId === piece.id);
    const gazeMaxTurns =
      gazeTargetLocks.length > 0
        ? Math.max(...gazeTargetLocks.map((l) => l.exposedTurns))
        : null;
    const rookLocksCount =
      piece.augment?.augmentId === ROOK_GAZE_ID
        ? inspectSource.gazeLocks.filter((l) => l.rookId === piece.id).length
        : 0;
    const hasPendingSpawn =
      piece.augment?.augmentId === QUEEN_PRODUCE_ID &&
      inspectSource.pendingSpawns.some((s) => s.queenId === piece.id);
    const suicideFuse = piece.suicideFuse ?? null;
    const edgerunnerCharged = isEdgerunnerCharged(piece);
    const cooldownLeft = getAugmentCooldown(piece);

    if (
      !augDef &&
      !rider &&
      !miniBishop &&
      gazeMaxTurns === null &&
      !(typeof suicideFuse === 'number' && suicideFuse > 0)
    ) {
      return null;
    }

    return {
      owner: piece.owner,
      sqAlg,
      augDef,
      disguise,
      rider,
      miniBishop,
      gazeMaxTurns,
      rookLocksCount,
      hasPendingSpawn,
      suicideFuse,
      edgerunnerCharged,
      cooldownLeft,
    };
  }, [hoveredPieceId, boardState, state]);

  return (
    <aside className="companion-folio" aria-label="대국 기록">
      {/* Contextual Top Slot */}
      <div className="drawer" data-open={hasContext ? 'true' : 'false'}>
        <div className="drawer-clip">
          <div className="drawer-inner">
            {resultCopy && (
              <div className="folio-context-card">
                <div className="result-headline">
                  <h2 className="result-title">{resultCopy.title}</h2>
                  <span className="result-reason">{resultCopy.reason}</span>
                </div>
                {rematchStatusText && (
                  <div style={{ fontSize: '11.5px', color: 'var(--hi)' }}>
                    {rematchStatusText}
                  </div>
                )}
                {!isOnline ? (
                  <button
                    type="button"
                    className="btn-tactile btn-primary"
                    onClick={onNewLocalGame}
                  >
                    새 게임
                  </button>
                ) : roomCode ? (
                  <button
                    type="button"
                    className="btn-tactile btn-primary"
                    onClick={onRequestRematch}
                  >
                    {rematchStatusText ? '재대국 대기' : '재대국'}
                  </button>
                ) : null}
              </div>
            )}

            {!resultCopy && incomingDrawOffer && (
              <div className="folio-context-card">
                <div className="result-headline">
                  <span style={{ fontSize: '12.5px', fontWeight: 600 }}>무승부 제안</span>
                  <button
                    type="button"
                    className="btn-tactile btn-primary"
                    style={{ padding: '4px 10px', fontSize: '12px' }}
                    onClick={onAcceptDraw}
                  >
                    수락
                  </button>
                </div>
              </div>
            )}

            {!resultCopy && !incomingDrawOffer && waitingOpponentDraft && (
              <div className="folio-context-card">
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  상대가 증강 카드를 선택하는 중...
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Economy & Global Augment Status */}
      {showEconomy && (
        <div className="economy-section">
          <div className="economy-badge tnum">
            <span>R{state.round}</span>
            <span>
              강화권 백{state.freeTickets.w + state.tickets.w}·흑
              {state.freeTickets.b + state.tickets.b}
            </span>
            <span>+{roundsLeft}R</span>
          </div>

          {state.activeGlobalAugments.length > 0 && (
            <div className="global-aug-strip">
              {state.activeGlobalAugments.map((id) => {
                const gDef = getAugment(id);
                return (
                  <span
                    key={id}
                    className="global-aug-pill"
                    title={gDef?.description}
                  >
                    글로벌 · {gDef?.name ?? id}
                  </span>
                );
              })}
            </div>
          )}

          {canOpenDraft && (
            <div className="draft-cta-wrap">
              <button
                type="button"
                className="btn-tactile btn-primary draft-cta-btn"
                onClick={onStartDraft}
              >
                {hasFreeTicketReady ? '무료 강화 카드 뽑기' : '강화권 뽑기 (턴 소모)'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Move Ledger */}
      <div className="move-ledger-wrap">
        <div ref={listRef} className="move-list slim-scroll">
          {movePairs.length === 0 ? (
            <div className="move-empty">첫 수를 두세요</div>
          ) : (
            movePairs.map((pair) => (
              <div key={pair.roundNum} className="move-row">
                <span className="move-num tnum">{pair.roundNum}.</span>
                {pair.white ? (
                  <button
                    ref={activePly === pair.white.ply ? activePlyRef : undefined}
                    type="button"
                    className={`move-ply tnum${pair.white.isAugment ? ' is-augment' : ''}${
                      activePly === pair.white.ply ? ' is-current' : ''
                    }`}
                    onClick={() =>
                      onSelectHistoryIndex(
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
                    ref={activePly === pair.black.ply ? activePlyRef : undefined}
                    type="button"
                    className={`move-ply tnum${pair.black.isAugment ? ' is-augment' : ''}${
                      activePly === pair.black.ply ? ' is-current' : ''
                    }`}
                    onClick={() =>
                      onSelectHistoryIndex(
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
            ))
          )}
        </div>

        {/* Live Hovered Piece Augment Inspector (Static passive card) */}
        {inspectedInfo && (
          <div className="augment-inspector">
            <div className="inspector-head">
              <span className={`color-pip is-${inspectedInfo.owner}`} />
              <span className="tnum inspector-sq">{inspectedInfo.sqAlg}</span>
              {inspectedInfo.augDef && (
                <>
                  <strong className="inspector-name">{inspectedInfo.augDef.name}</strong>
                  {inspectedInfo.augDef.tier && (
                    <span
                      className={`inspector-tier is-tier-${inspectedInfo.augDef.tier.toLowerCase()} tnum`}
                    >
                      {inspectedInfo.augDef.tier}
                    </span>
                  )}
                </>
              )}
              {!inspectedInfo.augDef && inspectedInfo.miniBishop && (
                <strong className="inspector-name">{inspectedInfo.miniBishop.name}</strong>
              )}
              {!inspectedInfo.augDef &&
                !inspectedInfo.miniBishop &&
                inspectedInfo.gazeMaxTurns !== null && (
                  <strong className="inspector-name">LOOK 표적</strong>
                )}
            </div>
            {inspectedInfo.augDef && (
              <p className="inspector-desc">{inspectedInfo.augDef.description}</p>
            )}
            {inspectedInfo.miniBishop && (
              <p className="inspector-desc">
                {inspectedInfo.augDef ? `글로벌: ${inspectedInfo.miniBishop.name}` : inspectedInfo.miniBishop.description}
              </p>
            )}
            {inspectedInfo.disguise && (
              <span className="inspector-meta tnum">
                무적 둔갑 중 (이동·공격 불가) · {inspectedInfo.disguise.turnsLeft}턴 남음
              </span>
            )}
            {typeof inspectedInfo.suicideFuse === 'number' && inspectedInfo.suicideFuse > 0 && (
              <span className="inspector-meta is-danger tnum">
                폭탄 점화 중 · {inspectedInfo.suicideFuse}턴 뒤 3×3 폭발
              </span>
            )}
            {inspectedInfo.edgerunnerCharged && (
              <span className="inspector-meta">충전 완료 · 다음 이동 시 대각선 2연속 이동 가능</span>
            )}
            {inspectedInfo.cooldownLeft > 0 && (
              <span className="inspector-meta tnum">
                능력 재사용 대기 · {inspectedInfo.cooldownLeft}턴 남음
              </span>
            )}
            {inspectedInfo.rider && (
              <span className="inspector-meta">
                탑승 중: {PIECE_KO_NAME[inspectedInfo.rider.type]} · 폰처럼 이동 · 피격 시 폰이 대신 쓰러지고 생존
              </span>
            )}
            {inspectedInfo.rookLocksCount > 0 && (
              <span className="inspector-meta tnum">
                시야 포착 적 {inspectedInfo.rookLocksCount}기 주시 중
              </span>
            )}
            {inspectedInfo.hasPendingSpawn && (
              <span className="inspector-meta">
                다음 내 턴 시작 시 앞 칸에 폰 생성 예정
              </span>
            )}
            {inspectedInfo.gazeMaxTurns !== null && (
              <span className="inspector-meta is-danger tnum">
                {inspectedInfo.gazeMaxTurns >= 1
                  ? 'LOOK 위험 · 이번 턴 벗어나지 않으면 사망 (1턴)'
                  : 'LOOK 노출 · 2턴 연속 시야 유지 시 사망 (2턴)'}
              </span>
            )}
          </div>
        )}

        {/* History Navigation Bar */}
        <div className="ledger-nav">
          <div className="nav-mini-group">
            <button
              type="button"
              className="nav-mini-btn"
              title="처음"
              aria-label="처음 수"
              disabled={totalPlies === 0 || activePly === 0}
              onClick={() => onSelectHistoryIndex(0)}
            >
              <IconNavFirst />
            </button>
            <button
              type="button"
              className="nav-mini-btn"
              title="이전"
              aria-label="이전 수"
              disabled={totalPlies === 0 || activePly === 0}
              onClick={() => onSelectHistoryIndex(Math.max(0, activePly - 1))}
            >
              <IconNavPrev />
            </button>
            <button
              type="button"
              className="nav-mini-btn"
              title="다음"
              aria-label="다음 수"
              disabled={historyIndex === null || activePly >= totalPlies}
              onClick={() => {
                const next = activePly + 1;
                onSelectHistoryIndex(next >= totalPlies ? null : next);
              }}
            >
              <IconNavNext />
            </button>
            <button
              type="button"
              className="nav-mini-btn"
              title="최신"
              aria-label="최신 수"
              disabled={historyIndex === null}
              onClick={() => onSelectHistoryIndex(null)}
            >
              <IconNavLast />
            </button>
          </div>

          {isScrubbing ? (
            <button
              type="button"
              className="btn-tactile btn-primary"
              style={{ padding: '3px 8px', fontSize: '11px' }}
              onClick={() => onSelectHistoryIndex(null)}
            >
              최신으로
            </button>
          ) : (
            <span className="tnum" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {totalPlies}수
            </span>
          )}
        </div>
      </div>

      {/* Quiet Match Footer */}
      {!resultCopy && (!isOnline || canAct) && (
        <footer className="folio-footer">
          {!isOnline && (
            <button
              type="button"
              className={`btn-tactile ${newGameArmed ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1 }}
              onClick={() => {
                if (totalPlies < 2 || state.phase === 'GAME_OVER' || newGameArmed) {
                  setNewGameArmed(false);
                  onNewLocalGame();
                } else {
                  setNewGameArmed(true);
                }
              }}
            >
              {newGameArmed ? '새 게임?' : '새 게임'}
            </button>
          )}

          {canAct && (
            <>
              <button
                type="button"
                className="btn-tactile btn-secondary"
                style={isOnline ? { flex: 1 } : undefined}
                disabled={state.drawOfferFrom !== null}
                onClick={onOfferDraw}
              >
                무승부
              </button>

              <button
                type="button"
                className={`btn-tactile ${resignArmed ? 'btn-danger' : 'btn-secondary'}`}
                style={isOnline && !resignArmed ? { flex: 1 } : undefined}
                title="기권"
                aria-label="기권"
                onClick={() => {
                  if (resignArmed) {
                    setResignArmed(false);
                    onResign();
                  } else {
                    setResignArmed(true);
                  }
                }}
              >
                <IconFlag size={13} />
                {resignArmed ? '기권 확인' : '기권'}
              </button>
            </>
          )}
        </footer>
      )}
    </aside>
  );
};
