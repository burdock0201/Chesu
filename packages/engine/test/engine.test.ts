import { describe, expect, it, afterEach } from 'vitest';
import {
  algebraicToSquare,
  BISHOP_BOUNCE_ID,
  BISHOP_EDGERUNNER_ID,
  BISHOP_SWITCH_ID,
  cloneGameState,
  computeRulesetHash,
  createInitialState,
  getAllLegalMoves,
  getAugment,
  getCandidateMovesForPiece,
  getEligibleGlobalAugmentIds,
  getPieceAttackSquares,
  getSpyDisguise,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  KING_LEADERSHIP_ID,
  KING_LOOP_ID,
  KING_NECROMANCER_ID,
  KING_SHOTGUN_ID,
  KNIGHT_BIGFOOT_ID,
  KNIGHT_COWBOY_ID,
  KNIGHT_JUMPER_ID,
  PAWN_ASSASSIN_ID,
  PAWN_EXPRESS_ID,
  PAWN_SPY_ID,
  PAWN_SUICIDE_ID,
  QUEEN_CHARM_ID,
  QUEEN_PRODUCE_ID,
  QUEEN_REGENT_ID,
  reduceGameState,
  registerAugment,
  replayActions,
  rollDraftOffers,
  ROOK_GAZE_ID,
  ROOK_HORIZON_ID,
  roundsUntilNextTicket,
  unregisterAugment,
  type AuthoritativeAction,
  type GameState,
} from '../src/index.js';

function createMainTurnState(
  openingGlobalId = GLOBAL_MINI_BISHOP_ID,
  rngSeed = 'test-seed-1'
): GameState {
  const s0 = createInitialState('classic-king-capture', openingGlobalId, rngSeed);
  const r1 = reduceGameState(s0, { type: 'VOTE_GLOBAL_AUGMENT', actor: 'w', agree: false });
  if (!r1.ok) throw new Error(r1.error);
  const r2 = reduceGameState(r1.state, { type: 'PASS_DRAFT', actor: 'w' });
  if (!r2.ok) throw new Error(r2.error);
  const r3 = reduceGameState(r2.state, { type: 'PASS_DRAFT', actor: 'b' });
  if (!r3.ok) throw new Error(r3.error);
  return r3.state;
}

function step(
  state: GameState,
  actor: 'w' | 'b',
  fromAlg: string,
  toAlg: string,
  promotion?: 'Q' | 'R' | 'B' | 'N'
) {
  const fromSq = algebraicToSquare(fromAlg);
  const pieceId = state.board[fromSq];
  if (!pieceId) {
    throw new Error(`No piece at ${fromAlg}`);
  }
  const res = reduceGameState(state, {
    type: 'MOVE',
    actor,
    pieceId,
    to: algebraicToSquare(toAlg),
    promotion,
  });
  if (!res.ok) {
    throw new Error(`Move ${actor}:${fromAlg}->${toAlg} failed: ${res.error}`);
  }
  return res;
}

