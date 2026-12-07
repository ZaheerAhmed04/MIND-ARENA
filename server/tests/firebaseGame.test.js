import test from 'node:test';
import assert from 'node:assert/strict';
import {
  answerQuestion,
  createRoom,
  joinRoom,
  setReady,
  startGame,
} from '../../api/_lib/roomService.js';
import { getMatchQuestion } from '../../api/_lib/game.js';

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function readPath(root, path) {
  return path.split('/').filter(Boolean).reduce((value, key) => value?.[key], root);
}

function writePath(root, path, value) {
  const keys = path.split('/').filter(Boolean);
  if (!keys.length) return clone(value) || {};
  let node = root;
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {};
    node = node[key];
  }
  const lastKey = keys[keys.length - 1];
  if (value == null) delete node[lastKey];
  else node[lastKey] = clone(value);
  return root;
}

class FakeReference {
  constructor(database, path = '') {
    this.database = database;
    this.path = path;
  }

  async get() {
    return { val: () => clone(readPath(this.database.data, this.path)) };
  }

  async set(value) {
    this.database.data = writePath(this.database.data, this.path, value);
  }

  async update(values) {
    for (const [key, value] of Object.entries(values)) {
      const path = [this.path, key].filter(Boolean).join('/');
      this.database.data = writePath(this.database.data, path, value);
    }
  }

  async remove() {
    this.database.data = writePath(this.database.data, this.path, null);
  }

  async transaction(update) {
    const current = clone(readPath(this.database.data, this.path));
    const next = update(current);
    if (next === undefined) return { committed: false, snapshot: { val: () => current } };
    this.database.data = writePath(this.database.data, this.path, next);
    return {
      committed: true,
      snapshot: { val: () => clone(readPath(this.database.data, this.path)) },
    };
  }
}

class FakeDatabase {
  data = {};

  ref(path = '') {
    return new FakeReference(this, path);
  }
}

async function createReadyRoom(database) {
  const host = { id: 'host-uid', username: 'Host', avatarId: 'cyber-fox' };
  const guest = { id: 'guest-uid', username: 'Guest', avatarId: 'neon-owl' };
  const room = await createRoom(database, host, {
    roomName: 'Test Room',
    maxPlayers: 4,
    difficulty: 'mixed',
    durationSeconds: 120,
  });
  await joinRoom(database, guest, room.roomCode, guest.username);
  await setReady(database, host.id, room.roomCode, true);
  await setReady(database, guest.id, room.roomCode, true);
  await startGame(database, host.id, room.roomCode);
  return { roomCode: room.roomCode, host, guest };
}

test('Firebase room engine gives members the same hidden-answer-free question sequence', async () => {
  const database = new FakeDatabase();
  const { roomCode } = await createReadyRoom(database);
  const engine = (await database.ref(`gameEngine/${roomCode}`).get()).val();
  const hostQuestion = (await database.ref(`playerQuestions/${roomCode}/host-uid`).get()).val();
  const guestQuestion = (await database.ref(`playerQuestions/${roomCode}/guest-uid`).get()).val();
  const publicRoom = (await database.ref(`rooms/${roomCode}`).get()).val();

  assert.deepEqual(hostQuestion.question, guestQuestion.question);
  assert.equal(
    getMatchQuestion(engine.game.questionSeed, 0, engine.room.difficulty).questionText,
    hostQuestion.question.questionText
  );
  assert.equal(Object.hasOwn(hostQuestion.question, 'correctIndex'), false);
  assert.equal(JSON.stringify(publicRoom).includes('correctIndex'), false);
  assert.equal(Object.keys(publicRoom.players).length, 2);
});

test('server validates answers, advances the same sequence, and rejects duplicate submissions', async () => {
  const database = new FakeDatabase();
  const { roomCode, host } = await createReadyRoom(database);
  const engine = (await database.ref(`gameEngine/${roomCode}`).get()).val();
  const question = getMatchQuestion(engine.game.questionSeed, 0, engine.room.difficulty);

  const answer = await answerQuestion(database, host.id, roomCode, 1, question.correctIndex);
  assert.equal(answer.result.isCorrect, true);
  assert.equal(answer.result.questionNumber, 1);
  assert.equal(answer.room.game.leaderboard.find((player) => player.userId === host.id).score > 0, true);

  const nextQuestion = (await database.ref(`playerQuestions/${roomCode}/${host.id}`).get()).val();
  assert.equal(nextQuestion.questionNumber, 2);
  assert.equal(Object.hasOwn(nextQuestion.question, 'correctIndex'), false);
  await assert.rejects(
    answerQuestion(database, host.id, roomCode, 1, question.correctIndex),
    (error) => error.status === 409
  );
});

test('server rejects an answer after energy decay reaches the question deadline', async () => {
  const database = new FakeDatabase();
  const { roomCode, host } = await createReadyRoom(database);
  const path = `gameEngine/${roomCode}`;
  const engine = (await database.ref(path).get()).val();
  engine.game.players[host.id].questionStartedAtMs = Date.now() - 501_000;
  engine.game.players[host.id].energyAtQuestionStart = 100;
  await database.ref(path).set(engine);

  const result = await answerQuestion(database, host.id, roomCode, 1, 0);
  const updated = (await database.ref(path).get()).val();
  assert.match(result.error, /match has ended|energy reached zero/i);
  assert.equal(updated.game.players[host.id].energy, 0);
  assert.equal(updated.game.players[host.id].status, 'eliminated');
  assert.equal(updated.game.status, 'COMPLETED');
});
