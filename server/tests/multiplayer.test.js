import test from 'node:test';
import assert from 'node:assert/strict';
import { io as createClient } from 'socket.io-client';
import { createMindArenaApp } from '../src/app.js';

function onceWithTimeout(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(t);
      resolve(data);
    });
  });
}

function emitAck(socket, event, data) {
  return new Promise((resolve) => {
    socket.emit(event, data, (res) => resolve(res));
  });
}

async function startTestServer() {
  const { server, gameManager, store } = createMindArenaApp({
    dbPath: ':memory:',
    forceSqlite: true,
    enableRateLimit: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, gameManager, store, baseUrl };
}

async function createGuestSession(baseUrl, username) {
  const res = await fetch(`${baseUrl}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  assert.equal(res.status, 201);
  return res.json();
}

function connectSocket(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const s = createClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
    });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

test('Full multiplayer lifecycle: auth, rooms, lobby, fair questions, elimination, winner, stats', async () => {
  const { server, gameManager, baseUrl } = await startTestServer();
  let s1, s2, s3;

  try {
    // 1. Auth: Guest + Email Registration + Login
    const guest1 = await createGuestSession(baseUrl, 'AlphaHost');
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'beta@mindarena.test',
        password: 'password123',
        username: 'BetaSolver',
      }),
    });
    assert.equal(regRes.status, 201);
    const player2 = await regRes.json();

    const guest3 = await createGuestSession(baseUrl, 'GammaRival');

    // Connect sockets
    s1 = await connectSocket(baseUrl, guest1.token);
    s2 = await connectSocket(baseUrl, player2.token);
    s3 = await connectSocket(baseUrl, guest3.token);

    // 2. Host creates a public room
    const createRes = await emitAck(s1, 'create_room', {
      roomName: 'Quantum Showdown',
      maxPlayers: 3,
      visibility: 'public',
      difficulty: 'easy',
      durationSeconds: 180,
      hostPlayerName: 'AlphaHost',
    });
    assert.equal(createRes.ok, true);
    const roomCode = createRes.room.roomCode;
    assert.equal(roomCode.length, 6);

    // Public room browser search
    const searchRes = await fetch(`${baseUrl}/api/rooms?search=Quantum`);
    const searchJson = await searchRes.json();
    assert.equal(searchJson.rooms.length, 1);
    assert.equal(searchJson.rooms[0].roomCode, roomCode);

    // 3. Player 2 and Player 3 join
    const join2 = await emitAck(s2, 'join_room', { roomCode, playerName: 'BetaSolver' });
    assert.equal(join2.ok, true);
    assert.equal(join2.room.players.length, 2);

    // Duplicate join by Player 2 should not create duplicate player entry
    const dupJoin2 = await emitAck(s2, 'join_room', { roomCode, playerName: 'BetaSolver' });
    assert.equal(dupJoin2.ok, true);
    assert.equal(dupJoin2.room.players.length, 2);

    const join3 = await emitAck(s3, 'join_room', { roomCode, playerName: 'GammaRival' });
    assert.equal(join3.ok, true);
    assert.equal(join3.room.players.length, 3);

    // 4. Host cannot start until >= 2 players are Ready
    const failStart = await emitAck(s1, 'start_game', { roomCode });
    assert.equal(failStart.ok, false);

    await emitAck(s1, 'player_ready', { roomCode, isReady: true });
    await emitAck(s2, 'player_ready', { roomCode, isReady: true });
    await emitAck(s3, 'player_ready', { roomCode, isReady: true });

    // Host kicks Player 3 then lets Player 3 rejoin or tests 2-player start
    const kickRes = await emitAck(s1, 'kick_player', { roomCode, targetUserId: guest3.user.id });
    assert.equal(kickRes.ok, true);
    assert.equal(kickRes.room.players.length, 2);

    // 5. Start game & verify both receive Question #1 without correctIndex
    const p1Q1Promise = onceWithTimeout(s1, 'question_started');
    const p2Q1Promise = onceWithTimeout(s2, 'question_started');
    const startRes = await emitAck(s1, 'start_game', { roomCode });
    assert.equal(startRes.ok, true);

    const p1Q1 = await p1Q1Promise;
    const p2Q1 = await p2Q1Promise;

    assert.equal(p1Q1.questionNumber, 1);
    assert.equal(p2Q1.questionNumber, 1);
    assert.equal(p1Q1.question.id, p2Q1.question.id, 'Both players must receive identical Q1');
    assert.equal('correctIndex' in p1Q1.question, false, 'Must NEVER expose correctIndex before submission');

    // Join after match started must be blocked
    const lateJoin = await emitAck(s3, 'join_room', { roomCode, playerName: 'GammaRival' });
    assert.equal(lateJoin.ok, false);

    // 6. Verify authoritative answer validation & duplicate submission prevention
    const serverMatch = gameManager.matches.get(roomCode);
    const correctIdxQ1 = serverMatch.questions[0].correctIndex;
    const wrongIdxQ1 = (correctIdxQ1 + 1) % 4;

    const p1AnsPromise = onceWithTimeout(s1, 'answer_result');
    const p1Q2Promise = onceWithTimeout(s1, 'question_started');
    const ans1 = await emitAck(s1, 'submit_answer', {
      roomCode,
      questionNumber: 1,
      selectedIndex: correctIdxQ1,
    });
    assert.equal(ans1.ok, true);

    const p1Ans = await p1AnsPromise;
    assert.equal(p1Ans.isCorrect, true);
    assert.equal(p1Ans.energy, 100); // capped at 100
    assert.ok(p1Ans.score > 0);
    await p1Q2Promise;

    // Duplicate submission for Q1 rejected
    const dupAns = await emitAck(s1, 'submit_answer', {
      roomCode,
      questionNumber: 1,
      selectedIndex: correctIdxQ1,
    });
    assert.equal(dupAns.ok, false);

    // 7. Player 2 submits wrong answers until energy drops to 0 and gets eliminated -> Player 1 wins!
    const finishedPromise = onceWithTimeout(s1, 'game_finished');
    let currentQ = 1;
    for (let i = 0; i < 20; i++) {
      const qObj = serverMatch.questions[currentQ - 1];
      const wrongIdx = (qObj.correctIndex + 1) % 4;
      const res = await emitAck(s2, 'submit_answer', {
        roomCode,
        questionNumber: currentQ,
        selectedIndex: wrongIdx,
      });
      assert.equal(res.ok, true);
      if (res.eliminated) break;
      currentQ++;
    }

    const finished = await finishedPromise;
    assert.equal(finished.endReason, 'last_survivor');
    assert.equal(finished.winner.userId, guest1.user.id);
    assert.equal(finished.rankings[1].status, 'eliminated');
    assert.equal(finished.rankings[1].energy, 0);

    // Eliminated player cannot submit further answers
    const postElimAns = await emitAck(s2, 'submit_answer', {
      roomCode,
      questionNumber: currentQ,
      selectedIndex: 0,
    });
    assert.equal(postElimAns.ok, false);

    // 8. Verify persisted statistics & match history
    const statsRes = await fetch(`${baseUrl}/api/stats/me`, {
      headers: { Authorization: `Bearer ${player2.token}` },
    });
    const stats = await statsRes.json();
    assert.equal(stats.matchesPlayed, 1);
    assert.equal(stats.matchesWon, 0);
    assert.equal(stats.incorrectAnswers, 20);

    const histRes = await fetch(`${baseUrl}/api/history/me`, {
      headers: { Authorization: `Bearer ${guest1.token}` },
    });
    const hist = await histRes.json();
    assert.equal(hist.matches.length, 1);
    assert.equal(hist.matches[0].won, true);
  } finally {
    s1?.disconnect();
    s2?.disconnect();
    s3?.disconnect();
    gameManager.cleanupAllTimers();
    server.close();
  }
});
