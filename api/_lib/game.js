import crypto from 'node:crypto';
import { SEED_QUESTIONS } from '../../server/src/data/questionBank.js';
import { generateProceduralQuestion } from '../../server/src/data/proceduralQuestions.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DIFFICULTIES = new Set(['easy', 'medium', 'hard', 'mixed']);
const ROOM_STATUS = {
  WAITING: 'waiting',
  STARTING: 'starting',
  PLAYING: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

export function generateRoomCode() {
  return Array.from({ length: 6 }, () => ROOM_CODE_CHARS[crypto.randomInt(ROOM_CODE_CHARS.length)]).join('');
}

export function randomMatchSeed() {
  return crypto.randomBytes(16).toString('hex');
}

function seededRandomInt(seed, index) {
  let state = 0x811c9dc5;
  for (const char of `${seed}:${index}`) {
    state = Math.imul(state ^ char.charCodeAt(0), 0x01000193);
  }
  return (min, max) => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    value = (value ^ (value >>> 14)) >>> 0;
    return min + (value % (max - min));
  };
}

function shuffleWithSeed(items, seed) {
  const result = [...items];
  const randomInt = seededRandomInt(seed, 'seeded-order');
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = randomInt(0, index + 1);
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function getMatchQuestion(seed, index, difficulty) {
  const eligible = difficulty === 'mixed'
    ? SEED_QUESTIONS
    : SEED_QUESTIONS.filter((question) => question.difficulty === difficulty);
  const ordered = shuffleWithSeed(eligible.length > 0 ? eligible : SEED_QUESTIONS, seed);
  const fallbackDifficulty = difficulty === 'mixed'
    ? ['easy', 'medium', 'hard'][index % 3]
    : difficulty;
  const source = index < ordered.length
    ? ordered[index]
    : generateProceduralQuestion(
        fallbackDifficulty,
        seededRandomInt(seed, index),
        `${seed}-${index}`
      );
  return { ...source, id: `${seed}-${index}` };
}

export function sanitizeQuestion(question) {
  return {
    id: question.id,
    category: question.category,
    subcategory: question.subcategory,
    difficulty: question.difficulty,
    questionText: question.questionText,
    options: question.options,
  };
}

export function rankPlayers(players) {
  return Object.values(players || {})
    .sort((a, b) => {
      const aAlive = a.status !== 'eliminated' ? 1 : 0;
      const bAlive = b.status !== 'eliminated' ? 1 : 0;
      if (aAlive !== bAlive) return bAlive - aAlive;
      if (a.energy !== b.energy) return b.energy - a.energy;
      if (a.score !== b.score) return b.score - a.score;
      if (a.correctAnswers !== b.correctAnswers) return b.correctAnswers - a.correctAnswers;
      const aAvg = a.questionsSolved > 0 ? a.totalSolveTimeMs / a.questionsSolved : Number.MAX_SAFE_INTEGER;
      const bAvg = b.questionsSolved > 0 ? b.totalSolveTimeMs / b.questionsSolved : Number.MAX_SAFE_INTEGER;
      return aAvg - bAvg;
    })
    .map((player, index) => ({
      rank: index + 1,
      userId: player.userId,
      displayName: player.displayName,
      avatarId: player.avatarId,
      energy: player.energy,
      score: player.score,
      questionsSolved: player.questionsSolved,
      correctAnswers: player.correctAnswers,
      incorrectAnswers: player.incorrectAnswers,
      totalSolveTimeMs: player.totalSolveTimeMs,
      status: player.status,
      eliminatedAt: player.eliminatedAt || null,
    }));
}

export function createPlayerQuestion(engine, userId) {
  const gamePlayer = engine.game?.players?.[userId];
  if (engine.game?.status !== 'PLAYING' || !gamePlayer || gamePlayer.status === 'eliminated') return null;
  const question = getMatchQuestion(engine.game.questionSeed, gamePlayer.questionNumber - 1, engine.room.difficulty);
  return {
    version: gamePlayer.questionNumber,
    questionNumber: gamePlayer.questionNumber,
    question: sanitizeQuestion(question),
    startedAtMs: gamePlayer.questionStartedAtMs,
    deadlineAtMs: gamePlayer.questionStartedAtMs + Math.max(0, gamePlayer.energyAtQuestionStart) * 5000,
  };
}

export function advanceGameClock(engine, nowMs) {
  const game = engine.game;
  if (!game || game.status !== 'PLAYING') return false;
  let changed = false;

  for (const player of Object.values(game.players)) {
    if (player.status === 'eliminated') continue;
    const elapsedTicks = Math.floor((nowMs - player.questionStartedAtMs) / 5000);
    const deltaTicks = Math.max(0, elapsedTicks - player.timePenaltyTicksApplied);
    if (!deltaTicks) continue;

    player.timePenaltyTicksApplied += deltaTicks;
    player.energy = Math.max(0, player.energy - deltaTicks);
    changed = true;
    if (player.energy === 0) {
      player.status = 'eliminated';
      player.eliminatedAt = new Date(nowMs).toISOString();
    }
  }

  const alivePlayers = Object.values(game.players).filter((player) => player.status !== 'eliminated');
  const endReason = nowMs >= game.endsAtMs
    ? 'time_expired'
    : alivePlayers.length <= 1
      ? 'last_survivor'
      : null;
  if (endReason) {
    game.status = 'COMPLETED';
    game.endReason = endReason;
    game.endedAtMs = nowMs;
    engine.room.status = 'COMPLETED';
    changed = true;
  }
  return changed;
}

export function serializeRoom(engine) {
  const room = engine.room;
  const players = Object.values(room.players || {}).map((player) => ({
    userId: player.userId,
    displayName: player.displayName,
    avatarId: player.avatarId,
    isHost: player.userId === room.hostUserId,
    isReady: Boolean(player.isReady),
    connectionStatus: player.connectionStatus || 'connected',
    joinedAt: player.joinedAt,
  }));
  const game = engine.game
    ? {
        matchId: engine.game.matchId,
        roomCode: room.roomCode,
        roomName: room.roomName,
        difficulty: room.difficulty,
        durationSeconds: room.durationSeconds,
        startedAtMs: engine.game.startedAtMs,
        endsAtMs: engine.game.endsAtMs,
        status: ROOM_STATUS[engine.game.status] || 'in_progress',
        leaderboard: rankPlayers(engine.game.players),
      }
    : null;

  return {
    id: room.id,
    roomCode: room.roomCode,
    roomName: room.roomName,
    hostUserId: room.hostUserId,
    hostName: room.players[room.hostUserId]?.displayName || room.hostName,
    maxPlayers: room.maxPlayers,
    visibility: room.visibility,
    difficulty: room.difficulty,
    durationSeconds: room.durationSeconds,
    status: ROOM_STATUS[room.status] || 'waiting',
    players,
    readyCount: players.filter((player) => player.isReady).length,
    createdAt: room.createdAt,
    game,
  };
}

export function createRoomProjection(engine) {
  const room = serializeRoom(engine);
  const players = Object.fromEntries(room.players.map((player) => [player.userId, player]));
  return { ...room, players, game: room.game, _version: engine.version || 0 };
}

export function isValidDifficulty(value) {
  return DIFFICULTIES.has(value);
}