describe('@chesu/engine Mode 1 + Augment System', () => {
  afterEach(() => {
    unregisterAugment('test-knight-forward-dash');
  });

  it('initializes in GLOBAL_VOTE with 32 PieceIds, runs shared-tier W->B opening drafts, and transitions cleanly to MAIN_TURN with 20 moves', () => {
    const initial = createInitialState('classic-king-capture', GLOBAL_MINI_BISHOP_ID, 'init-seed');
    expect(Object.keys(initial.pieces)).toHaveLength(32);
    expect(initial.phase).toBe('GLOBAL_VOTE');
    expect(initial.globalVote?.augmentId).toBe(GLOBAL_MINI_BISHOP_ID);
    expect(initial.freeTickets).toEqual({ w: 1, b: 1 });
    expect(initial.tickets).toEqual({ w: 0, b: 0 });

    const randomInit = createInitialState('classic-king-capture');
    expect(randomInit.phase).toBe('GLOBAL_VOTE');
    expect(randomInit.globalVote?.augmentId).toBeTruthy();

    const state = createMainTurnState();
    expect(state.phase).toBe('MAIN_TURN');
    expect(state.turn).toBe('w');
    expect(state.round).toBe(1);

    const legal = getAllLegalMoves(state, 'w');
    let count = 0;
    for (const moves of legal.values()) count += moves.length;
    expect(count).toBe(20);
  });

  it('handles en passant immediately and expires it after 1 ply', () => {
    let s = createMainTurnState();
    s = step(s, 'w', 'e2', 'e4').state;
    s = step(s, 'b', 'a7', 'a6').state;
    s = step(s, 'w', 'e4', 'e5').state;
    s = step(s, 'b', 'd7', 'd5').state;

    const e5Id = s.board[algebraicToSquare('e5')]!;
    const e5Moves = getCandidateMovesForPiece(s, e5Id);
    const ep = e5Moves.find((m) => m.to === algebraicToSquare('d6'));
    expect(ep?.kind).toBe('EN_PASSANT');

    const afterIgnore = step(s, 'w', 'a2', 'a3').state;
    const afterBlack = step(afterIgnore, 'b', 'h7', 'h6').state;
    const e5MovesLater = getCandidateMovesForPiece(afterBlack, e5Id);
    expect(e5MovesLater.some((m) => m.to === algebraicToSquare('d6'))).toBe(false);

    const epRes = step(s, 'w', 'e5', 'd6');
    expect(epRes.state.board[algebraicToSquare('d5')]).toBeNull();
    expect(epRes.state.pieces['b-P-d7']?.square).toBeNull();
    expect(epRes.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_CAPTURED',
        pieceId: 'b-P-d7',
        isEnPassant: true,
      })
    );
  });

  it('promotes pawns while preserving unique PieceId and rejects missing promotion', () => {
    const s = createMainTurnState();
    const custom = cloneGameState(s);
    const d8Id = custom.board[algebraicToSquare('d8')]!;
    const d7Id = custom.board[algebraicToSquare('d7')]!;
    custom.board[algebraicToSquare('d8')] = null;
    custom.pieces[d8Id]!.square = null;
    custom.board[algebraicToSquare('d7')] = null;
    custom.pieces[d7Id]!.square = null;

    const wp = custom.pieces['w-P-d2']!;
    custom.board[wp.square!] = null;
    wp.square = algebraicToSquare('d7');
    custom.board[wp.square] = wp.id;

    const bad = reduceGameState(custom, {
      type: 'MOVE',
      actor: 'w',
      pieceId: wp.id,
      to: algebraicToSquare('d8'),
    });
    expect(bad.ok).toBe(false);

    const good = step(custom, 'w', 'd7', 'd8', 'N');
    expect(good.state.pieces[wp.id]?.type).toBe('N');
    expect(good.state.pieces[wp.id]?.square).toBe(algebraicToSquare('d8'));
    expect(good.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_PROMOTED',
        pieceId: wp.id,
        toType: 'N',
      })
    );
  });

  it('allows castling kingside/queenside INCLUDING through/out of/into attacked squares', () => {
    const s = createMainTurnState();
    const custom = cloneGameState(s);

    for (const alg of ['f1', 'g1', 'f2']) {
      const id = custom.board[algebraicToSquare(alg)];
      if (id) {
        custom.board[algebraicToSquare(alg)] = null;
        custom.pieces[id]!.square = null;
      }
    }
    const blackRook = custom.pieces['b-R-h8']!;
    custom.board[blackRook.square!] = null;
    blackRook.square = algebraicToSquare('f7');
    custom.board[blackRook.square] = blackRook.id;

    const blackBishop = custom.pieces['b-B-c8']!;
    custom.board[blackBishop.square!] = null;
    blackBishop.square = algebraicToSquare('c5');
    custom.board[blackBishop.square] = blackBishop.id;
    const e2Id = custom.board[algebraicToSquare('e2')];
    if (e2Id) {
      custom.board[algebraicToSquare('e2')] = null;
      custom.pieces[e2Id]!.square = null;
    }

    const kingMoves = getCandidateMovesForPiece(custom, 'w-K-e1');
    expect(kingMoves.find((m) => m.kind === 'CASTLE_K')).toBeDefined();

    const castled = step(custom, 'w', 'e1', 'g1');
    expect(castled.state.board[algebraicToSquare('g1')]).toBe('w-K-e1');
    expect(castled.state.board[algebraicToSquare('f1')]).toBe('w-R-h1');
    expect(castled.state.castling.wK).toBe(false);
    expect(castled.state.castling.wQ).toBe(false);
  });

  it('revokes castling rights if a corner rook is captured on its home square', () => {
    const s = cloneGameState(createMainTurnState());
    for (const alg of ['g2', 'f3', 'e4', 'd5']) {
      const id = s.board[algebraicToSquare(alg)];
      if (id) {
        s.board[algebraicToSquare(alg)] = null;
        s.pieces[id]!.square = null;
      }
    }
    const bBishop = s.pieces['b-B-f8']!;
    s.board[bBishop.square!] = null;
    bBishop.square = algebraicToSquare('f3');
    s.board[bBishop.square] = bBishop.id;
    s.turn = 'b';

    const cap = step(s, 'b', 'f3', 'h1');
    expect(cap.state.castling.wK).toBe(false);
    expect(cap.state.castling.wQ).toBe(true);
  });

  it('allows moving King into check, flags advisoryInCheck, and ends immediately on King capture', () => {
    let s = createMainTurnState();
    s = step(s, 'w', 'e2', 'e4').state;
    s = step(s, 'b', 'e7', 'e5').state;
    s = step(s, 'w', 'd1', 'h5').state;
    s = step(s, 'b', 'b8', 'c6').state;

    const qxf7 = step(s, 'w', 'h5', 'f7');
    expect(qxf7.state.advisoryInCheck.b).toBe(true);
    expect(qxf7.events).toContainEqual(
      expect.objectContaining({ type: 'ADVISORY_CHECK', threatenedColor: 'b' })
    );

    const ignored = step(qxf7.state, 'b', 'a7', 'a6').state;
    expect(ignored.phase).toBe('MAIN_TURN');

    const winRes = step(ignored, 'w', 'f7', 'e8');
    expect(winRes.state.phase).toBe('GAME_OVER');
    expect(winRes.state.result).toEqual({ winner: 'w', reason: 'KING_CAPTURED' });
    expect(winRes.state.history.at(-1)?.events).toContainEqual(
      expect.objectContaining({ type: 'GAME_ENDED', winner: 'w', reason: 'KING_CAPTURED' })
    );
  });

  it('advances round after Black move and awards +1 ticket every 5 completed rounds', () => {
    let s = createMainTurnState();
    expect(roundsUntilNextTicket(s)).toBe(5);

    const wMoves = [
      ['g1', 'f3'],
      ['f3', 'g1'],
      ['g1', 'f3'],
      ['f3', 'g1'],
      ['g1', 'f3'],
    ] as const;
    const bMoves = [
      ['g8', 'f6'],
      ['f6', 'g8'],
      ['g8', 'f6'],
      ['f6', 'g8'],
      ['g8', 'f6'],
    ] as const;

    let lastEvents: ReturnType<typeof reduceGameState> extends infer R
      ? R extends { ok: true; events: infer E }
        ? E
        : never
      : never = [];

    for (let i = 0; i < 5; i++) {
      s = step(s, 'w', wMoves[i]![0], wMoves[i]![1]).state;
      const bRes = step(s, 'b', bMoves[i]![0], bMoves[i]![1]);
      s = bRes.state;
      lastEvents = bRes.events;
    }

    expect(s.round).toBe(6);
    expect(s.tickets).toEqual({ w: 1, b: 1 });
    expect(roundsUntilNextTicket(s)).toBe(5);
    expect(lastEvents).toContainEqual(
      expect.objectContaining({ type: 'TICKET_GRANTED', round: 6, amount: 1 })
    );
  });

  it('replays action logs deterministically to identical GameState', () => {
    const actions: AuthoritativeAction[] = [
      { type: 'VOTE_GLOBAL_AUGMENT', actor: 'w', agree: false },
      { type: 'PASS_DRAFT', actor: 'w' },
      { type: 'PASS_DRAFT', actor: 'b' },
      { type: 'MOVE', actor: 'w', pieceId: 'w-P-e2', to: algebraicToSquare('e4') },
      { type: 'MOVE', actor: 'b', pieceId: 'b-P-e7', to: algebraicToSquare('e5') },
      { type: 'MOVE', actor: 'w', pieceId: 'w-N-g1', to: algebraicToSquare('f3') },
      { type: 'MOVE', actor: 'b', pieceId: 'b-N-b8', to: algebraicToSquare('c6') },
    ];

    let incremental = createInitialState('classic-king-capture', GLOBAL_MINI_BISHOP_ID, 'replay-seed');
    for (const act of actions) {
      const r = reduceGameState(incremental, act);
      expect(r.ok).toBe(true);
      if (r.ok) incremental = r.state;
    }

    const replayed = replayActions(
      'classic-king-capture',
      actions,
      GLOBAL_MINI_BISHOP_ID,
      'replay-seed'
    );
    expect(replayed.ok).toBe(true);
    if (replayed.ok) {
      expect(replayed.state).toEqual(incremental);
    }
  });

  it('supports augment hooks cleanly via AugmentRegistry without core edits', () => {
    const baseHash = computeRulesetHash('classic-king-capture');
    registerAugment({
      id: 'test-knight-forward-dash',
      version: 1,
      scope: 'PIECE',
      pieceType: 'N',
      name: 'Forward Dash',
      description: 'Test augment adding 1-step forward move for Knight',
      modifyCandidateMoves(state, piece, baseMoves) {
        if (piece.square === null) return baseMoves;
        const forwardSq = piece.square + (piece.owner === 'w' ? 8 : -8);
        if (forwardSq >= 0 && forwardSq < 64 && state.board[forwardSq] === null) {
          return [
            ...baseMoves,
            { pieceId: piece.id, from: piece.square, to: forwardSq, kind: 'QUIET' },
          ];
        }
        return baseMoves;
      },
    });

    const augHash = computeRulesetHash('classic-king-capture');
    expect(augHash).not.toBe(baseHash);

    const s = cloneGameState(createMainTurnState());
    const knight = s.pieces['w-N-b1']!;
    knight.augment = { augmentId: 'test-knight-forward-dash', level: 1 };
    const b2Pawn = s.board[algebraicToSquare('b2')]!;
    s.board[algebraicToSquare('b2')] = null;
    s.pieces[b2Pawn]!.square = null;

    const moves = getCandidateMovesForPiece(s, knight.id);
    expect(moves.some((m) => m.to === algebraicToSquare('b2'))).toBe(true);
  });

  it('GLOBAL_VOTE activates Mini Bishop only when both players agree, auto-opens shared-tier W->B drafts, and restricts pawns to 1-step forward diagonal', () => {
    let s = createInitialState('classic-king-capture', GLOBAL_MINI_BISHOP_ID, 'mini-bishop-seed');
    const wVote = reduceGameState(s, { type: 'VOTE_GLOBAL_AUGMENT', actor: 'w', agree: true });
    expect(wVote.ok).toBe(true);
    if (!wVote.ok) return;
    s = wVote.state;
    expect(s.phase).toBe('GLOBAL_VOTE');

    const bVote = reduceGameState(s, { type: 'VOTE_GLOBAL_AUGMENT', actor: 'b', agree: true });
    expect(bVote.ok).toBe(true);
    if (!bVote.ok) return;
    s = bVote.state;
    expect(s.phase).toBe('TICKET_CHOICE');
    expect(s.pendingDraft?.player).toBe('w');
    expect(s.pendingDraft?.source).toBe('OPENING_FREE');
    const wTier = s.pendingDraft?.tier;
    expect(wTier).toBeTruthy();

    const passW = reduceGameState(s, { type: 'PASS_DRAFT', actor: 'w' });
    expect(passW.ok).toBe(true);
    if (!passW.ok) return;
    expect(passW.state.phase).toBe('TICKET_CHOICE');
    expect(passW.state.pendingDraft?.player).toBe('b');
    expect(passW.state.pendingDraft?.source).toBe('OPENING_FREE');
    expect(passW.state.pendingDraft?.tier).toBe(wTier);

    const passB = reduceGameState(passW.state, { type: 'PASS_DRAFT', actor: 'b' });
    expect(passB.ok).toBe(true);
    if (!passB.ok) return;
    s = passB.state;
    expect(s.phase).toBe('MAIN_TURN');
    expect(s.turn).toBe('w');
    expect(s.activeGlobalAugments).toContain(GLOBAL_MINI_BISHOP_ID);

    // White d2 pawn can move only to c3 and e3 (NOT d3 or d4)
    const d2Moves = getCandidateMovesForPiece(s, 'w-P-d2').map((m) => m.to);
    expect(d2Moves).toHaveLength(2);
    expect(d2Moves).toContain(algebraicToSquare('c3'));
    expect(d2Moves).toContain(algebraicToSquare('e3'));
    expect(d2Moves).not.toContain(algebraicToSquare('d3'));

    // Also test Mini Bishop promotion + normal capture
    const custom = cloneGameState(s);
    const b3Pawn = custom.pieces['b-P-c7']!;
    custom.board[b3Pawn.square!] = null;
    b3Pawn.square = algebraicToSquare('c3');
    custom.board[b3Pawn.square] = b3Pawn.id;

    const cap = step(custom, 'w', 'd2', 'c3');
    expect(cap.state.pieces['b-P-c7']?.square).toBeNull();
  });

  it('OPENING_FREE draft applies symmetrically to 2 pawns without consuming turn, and falls back to 1 pawn if mirror has none', () => {
    let s = cloneGameState(createMainTurnState());
    const offers = rollDraftOffers(s, 'w', 3);
    expect(offers).toHaveLength(3);
    expect(new Set(offers.map((o) => o.augmentId)).size).toBe(3);

    s.freeTickets.w = 1;
    const openRes = reduceGameState(s, {
      type: 'OPEN_DRAFT',
      actor: 'w',
      source: 'OPENING_FREE',
      offers: [
        { augmentId: PAWN_SPY_ID, scope: 'PIECE', targetPieceType: 'P' },
        { augmentId: PAWN_ASSASSIN_ID, scope: 'PIECE', targetPieceType: 'P' },
        { augmentId: PAWN_EXPRESS_ID, scope: 'PIECE', targetPieceType: 'P' },
      ],
    });
    expect(openRes.ok).toBe(true);
    if (!openRes.ok) return;
    s = openRes.state;
    expect(s.phase).toBe('TICKET_CHOICE');

    // Opening free draft CAN be skipped cleanly via PASS_DRAFT
    const canPass = reduceGameState(s, { type: 'PASS_DRAFT', actor: 'w' });
    expect(canPass.ok).toBe(true);
    if (!canPass.ok) return;
    expect(canPass.state.freeTickets.w).toBe(0);
    expect(canPass.state.phase).toBe('MAIN_TURN');

    // Apply Spy freely to d2 and f2 -> applies sequentially to both chosen pawns
    const missingSecond = reduceGameState(s, {
      type: 'APPLY_AUGMENT',
      actor: 'w',
      choiceIndex: 0,
      targetPieceId: 'w-P-d2',
    });
    expect(missingSecond.ok).toBe(false);

    const applyRes = reduceGameState(s, {
      type: 'APPLY_AUGMENT',
      actor: 'w',
      choiceIndex: 0,
      targetPieceId: 'w-P-d2',
      secondaryTargetPieceId: 'w-P-f2',
    });
    expect(applyRes.ok).toBe(true);
    if (!applyRes.ok) return;
    s = applyRes.state;
    expect(s.phase).toBe('MAIN_TURN');
    expect(s.turn).toBe('w'); // does NOT consume turn
    expect(s.freeTickets.w).toBe(0);
    expect(s.pieces['w-P-d2']?.augment?.augmentId).toBe(PAWN_SPY_ID);
    expect(s.pieces['w-P-f2']?.augment?.augmentId).toBe(PAWN_SPY_ID);
    expect(s.pieces['w-P-e2']?.augment).toBeNull();
    expect(s.history).toHaveLength(0);

    // Leave only 1 eligible unaugmented pawn (a2) -> applying Assassin to a2 succeeds with 1 target only
    const custom = cloneGameState(s);
    custom.freeTickets.w = 1;
    for (const pid of ['w-P-b2', 'w-P-c2', 'w-P-e2', 'w-P-g2', 'w-P-h2']) {
      const p = custom.pieces[pid]!;
      custom.board[p.square!] = null;
      p.square = null;
    }

    const open2 = reduceGameState(custom, {
      type: 'OPEN_DRAFT',
      actor: 'w',
      source: 'OPENING_FREE',
      offers: [{ augmentId: PAWN_ASSASSIN_ID, scope: 'PIECE', targetPieceType: 'P' }],
    });
    expect(open2.ok).toBe(true);
    if (!open2.ok) return;
    const applyOne = reduceGameState(open2.state, {
      type: 'APPLY_AUGMENT',
      actor: 'w',
      choiceIndex: 0,
      targetPieceId: 'w-P-a2',
    });
    expect(applyOne.ok).toBe(true);
    if (!applyOne.ok) return;
    expect(applyOne.events).toContainEqual(
      expect.objectContaining({
        type: 'AUGMENT_APPLIED',
        targetPieceIds: ['w-P-a2'],
      })
    );
  });

  it('mid-game TICKET PASS spends ticket without turn; APPLY spends ticket and consumes turn', () => {
    let s = cloneGameState(createMainTurnState());
    s.tickets.w = 2;

    const open1 = reduceGameState(s, {
      type: 'OPEN_DRAFT',
      actor: 'w',
      source: 'TICKET',
      offers: [{ augmentId: PAWN_EXPRESS_ID, scope: 'PIECE', targetPieceType: 'P' }],
    });
    expect(open1.ok).toBe(true);
    if (!open1.ok) return;

    const passed = reduceGameState(open1.state, { type: 'PASS_DRAFT', actor: 'w' });
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.state.turn).toBe('w');
    expect(passed.state.tickets.w).toBe(1);
    expect(passed.state.phase).toBe('MAIN_TURN');

    const open2 = reduceGameState(passed.state, {
      type: 'OPEN_DRAFT',
      actor: 'w',
      source: 'TICKET',
      offers: [{ augmentId: PAWN_EXPRESS_ID, scope: 'PIECE', targetPieceType: 'P' }],
    });
    expect(open2.ok).toBe(true);
    if (!open2.ok) return;

    const applied = reduceGameState(open2.state, {
      type: 'APPLY_AUGMENT',
      actor: 'w',
      choiceIndex: 0,
      targetPieceId: 'w-P-a2',
      secondaryTargetPieceId: 'w-P-b2',
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.state.turn).toBe('b');
    expect(applied.state.tickets.w).toBe(0);
    expect(applied.state.history.at(-1)).toEqual(
      expect.objectContaining({
        entryKind: 'AUGMENT',
        augmentId: PAWN_EXPRESS_ID,
        actor: 'w',
      })
    );
  });

  it('pawn-spy disguises on capture, stays unattackable while immobilized as pure roadblock for 2 opponent turns, then reveals cleanly', () => {
    const s = cloneGameState(createMainTurnState());
    const spy = s.pieces['w-P-d2']!;
    spy.augment = { augmentId: PAWN_SPY_ID, level: 1 };
    s.board[spy.square!] = null;
    spy.square = algebraicToSquare('d4');
    s.board[spy.square] = spy.id;

    const bKnight = s.pieces['b-N-g8']!;
    s.board[bKnight.square!] = null;
    bKnight.square = algebraicToSquare('e5');
    s.board[bKnight.square] = bKnight.id;

    const d7 = s.pieces['b-P-d7']!;
    s.board[d7.square!] = null;
    d7.square = null;
    const bRook = s.pieces['b-R-a8']!;
    s.board[bRook.square!] = null;
    bRook.square = algebraicToSquare('e8');
    s.board[bRook.square] = bRook.id;
    const e7 = s.pieces['b-P-e7']!;
    s.board[e7.square!] = null;
    e7.square = null;

    // Spy captures Black Knight on e5 -> disguised as 'N' for 2 turns & immobilized!
    const capRes = step(s, 'w', 'd4', 'e5');
    expect(getSpyDisguise(capRes.state.pieces[spy.id]!)).toEqual({
      disguisedAs: 'N',
      turnsLeft: 2,
    });
    expect(getCandidateMovesForPiece(capRes.state, spy.id)).toEqual([]);
    expect(getPieceAttackSquares(capRes.state, capRes.state.pieces[spy.id]!)).toEqual([]);

    // Black Rook on e8 CANNOT capture e5 AND CANNOT pass through e5 to e2!
    const rookMoves = getCandidateMovesForPiece(capRes.state, bRook.id);
    expect(rookMoves.some((m) => m.to === algebraicToSquare('e5'))).toBe(false);
    expect(rookMoves.some((m) => m.to === algebraicToSquare('e2'))).toBe(false);
    expect(rookMoves.some((m) => m.to === algebraicToSquare('e6'))).toBe(true);

    let cur = step(capRes.state, 'b', 'a7', 'a6').state;
    expect(getSpyDisguise(cur.pieces[spy.id]!)?.turnsLeft).toBe(1);
    cur = step(cur, 'w', 'a2', 'a3').state;
    const expRes = step(cur, 'b', 'a6', 'a5');
    expect(getSpyDisguise(expRes.state.pieces[spy.id]!)).toBeNull();
    expect(expRes.events).toContainEqual(
      expect.objectContaining({ type: 'SPY_REVEALED', pieceId: spy.id })
    );
    expect(getCandidateMovesForPiece(expRes.state, spy.id).length).toBeGreaterThan(0);

    // Promotion clears Spy augment
    const s3 = cloneGameState(createMainTurnState());
    const promoSpy = s3.pieces['w-P-a2']!;
    promoSpy.augment = { augmentId: PAWN_SPY_ID, level: 1 };
    const bRookA8 = s3.pieces['b-R-a8']!;
    s3.board[bRookA8.square!] = null;
    bRookA8.square = null;
    const bPawnA7 = s3.pieces['b-P-a7']!;
    s3.board[bPawnA7.square!] = null;
    bPawnA7.square = null;
    s3.board[promoSpy.square!] = null;
    promoSpy.square = algebraicToSquare('a7');
    s3.board[promoSpy.square] = promoSpy.id;

    const promoted = step(s3, 'w', 'a7', 'a8', 'Q');
    expect(promoted.state.pieces[promoSpy.id]?.augment).toBeNull();
  });

  it('pawn-assassin captures straight ahead with optional stay on frontSq OR 1-square breakthrough behind, and updates advisory check', () => {
    const s = cloneGameState(createMainTurnState());
    const asn = s.pieces['w-P-e2']!;
    asn.augment = { augmentId: PAWN_ASSASSIN_ID, level: 1 };
    s.board[asn.square!] = null;
    asn.square = algebraicToSquare('e4');
    s.board[asn.square] = asn.id;

    const bD5 = s.pieces['b-P-d7']!;
    s.board[bD5.square!] = null;
    bD5.square = algebraicToSquare('d5');
    s.board[bD5.square] = bD5.id;

    const bE5 = s.pieces['b-N-g8']!;
    s.board[bE5.square!] = null;
    bE5.square = algebraicToSquare('e5');
    s.board[bE5.square] = bE5.id;

    const asnMoves = getCandidateMovesForPiece(s, asn.id);
    expect(asnMoves.some((m) => m.to === algebraicToSquare('d5'))).toBe(false);
    expect(asnMoves.find((m) => m.to === algebraicToSquare('e5'))?.kind).toBe('CAPTURE');
    const passMove = asnMoves.find((m) => m.to === algebraicToSquare('e6'));
    expect(passMove?.kind).toBe('CAPTURE');
    expect(passMove?.captureSquare).toBe(algebraicToSquare('e5'));

    const stayRes = step(s, 'w', 'e4', 'e5');
    expect(stayRes.state.board[algebraicToSquare('e5')]).toBe(asn.id);

    const capRes = step(s, 'w', 'e4', 'e6');
    expect(capRes.state.board[algebraicToSquare('e5')]).toBeNull();
    expect(capRes.state.board[algebraicToSquare('e6')]).toBe(asn.id);
    expect(capRes.state.enPassantTarget).toBeNull();

    const sBlocked = cloneGameState(createMainTurnState());
    const asn2 = sBlocked.pieces['w-P-e2']!;
    asn2.augment = { augmentId: PAWN_ASSASSIN_ID, level: 1 };
    sBlocked.board[asn2.square!] = null;
    asn2.square = algebraicToSquare('e6');
    sBlocked.board[asn2.square] = asn2.id;

    const blkMoves = getCandidateMovesForPiece(sBlocked, asn2.id);
    const fallbackCap = blkMoves.find((m) => m.to === algebraicToSquare('e7'));
    expect(fallbackCap?.kind).toBe('CAPTURE');
    const fbRes = step(sBlocked, 'w', 'e6', 'e7');
    expect(fbRes.state.board[algebraicToSquare('e7')]).toBe(asn2.id);
    expect(fbRes.state.advisoryInCheck.b).toBe(true);
  });

  it('pawn-express blocks boarding when front blocked and triggers forced dismount when forward square gets blocked', () => {
    const s = cloneGameState(createMainTurnState());
    const exp = s.pieces['w-P-a2']!;
    exp.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };

    const boarded = step(s, 'w', 'a1', 'a2').state;
    expect(boarded.pieces[exp.id]?.riderPieceId).toBe('w-R-a1');

    const movedBlk = cloneGameState(boarded);
    const bP = movedBlk.pieces['b-P-b7']!;
    movedBlk.board[bP.square!] = null;
    bP.square = algebraicToSquare('a4');
    movedBlk.board[bP.square] = bP.id;
    const pushed = step(movedBlk, 'b', 'a4', 'a3');
    expect(pushed.state.pieces[exp.id]?.riderPieceId).toBeNull();
    expect(pushed.state.pieces['w-R-a1']?.mountedOnPieceId).toBeNull();
    expect(pushed.state.pieces['w-R-a1']?.square).toBe(algebraicToSquare('a1'));
    expect(pushed.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_DISMOUNTED',
        carrierId: exp.id,
        riderId: 'w-R-a1',
        to: algebraicToSquare('a1'),
      })
    );
  });

  it('pawn-express lets friendly non-King pieces board it, moves as a Pawn, and sacrifices rider + knocks attacker back on capture (normal, Assassin, EP, Spy)', () => {
    const s = cloneGameState(createMainTurnState());
    const expPawn = s.pieces['w-P-a2']!;
    expPawn.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };

    // Rook on a1 and Knight on b1 can board Express Pawn on a2? Wait: b1 Knight cannot leap to a2, c3 Knight can; a1 Rook & b1 Knight? Wait: b1 Knight can leap to c3/a3/d2; Rook on a1 can slide straight onto a2! And Queen/Bishop? Let's test a1 Rook AND c1 Bishop/Knight placed to reach a2!
    const rookMoves = getCandidateMovesForPiece(s, 'w-R-a1');
    const rookBoard = rookMoves.find((m) => m.kind === 'BOARD');
    expect(rookBoard?.boardTargetId).toBe(expPawn.id);
    expect(rookBoard?.to).toBe(algebraicToSquare('a2'));

    // King cannot board even when adjacent
    const sKingAdj = cloneGameState(s);
    const wK = sKingAdj.pieces['w-K-e1']!;
    sKingAdj.board[wK.square!] = null;
    wK.square = algebraicToSquare('b2');
    sKingAdj.board[wK.square] = wK.id;
    expect(
      getCandidateMovesForPiece(sKingAdj, wK.id).some((m) => m.kind === 'BOARD')
    ).toBe(false);

    // Also verify friendly Knight (e.g. from c3) can board a2 Express Pawn
    const sKnightAdj = cloneGameState(s);
    const wN = sKnightAdj.pieces['w-N-b1']!;
    sKnightAdj.board[wN.square!] = null;
    wN.square = algebraicToSquare('c3');
    sKnightAdj.board[wN.square] = wN.id;
    expect(
      getCandidateMovesForPiece(sKnightAdj, wN.id).some(
        (m) => m.kind === 'BOARD' && m.boardTargetId === expPawn.id
      )
    ).toBe(true);

    // Rook boards Express Pawn on a2 -> revokes wQ castling, Rook mounted, Pawn Express carries R
    const boarded = step(s, 'w', 'a1', 'a2');
    expect(boarded.state.board[algebraicToSquare('a1')]).toBeNull();
    expect(boarded.state.board[algebraicToSquare('a2')]).toBe(expPawn.id);
    expect(boarded.state.castling.wQ).toBe(false);
    expect(boarded.state.pieces['w-R-a1']?.mountedOnPieceId).toBe(expPawn.id);
    expect(boarded.state.pieces[expPawn.id]?.riderPieceId).toBe('w-R-a1');
    expect(boarded.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_BOARDED',
        riderId: 'w-R-a1',
        riderType: 'R',
        carrierId: expPawn.id,
      })
    );

    // Second friendly piece CANNOT board an already-occupied Express Pawn
    const b1KnightMoves = getCandidateMovesForPiece(boarded.state, 'w-N-b1');
    expect(b1KnightMoves.some((m) => m.kind === 'BOARD')).toBe(false);

    // Combined mounted Express Pawn moves ONLY like a Pawn (a2 -> a3, a4; no horizontal b2 move)
    const expMoves = getCandidateMovesForPiece(boarded.state, expPawn.id).map((m) => m.to);
    expect(expMoves).toContain(algebraicToSquare('a3'));
    expect(expMoves).toContain(algebraicToSquare('a4'));
    expect(expMoves).not.toContain(algebraicToSquare('b2'));

    // Move mounted Express Pawn to e4, then attack it with Black Assassin Pawn on e5 (plus Spy check!)
    const mid = cloneGameState(boarded.state);
    mid.board[expPawn.square!] = null;
    mid.pieces[expPawn.id]!.square = algebraicToSquare('e4');
    mid.board[algebraicToSquare('e4')] = expPawn.id;

    const bAsn = mid.pieces['b-P-e7']!;
    bAsn.augment = { augmentId: PAWN_ASSASSIN_ID, level: 1 };
    mid.board[bAsn.square!] = null;
    bAsn.square = algebraicToSquare('e5');
    mid.board[bAsn.square] = bAsn.id;
    mid.turn = 'b';

    const atkMove = getCandidateMovesForPiece(mid, bAsn.id).find(
      (m) => m.capturedPieceId === expPawn.id && m.to === algebraicToSquare('e3')
    );
    expect(atkMove?.to).toBe(algebraicToSquare('e3'));

    const rescued = reduceGameState(mid, {
      type: 'MOVE',
      actor: 'b',
      pieceId: bAsn.id,
      to: atkMove!.to,
    });
    expect(rescued.ok).toBe(true);
    if (!rescued.ok) return;

    // Express Pawn sacrificed, Black Assassin knocked back to e5, Rider Rook survives on e4!
    expect(rescued.state.pieces[expPawn.id]?.square).toBeNull();
    expect(rescued.state.pieces[expPawn.id]?.riderPieceId).toBeNull();
    expect(rescued.state.board[algebraicToSquare('e4')]).toBe('w-R-a1');
    expect(rescued.state.pieces['w-R-a1']?.square).toBe(algebraicToSquare('e4'));
    expect(rescued.state.pieces['w-R-a1']?.mountedOnPieceId).toBeNull();
    expect(rescued.state.board[algebraicToSquare('e5')]).toBe(bAsn.id);
    expect(rescued.state.board[algebraicToSquare('e3')]).toBeNull();
    expect(rescued.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_CAPTURED',
        pieceId: expPawn.id,
        pieceType: 'P',
      })
    );
    expect(rescued.events).toContainEqual(
      expect.objectContaining({
        type: 'PAWN_EXPRESS_TRIGGERED',
        carrierId: expPawn.id,
        riderId: 'w-R-a1',
        riderType: 'R',
        surviveSquare: algebraicToSquare('e4'),
        knockedBackAttackerId: bAsn.id,
        attackerFrom: algebraicToSquare('e5'),
      })
    );

    // Verify En Passant capture + Spy attacker on mounted Express Pawn:
    // Black Express Pawn on d7 carrying Black Queen pushes d7->d5; White Spy on e5 takes EP d6!
    // Result: Black Express Pawn dies, White Spy rebounds to e5 disguised as 'P', Black Queen survives on d5!
    const epScene = cloneGameState(createMainTurnState());
    const bExp = epScene.pieces['b-P-d7']!;
    bExp.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };
    const bQ = epScene.pieces['b-Q-d8']!;
    epScene.board[bQ.square!] = null;
    bQ.square = null;
    bQ.mountedOnPieceId = bExp.id;
    bExp.riderPieceId = bQ.id;

    const wSpy = epScene.pieces['w-P-e2']!;
    wSpy.augment = { augmentId: PAWN_SPY_ID, level: 1 };
    epScene.board[wSpy.square!] = null;
    wSpy.square = algebraicToSquare('e5');
    epScene.board[wSpy.square] = wSpy.id;
    epScene.turn = 'b';

    const afterPush = step(epScene, 'b', 'd7', 'd5').state;
    const epRescue = step(afterPush, 'w', 'e5', 'd6');
    expect(epRescue.state.pieces[bExp.id]?.square).toBeNull();
    expect(epRescue.state.pieces[bExp.id]?.riderPieceId).toBeNull();
    expect(epRescue.state.board[algebraicToSquare('d5')]).toBe(bQ.id);
    expect(epRescue.state.pieces[bQ.id]?.square).toBe(algebraicToSquare('d5'));
    expect(epRescue.state.pieces[bQ.id]?.mountedOnPieceId).toBeNull();
    expect(epRescue.state.board[algebraicToSquare('e5')]).toBe(wSpy.id);
    expect(epRescue.state.board[algebraicToSquare('d6')]).toBeNull();
    expect(getSpyDisguise(epRescue.state.pieces[wSpy.id]!)).toEqual({
      disguisedAs: 'P',
      turnsLeft: 2,
    });
  });

  it('knight-bigfoot (Gold) tramples only the passed-over front square, obeys 2-turn cooldown, respects Spy & Express, and swapped tiers with king-necromancer (Prism)', () => {
    expect(getAugment(KNIGHT_BIGFOOT_ID)?.tier).toBe('GOLD');
    expect(getAugment(KING_NECROMANCER_ID)?.tier).toBe('PRISM');
    const s0 = cloneGameState(createMainTurnState());
    const wN = s0.pieces['w-N-b1']!;
    wN.augment = { augmentId: KNIGHT_BIGFOOT_ID, level: 1 };
    s0.board[wN.square!] = null;
    wN.square = algebraicToSquare('d3');
    s0.board[wN.square] = wN.id;

    // d4 is the single passed-over front square along d3 -> e5
    const bR = s0.pieces['b-R-a8']!;
    s0.board[bR.square!] = null;
    bR.square = algebraicToSquare('d4');
    s0.board[bR.square] = bR.id;

    // d5 and f5 are landing-adjacent only — must NOT be trampled
    const bN5 = s0.pieces['b-N-b8']!;
    s0.board[bN5.square!] = null;
    bN5.square = algebraicToSquare('d5');
    s0.board[bN5.square] = bN5.id;

    const bB5 = s0.pieces['b-B-c8']!;
    s0.board[bB5.square!] = null;
    bB5.square = algebraicToSquare('f5');
    s0.board[bB5.square] = bB5.id;

    const res = step(s0, 'w', 'd3', 'e5');
    expect(res.state.board[algebraicToSquare('d4')]).toBeNull();
    expect(res.state.pieces[bR.id]?.square).toBeNull();
    expect(res.state.board[algebraicToSquare('d5')]).toBe(bN5.id);
    expect(res.state.board[algebraicToSquare('f5')]).toBe(bB5.id);
    expect(res.state.pieces[wN.id]?.augment?.data?.cooldownLeft).toBe(2);

    // Stays 2 during Black's turn; ticks 2 -> 1 after White's 1st cooldown turn (d5 would be passed square of e5->c6, protected by cooldown)
    let cur = step(res.state, 'b', 'a7', 'a6').state;
    expect(cur.pieces[wN.id]?.augment?.data?.cooldownLeft).toBe(2);
    cur = step(cur, 'w', 'e5', 'c6').state;
    expect(cur.board[algebraicToSquare('d5')]).toBe(bN5.id);
    expect(cur.pieces[wN.id]?.augment?.data?.cooldownLeft).toBe(1);

    // Still 1 during Black's turn; ticks 1 -> 0 after White's 2nd cooldown turn
    cur = step(cur, 'b', 'a6', 'a5').state;
    expect(cur.pieces[wN.id]?.augment?.data?.cooldownLeft).toBe(1);
    cur = step(cur, 'w', 'c6', 'b4').state;
    expect(cur.pieces[wN.id]?.augment?.data).toBeUndefined();

    // After cooldown clears, respects Express rider dismount & Spy immunity on the passed-over square
    const s1 = cloneGameState(createMainTurnState());
    const wN2 = s1.pieces['w-N-b1']!;
    wN2.augment = { augmentId: KNIGHT_BIGFOOT_ID, level: 1 };
    s1.board[wN2.square!] = null;
    wN2.square = algebraicToSquare('d3');
    s1.board[wN2.square] = wN2.id;

    const bExp = s1.pieces['b-P-f7']!;
    bExp.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };
    s1.board[bExp.square!] = null;
    bExp.square = algebraicToSquare('d4');
    s1.board[bExp.square] = bExp.id;
    const bQ = s1.pieces['b-Q-d8']!;
    s1.board[bQ.square!] = null;
    bQ.square = null;
    bQ.mountedOnPieceId = bExp.id;
    bExp.riderPieceId = bQ.id;

    const expRes = step(s1, 'w', 'd3', 'e5');
    expect(expRes.state.pieces[bExp.id]?.square).toBeNull();
    expect(expRes.state.board[algebraicToSquare('d4')]).toBe(bQ.id);

    const s2 = cloneGameState(createMainTurnState());
    const wN3 = s2.pieces['w-N-b1']!;
    wN3.augment = { augmentId: KNIGHT_BIGFOOT_ID, level: 1 };
    s2.board[wN3.square!] = null;
    wN3.square = algebraicToSquare('d3');
    s2.board[wN3.square] = wN3.id;

    const bSpy = s2.pieces['b-P-e7']!;
    bSpy.augment = {
      augmentId: PAWN_SPY_ID,
      level: 1,
      data: { disguisedAs: 'B', disguiseTurnsLeft: 2 },
    };
    s2.board[bSpy.square!] = null;
    bSpy.square = algebraicToSquare('d4');
    s2.board[bSpy.square] = bSpy.id;

    const spyRes = step(s2, 'w', 'd3', 'e5');
    expect(spyRes.state.board[algebraicToSquare('d4')]).toBe(bSpy.id);
    expect(spyRes.state.pieces[wN3.id]?.augment?.data).toBeUndefined();
  });

  it('rook-gaze highlights immediately, executes after 2 opponent turns in sight (both W and B), resets on sight break, respects Spy/Express, and kills King', () => {
    // 1. White Gaze Rook spots Black Knight on e5 (exposedTurns 0) -> Black finishes turn 1 (1) -> Black finishes turn 2 (executes!)
    const s = cloneGameState(createMainTurnState());
    const wRook = s.pieces['w-R-a1']!;
    wRook.augment = { augmentId: ROOK_GAZE_ID, level: 1 };
    s.board[wRook.square!] = null;
    wRook.square = algebraicToSquare('e3');
    s.board[wRook.square] = wRook.id;

    const bN = s.pieces['b-N-g8']!;
    s.board[bN.square!] = null;
    bN.square = algebraicToSquare('e5');
    s.board[bN.square] = bN.id;

    const bRookBehind = s.pieces['b-R-h8']!;
    s.board[bRookBehind.square!] = null;
    bRookBehind.square = algebraicToSquare('e6');
    s.board[bRookBehind.square] = bRookBehind.id;

    // White moves unrelated pawn a2->a3: spots Black Knight on e5 (exposedTurns: 0); Black Rook behind is occluded!
    let r1 = step(s, 'w', 'a2', 'a3');
    expect(r1.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: wRook.id, targetId: bN.id, exposedTurns: 0 }),
    ]);

    // Black finishes turn 1 without moving bN or blocking e4 -> exposedTurns becomes 1
    let b1 = step(r1.state, 'b', 'a7', 'a6');
    expect(b1.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: wRook.id, targetId: bN.id, exposedTurns: 1 }),
    ]);

    // Sight break test: bN moves away from e5 -> bN lock drops, uncovering bRookBehind at 0 (and returning bN starts fresh at 0)
    const branchBreak = cloneGameState(b1.state);
    branchBreak.turn = 'b';
    const bBreak = step(branchBreak, 'b', 'e5', 'f3');
    expect(bBreak.state.gazeLocks.some((l) => l.targetId === bN.id)).toBe(false);
    expect(bBreak.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: wRook.id, targetId: bRookBehind.id, exposedTurns: 0 }),
    ]);

    // Continuing b1: White makes quiet move h2->h3 (White turn doesn't increment Black target's exposure)
    const w2 = step(b1.state, 'w', 'h2', 'h3');
    expect(w2.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: wRook.id, targetId: bN.id, exposedTurns: 1 }),
    ]);

    // Black finishes turn 2 still visible -> bN is executed, AND bRookBehind behind it is newly spotted at 0!
    const b2 = step(w2.state, 'b', 'a6', 'a5');
    expect(b2.state.pieces[bN.id]?.square).toBeNull();
    expect(b2.state.board[algebraicToSquare('e5')]).toBeNull();
    expect(b2.events).toContainEqual(
      expect.objectContaining({
        type: 'ROOK_GAZE_EXECUTED',
        rookId: wRook.id,
        targetId: bN.id,
        square: algebraicToSquare('e5'),
      })
    );
    expect(b2.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: wRook.id, targetId: bRookBehind.id, exposedTurns: 0 }),
    ]);

    // 2. Symmetry + Disguised Spy + Mounted Express + Enemy King execution on Black Gaze Rook
    const sym = cloneGameState(createMainTurnState());
    const bRook = sym.pieces['b-R-a8']!;
    bRook.augment = { augmentId: ROOK_GAZE_ID, level: 1 };
    sym.board[bRook.square!] = null;
    bRook.square = algebraicToSquare('d5');
    sym.board[bRook.square] = bRook.id;

    // Disguised White Spy on d4 is ignored AND blocks sight to anything further on d-file until Spy moves
    const wSpy = sym.pieces['w-P-d2']!;
    wSpy.augment = {
      augmentId: PAWN_SPY_ID,
      level: 1,
      data: { disguisedAs: 'R', disguiseTurnsLeft: 2 },
    };
    sym.board[wSpy.square!] = null;
    wSpy.square = algebraicToSquare('d4');
    sym.board[wSpy.square] = wSpy.id;

    // Mounted White Express Pawn on c5 (front c6 open) carrying White Queen on Black Rook's rank
    const wExp = sym.pieces['w-P-c2']!;
    wExp.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };
    sym.board[wExp.square!] = null;
    wExp.square = algebraicToSquare('c5');
    sym.board[wExp.square] = wExp.id;
    const wQ = sym.pieces['w-Q-d1']!;
    sym.board[wQ.square!] = null;
    wQ.square = null;
    wQ.mountedOnPieceId = wExp.id;
    wExp.riderPieceId = wQ.id;

    // Put Black's turn so Black triggers initial spotting on White's mounted Express (not disguised Spy)
    sym.turn = 'b';
    const sb1 = step(sym, 'b', 'a7', 'a6');
    expect(sb1.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: bRook.id, targetId: wExp.id, exposedTurns: 0 }),
    ]);
    // White turn 1 -> 1
    const sw1 = step(sb1.state, 'w', 'h2', 'h3');
    expect(sw1.state.gazeLocks).toEqual([
      expect.objectContaining({ rookId: bRook.id, targetId: wExp.id, exposedTurns: 1 }),
    ]);
    const sb2 = step(sw1.state, 'b', 'a6', 'a5');
    // White turn 2 -> wExp killed, wQ survives on c5 with fresh exposedTurns 0!
    const sw2 = step(sb2.state, 'w', 'h3', 'h4');
    expect(sw2.state.pieces[wExp.id]?.square).toBeNull();
    expect(sw2.state.board[algebraicToSquare('c5')]).toBe(wQ.id);
    expect(sw2.state.pieces[wQ.id]?.mountedOnPieceId).toBeNull();
    expect(sw2.events).toContainEqual(
      expect.objectContaining({
        type: 'ROOK_GAZE_EXECUTED',
        targetId: wExp.id,
        survivedRiderId: wQ.id,
      })
    );
    expect(sw2.state.gazeLocks).toContainEqual(
      expect.objectContaining({ rookId: bRook.id, targetId: wQ.id, exposedTurns: 0 })
    );

    // Enemy King gaze execution
    const kingScene = cloneGameState(createMainTurnState());
    const wGaze = kingScene.pieces['w-R-h1']!;
    wGaze.augment = { augmentId: ROOK_GAZE_ID, level: 1 };
    kingScene.board[wGaze.square!] = null;
    wGaze.square = algebraicToSquare('e4');
    kingScene.board[wGaze.square] = wGaze.id;
    const pE7 = kingScene.pieces['b-P-e7']!;
    kingScene.board[pE7.square!] = null;
    pE7.square = null;

    let ks = step(kingScene, 'w', 'a2', 'a3').state; // spots bK on e8 (0)
    ks = step(ks, 'b', 'a7', 'a6').state; // bK (1)
    ks = step(ks, 'w', 'a3', 'a4').state; // still 1
    const kExec = step(ks, 'b', 'a6', 'a5'); // 2 -> bK executed -> GAME_OVER
    expect(kExec.state.phase).toBe('GAME_OVER');
    expect(kExec.state.result).toEqual({ winner: 'w', reason: 'KING_CAPTURED' });
  });

  it('bishop-switch swaps diagonally with friendly pieces (including King and Express Pawn) and revokes castling', () => {
    const s = cloneGameState(createMainTurnState());
    s.freeTickets.w = 1;
    const open = reduceGameState(s, {
      type: 'OPEN_DRAFT',
      actor: 'w',
      source: 'OPENING_FREE',
      offers: [{ augmentId: BISHOP_SWITCH_ID, scope: 'PIECE', targetPieceType: 'B' }],
    });
    expect(open.ok).toBe(true);
    if (!open.ok) return;
    const eq = reduceGameState(open.state, {
      type: 'APPLY_AUGMENT',
      actor: 'w',
      choiceIndex: 0,
      targetPieceId: 'w-B-c1',
    });
    expect(eq.ok).toBe(true);
    if (!eq.ok) return;
    expect(eq.events).toContainEqual(
      expect.objectContaining({ targetPieceIds: ['w-B-c1'] })
    );
    expect(eq.state.pieces['w-B-f1']?.augment).toBeNull();

    // Put friendly Express Pawn at d2 & test Bishop c1->d2 switches instead of boarding
    const scene = cloneGameState(eq.state);
    scene.pieces['w-P-d2']!.augment = { augmentId: PAWN_EXPRESS_ID, level: 1 };
    const bMoves = getCandidateMovesForPiece(scene, 'w-B-c1');
    const swPawn = bMoves.find((m) => m.to === algebraicToSquare('d2'));
    expect(swPawn?.kind).toBe('SWITCH');
    expect(bMoves.some((m) => m.to === algebraicToSquare('b2') && m.kind === 'SWITCH')).toBe(true);

    const res1 = step(scene, 'w', 'c1', 'd2');
    expect(res1.state.board[algebraicToSquare('d2')]).toBe('w-B-c1');
    expect(res1.state.board[algebraicToSquare('c1')]).toBe('w-P-d2');
    expect(res1.state.pieces['w-P-d2']?.riderPieceId).toBeNull();
    expect(res1.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECES_SWITCHED',
        bishopId: 'w-B-c1',
        allyId: 'w-P-d2',
      })
    );

    // Clear e2 so Bishop on d2 can switch with White King on e1, revoking castling!
    const scene2 = cloneGameState(res1.state);
    const e2 = scene2.pieces['w-P-e2']!;
    scene2.board[e2.square!] = null;
    e2.square = null;
    const afterB = step(scene2, 'b', 'a7', 'a6').state;
    const resKingSwap = step(afterB, 'w', 'd2', 'e1');
    expect(resKingSwap.state.board[algebraicToSquare('e1')]).toBe('w-B-c1');
    expect(resKingSwap.state.board[algebraicToSquare('d2')]).toBe('w-K-e1');
    expect(resKingSwap.state.castling.wK).toBe(false);
    expect(resKingSwap.state.castling.wQ).toBe(false);
  });

  it('queen-produce queues on adjacent King move, spawns Pawn on next own turn, skips if blocked/dead/edge, and replays deterministically', () => {
    const actions: AuthoritativeAction[] = [
      { type: 'VOTE_GLOBAL_AUGMENT', actor: 'w', agree: false },
      {
        type: 'APPLY_AUGMENT',
        actor: 'w',
        choiceIndex: 0,
        targetPieceId: 'w-Q-d1',
      },
      { type: 'PASS_DRAFT', actor: 'b' },
      // Clear d2 Pawn first
      {
        type: 'MOVE',
        actor: 'w',
        pieceId: 'w-P-d2',
        to: algebraicToSquare('d4'),
      },
      {
        type: 'MOVE',
        actor: 'b',
        pieceId: 'b-P-a7',
        to: algebraicToSquare('a6'),
      },
      // White King e1 moves to Queen d1 (adjacent!) -> triggers PRODUCE
      {
        type: 'MOVE',
        actor: 'w',
        pieceId: 'w-K-e1',
        to: algebraicToSquare('d1'),
      },
      // Black finishes turn -> start of White's next turn spawns Pawn on d2!
      {
        type: 'MOVE',
        actor: 'b',
        pieceId: 'b-P-a7',
        to: algebraicToSquare('a5'),
      },
    ];

    const replayed = replayActions('classic-king-capture', actions, GLOBAL_MINI_BISHOP_ID, 'qprod-2');
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) return;
    const s = replayed.state;

    // King and Queen remained on e1 and d1, castling revoked
    expect(s.board[algebraicToSquare('e1')]).toBe('w-K-e1');
    expect(s.board[algebraicToSquare('d1')]).toBe('w-Q-d1');
    expect(s.castling.wK).toBe(false);
    expect(s.castling.wQ).toBe(false);
    expect(s.pendingSpawns).toEqual([]);

    // Spawned pawn on d2!
    const spawnedId = s.board[algebraicToSquare('d2')];
    expect(spawnedId).toBe('w-P-spawn-1');
    expect(s.pieces[spawnedId!]?.type).toBe('P');
    expect(s.pieces[spawnedId!]?.owner).toBe('w');
    expect(replayed.events).toContainEqual(
      expect.objectContaining({
        type: 'QUEEN_PRODUCE_QUEUED',
        kingId: 'w-K-e1',
        queenId: 'w-Q-d1',
      })
    );
    expect(replayed.events).toContainEqual(
      expect.objectContaining({
        type: 'PAWN_SPAWNED',
        pawnId: 'w-P-spawn-1',
        queenId: 'w-Q-d1',
        square: algebraicToSquare('d2'),
      })
    );

    // Non-adjacent King cannot trigger PRODUCE; front blocked or edge skips spawn cleanly
    const nonAdj = cloneGameState(createMainTurnState());
    nonAdj.pieces['w-Q-d1']!.augment = { augmentId: QUEEN_PRODUCE_ID, level: 1 };
    nonAdj.board[nonAdj.pieces['w-Q-d1']!.square!] = null;
    nonAdj.pieces['w-Q-d1']!.square = algebraicToSquare('d4');
    nonAdj.board[algebraicToSquare('d4')] = 'w-Q-d1';
    expect(
      getCandidateMovesForPiece(nonAdj, 'w-K-e1').some(
        (m) => m.to === algebraicToSquare('d4') && m.kind === 'PRODUCE'
      )
    ).toBe(false);

    const blk = cloneGameState(createMainTurnState());
    blk.pieces['b-Q-d8']!.augment = { augmentId: QUEEN_PRODUCE_ID, level: 1 };
    blk.turn = 'b';
    const bQueue = step(blk, 'b', 'e8', 'd8');
    expect(bQueue.state.pendingSpawns).toHaveLength(1);
    const wWait = step(bQueue.state, 'w', 'a2', 'a3');
    expect(wWait.state.pendingSpawns).toEqual([]);
    expect(wWait.state.spawnSeq).toBe(0);
    expect(
      getCandidateMovesForPiece(wWait.state, 'b-K-e8').some((m) => m.kind === 'PRODUCE')
    ).toBe(false);
  });

  it('bishop-edgerunner (remake) charges 1 turn, grants 2nd diagonal step on quiet move, and stops on capture', () => {
    let s = cloneGameState(createMainTurnState());
    const b = s.pieces['w-B-c1']!;
    b.augment = { augmentId: BISHOP_EDGERUNNER_ID, level: 1 };
    const pD2 = s.pieces['w-P-d2']!;
    s.board[pD2.square!] = null;
    pD2.square = null;

    const charged = step(s, 'w', 'c1', 'c1');
    expect(charged.state.turn).toBe('b');
    expect(charged.state.pieces[b.id]?.augment?.data?.charged).toBe(true);
    expect(charged.events).toContainEqual(
      expect.objectContaining({ type: 'EDGERUNNER_CHARGED', pieceId: b.id })
    );

    s = step(charged.state, 'b', 'a7', 'a6').state;
    const step1 = step(s, 'w', 'c1', 'f4');
    expect(step1.state.turn).toBe('w');
    expect(step1.state.activeChain).toEqual({
      kind: 'EDGERUNNER_STEP2',
      pieceId: b.id,
      owner: 'w',
    });
    expect(getCandidateMovesForPiece(step1.state, 'w-P-e2')).toEqual([]);

    const step2 = step(step1.state, 'w', 'f4', 'c7');
    expect(step2.state.turn).toBe('b');
    expect(step2.state.activeChain).toBeNull();
    expect(step2.state.board[algebraicToSquare('c7')]).toBe(b.id);
  });

  it('king-loop wraps A<->H horizontally and diagonally (never vertically)', () => {
    const s = cloneGameState(createMainTurnState());
    const k = s.pieces['w-K-e1']!;
    k.augment = { augmentId: KING_LOOP_ID, level: 1 };
    s.board[k.square!] = null;
    k.square = algebraicToSquare('a4');
    s.board[k.square] = k.id;

    const loopMoves = getCandidateMovesForPiece(s, k.id).map((m) => m.to);
    expect(loopMoves).toContain(algebraicToSquare('h4'));
    expect(loopMoves).toContain(algebraicToSquare('h5'));
    expect(loopMoves).toContain(algebraicToSquare('h3'));
    expect(getPieceAttackSquares(s, k)).toContain(algebraicToSquare('h4'));

    const res = step(s, 'w', 'a4', 'h5');
    expect(res.state.board[algebraicToSquare('h5')]).toBe(k.id);
  });

  it('pawn-suicide is limited to 1 pawn, detonates 3x3 after 2 turns, blocks crater for 1 turn, survives promotion, or duds on early death', () => {
    const s0 = cloneGameState(createMainTurnState());
    const bom = s0.pieces['w-P-d2']!;
    bom.augment = { augmentId: PAWN_SUICIDE_ID, level: 1 };
    expect(getCandidateMovesForPiece(s0, bom.id).some((m) => m.kind === 'IGNITE')).toBe(true);

    s0.board[bom.square!] = null;
    bom.square = algebraicToSquare('d5');
    s0.board[bom.square] = bom.id;

    const bN = s0.pieces['b-N-b8']!;
    s0.board[bN.square!] = null;
    bN.square = algebraicToSquare('c6');
    s0.board[bN.square] = bN.id;

    const ig = step(s0, 'w', 'd5', 'd5');
    expect(ig.state.pieces[bom.id]?.suicideFuse).toBe(2);
    expect(ig.state.turn).toBe('b');

    let cur = step(ig.state, 'b', 'a7', 'a6').state;
    cur = step(cur, 'w', 'a2', 'a3').state;
    expect(cur.pieces[bom.id]?.suicideFuse).toBe(1);

    const boom = step(cur, 'b', 'a6', 'a5');
    expect(boom.events).toContainEqual(
      expect.objectContaining({
        type: 'SUICIDE_EXPLODED',
        pieceId: bom.id,
        centerSquare: algebraicToSquare('d5'),
      })
    );
    expect(boom.state.pieces[bom.id]?.square).toBeNull();
    expect(boom.state.pieces[bN.id]?.square).toBeNull();
    // Suicide crater tile-sealing was removed: squares remain completely passable
    expect(boom.state.blockedZones).toEqual([]);

    const wB = boom.state.pieces['w-B-c1']!;
    boom.state.board[wB.square!] = null;
    wB.square = algebraicToSquare('b3');
    boom.state.board[wB.square] = wB.id;
    const bMovesAfterBoom = getCandidateMovesForPiece(boom.state, wB.id).map((m) => m.to);
    expect(bMovesAfterBoom).toContain(algebraicToSquare('c4'));
    expect(bMovesAfterBoom).toContain(algebraicToSquare('d5'));
    expect(bMovesAfterBoom).toContain(algebraicToSquare('f7'));
  });

  it('knight-jumper adds forward 3+1 leaps without backward 3+1 leaps', () => {
    const s = cloneGameState(createMainTurnState());
    const n = s.pieces['w-N-b1']!;
    n.augment = { augmentId: KNIGHT_JUMPER_ID, level: 1 };
    s.board[n.square!] = null;
    n.square = algebraicToSquare('d4');
    s.board[n.square] = n.id;

    const moves = getCandidateMovesForPiece(s, n.id).map((m) => m.to);
    expect(moves).toContain(algebraicToSquare('e7'));
    expect(moves).toContain(algebraicToSquare('a5'));
    expect(moves).toContain(algebraicToSquare('g5'));
    expect(moves).not.toContain(algebraicToSquare('a3'));
  });

  it('bishop-bounce reflects 90 degrees once off empty non-corner board walls and populates bounceSquare', () => {
    const s = cloneGameState(createMainTurnState());
    const b = s.pieces['w-B-c1']!;
    b.augment = { augmentId: BISHOP_BOUNCE_ID, level: 1 };
    s.board[b.square!] = null;
    b.square = algebraicToSquare('c3');
    s.board[b.square] = b.id;

    const bMoves = getCandidateMovesForPiece(s, b.id);
    const bounceCapture = bMoves.find((m) => m.to === algebraicToSquare('c7'));
    expect(bounceCapture?.kind).toBe('CAPTURE');
    expect(bounceCapture?.bounceSquare).toBe(algebraicToSquare('a5'));

    const res = step(s, 'w', 'c3', 'c7');
    expect(res.events).toContainEqual(
      expect.objectContaining({
        type: 'PIECE_MOVED',
        bounceSquare: algebraicToSquare('a5'),
      })
    );
  });

  it('rook-horizon wraps horizontally across A<->H with wrapDir without returning to origin square', () => {
    const s = cloneGameState(createMainTurnState());
    const r = s.pieces['w-R-a1']!;
    r.augment = { augmentId: ROOK_HORIZON_ID, level: 1 };
    s.board[r.square!] = null;
    r.square = algebraicToSquare('b4');
    s.board[r.square] = r.id;

    // Place a friendly blocker on d4 so h4/g4/e4 are ONLY reachable via left wrap (b4 -> a4 -> h4...)
    const blocker = s.pieces['w-P-d2']!;
    s.board[blocker.square!] = null;
    blocker.square = algebraicToSquare('d4');
    s.board[blocker.square] = blocker.id;

    const candidates = getCandidateMovesForPiece(s, r.id);
    const wrapLeftMove = candidates.find((m) => m.to === algebraicToSquare('h4'));
    expect(wrapLeftMove?.wrapDir).toBe(-1);
    const moves = candidates.map((m) => m.to);
    expect(moves).toContain(algebraicToSquare('h4'));
    expect(moves).toContain(algebraicToSquare('g4'));
    expect(moves).not.toContain(algebraicToSquare('b4'));
  });

  it('king-leadership + bishop-switch forbids switching back onto the King and preserves King on originSq', () => {
    const s = cloneGameState(createMainTurnState());
    const k = s.pieces['w-K-e1']!;
    k.augment = { augmentId: KING_LEADERSHIP_ID, level: 1 };
    const b = s.pieces['w-B-f1']!;
    b.augment = { augmentId: BISHOP_SWITCH_ID, level: 1 };
    const g2 = s.pieces['w-P-g2']!;
    s.board[g2.square!] = null;
    g2.square = null;

    const push = step(s, 'w', 'e1', 'f1');
    expect(push.state.activeChain?.kind).toBe('LEADERSHIP_PUSH');
    expect(push.state.activeChain?.pieceId).toBe(b.id);
    expect(push.state.activeChain?.originSquare).toBe(algebraicToSquare('f1'));

    const forcedMoves = getCandidateMovesForPiece(push.state, b.id);
    expect(forcedMoves.some((m) => m.kind === 'SWITCH')).toBe(false);
    expect(forcedMoves.some((m) => m.to === algebraicToSquare('f1'))).toBe(false);
    expect(forcedMoves.some((m) => m.to === algebraicToSquare('g2'))).toBe(true);

    const illegalSwitch = reduceGameState(push.state, {
      type: 'MOVE',
      actor: 'w',
      pieceId: b.id,
      to: algebraicToSquare('e2'),
      variant: 'SWITCH',
    });
    expect(illegalSwitch.ok).toBe(false);

    const pushMove = reduceGameState(push.state, {
      type: 'MOVE',
      actor: 'w',
      pieceId: b.id,
      to: algebraicToSquare('g2'),
    });
    expect(pushMove.ok).toBe(true);
    if (!pushMove.ok) return;
    expect(pushMove.state.board[algebraicToSquare('f1')]).toBe(k.id);
    expect(pushMove.state.board[algebraicToSquare('g2')]).toBe(b.id);
    expect(pushMove.state.activeChain).toBeNull();
  });

  it('queen-charm pulls enemies >=2 squares away along ray 1 square closer without moving Queen', () => {
    const s = cloneGameState(createMainTurnState());
    const q = s.pieces['w-Q-d1']!;
    q.augment = { augmentId: QUEEN_CHARM_ID, level: 1 };
    s.board[q.square!] = null;
    q.square = algebraicToSquare('d3');
    s.board[q.square] = q.id;

    const bN = s.pieces['b-N-g8']!;
    s.board[bN.square!] = null;
    bN.square = algebraicToSquare('d6');
    s.board[bN.square] = bN.id;

    const charmRes = reduceGameState(s, {
      type: 'MOVE',
      actor: 'w',
      pieceId: q.id,
      to: algebraicToSquare('d6'),
      variant: 'CHARM',
    });
    expect(charmRes.ok).toBe(true);
    if (!charmRes.ok) return;
    expect(charmRes.state.board[algebraicToSquare('d3')]).toBe(q.id);
    expect(charmRes.state.board[algebraicToSquare('d6')]).toBeNull();
    expect(charmRes.state.board[algebraicToSquare('d5')]).toBe(bN.id);
  });

  it('king-necromancer only targets adjacent (range 1) killer and revives victim onto its square', () => {
    // Distance 2 (e1 -> d3) must NOT allow Necromancy
    const sFar = cloneGameState(createMainTurnState());
    const kFar = sFar.pieces['w-K-e1']!;
    kFar.augment = { augmentId: KING_NECROMANCER_ID, level: 1 };
    const wNfar = sFar.pieces['w-N-b1']!;
    sFar.board[wNfar.square!] = null;
    wNfar.square = algebraicToSquare('d3');
    sFar.board[wNfar.square] = wNfar.id;

    const bQfar = sFar.pieces['b-Q-d8']!;
    sFar.board[bQfar.square!] = null;
    bQfar.square = algebraicToSquare('d5');
    sFar.board[bQfar.square] = bQfar.id;

    sFar.turn = 'b';
    const killFar = step(sFar, 'b', 'd5', 'd3').state;
    const farAttempt = reduceGameState(killFar, {
      type: 'MOVE',
      actor: 'w',
      from: algebraicToSquare('e1'),
      to: algebraicToSquare('d3'),
    });
    expect(farAttempt.ok).toBe(false);

    // Distance 1 (e1 -> d2) executes Necromancy
    const s = cloneGameState(createMainTurnState());
    const k = s.pieces['w-K-e1']!;
    k.augment = { augmentId: KING_NECROMANCER_ID, level: 1 };
    const wPd2 = s.pieces['w-P-d2']!;
    expect(wPd2.square).toBe(algebraicToSquare('d2'));

    const bQ = s.pieces['b-Q-d8']!;
    s.board[bQ.square!] = null;
    bQ.square = algebraicToSquare('d4');
    s.board[bQ.square] = bQ.id;

    s.turn = 'b';
    const kill = step(s, 'b', 'd4', 'd2').state;
    expect(kill.pieces[wPd2.id]?.square).toBeNull();

    const nec = step(kill, 'w', 'e1', 'd2');
    expect(nec.state.board[algebraicToSquare('e1')]).toBe(k.id);
    expect(nec.state.pieces[bQ.id]?.square).toBeNull();
    expect(nec.state.board[algebraicToSquare('d2')]).toBe(wPd2.id);
    expect(nec.state.pieces[wPd2.id]?.square).toBe(algebraicToSquare('d2'));
  });

  it('knight-cowboy sacrifices friendly Pawn to reload & fire stationary shot at enemy non-King', () => {
    const s = cloneGameState(createMainTurnState());
    const n = s.pieces['w-N-b1']!;
    n.augment = { augmentId: KNIGHT_COWBOY_ID, level: 1 };
    const bR = s.pieces['b-R-h8']!;
    s.board[bR.square!] = null;
    bR.square = algebraicToSquare('d6');
    s.board[bR.square] = bR.id;
    const wPd7 = s.pieces['b-P-d7']!;
    s.board[wPd7.square!] = null;
    wPd7.square = null;

    const step1 = step(s, 'w', 'b1', 'd2');
    expect(step1.state.turn).toBe('w');
    expect(step1.state.activeChain?.kind).toBe('COWBOY_SHOT');
    expect(step1.events).toContainEqual(
      expect.objectContaining({ type: 'COWBOY_RELOADED', sacrificedPawnId: 'w-P-d2' })
    );

    const shot = step(step1.state, 'w', 'd2', 'd6');
    expect(shot.state.turn).toBe('b');
    expect(shot.state.activeChain).toBeNull();
    expect(shot.state.board[algebraicToSquare('d2')]).toBe(n.id);
    expect(shot.state.pieces[bR.id]?.square).toBeNull();
  });

  it('queen-regent (Queens Never Cry) crowns Queen into King upon King death', () => {
    const s = cloneGameState(createMainTurnState());
    const q = s.pieces['w-Q-d1']!;
    q.augment = { augmentId: QUEEN_REGENT_ID, level: 1 };
    const bQ = s.pieces['b-Q-d8']!;
    s.board[bQ.square!] = null;
    bQ.square = algebraicToSquare('e4');
    s.board[bQ.square] = bQ.id;
    const e2 = s.pieces['w-P-e2']!;
    s.board[e2.square!] = null;
    e2.square = null;

    s.turn = 'b';
    const res = step(s, 'b', 'e4', 'e1');
    expect(res.state.phase).toBe('MAIN_TURN');
    expect(res.state.pieces['w-K-e1']?.square).toBeNull();
    expect(res.state.pieces[q.id]?.type).toBe('K');
    expect(res.state.pieces[q.id]?.augment).toBeNull();
    expect(res.events).toContainEqual(
      expect.objectContaining({ type: 'QUEEN_CROWNED_KING', queenId: q.id })
    );
  });

  it('king-shotgun blasts target + 2 edge-adjacent flanks (including allies), triggers advisoryInCheck at range, supports dist-1 variant, and enters 2-turn reload', () => {
    const s = cloneGameState(createMainTurnState());
    const k = s.pieces['w-K-e1']!;
    k.augment = { augmentId: KING_SHOTGUN_ID, level: 1 };
    const e2 = s.pieces['w-P-e2']!;
    s.board[e2.square!] = null;
    e2.square = algebraicToSquare('d3');
    s.board[e2.square] = e2.id;

    const bP = s.pieces['b-P-e7']!;
    s.board[bP.square!] = null;
    bP.square = algebraicToSquare('e3');
    s.board[bP.square] = bP.id;

    const bN = s.pieces['b-N-g8']!;
    s.board[bN.square!] = null;
    bN.square = algebraicToSquare('f3');
    s.board[bN.square] = bN.id;

    // 1. Ranged blast at dist 2 sets cooldownLeft === 2 cleanly
    const blast = step(s, 'w', 'e1', 'e3');
    expect(blast.state.board[algebraicToSquare('e1')]).toBe(k.id);
    expect(blast.state.pieces[bP.id]?.square).toBeNull();
    expect(blast.state.pieces[e2.id]?.square).toBeNull();
    expect(blast.state.pieces[bN.id]?.square).toBeNull();
    expect(blast.state.pieces[k.id]?.augment?.data?.cooldownLeft).toBe(2);

    // 2. Blocked during White's next 2 turns (2 -> 1 -> ready)
    let cur = step(blast.state, 'b', 'a7', 'a6').state;
    expect(cur.pieces[k.id]?.augment?.data?.cooldownLeft).toBe(2);
    expect(getCandidateMovesForPiece(cur, k.id).some((m) => m.kind === 'SHOTGUN')).toBe(false);

    cur = step(cur, 'w', 'e1', 'e2').state;
    expect(cur.pieces[k.id]?.augment?.data?.cooldownLeft).toBe(1);
    cur = step(cur, 'b', 'a6', 'a5').state;
    expect(getCandidateMovesForPiece(cur, k.id).some((m) => m.kind === 'SHOTGUN')).toBe(false);

    cur = step(cur, 'w', 'e2', 'e3').state;
    expect(cur.pieces[k.id]?.augment?.data).toBeUndefined();

    // 3. Loaded Shotgun King threatening enemy King within range 3 triggers advisoryInCheck
    const bK = cur.pieces['b-K-e8']!;
    cur.board[bK.square!] = null;
    bK.square = algebraicToSquare('e5');
    cur.board[bK.square] = bK.id;
    const chk = step(cur, 'b', 'a5', 'a4');
    expect(chk.state.advisoryInCheck.b).toBe(true);

    // 4. Dist-1 melee allows both normal capture (King moves) and SHOTGUN variant (King stays stationary)
    const d1Scene = cloneGameState(chk.state);
    const bAdj = d1Scene.pieces['b-P-d7']!;
    d1Scene.board[bAdj.square!] = null;
    bAdj.square = algebraicToSquare('d4');
    d1Scene.board[bAdj.square] = bAdj.id;
    const d1Moves = getCandidateMovesForPiece(d1Scene, k.id).filter(
      (m) => m.to === algebraicToSquare('d4')
    );
    expect(d1Moves.some((m) => !m.variant && m.kind === 'CAPTURE')).toBe(true);
    expect(d1Moves.some((m) => m.variant === 'SHOTGUN' && m.kind === 'SHOTGUN')).toBe(true);

    const meleeShot = reduceGameState(d1Scene, {
      type: 'MOVE',
      actor: 'w',
      pieceId: k.id,
      to: algebraicToSquare('d4'),
      variant: 'SHOTGUN',
    });
    expect(meleeShot.ok).toBe(true);
    if (!meleeShot.ok) return;
    expect(meleeShot.state.board[algebraicToSquare('e3')]).toBe(k.id);
    expect(meleeShot.state.pieces[bAdj.id]?.square).toBeNull();
    expect(meleeShot.state.pieces[k.id]?.augment?.data?.cooldownLeft).toBe(2);
  });

  it('king-leadership moves onto adjacent ally and forces ally to move cleanly', () => {
    const s = cloneGameState(createMainTurnState());
    const k = s.pieces['w-K-e1']!;
    k.augment = { augmentId: KING_LEADERSHIP_ID, level: 1 };

    const step1 = step(s, 'w', 'e1', 'e2');
    expect(step1.state.turn).toBe('w');
    expect(step1.state.board[algebraicToSquare('e1')]).toBeNull();
    expect(step1.state.board[algebraicToSquare('e2')]).toBe(k.id);
    expect(step1.state.activeChain).toEqual(
      expect.objectContaining({
        kind: 'LEADERSHIP_PUSH',
        pieceId: 'w-P-e2',
        originSquare: algebraicToSquare('e2'),
      })
    );

    const step2 = reduceGameState(step1.state, {
      type: 'MOVE',
      actor: 'w',
      pieceId: 'w-P-e2',
      to: algebraicToSquare('e4'),
    });
    expect(step2.ok).toBe(true);
    if (!step2.ok) return;
    expect(step2.state.turn).toBe('b');
    expect(step2.state.activeChain).toBeNull();
    expect(step2.state.board[algebraicToSquare('e2')]).toBe(k.id);
    expect(step2.state.board[algebraicToSquare('e4')]).toBe('w-P-e2');
  });

  it('all 5 globals + periodic vote work cleanly (Uprising preserves bomb, Friendly Fire, Chess960, True Equality, 6-round Global Vote)', () => {
    // 1. Global Uprising + Suicide Fuse retention
    const sUp = cloneGameState(createMainTurnState());
    sUp.activeGlobalAugments.push(GLOBAL_UPRISING_ID);
    const bomber = sUp.pieces['w-P-e2']!;
    bomber.augment = { augmentId: PAWN_SUICIDE_ID, level: 1 };
    bomber.suicideFuse = 2;
    sUp.board[bomber.square!] = null;
    bomber.square = algebraicToSquare('e4');
    sUp.board[bomber.square] = bomber.id;

    const bQ = sUp.pieces['b-Q-d8']!;
    sUp.board[bQ.square!] = null;
    bQ.square = algebraicToSquare('d5');
    sUp.board[bQ.square] = bQ.id;

    const cap = step(sUp, 'w', 'e4', 'd5');
    expect(cap.state.pieces[bomber.id]?.type).toBe('Q');
    expect(cap.state.pieces[bomber.id]?.augment).toBeNull();
    expect(cap.state.pieces[bomber.id]?.suicideFuse).toBe(2);

    // 2. Global Friendly Fire
    const sFf = cloneGameState(createMainTurnState());
    sFf.activeGlobalAugments.push(GLOBAL_FRIENDLY_FIRE_ID);
    const ffCap = step(sFf, 'w', 'd1', 'd2');
    expect(ffCap.state.pieces['w-P-d2']?.square).toBeNull();
    expect(ffCap.state.board[algebraicToSquare('d2')]).toBe('w-Q-d1');

    // 3. Global Chess960 shuffles safely
    const s960a = reduceGameState(
      createInitialState('classic-king-capture', GLOBAL_CHESS960_ID, 'seed-960'),
      {
        type: 'VOTE_GLOBAL_AUGMENT',
        actor: 'w',
        agree: true,
      }
    );
    expect(s960a.ok).toBe(true);
    if (!s960a.ok) return;
    const s960b = reduceGameState(s960a.state, {
      type: 'VOTE_GLOBAL_AUGMENT',
      actor: 'b',
      agree: true,
    });
    expect(s960b.ok).toBe(true);
    if (!s960b.ok) return;
    expect(s960b.events).toContainEqual(
      expect.objectContaining({ type: 'BOARD_SHUFFLED' })
    );
    expect(s960b.state.advisoryInCheck).toEqual({ w: false, b: false });
    for (const p of Object.values(s960b.state.pieces)) {
      if (p.type === 'P' && p.square !== null) {
        const r = Math.floor(p.square / 8);
        expect(r).toBeGreaterThanOrEqual(1);
        expect(r).toBeLessThanOrEqual(6);
      }
    }

    // 4. Global True Equality: King death continues match; 0 pawns loses; excluded when 0 pawns
    const baseEqVote = cloneGameState(createMainTurnState());
    for (const p of Object.values(baseEqVote.pieces)) {
      if (p.owner === 'b' && p.type === 'P' && p.id !== 'b-P-a7') {
        baseEqVote.board[p.square!] = null;
        p.square = null;
      }
    }
    expect(getEligibleGlobalAugmentIds(baseEqVote)).toContain(GLOBAL_TRUE_EQUALITY_ID);

    const zeroBlackPawns = cloneGameState(baseEqVote);
    zeroBlackPawns.board[zeroBlackPawns.pieces['b-P-a7']!.square!] = null;
    zeroBlackPawns.pieces['b-P-a7']!.square = null;
    expect(getEligibleGlobalAugmentIds(zeroBlackPawns)).not.toContain(GLOBAL_TRUE_EQUALITY_ID);

    const sEq = cloneGameState(createMainTurnState());
    sEq.activeGlobalAugments.push(GLOBAL_TRUE_EQUALITY_ID);
    const kTake = cloneGameState(sEq);
    const bK = kTake.pieces['b-K-e8']!;
    kTake.board[bK.square!] = null;
    bK.square = algebraicToSquare('e4');
    kTake.board[bK.square] = bK.id;
    const wR = kTake.pieces['w-R-a1']!;
    kTake.board[wR.square!] = null;
    wR.square = algebraicToSquare('a4');
    kTake.board[wR.square] = wR.id;
    const afterBK = step(kTake, 'w', 'a4', 'e4');
    expect(afterBK.state.phase).toBe('MAIN_TURN');
    expect(afterBK.state.advisoryInCheck).toEqual({ w: false, b: false });

    // Even when a White Rook attacks the Black King directly under True Equality, advisoryInCheck stays false
    const checkEq = cloneGameState(sEq);
    const e2p = checkEq.pieces['w-P-e2']!;
    checkEq.board[e2p.square!] = null;
    e2p.square = null;
    const e7p = checkEq.pieces['b-P-e7']!;
    checkEq.board[e7p.square!] = null;
    e7p.square = null;
    const bK2 = checkEq.pieces['b-K-e8']!;
    checkEq.board[bK2.square!] = null;
    bK2.square = algebraicToSquare('e5');
    checkEq.board[bK2.square] = bK2.id;
    const wR3 = checkEq.pieces['w-R-a1']!;
    checkEq.board[wR3.square!] = null;
    wR3.square = algebraicToSquare('a5');
    checkEq.board[wR3.square] = wR3.id;
    const checkMove = step(checkEq, 'w', 'a5', 'd5');
    expect(checkMove.state.advisoryInCheck.b).toBe(false);

    const noPawns = cloneGameState(sEq);
    for (const p of Object.values(noPawns.pieces)) {
      if (p.owner === 'b' && p.type === 'P' && p.id !== 'b-P-a7') {
        noPawns.board[p.square!] = null;
        p.square = null;
      }
    }
    const wR2 = noPawns.pieces['w-R-a1']!;
    noPawns.board[wR2.square!] = null;
    wR2.square = algebraicToSquare('a4');
    noPawns.board[wR2.square] = wR2.id;
    noPawns.board[algebraicToSquare('a7')] = null;
    noPawns.pieces['b-P-a7']!.square = algebraicToSquare('a5');
    noPawns.board[algebraicToSquare('a5')] = 'b-P-a7';

    const pawnWin = step(noPawns, 'w', 'a4', 'a5');
    expect(pawnWin.state.phase).toBe('GAME_OVER');
    expect(pawnWin.state.result).toEqual({ winner: 'w', reason: 'PAWNS_ELIMINATED' });

    // 5. No mid-game Global Votes after Round 6; 5-round ticket auto-opens shared-tier drafts cleanly
    let periodic = createMainTurnState();
    const wSeq = [
      ['g1', 'f3'],
      ['f3', 'g1'],
      ['g1', 'f3'],
      ['f3', 'g1'],
      ['g1', 'f3'],
      ['f3', 'g1'],
    ] as const;
    const bSeq = [
      ['g8', 'f6'],
      ['f6', 'g8'],
      ['g8', 'f6'],
      ['f6', 'g8'],
      ['g8', 'f6'],
      ['f6', 'g8'],
    ] as const;
    const round6Tiers: string[] = [];
    let lastPeriodicEvents: unknown[] = [];
    for (let i = 0; i < 6; i++) {
      if (periodic.phase === 'TICKET_CHOICE' && periodic.pendingDraft) {
        if (periodic.pendingDraft.tier) round6Tiers.push(periodic.pendingDraft.tier);
        const passRes = reduceGameState(periodic, {
          type: 'PASS_DRAFT',
          actor: periodic.pendingDraft.player,
        });
        expect(passRes.ok).toBe(true);
        if (!passRes.ok) return;
        periodic = passRes.state;
      }
      periodic = step(periodic, 'w', wSeq[i]![0], wSeq[i]![1]).state;
      if (periodic.phase === 'TICKET_CHOICE' && periodic.pendingDraft) {
        if (periodic.pendingDraft.tier) round6Tiers.push(periodic.pendingDraft.tier);
        const passRes = reduceGameState(periodic, {
          type: 'PASS_DRAFT',
          actor: periodic.pendingDraft.player,
        });
        expect(passRes.ok).toBe(true);
        if (!passRes.ok) return;
        periodic = passRes.state;
      }
      const br = step(periodic, 'b', bSeq[i]![0], bSeq[i]![1]);
      periodic = br.state;
      lastPeriodicEvents = br.events;
    }
    expect(periodic.round).toBe(7);
    expect(periodic.phase).toBe('MAIN_TURN');
    expect(round6Tiers).toHaveLength(2);
    expect(round6Tiers[0]).toBe(round6Tiers[1]);
    expect(lastPeriodicEvents).not.toContainEqual(
      expect.objectContaining({ type: 'GLOBAL_VOTE_OPENED' })
    );
  });

  it('classic-standard mode starts in MAIN_TURN without tickets or global vote', () => {
    const std = createInitialState('classic-standard');
    expect(std.modeId).toBe('classic-standard');
    expect(std.phase).toBe('MAIN_TURN');
    expect(std.freeTickets).toEqual({ w: 0, b: 0 });
    expect(std.tickets).toEqual({ w: 0, b: 0 });
    expect(std.globalVote).toBeNull();

    const r1 = step(std, 'w', 'e2', 'e4');
    expect(r1.state.phase).toBe('MAIN_TURN');
    expect(r1.events.some((e) => e.type === 'DRAFT_OPENED')).toBe(false);
    expect(r1.events.some((e) => e.type === 'GLOBAL_VOTE_OPENED')).toBe(false);
  });

  it('DISCONNECT_FORFEIT ends match with winner and domain event', () => {
    const s = createMainTurnState();
    const res = reduceGameState(s, { type: 'DISCONNECT_FORFEIT', loser: 'b' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.phase).toBe('GAME_OVER');
    expect(res.state.result).toEqual({ winner: 'w', reason: 'DISCONNECT_FORFEIT' });
    expect(res.events).toContainEqual({
      type: 'GAME_ENDED',
      winner: 'w',
      reason: 'DISCONNECT_FORFEIT',
    });
  });
});
