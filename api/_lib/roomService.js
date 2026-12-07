import crypto from 'node:crypto';
import {
  advanceGameClock,
  createPlayerQuestion,
  createRoomProjection,
  generateRoomCode,
  getMatchQuestion,
  isValidDifficulty,
  randomMatchSeed,
  rankPlayers,
  sanitizeQuestion,
  serializeRoom,
} from './game.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateRoomCode(roomCode) {
  const code = String(roomCode || '').trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) throw new HttpError(400, 'Enter a valid 6-character room code.');
  return code;
}

function publicRoomSummary(engine) {
  const room = serializeRoom(engine);
  return {
    id: room.id,
    roomCode: room.roomCode,
    roomName: room.roomName,
    hostName: room.hostName,
    playerCount: room.players.length,
    maxPlayers: room.maxPlayers,
    difficulty: room.difficulty,
    durationSeconds: room.durationSeconds,
    status: room.status,
    createdAt: room.createdAt,
    _version: engine.version || 0,
    lastActivityAtMs: engine.lastActivityAtMs || 0,
  };
}

async function writePublicRoom(database, engine) {
  const code = engine.room.roomCode;
  const roomRef = database.ref(`rooms/${code}`);
  const projection = createRoomProjection(engine);
  const index = {
    roomCode: code,
    status: engine.room.status,
    visibility: engine.room.visibility,
    lastActivityAtMs: engine.lastActivityAtMs || 0,
    version: Number(engine.version || 0),
  };
  await database.ref(`roomIndex/${code}`).transaction(
    (current) => current && Number(current.version || 0) >= index.version ? undefined : index,
    undefined,
    false
  );
  await roomRef.transaction(
    (current) => {
      if (current && Number(current._version || 0) >= Number(projection._version || 0)) return undefined;
      return projection;
    },
    undefined,
    false
  );

  const publicRef = database.ref(`publicRooms/${code}`);
  if (engine.room.visibility === 'public' && engine.room.status === 'WAITING') {
    const summary = publicRoomSummary(engine);
    await publicRef.transaction(
      (current) => {
        if (current && Number(current._version || 0) >= Number(summary._version || 0)) return undefined;
        return summary;
      },
      undefined,
      false
    );
  } else {
    const current = (await publicRef.get()).val();
    if (current && Number(current._version || 0) <= Number(engine.version || 0)) {
      await publicRef.remove();
    }
  }
}

async function writePlayerQuestions(database, previous, engine) {
  const code = engine.room.roomCode;
  const previousGame = previous?.game;
  const currentGame = engine.game;
  const allUserIds = new Set([
    ...Object.keys(previousGame?.players || {}),
    ...Object.keys(currentGame?.players || {}),
  ]);
  const writes = [];

  for (const userId of allUserIds) {
    const before = previousGame?.players?.[userId];
    const after = currentGame?.players?.[userId];
    const shouldClear =
      !currentGame ||
      currentGame.status !== 'PLAYING' ||
      !after ||
      after.status === 'eliminated';
    const changed = !before || !after ||
      before.questionNumber !== after.questionNumber ||
      before.status !== after.status ||
      previousGame?.status !== currentGame?.status;
    if (!changed) continue;

    const questionRef = database.ref(`playerQuestions/${code}/${userId}`);
    if (shouldClear) {
      const previousMatchId = previousGame?.matchId;
      writes.push(
        questionRef.transaction(
          (current) => current?.matchId === previousMatchId ? null : undefined,
          undefined,
          false
        )
      );
      continue;
    }

    const question = createPlayerQuestion(engine, userId);
    if (!question) {
      writes.push(questionRef.transaction(
        (current) => current?.matchId === previousGame?.matchId ? null : undefined,
        undefined,
        false
      ));
      continue;
    }
    question.matchId = currentGame.matchId;
    writes.push(
      questionRef.transaction(
        (current) => {
          if (current?.matchId === question.matchId &&
              Number(current.version || 0) >= question.version) return undefined;
          return question;
        },
        undefined,
        false
      )
    );
  }
  await Promise.all(writes);
}

