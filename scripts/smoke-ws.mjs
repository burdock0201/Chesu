import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { algebraicToSquare, computeRulesetHash } from '../packages/engine/dist/index.js';
import { PROTOCOL_VERSION } from '../packages/protocol/dist/index.js';
import { startChesuServer } from '../apps/server/dist/index.js';

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      const idx = waiters.findIndex((w) => w.pred(msg));
      if (idx >= 0) {
        const [waiter] = waiters.splice(idx, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(msg);
      } else {
        queue.push(msg);
      }
    });

    const waitFor = (pred, label = 'message', timeoutMs = 4000) => {
      const qIdx = queue.findIndex(pred);
      if (qIdx >= 0) {
        return Promise.resolve(queue.splice(qIdx, 1)[0]);
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          rej(new Error(`Timed out waiting for ${label}`));
        }, timeoutMs);
        waiters.push({ pred, resolve: res, timer });
      });
    };

    ws.once('open', () => resolve({ ws, waitFor }));
    ws.once('error', reject);
  });
}

async function main() {
  const server = await startChesuServer({ port: 0, host: '127.0.0.1' });
  const wsUrl = `ws://127.0.0.1:${server.port}`;
  console.log(`[smoke:ws] Server booted at ${wsUrl}`);

  const rulesetHash = computeRulesetHash('classic-king-capture');

  try {
    // 1. Verify HELLO_REJECT on mismatched protocolVersion
    const badClient = await connectClient(wsUrl);
    badClient.ws.send(
      JSON.stringify({
        type: 'HELLO',
        clientVersion: '0.0.1',
        protocolVersion: PROTOCOL_VERSION + 99,
        rulesetHash,
        sessionId: 'bad-client',
      })
    );
    const rejectMsg = await badClient.waitFor((m) => m.type === 'HELLO_REJECT', 'HELLO_REJECT');
    assert.equal(rejectMsg.code, 'CLIENT_UPDATE_REQUIRED');
    badClient.ws.close();
    console.log('[smoke:ws] Verified HELLO_REJECT (CLIENT_UPDATE_REQUIRED)');

    // 2. Connect 2 valid clients & create/join room
    const c1 = await connectClient(wsUrl);
    const c2 = await connectClient(wsUrl);

    c1.ws.send(
      JSON.stringify({
        type: 'HELLO',
        clientVersion: '0.1.0',
        protocolVersion: PROTOCOL_VERSION,
        rulesetHash,
        sessionId: 'session-w',
        profile: { name: 'WHITE_ONE', rating: 1210, avatar: { kind: 'piece', pieceType: 'N' } },
      })
    );
    c2.ws.send(
      JSON.stringify({
        type: 'HELLO',
        clientVersion: '0.1.0',
        protocolVersion: PROTOCOL_VERSION,
        rulesetHash,
        sessionId: 'session-b',
        profile: { name: 'BLACK_TWO', rating: 1190, avatar: { kind: 'piece', pieceType: 'Q' } },
      })
    );
    await c1.waitFor((m) => m.type === 'HELLO_OK', 'c1 HELLO_OK');
    await c2.waitFor((m) => m.type === 'HELLO_OK', 'c2 HELLO_OK');

    c1.ws.send(
      JSON.stringify({
        type: 'CREATE_ROOM',
        timeControlId: '5+3',
        modeId: 'classic-king-capture',
      })
    );
    const created = await c1.waitFor((m) => m.type === 'ROOM_CREATED', 'ROOM_CREATED');
    const roomCode = created.roomCode;
    assert.equal(created.seat, 'w');

    c2.ws.send(JSON.stringify({ type: 'JOIN_ROOM', roomCode }));
    const ready1 = await c1.waitFor((m) => m.type === 'MATCH_READY', 'c1 MATCH_READY');
    const ready2 = await c2.waitFor((m) => m.type === 'MATCH_READY', 'c2 MATCH_READY');
    assert.equal(ready1.seat, 'w');
    assert.equal(ready2.seat, 'b');
    assert.equal(ready1.initialState.phase, 'GLOBAL_VOTE');
    console.log(`[smoke:ws] Room ${roomCode} matched in GLOBAL_VOTE`);

    const sendCmd = (client, ackId, command) => {
      client.ws.send(
        JSON.stringify({
          type: 'SEND_COMMAND',
          roomCode,
          ackId,
          command,
        })
      );
    };

    // 3. Global Augment Vote (w agrees, b declines -> MAIN_TURN)
    sendCmd(c1, 1, { type: 'VOTE_GLOBAL_AUGMENT', agree: true });
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 1);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 1);

    sendCmd(c2, 1, { type: 'VOTE_GLOBAL_AUGMENT', agree: false });
    const v2a = await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 2);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 2);
    assert.ok(
      v2a.envelope.events.some(
        (e) => e.type === 'GLOBAL_AUGMENT_RESOLVED' && e.accepted === false
      )
    );
    const wDraftOpened = v2a.envelope.events.find((e) => e.type === 'DRAFT_OPENED');
    assert.ok(wDraftOpened, 'Expected auto-opened White opening draft after GLOBAL_VOTE');
    assert.equal(wDraftOpened.actor, 'w');
    assert.equal(wDraftOpened.source, 'OPENING_FREE');
    assert.equal(wDraftOpened.offers.length, 3);
    console.log('[smoke:ws] Verified GLOBAL_VOTE -> auto-opened White OPENING_FREE draft');

    // 4. White picks opening augment (auto-opens Black same-tier opening draft) -> Black skips before Move 1
    const offer0 = wDraftOpened.offers[0];
    const targetByType = {
      P: 'w-P-a2',
      N: 'w-N-b1',
      B: 'w-B-c1',
      R: 'w-R-a1',
      Q: 'w-Q-d1',
      K: 'w-K-e1',
    };
    const targetPieceId = targetByType[offer0.targetPieceType ?? 'P'] ?? 'w-P-a2';
    const isFreePairPawn =
      offer0.targetPieceType === 'P' && offer0.augmentId !== 'pawn-suicide';
    const secondaryTargetPieceId = isFreePairPawn ? 'w-P-f2' : undefined;

    sendCmd(c1, 2, {
      type: 'PICK_AUGMENT',
      choiceIndex: 0,
      targetPieceId,
      secondaryTargetPieceId,
    });
    const d3 = await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 3);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 3);
    assert.ok(
      d3.envelope.events.some(
        (e) =>
          e.type === 'AUGMENT_APPLIED' &&
          e.targetPieceIds.includes(targetPieceId) &&
          (isFreePairPawn ? e.targetPieceIds.includes('w-P-f2') : true) &&
          e.consumedTurn === false
      )
    );
    const bDraftOpened = d3.envelope.events.find((e) => e.type === 'DRAFT_OPENED');
    assert.ok(bDraftOpened, 'Expected auto-opened Black opening draft after White pick');
    assert.equal(bDraftOpened.actor, 'b');
    assert.equal(bDraftOpened.source, 'OPENING_FREE');
    assert.equal(bDraftOpened.tier, wDraftOpened.tier);

    sendCmd(c2, 2, { type: 'PASS_DRAFT' });
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 4);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 4);
    console.log(
      `[smoke:ws] Verified W->B shared-tier (${wDraftOpened.tier}) opening draft & PASS_DRAFT (${offer0.augmentId} -> ${targetPieceId}${secondaryTargetPieceId ? `+${secondaryTargetPieceId}` : ''})`
    );

    // 4b. Verify CHAT_SEND broadcasts CHAT_MESSAGE cleanly
    c1.ws.send(JSON.stringify({ type: 'CHAT_SEND', roomCode, text: '안녕하세요!' }));
    const chat1 = await c1.waitFor((m) => m.type === 'CHAT_MESSAGE');
    const chat2 = await c2.waitFor((m) => m.type === 'CHAT_MESSAGE');
    assert.equal(chat1.message.text, '안녕하세요!');
    assert.equal(chat2.message.author, 'WHITE_ONE');
    console.log('[smoke:ws] Verified in-game CHAT_SEND -> CHAT_MESSAGE broadcast');

    const sendMove = (client, ackId, pieceId, toAlg) => {
      sendCmd(client, ackId, {
        type: 'MOVE',
        pieceId,
        to: algebraicToSquare(toAlg),
      });
    };

    // 5. Play Scholar-style King capture sequence: 1. e4 e5 2. Qh5 Nc6 3. Qxf7
    sendMove(c1, 3, 'w-P-e2', 'e4');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 5);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 5);

    sendMove(c2, 3, 'b-P-e7', 'e5');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 6);
    await c2.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 6);

    // 6. Test disconnect + grace timestamp + reconnect with lastVersion = 6 while c1 plays Qh5 (v=7)
    c2.ws.close();
    const oppDrop = await c1.waitFor((m) => m.type === 'OPPONENT_STATUS' && m.connected === false);
    assert.ok(typeof oppDrop.graceEndsAtMs === 'number' && oppDrop.graceEndsAtMs > Date.now());

    sendMove(c1, 4, 'w-Q-d1', 'h5');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 7);

    const c2Re = await connectClient(wsUrl);
    c2Re.ws.send(
      JSON.stringify({
        type: 'HELLO',
        clientVersion: '0.1.0',
        protocolVersion: PROTOCOL_VERSION,
        rulesetHash,
        sessionId: 'session-b',
      })
    );
    await c2Re.waitFor((m) => m.type === 'HELLO_OK');
    c2Re.ws.send(
      JSON.stringify({
        type: 'RECONNECT_ROOM',
        roomCode,
        sessionId: 'session-b',
        lastVersion: 6,
      })
    );
    const hydrated = await c2Re.waitFor((m) => m.type === 'STATE_HYDRATE');
    assert.equal(hydrated.version, 7);
    assert.equal(hydrated.modeId, 'classic-king-capture');
    assert.equal(hydrated.players.wProfile?.avatar?.pieceType, 'N');
    assert.equal(hydrated.chatHistory?.length, 1);
    assert.equal(hydrated.missedEnvelopes?.length, 1);
    assert.equal(hydrated.missedEnvelopes[0].version, 7);
    assert.equal(hydrated.actionLog?.length, 7);
    console.log('[smoke:ws] Verified lossless reconnect STATE_HYDRATE with chatHistory & avatars');

    // Finish with direct King capture!
    sendMove(c2Re, 4, 'b-N-b8', 'c6');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 8);
    await c2Re.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 8);

    sendMove(c1, 5, 'w-Q-d1', 'f7');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 9);
    await c2Re.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 9);

    sendMove(c2Re, 5, 'b-P-a7', 'a6');
    await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 10);
    await c2Re.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 10);

    sendMove(c1, 6, 'w-Q-d1', 'e8');
    const win1 = await c1.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 11);
    const win2 = await c2Re.waitFor((m) => m.type === 'ENVELOPE_COMMITTED' && m.envelope.version === 11);
    assert.ok(
      win1.envelope.events.some(
        (e) => e.type === 'GAME_ENDED' && e.winner === 'w' && e.reason === 'KING_CAPTURED'
      )
    );
    assert.equal(win2.envelope.version, 11);
    console.log('[smoke:ws] Verified online KING_CAPTURED match completion!');

    c1.ws.close();
    c2Re.ws.close();
  } finally {
    await server.close();
    console.log('[smoke:ws] Server closed cleanly');
  }
}

main().catch((err) => {
  console.error('[smoke:ws] FAILED:', err);
  process.exit(1);
});
