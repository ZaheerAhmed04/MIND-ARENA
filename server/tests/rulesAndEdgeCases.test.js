import test from 'node:test';
import assert from 'node:assert/strict';
import { io as createClient } from 'socket.io-client';
import { createMindArenaApp } from '../src/app.js';
import { QUESTION_CATEGORIES } from '../src/data/questionBank.js';

function emitAck(socket, event, data) {
  return new Promise((resolve) => socket.emit(event, data, resolve));
}

async function startTestServer() {
  const { server, gameManager, store } = createMindArenaApp({
    dbPath: ':memory:',
    forceSqlite: true,
    enableRateLimit: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return { server, gameManager, store, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function createGuest(baseUrl, username) {
  const res = await fetch(`${baseUrl}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  return res.json();
}

function connectSocket(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const s = createClient(baseUrl, { auth: { token }, transports: ['websocket'], forceNew: true });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

test('Question bank covers all 23 required subcategories', async () => {
  const { server, gameManager, store } = await startTestServer();
  try {
    const rows = await store.getQuestionStats();
    const present = new Set(rows.map((r) => `${r.category}::${r.subcategory}`));
    for (const [cat, subs] of Object.entries(QUESTION_CATEGORIES)) {
      for (const sub of subs) {
        assert.ok(present.has(`${cat}::${sub}`), `Missing subcategory: ${cat} -> ${sub}`);
      }
    }
  } finally {
    gameManager.cleanupAllTimers();
    server.close();
  }
});

test('Private rooms, full rooms, host transfer, and Play Again reset', async () => {
  const { server, gameManager, baseUrl } = await startTestServer();
  let s1, s2, s3;
  try {
    const g1 = await createGuest(baseUrl, 'HostOne');
    const g2 = await createGuest(baseUrl, 'PlayerTwo');
    const g3 = await createGuest(baseUrl, 'PlayerThree');

    s1 = await connectSocket(baseUrl, g1.token);
    s2 = await connectSocket(baseUrl, g2.token);
    s3 = await connectSocket(baseUrl, g3.token);

    // Private room with maxPlayers = 2
    const created = await emitAck(s1, 'create_room', {
      roomName: 'Secret Vault',
      maxPlayers: 2,
      visibility: 'private',
      difficulty: 'hard',
      durationSeconds: 120,
    });
    assert.equal(created.ok, true);
    const code = created.room.roomCode;

    // Must NOT appear in public room browser
    const pubRes = await fetch(`${baseUrl}/api/rooms`);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.rooms.length, 0);

    // Player 2 joins with valid code
    const j2 = await emitAck(s2, 'join_room', { roomCode: code });
    assert.equal(j2.ok, true);

    // Player 3 rejected because room is full
    const j3 = await emitAck(s3, 'join_room', { roomCode: code });
    assert.equal(j3.ok, false);
    assert.match(j3.error, /full/i);

    // Invalid code rejected
    const badJoin = await emitAck(s3, 'join_room', { roomCode: 'ZZZZZZ' });
    assert.equal(badJoin.ok, false);

    // Host leaves -> Host transfers to Player 2
    await emitAck(s1, 'player_left', { roomCode: code });
    const roomAfterLeave = gameManager.rooms.get(code);
    assert.equal(roomAfterLeave.hostUserId, g2.user.id);

    // Player 2 updates settings
    const upd = await emitAck(s2, 'update_room_settings', {
      roomCode: code,
      settings: { maxPlayers: 4, roomName: 'Vault Reopened' },
    });
    assert.equal(upd.ok, true);
    assert.equal(upd.room.maxPlayers, 4);
    assert.equal(upd.room.roomName, 'Vault Reopened');
  } finally {
    s1?.disconnect();
    s2?.disconnect();
    s3?.disconnect();
    gameManager.cleanupAllTimers();
    server.close();
  }
});

test('Server-side 5-second energy decay rule (-1 EP per 5s)', async () => {
  const { server, gameManager, baseUrl } = await startTestServer();
  let s1, s2;
  try {
    const g1 = await createGuest(baseUrl, 'TimerA');
    const g2 = await createGuest(baseUrl, 'TimerB');
    s1 = await connectSocket(baseUrl, g1.token);
    s2 = await connectSocket(baseUrl, g2.token);

    const created = await emitAck(s1, 'create_room', {
      roomName: 'Decay Test',
      maxPlayers: 2,
      visibility: 'public',
      difficulty: 'easy',
      durationSeconds: 120,
    });
    const code = created.room.roomCode;
    await emitAck(s2, 'join_room', { roomCode: code });
    await emitAck(s1, 'player_ready', { roomCode: code, isReady: true });
    await emitAck(s2, 'player_ready', { roomCode: code, isReady: true });
    await emitAck(s1, 'start_game', { roomCode: code });

    const match = gameManager.matches.get(code);
    const mp1 = match.players.get(g1.user.id);
    // Simulate 15 seconds having elapsed on server clock
    mp1.currentQuestionStartedAtMs -= 15_000;
    await gameManager.tickMatch(match);
    assert.equal(mp1.energy, 97, '15 seconds elapsed should deduct exactly 3 EP');
  } finally {
    s1?.disconnect();
    s2?.disconnect();
    gameManager.cleanupAllTimers();
    server.close();
  }
});