async function publishEngine(database, previous, engine) {
  await Promise.all([
    writePublicRoom(database, engine),
    writePlayerQuestions(database, previous, engine),
  ]);
}

export async function mutateRoom(database, roomCode, mutate) {
  const code = validateRoomCode(roomCode);
  const engineRef = database.ref(`gameEngine/${code}`);
  let failure = null;
  let result;
  let previous;
  const transaction = await engineRef.transaction(
    (current) => {
      if (!current) {
        failure = 'Room not found or has expired.';
        return undefined;
      }
      previous = clone(current);
      const next = clone(current);
      result = mutate(next);
      if (result?.abort) {
        failure = result.error || null;
        return undefined;
      }
      next.version = Number(current.version || 0) + 1;
      next.lastActivityAtMs = Date.now();
      next.updatedAt = new Date(next.lastActivityAtMs).toISOString();
      return next;
    },
    undefined,
    false
  );

  if (!transaction.committed) {
    if (failure) throw new HttpError(failure === 'Room not found or has expired.' ? 404 : 409, failure);
    return { engine: transaction.snapshot.val(), result: null, skipped: true };
  }

  const engine = transaction.snapshot.val();
  await publishEngine(database, previous, engine);
  return { engine, result, skipped: false };
}

export async function createRoom(database, user, input) {
  const roomName = String(input.roomName || '').trim();
  if (roomName.length < 2 || roomName.length > 40) {
    throw new HttpError(400, 'Room name must be between 2 and 40 characters.');
  }

  const maxPlayers = Number(input.maxPlayers ?? 6);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 10) {
    throw new HttpError(400, 'Maximum players must be between 2 and 10.');
  }
  const difficulty = isValidDifficulty(input.difficulty) ? input.difficulty : 'mixed';
  const durationSeconds = Math.min(1800, Math.max(60, Number(input.durationSeconds) || 300));
  const displayName = String(input.hostPlayerName || user.username || 'Host').trim().slice(0, 24);
  if (displayName.length < 2) throw new HttpError(400, 'Player name must be at least 2 characters.');

  const previousRoom = (await database.ref(`userRoomIndex/${user.id}`).get()).val();
  if (previousRoom) await leaveRoom(database, user.id, previousRoom);

  let engine;
  let code;
  for (let attempt = 0; attempt < 8; attempt++) {
    code = generateRoomCode();
    const now = Date.now();
    engine = {
      version: 1,
      createdAt: new Date(now).toISOString(),
      lastActivityAtMs: now,
      room: {
        id: crypto.randomUUID(),
        roomCode: code,
        roomName,
        hostUserId: user.id,
        hostName: displayName,
        maxPlayers,
        visibility: input.visibility === 'private' ? 'private' : 'public',
        difficulty,
        durationSeconds,
        status: 'WAITING',
        createdAt: new Date(now).toISOString(),
        players: {
          [user.id]: {
            userId: user.id,
            displayName,
            avatarId: user.avatarId || 'cyber-fox',
            isReady: false,
            connectionStatus: 'connected',
            joinedAt: new Date(now).toISOString(),
          },
        },
      },
      game: null,
    };
    const created = await database.ref(`gameEngine/${code}`).transaction(
      (current) => current == null ? engine : undefined,
      undefined,
      false
    );
    if (created.committed) break;
    engine = null;
  }
  if (!engine) throw new HttpError(503, 'Could not reserve a room code. Please try again.');

  const indexRef = database.ref(`userRoomIndex/${user.id}`);
  const indexReservation = await indexRef.transaction(
    (current) => current == null ? code : undefined,
    undefined,
    false
  );
  if (!indexReservation.committed) {
    await database.ref(`gameEngine/${code}`).remove();
    throw new HttpError(409, 'You are already in another room. Leave it before creating a new one.');
  }

  await publishEngine(database, null, engine);
  return serializeRoom(engine);
}

