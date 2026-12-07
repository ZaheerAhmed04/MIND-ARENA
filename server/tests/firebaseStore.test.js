import test from 'node:test';
import assert from 'node:assert/strict';
import { FirebaseStore } from '../src/db/firebaseStore.js';

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, child]) => child !== null && child !== undefined)
        .map(([key, child]) => [key, clean(child)])
    );
  }
  return value;
}

function readPath(root, path) {
  return path.split('/').filter(Boolean).reduce((value, key) => value?.[key], root);
}

function writePath(root, path, value) {
  const keys = path.split('/').filter(Boolean);
  if (keys.length === 0) return clean(clone(value));
  let node = root;
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== 'object') node[key] = {};
    node = node[key];
  }
  const lastKey = keys[keys.length - 1];
  if (value === null || value === undefined) delete node[lastKey];
  else node[lastKey] = clean(clone(value));
  return root;
}

class FakeSnapshot {
  constructor(value) {
    this.value = clone(value);
  }

  val() {
    return clone(this.value);
  }
}

class FakeReference {
  constructor(database, path = '', query = {}) {
    this.database = database;
    this.path = path;
    this.query = query;
  }

  child(path) {
    return new FakeReference(this.database, [this.path, path].filter(Boolean).join('/'));
  }

  async get() {
    let value = readPath(this.database.data, this.path);
    if (this.query.orderByChild) {
      const entries = Object.entries(value || {}).sort(
        ([, left], [, right]) =>
          String(left?.[this.query.orderByChild] || '').localeCompare(
            String(right?.[this.query.orderByChild] || '')
          )
      );
      value = Object.fromEntries(
        this.query.limit ? entries.slice(-this.query.limit) : entries
      );
    }
    return new FakeSnapshot(value);
  }

  orderByChild(key) {
    return new FakeReference(this.database, this.path, { ...this.query, orderByChild: key });
  }

  limitToLast(limit) {
    return new FakeReference(this.database, this.path, { ...this.query, limit });
  }

  async set(value) {
    this.database.data = writePath(this.database.data, this.path, value);
  }

  async update(values) {
    for (const [key, value] of Object.entries(values)) {
      const path = this.path ? `${this.path}/${key}` : key;
      this.database.data = writePath(this.database.data, path, value);
    }
  }

  async transaction(update) {
    const current = readPath(this.database.data, this.path);
    const next = update(clone(current));
    if (next === undefined) {
      return { committed: false, snapshot: new FakeSnapshot(current) };
    }
    this.database.data = writePath(this.database.data, this.path, next);
    return {
      committed: true,
      snapshot: new FakeSnapshot(readPath(this.database.data, this.path)),
    };
  }
}

class FakeDatabase {
  constructor() {
    this.data = {};
  }

  ref(path = '') {
    return new FakeReference(this, path);
  }
}

test('Firebase store supports guest accounts, match history, stats, and rankings', async () => {
  const database = new FakeDatabase();
  const store = new FirebaseStore(database);
  await store.ready;

  const questionStats = await store.getQuestionStats();
  assert.equal(questionStats.reduce((sum, row) => sum + row.count, 0), 80);

  const host = await store.createUser({
    email: 'host@mindarena.test',
    authProvider: 'email',
    isGuest: false,
    username: 'Host',
    avatarId: 'cyber-fox',
  });
  const guest = await store.createUser({
    username: 'Guest',
    avatarId: 'neon-owl',
  });
  assert.equal((await store.getUserByEmail('HOST@mindarena.test')).id, host.id);
  await assert.rejects(
    store.createUser({
      email: 'host@mindarena.test',
      username: 'Duplicate',
    }),
    /already exists/
  );

  await store.updateProfile(guest.id, { username: 'GuestTwo', soundEnabled: false });
  assert.equal((await store.getUserWithProfileById(guest.id)).username, 'GuestTwo');

  const match = {
    id: 'match-1',
    roomId: 'room-1',
    roomCode: 'ABC234',
    roomName: 'Test Room',
    difficulty: 'easy',
    durationSeconds: 120,
    startedAt: '2026-01-01T00:00:00.000Z',
    players: [
      { userId: host.id, displayName: 'Host', avatarId: 'cyber-fox' },
      { userId: guest.id, displayName: 'GuestTwo', avatarId: 'neon-owl' },
    ],
  };
  await store.createMatch(match);
  const answer = {
    matchId: match.id,
    userId: host.id,
    questionId: 'question-1',
    category: 'Mathematics',
    subcategory: 'Algebra',
    questionNumber: 1,
    selectedIndex: 2,
    isCorrect: true,
    timeTakenMs: 900,
    energyDelta: 0,
    scoreDelta: 20,
  };
  await store.recordAnswer(answer);
  await store.recordAnswer({ ...answer, selectedIndex: 1, isCorrect: false });

  await store.finalizeMatch({
    matchId: match.id,
    winnerUserId: host.id,
    endReason: 'last_survivor',
    endedAt: '2026-01-01T00:02:00.000Z',
    rankings: [
      {
        userId: host.id,
        displayName: 'Host',
        avatarId: 'cyber-fox',
        energy: 100,
        score: 20,
        questionsSolved: 1,
        correctAnswers: 1,
        incorrectAnswers: 0,
        totalSolveTimeMs: 900,
        rank: 1,
        status: 'active',
      },
      {
        userId: guest.id,
        displayName: 'GuestTwo',
        avatarId: 'neon-owl',
        energy: 0,
        score: 0,
        questionsSolved: 1,
        correctAnswers: 0,
        incorrectAnswers: 1,
        totalSolveTimeMs: 1200,
        rank: 2,
        status: 'eliminated',
      },
    ],
    categoryBreakdownByUser: {
      [host.id]: {
        Mathematics: { attempted: 1, correct: 1, totalTimeMs: 900 },
      },
      [guest.id]: {
        Mathematics: { attempted: 1, correct: 0, totalTimeMs: 1200 },
      },
    },
  });

  const stats = await store.getPlayerStats(host.id);
  assert.equal(stats.matchesPlayed, 1);
  assert.equal(stats.matchesWon, 1);
  assert.equal(stats.correctAnswers, 1);
  assert.equal(stats.recentMatches[0].won, true);

  const history = await store.getMatchHistory(guest.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].myResult.rank, 2);
  assert.equal(history[0].participants.length, 2);

  const leaderboard = await store.getGlobalLeaderboard();
  assert.equal(leaderboard[0].userId, host.id);
  assert.equal(leaderboard[0].accuracy, 100);
});