export async function joinRoom(database, user, roomCode, playerName) {
  const code = validateRoomCode(roomCode);
  const indexRef = database.ref(`userRoomIndex/${user.id}`);
  const currentRoomCode = (await indexRef.get()).val();
  if (currentRoomCode && currentRoomCode !== code) {
    await leaveRoom(database, user.id, currentRoomCode);
  }

  const reservation = await indexRef.transaction(
    (current) => current == null || current === code ? code : undefined,
    undefined,
    false
  );
  if (!reservation.committed) {
    throw new HttpError(409, 'You are already in another room. Leave it before joining a new one.');
  }

  try {
    const { engine, result } = await mutateRoom(database, code, (next) => {
      const room = next.room;
      const existing = room.players[user.id];
      if (existing) {
        existing.connectionStatus = 'connected';
        delete existing.disconnectedAtMs;
        if (room.status === 'WAITING' && playerName) {
          existing.displayName = String(playerName).trim().slice(0, 24) || existing.displayName;
        }
        if (next.game?.players?.[user.id]?.status === 'disconnected') {
          next.game.players[user.id].status = 'active';
        }
        return { reconnected: true };
      }
      if (room.status === 'PLAYING') return { abort: true, error: 'Cannot join: this match has already started.' };
      if (room.status !== 'WAITING') return { abort: true, error: 'Cannot join: this room is not accepting players.' };
      if (Object.keys(room.players).length >= room.maxPlayers) {
        return { abort: true, error: 'Cannot join: room is already full.' };
      }

      const displayName = String(playerName || user.username || 'Player').trim().slice(0, 24);
      if (displayName.length < 2) return { abort: true, error: 'Player name must be at least 2 characters.' };
      room.players[user.id] = {
        userId: user.id,
        displayName,
        avatarId: user.avatarId || 'cyber-fox',
        isReady: false,
        connectionStatus: 'connected',
        joinedAt: new Date().toISOString(),
      };
      return { reconnected: false };
    });
    return { room: serializeRoom(engine), reconnected: result?.reconnected || false };
  } catch (error) {
    await indexRef.transaction((current) => current === code ? null : current, undefined, false);
    throw error;
  }
}

export async function setReady(database, userId, roomCode, isReady) {
  const { engine } = await mutateRoom(database, roomCode, (next) => {
    if (next.room.status !== 'WAITING') return { abort: true, error: 'Match has already started.' };
    const player = next.room.players[userId];
    if (!player) return { abort: true, error: 'Player is not in this room.' };
    player.isReady = Boolean(isReady);
    return { ok: true };
  });
  return serializeRoom(engine);
}

export async function updateRoomSettings(database, userId, roomCode, settings) {
  const { engine } = await mutateRoom(database, roomCode, (next) => {
    const room = next.room;
    if (room.hostUserId !== userId) return { abort: true, error: 'Only the Host can modify room settings.' };
    if (room.status !== 'WAITING') return { abort: true, error: 'Cannot change settings after the match has started.' };
    if (settings.roomName !== undefined) {
      const name = String(settings.roomName).trim();
      if (name.length < 2 || name.length > 40) {
        return { abort: true, error: 'Room name must be between 2 and 40 characters.' };
      }
      room.roomName = name;
    }
    if (settings.maxPlayers !== undefined) {
      const max = Number(settings.maxPlayers);
      if (!Number.isInteger(max) || max < Math.max(2, Object.keys(room.players).length) || max > 10) {
        return { abort: true, error: `Maximum players must be between ${Math.max(2, Object.keys(room.players).length)} and 10.` };
      }
      room.maxPlayers = max;
    }
    if (settings.visibility !== undefined) room.visibility = settings.visibility === 'private' ? 'private' : 'public';
    if (settings.difficulty !== undefined) {
      if (!isValidDifficulty(settings.difficulty)) return { abort: true, error: 'Choose a valid difficulty.' };
      room.difficulty = settings.difficulty;
    }
    if (settings.durationSeconds !== undefined) {
      const duration = Number(settings.durationSeconds);
      if (!Number.isInteger(duration) || duration < 60 || duration > 1800) {
        return { abort: true, error: 'Match duration must be between 60 and 1800 seconds.' };
      }
      room.durationSeconds = duration;
    }
    return { ok: true };
  });
  return serializeRoom(engine);
}

export async function kickPlayer(database, userId, roomCode, targetUserId) {
  const { engine, result } = await mutateRoom(database, roomCode, (next) => {
    const room = next.room;
    if (room.hostUserId !== userId) return { abort: true, error: 'Only the Host can remove players.' };
    if (room.status !== 'WAITING') return { abort: true, error: 'Cannot remove players after match start.' };
    if (targetUserId === userId) return { abort: true, error: 'Host cannot remove themselves.' };
    const removed = room.players[targetUserId];
    if (!removed) return { abort: true, error: 'Target player is not in this room.' };
    delete room.players[targetUserId];
    return { removed };
  });
  await database.ref(`userRoomIndex/${targetUserId}`).transaction(
    (current) => current === engine.room.roomCode ? null : current,
    undefined,
    false
  );
  return { room: serializeRoom(engine), removedPlayer: result.removed };
}

export async function leaveRoom(database, userId, requestedRoomCode) {
  const indexRef = database.ref(`userRoomIndex/${userId}`);
  const code = requestedRoomCode
    ? validateRoomCode(requestedRoomCode)
    : (await indexRef.get()).val();
  if (!code) return { room: null, closed: false };

  const engineSnapshot = await database.ref(`gameEngine/${code}`).get();
  const before = engineSnapshot.val();
  if (!before?.room?.players?.[userId]) {
    await indexRef.transaction((current) => current === code ? null : current, undefined, false);
    return { room: null, closed: false };
  }

  let closed = false;
  const { engine, result } = await mutateRoom(database, code, (next) => {
    const room = next.room;
    const leaving = room.players[userId];
    if (!leaving) return { abort: true, error: 'Player is not in this room.' };

    if (next.game?.status === 'PLAYING') {
      const player = next.game.players[userId];
      if (player && player.status !== 'eliminated') {
        player.status = 'eliminated';
        player.energy = 0;
        player.eliminatedAt = new Date().toISOString();
      }
      advanceGameClock(next, Date.now());
    }
    delete room.players[userId];

    let newHostUserId = null;
    if (room.hostUserId === userId) {
      const replacement = Object.values(room.players).find((player) => player.connectionStatus === 'connected') ||
        Object.values(room.players)[0];
      if (replacement) {
        room.hostUserId = replacement.userId;
        newHostUserId = replacement.userId;
      }
    }

    if (Object.keys(room.players).length === 0) {
      room.status = 'CANCELLED';
      closed = true;
    }
    return { leaving, newHostUserId };
  });

  await indexRef.transaction((current) => current === code ? null : current, undefined, false);

  if (closed) {
    await database.ref(`gameEngine/${code}`).remove();
    await database.ref(`rooms/${code}`).remove();
    await database.ref(`publicRooms/${code}`).remove();
    await database.ref(`roomIndex/${code}`).remove();
    await database.ref(`playerQuestions/${code}`).remove();
    await database.ref(`presence/${code}`).remove();
    return { room: null, leaving: result.leaving, closed: true, engine };
  }

  return {
    room: serializeRoom(engine),
    leaving: result.leaving,
    newHostUserId: result.newHostUserId,
    closed: false,
    completed: engine.game?.status === 'COMPLETED',
    engine,
  };
}

export async function startGame(database, userId, roomCode) {
  const nowMs = Date.now();
  const matchId = crypto.randomUUID();
  const questionSeed = randomMatchSeed();
  const { engine } = await mutateRoom(database, roomCode, (next) => {
    const room = next.room;
    if (room.hostUserId !== userId) return { abort: true, error: 'Only the Host can start the match.' };
    if (room.status !== 'WAITING') return { abort: true, error: 'Match has already started.' };
    const players = Object.values(room.players);
    if (players.length < 2) return { abort: true, error: 'At least 2 players are required to start.' };
    if (players.filter((player) => player.isReady).length < 2) {
      return { abort: true, error: 'At least 2 players must be Ready before starting.' };
    }

    room.status = 'PLAYING';
    for (const player of players) player.connectionStatus = 'connected';
    next.game = {
      matchId,
      status: 'PLAYING',
      questionSeed,
      startedAtMs: nowMs,
      endsAtMs: nowMs + room.durationSeconds * 1000,
      lastTickAtMs: nowMs,
      endReason: null,
      endedAtMs: null,
      answers: {},
      categoryBreakdownByUser: Object.fromEntries(players.map((player) => [player.userId, {}])),
      players: Object.fromEntries(players.map((player) => [
        player.userId,
        {
          userId: player.userId,
          displayName: player.displayName,
          avatarId: player.avatarId,
          energy: 100,
          energyAtQuestionStart: 100,
          score: 0,
          questionsSolved: 0,
          correctAnswers: 0,
          incorrectAnswers: 0,
          totalSolveTimeMs: 0,
          status: 'active',
          questionNumber: 1,
          questionStartedAtMs: nowMs,
          timePenaltyTicksApplied: 0,
          eliminatedAt: null,
        },
      ])),
    };
    return { ok: true };
  });
  return { room: serializeRoom(engine), match: serializeRoom(engine).game };
}

export async function answerQuestion(database, userId, roomCode, questionNumber, selectedIndex) {
  const answerNumber = Number(questionNumber);
  const selected = Number(selectedIndex);
  if (!Number.isInteger(answerNumber) || answerNumber < 1) {
    throw new HttpError(400, 'Question number is invalid.');
  }
  if (!Number.isInteger(selected) || selected < 0 || selected > 3) {
    throw new HttpError(400, 'Selected option must be between 0 and 3.');
  }
  const nowMs = Date.now();
  const { engine, result } = await mutateRoom(database, roomCode, (next) => {
    const game = next.game;
    if (!game || game.status !== 'PLAYING') return { abort: true, error: 'No active match found.' };
    const player = game.players[userId];
    if (!player) return { abort: true, error: 'You are not a participant in this match.' };
    if (player.status === 'eliminated') {
      return { abort: true, error: 'You have been eliminated and cannot answer further questions.' };
    }

    advanceGameClock(next, nowMs);
    if (game.status !== 'PLAYING') return { error: 'The match has ended.' };
    if (player.status === 'eliminated') {
      return { error: 'Your energy reached zero before this answer was received.', eliminated: true };
    }
    if (answerNumber !== player.questionNumber) {
      return { abort: true, error: 'Invalid or duplicate answer submission.' };
    }

    const question = getMatchQuestion(game.questionSeed, player.questionNumber - 1, next.room.difficulty);
    const isCorrect = selected === question.correctIndex;
    const timeTakenMs = Math.max(0, nowMs - player.questionStartedAtMs);
    const previousEnergy = player.energy;
    let energyDelta = 0;
    let scoreDelta = 0;
    if (isCorrect) {
      player.energy = Math.min(100, player.energy + 5);
      energyDelta = player.energy - previousEnergy;
      const difficultyBase = question.difficulty === 'hard' ? 20 : question.difficulty === 'medium' ? 15 : 10;
      scoreDelta = difficultyBase + Math.max(0, 10 - Math.floor(timeTakenMs / 2000));
      player.score += scoreDelta;
      player.correctAnswers++;
    } else {
      player.energy = Math.max(0, player.energy - 5);
      energyDelta = player.energy - previousEnergy;
      player.incorrectAnswers++;
    }

    player.questionsSolved++;
    player.totalSolveTimeMs += timeTakenMs;
    const categoryStats = game.categoryBreakdownByUser[userId];
    const category = categoryStats[question.category] || { attempted: 0, correct: 0, totalTimeMs: 0 };
    category.attempted++;
    if (isCorrect) category.correct++;
    category.totalTimeMs += timeTakenMs;
    categoryStats[question.category] = category;

    if (!game.answers[userId]) game.answers[userId] = {};
    game.answers[userId][answerNumber] = {
      questionId: question.id,
      selectedIndex: selected,
      isCorrect,
      timeTakenMs,
      scoreDelta,
      energyDelta,
      answeredAtMs: nowMs,
    };

    if (player.energy === 0) {
      player.status = 'eliminated';
      player.eliminatedAt = new Date(nowMs).toISOString();
    } else {
      player.questionNumber++;
      player.questionStartedAtMs = nowMs;
      player.energyAtQuestionStart = player.energy;
      player.timePenaltyTicksApplied = 0;
    }

    advanceGameClock(next, nowMs);
    return {
      isCorrect,
      selectedIndex: selected,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      energyDelta,
      scoreDelta,
      energy: player.energy,
      score: player.score,
      timeTakenMs,
      questionNumber: answerNumber,
    };
  });

  return {
    room: serializeRoom(engine),
    result,
    error: result?.error || null,
    completed: engine.game?.status === 'COMPLETED',
    engine,
  };
}

export async function heartbeat(database, userId, roomCode) {
  const code = validateRoomCode(roomCode);
  const presence = (await database.ref(`presence/${code}`).get()).val() || {};
  const nowMs = Date.now();
  const { engine, skipped } = await mutateRoom(database, code, (next) => {
    if (!next.room.players[userId]) return { abort: true, error: 'Player is not in this room.' };
    const game = next.game;
    const room = next.room;
    let presenceChanged = false;
    for (const player of Object.values(room.players)) {
      const online = presence[player.userId] === true;
      if (online && player.connectionStatus !== 'connected') {
        presenceChanged = true;
        player.connectionStatus = 'connected';
        delete player.disconnectedAtMs;
        const gamePlayer = game?.players?.[player.userId];
        if (gamePlayer?.status === 'disconnected' && gamePlayer.energy > 0) gamePlayer.status = 'active';
      } else if (!online && player.connectionStatus !== 'disconnected') {
        presenceChanged = true;
        player.connectionStatus = 'disconnected';
        player.disconnectedAtMs = nowMs;
        const gamePlayer = game?.players?.[player.userId];
        if (gamePlayer?.status === 'active') gamePlayer.status = 'disconnected';
      }
    }

    const host = room.players[room.hostUserId];
    const canReplace = host?.connectionStatus !== 'connected' &&
      (room.status === 'PLAYING' || nowMs - Number(host?.disconnectedAtMs || nowMs) >= 2500);
    let hostChanged = false;
    if (canReplace) {
      const replacement = Object.values(room.players).find(
        (player) => player.userId !== room.hostUserId && player.connectionStatus === 'connected'
      );
      if (replacement) {
        room.hostUserId = replacement.userId;
        hostChanged = true;
      }
    }

    let gameChanged = false;
    if (game?.status === 'PLAYING') {
      gameChanged = advanceGameClock(next, nowMs);
    }
    if (!presenceChanged && !hostChanged && !gameChanged) {
      const lastActivityAtMs = Number(next.lastActivityAtMs || 0);
      if (game?.status === 'PLAYING' || nowMs - lastActivityAtMs < 60_000) {
        return { abort: true };
      }
    }
    next.lastHeartbeatAtMs = nowMs;
    return { ok: true };
  });

  return {
    room: engine ? serializeRoom(engine) : null,
    completed: !skipped && engine?.game?.status === 'COMPLETED',
    engine,
  };
}

export async function finalizeMatch(database, engine) {
  if (!engine?.game || engine.game.status !== 'COMPLETED') return null;
  const game = engine.game;
  const rankings = rankPlayers(game.players);
  const winner = rankings[0] || null;
  const endedAt = new Date(game.endedAtMs || Date.now()).toISOString();
  return {
    matchId: game.matchId,
    roomCode: engine.room.roomCode,
    roomName: engine.room.roomName,
    difficulty: engine.room.difficulty,
    durationSeconds: engine.room.durationSeconds,
    startedAt: new Date(game.startedAtMs).toISOString(),
    endedAt,
    endReason: game.endReason,
    winner,
    rankings,
    players: rankings.map((player) => player.userId),
    categoryBreakdownByUser: game.categoryBreakdownByUser,
  };
}

export async function getRoomSync(database, userId, roomCode) {
  const code = validateRoomCode(roomCode);
  const snapshot = await database.ref(`gameEngine/${code}`).get();
  const engine = snapshot.val();
  if (!engine || !engine.room.players?.[userId]) return { room: null, match: null, myState: null };
  const playerState = engine.game?.players?.[userId];
  const myState = engine.game?.status === 'PLAYING' && playerState?.status !== 'eliminated'
    ? {
        ...playerState,
        question: sanitizeQuestion(
          getMatchQuestion(engine.game.questionSeed, playerState.questionNumber - 1, engine.room.difficulty)
        ),
        questionStartedAtMs: playerState.questionStartedAtMs,
      }
    : null;
  if (myState) {
    delete myState.energyAtQuestionStart;
    delete myState.timePenaltyTicksApplied;
  }
  return {
    room: serializeRoom(engine),
    match: serializeRoom(engine).game,
    myState,
    engine,
  };
}

export async function listPublicRooms(database, search = '') {
  const ref = database.ref('publicRooms');
  const snapshot = await ref.get();
  const query = String(search || '').trim().toLowerCase();
  const rooms = Object.values(snapshot.val() || {})
    .filter((room) => room.status === 'waiting')
    .filter((room) => !query ||
      room.roomName.toLowerCase().includes(query) ||
      room.roomCode.toLowerCase().includes(query))
    .map(({ _version, lastActivityAtMs, ...room }) => room)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return rooms;
}

export async function cleanAbandonedPublicRooms(database) {
  const snapshot = await database.ref('roomIndex').get();
  const rooms = snapshot.val() || {};
  const nowMs = Date.now();
  const staleRooms = Object.entries(rooms)
    .filter(([, room]) => {
      const age = nowMs - Number(room.lastActivityAtMs || 0);
      return (room.status === 'WAITING' && age > 60 * 60 * 1000) ||
        (['COMPLETED', 'CANCELLED'].includes(room.status) && age > 24 * 60 * 60 * 1000);
    });
  await Promise.all(staleRooms.map(async ([code, indexedRoom]) => {
    const engineRef = database.ref(`gameEngine/${code}`);
    const current = (await engineRef.get()).val();
    if (!current) {
      await database.ref(`roomIndex/${code}`).remove();
      await database.ref(`publicRooms/${code}`).remove();
      return;
    }
    const age = nowMs - Number(current.lastActivityAtMs || 0);
    const stale = current.room.status === 'WAITING'
      ? age > 60 * 60 * 1000
      : ['COMPLETED', 'CANCELLED'].includes(current.room.status) && age > 24 * 60 * 60 * 1000;
    if (!stale || Number(current.version || 0) > Number(indexedRoom.version || 0)) return;
    const updates = {};
    for (const userId of Object.keys(current.room.players || {})) {
      updates[`userRoomIndex/${userId}`] = null;
      updates[`presence/${code}/${userId}`] = null;
    }
    updates[`gameEngine/${code}`] = null;
    updates[`rooms/${code}`] = null;
    updates[`publicRooms/${code}`] = null;
    updates[`roomIndex/${code}`] = null;
    updates[`playerQuestions/${code}`] = null;
    updates[`presence/${code}`] = null;
    await database.ref().update(updates);
  }));
}
