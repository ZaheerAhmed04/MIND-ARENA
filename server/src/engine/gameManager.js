import crypto from 'node:crypto';
import { generateProceduralQuestion } from '../data/proceduralQuestions.js';

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class GameManager {
  constructor(store, io) {
    this.store = store;
    this.io = io;
    this.rooms = new Map(); // roomCode -> RoomState
    this.matches = new Map(); // roomCode -> MatchState
    this.userToRoom = new Map(); // userId -> roomCode
    this.userSockets = new Map(); // userId -> Set<socketId>
    this.disconnectTimers = new Map(); // userId -> Timeout
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  // ---- Socket Tracking ----
  registerSocket(userId, socketId) {
    if (!this.userSockets.has(userId)) {
      this.userSockets.set(userId, new Set());
    }
    this.userSockets.get(userId).add(socketId);

    const timer = this.disconnectTimers.get(userId);
    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(userId);
    }
  }

  unregisterSocket(userId, socketId) {
    const set = this.userSockets.get(userId);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) {
        this.userSockets.delete(userId);
        return true; // user has no active sockets left
      }
    }
    return false;
  }

  emitToUser(userId, event, payload) {
    if (!this.io) return;
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    for (const sid of sockets) {
      this.io.to(sid).emit(event, payload);
    }
  }

  // ---- Room Serialization (safe for all room members) ----
  serializeRoom(room) {
    const players = Array.from(room.players.values()).map((p) => ({
      userId: p.userId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      isHost: p.userId === room.hostUserId,
      isReady: p.isReady,
      connectionStatus: p.connectionStatus,
      joinedAt: p.joinedAt,
    }));

    return {
      id: room.id,
      roomCode: room.roomCode,
      roomName: room.roomName,
      hostUserId: room.hostUserId,
      hostName: room.players.get(room.hostUserId)?.displayName || room.hostName,
      maxPlayers: room.maxPlayers,
      visibility: room.visibility,
      difficulty: room.difficulty,
      durationSeconds: room.durationSeconds,
      status: room.status,
      players,
      readyCount: players.filter((p) => p.isReady).length,
      createdAt: room.createdAt,
    };
  }

  getPublicRooms(search = '') {
    const q = String(search || '').trim().toLowerCase();
    const list = [];
    for (const room of this.rooms.values()) {
      if (room.visibility !== 'public') continue;
      if (q && !room.roomName.toLowerCase().includes(q) && !room.roomCode.toLowerCase().includes(q)) {
        continue;
      }
      list.push({
        id: room.id,
        roomCode: room.roomCode,
        roomName: room.roomName,
        hostName: room.players.get(room.hostUserId)?.displayName || room.hostName,
        playerCount: room.players.size,
        maxPlayers: room.maxPlayers,
        difficulty: room.difficulty,
        durationSeconds: room.durationSeconds,
        status: room.status,
        createdAt: room.createdAt,
      });
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  // ---- Room Lifecycle ----
  async createRoom({ user, roomName, maxPlayers, visibility, difficulty, durationSeconds, hostPlayerName }) {
    const cleanName = String(roomName || '').trim();
    if (cleanName.length < 2 || cleanName.length > 40) {
      throw new Error('Room name must be between 2 and 40 characters.');
    }

    const maxP = Number(maxPlayers);
    if (!Number.isInteger(maxP) || maxP < 2 || maxP > 10) {
      throw new Error('Maximum players must be between 2 and 10.');
    }

    const vis = visibility === 'private' ? 'private' : 'public';
    const diff = ['easy', 'medium', 'hard', 'mixed'].includes(difficulty) ? difficulty : 'mixed';
    const dur = Math.min(1800, Math.max(60, Number(durationSeconds) || 300));
    const displayName = String(hostPlayerName || user.username || 'Host').trim().slice(0, 24) || user.username;

    // Leave any previous waiting room
    const prevCode = this.userToRoom.get(user.id);
    if (prevCode) {
      await this.leaveRoom({ roomCode: prevCode, userId: user.id });
    }

    const roomCode = this.generateRoomCode();
    const room = {
      id: crypto.randomUUID(),
      roomCode,
      roomName: cleanName,
      hostUserId: user.id,
      hostName: displayName,
      maxPlayers: maxP,
      visibility: vis,
      difficulty: diff,
      durationSeconds: dur,
      status: 'waiting',
      players: new Map(),
      createdAt: new Date().toISOString(),
    };

    room.players.set(user.id, {
      userId: user.id,
      displayName,
      avatarId: user.avatarId || 'cyber-fox',
      isHost: true,
      isReady: false,
      connectionStatus: 'connected',
      joinedAt: new Date().toISOString(),
    });

    this.rooms.set(roomCode, room);
    this.userToRoom.set(user.id, roomCode);

    await this.store.upsertRoom(room);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));

    return this.serializeRoom(room);
  }

  async joinRoom({ user, roomCode, playerName }) {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      throw new Error('Room not found or has expired.');
    }

    const existingPlayer = room.players.get(user.id);
    if (existingPlayer) {
      // Handle seamless reconnect / sync without creating duplicate player entries
      existingPlayer.connectionStatus = 'connected';
      if (playerName && room.status === 'waiting') {
        existingPlayer.displayName = String(playerName).trim().slice(0, 24) || existingPlayer.displayName;
      }
      this.userToRoom.set(user.id, code);
      await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));
      return { room: this.serializeRoom(room), reconnected: true };
    }

    if (room.status === 'in_progress') {
      throw new Error('Cannot join: this match has already started.');
    }
    if (room.status === 'completed') {
      throw new Error('Cannot join: this room has already completed its match.');
    }
    if (room.players.size >= room.maxPlayers) {
      throw new Error('Cannot join: room is already full.');
    }

    // Leave any prior room
    const prevCode = this.userToRoom.get(user.id);
    if (prevCode && prevCode !== code) {
      await this.leaveRoom({ roomCode: prevCode, userId: user.id });
    }

    const displayName = String(playerName || user.username || 'Player').trim().slice(0, 24) || user.username;
    room.players.set(user.id, {
      userId: user.id,
      displayName,
      avatarId: user.avatarId || 'cyber-fox',
      isHost: false,
      isReady: false,
      connectionStatus: 'connected',
      joinedAt: new Date().toISOString(),
    });

    this.userToRoom.set(user.id, code);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));

    return { room: this.serializeRoom(room), reconnected: false };
  }

  async setPlayerReady({ roomCode, userId, isReady }) {
    const room = this.rooms.get(String(roomCode || '').toUpperCase());
    if (!room) throw new Error('Room not found.');
    if (room.status !== 'waiting') throw new Error('Match has already started.');
    const player = room.players.get(userId);
    if (!player) throw new Error('Player is not in this room.');

    player.isReady = Boolean(isReady);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));
    return this.serializeRoom(room);
  }

  async updateRoomSettings({ roomCode, hostUserId, settings }) {
    const room = this.rooms.get(String(roomCode || '').toUpperCase());
    if (!room) throw new Error('Room not found.');
    if (room.hostUserId !== hostUserId) throw new Error('Only the Host can modify room settings.');
    if (room.status !== 'waiting') throw new Error('Cannot change settings after the match has started.');

    if (settings.roomName !== undefined) {
      const clean = String(settings.roomName).trim();
      if (clean.length < 2 || clean.length > 40) throw new Error('Room name must be 2–40 characters.');
      room.roomName = clean;
    }
    if (settings.maxPlayers !== undefined) {
      const mp = Number(settings.maxPlayers);
      if (!Number.isInteger(mp) || mp < Math.max(2, room.players.size) || mp > 10) {
        throw new Error(`Max players must be between ${Math.max(2, room.players.size)} and 10.`);
      }
      room.maxPlayers = mp;
    }
    if (settings.visibility !== undefined) {
      room.visibility = settings.visibility === 'private' ? 'private' : 'public';
    }
    if (settings.difficulty !== undefined && ['easy', 'medium', 'hard', 'mixed'].includes(settings.difficulty)) {
      room.difficulty = settings.difficulty;
    }
    if (settings.durationSeconds !== undefined) {
      room.durationSeconds = Math.min(1800, Math.max(60, Number(settings.durationSeconds) || 300));
    }

    await this.store.upsertRoom(room);
    return this.serializeRoom(room);
  }

  async kickPlayer({ roomCode, hostUserId, targetUserId }) {
    const code = String(roomCode || '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found.');
    if (room.hostUserId !== hostUserId) throw new Error('Only the Host can remove players.');
    if (room.status !== 'waiting') throw new Error('Cannot remove players after match start.');
    if (targetUserId === hostUserId) throw new Error('Host cannot remove themselves.');

    const removed = room.players.get(targetUserId);
    if (!removed) throw new Error('Target player not in room.');

    room.players.delete(targetUserId);
    this.userToRoom.delete(targetUserId);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));

    return { room: this.serializeRoom(room), removedPlayer: removed };
  }

  async leaveRoom({ roomCode, userId }) {
    const code = String(roomCode || '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return null;

    const leaving = room.players.get(userId);
    if (!leaving) return null;

    if (room.status === 'in_progress') {
      // Mark disconnected/forfeit in active match
      const match = this.matches.get(code);
      if (match) {
        const mp = match.players.get(userId);
        if (mp && mp.status === 'active') {
          mp.status = 'eliminated';
          mp.energy = 0;
          mp.eliminatedAt = new Date().toISOString();
          this.io?.to(code).emit('player_eliminated', {
            userId: mp.userId,
            displayName: mp.displayName,
            reason: 'left_match',
          });
          this.broadcastLeaderboard(match);
          await this.checkMatchTermination(match);
        }
      }
      room.players.delete(userId);
      this.userToRoom.delete(userId);
      if (room.hostUserId === userId && room.players.size > 0) {
        const nextHost = room.players.values().next().value;
        room.hostUserId = nextHost.userId;
        nextHost.isHost = true;
      }
      return { room: this.serializeRoom(room), leaving, closed: false };
    }

    room.players.delete(userId);
    this.userToRoom.delete(userId);

    if (room.players.size === 0) {
      room.status = 'completed';
      await this.store.upsertRoom(room);
      await this.store.syncRoomPlayers(room.id, []);
      this.rooms.delete(code);
      return { room: null, leaving, closed: true };
    }

    // Transfer host if host left
    let newHostUserId = null;
    if (room.hostUserId === userId) {
      const nextHost = room.players.values().next().value;
      room.hostUserId = nextHost.userId;
      nextHost.isHost = true;
      newHostUserId = nextHost.userId;
    }

    await this.store.upsertRoom(room);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));

    return { room: this.serializeRoom(room), leaving, closed: false, newHostUserId };
  }

  handleSocketDisconnect(userId, socketId) {
    const allClosed = this.unregisterSocket(userId, socketId);
    if (!allClosed) return;

    const code = this.userToRoom.get(userId);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;

    const rp = room.players.get(userId);
    if (rp) {
      rp.connectionStatus = 'disconnected';
    }

    if (room.status === 'in_progress') {
      const match = this.matches.get(code);
      if (match) {
        const mp = match.players.get(userId);
        if (mp && mp.status === 'active') {
          mp.status = 'disconnected';
          this.io?.to(code).emit('player_disconnected', {
            userId,
            displayName: mp.displayName,
          });
          this.broadcastLeaderboard(match);
        }
      }
      // Transfer host immediately if host disconnected mid-match
      if (room.hostUserId === userId) {
        const connectedReplacement = Array.from(room.players.values()).find(
          (p) => p.userId !== userId && p.connectionStatus === 'connected'
        );
        if (connectedReplacement) {
          room.hostUserId = connectedReplacement.userId;
          connectedReplacement.isHost = true;
          this.io?.to(code).emit('room_updated', { room: this.serializeRoom(room) });
        }
      }
      return;
    }

    // In waiting lobby: notify immediately, and transfer host if still disconnected after 2.5s
    this.io?.to(code).emit('room_updated', { room: this.serializeRoom(room) });

    if (room.status === 'waiting') {
      const timer = setTimeout(async () => {
        this.disconnectTimers.delete(userId);
        const currentRoom = this.rooms.get(code);
        if (!currentRoom || currentRoom.status !== 'waiting') return;
        const player = currentRoom.players.get(userId);
        if (!player || player.connectionStatus === 'connected') return;

        if (currentRoom.hostUserId === userId) {
          const nextHost = Array.from(currentRoom.players.values()).find(
            (p) => p.userId !== userId && p.connectionStatus === 'connected'
          );
          if (nextHost) {
            player.isHost = false;
            currentRoom.hostUserId = nextHost.userId;
            nextHost.isHost = true;
            await this.store.upsertRoom(currentRoom);
            await this.store.syncRoomPlayers(currentRoom.id, Array.from(currentRoom.players.values()));
            this.io?.to(code).emit('room_updated', {
              room: this.serializeRoom(currentRoom),
              hostTransferredTo: nextHost.userId,
            });
          }
        }
      }, 2500);
      this.disconnectTimers.set(userId, timer);
    }
  }

  handleReconnect(userId) {
    const code = this.userToRoom.get(userId);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;

    const rp = room.players.get(userId);
    if (rp) rp.connectionStatus = 'connected';

    const match = this.matches.get(code);
    if (room.status === 'in_progress' && match) {
      const mp = match.players.get(userId);
      if (mp) {
        if (mp.status === 'disconnected') {
          mp.status = mp.energy > 0 ? 'active' : 'eliminated';
        }
        this.io?.to(code).emit('player_reconnected', {
          userId,
          displayName: mp.displayName,
        });
        this.broadcastLeaderboard(match);
        return {
          room: this.serializeRoom(room),
          match: this.serializeMatchForClient(match),
          myState: this.serializePlayerPrivateState(match, mp),
        };
      }
    }

    this.io?.to(code).emit('room_updated', { room: this.serializeRoom(room) });
    return { room: this.serializeRoom(room), match: null, myState: null };
  }

  // ---- Game Engine ----
  async startGame({ roomCode, hostUserId }) {
    const code = String(roomCode || '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room not found.');
    if (room.hostUserId !== hostUserId) throw new Error('Only the Host can start the match.');
    if (room.status !== 'waiting') throw new Error('Match has already started.');
    if (room.players.size < 2) throw new Error('At least 2 players are required to start.');

    const readyCount = Array.from(room.players.values()).filter((p) => p.isReady).length;
    if (readyCount < 2) {
      throw new Error('At least 2 players must be Ready before starting.');
    }

    room.status = 'in_progress';
    await this.store.upsertRoom(room);

    const dbQuestions = await this.store.getQuestionsForMatch(room.difficulty, 80);
    const now = Date.now();
    const matchId = crypto.randomUUID();

    const match = {
      id: matchId,
      roomId: room.id,
      roomCode: room.roomCode,
      roomName: room.roomName,
      difficulty: room.difficulty,
      durationSeconds: room.durationSeconds,
      startedAtMs: now,
      startedAt: new Date(now).toISOString(),
      endsAtMs: now + room.durationSeconds * 1000,
      status: 'in_progress',
      questions: dbQuestions,
      players: new Map(),
      categoryBreakdownByUser: {},
      ticker: null,
      finalizing: false,
    };

    for (const rp of room.players.values()) {
      rp.connectionStatus = 'connected';
      match.players.set(rp.userId, {
        userId: rp.userId,
        displayName: rp.displayName,
        avatarId: rp.avatarId,
        energy: 100,
        score: 0,
        questionsSolved: 0,
        correctAnswers: 0,
        incorrectAnswers: 0,
        totalSolveTimeMs: 0,
        status: 'active',
        currentQuestionIndex: 0,
        currentQuestionStartedAtMs: now,
        timePenaltyTicksApplied: 0,
        eliminatedAt: null,
      });
      match.categoryBreakdownByUser[rp.userId] = {};
    }

    this.matches.set(code, match);

    await this.store.createMatch({
      id: match.id,
      roomId: match.roomId,
      roomCode: match.roomCode,
      roomName: match.roomName,
      difficulty: match.difficulty,
      durationSeconds: match.durationSeconds,
      startedAt: match.startedAt,
      players: Array.from(match.players.values()),
    });

    const rankings = this.computeRankings(match);

    this.io?.to(code).emit('game_started', {
      matchId: match.id,
      roomCode: match.roomCode,
      roomName: match.roomName,
      difficulty: match.difficulty,
      durationSeconds: match.durationSeconds,
      startedAtMs: match.startedAtMs,
      endsAtMs: match.endsAtMs,
      leaderboard: rankings,
    });

    // Issue Question #1 simultaneously to every player (without revealing correctIndex)
    for (const mp of match.players.values()) {
      const q = this.getQuestionAt(match, 0);
      this.emitToUser(mp.userId, 'question_started', {
        matchId: match.id,
        questionNumber: 1,
        question: this.sanitizeQuestionForClient(q),
        startedAtMs: mp.currentQuestionStartedAtMs,
      });
    }

    match.ticker = setInterval(() => {
      this.tickMatch(match).catch((err) => console.error('Match tick error:', err));
    }, 1000);

    return { match: this.serializeMatchForClient(match) };
  }

  getQuestionAt(match, index) {
    while (match.questions.length <= index) {
      const diff =
        match.difficulty === 'mixed'
          ? ['easy', 'medium', 'hard'][match.questions.length % 3]
          : match.difficulty;
      match.questions.push(generateProceduralQuestion(diff));
    }
    return match.questions[index];
  }

  sanitizeQuestionForClient(q) {
    return {
      id: q.id,
      category: q.category,
      subcategory: q.subcategory,
      difficulty: q.difficulty,
      questionText: q.questionText,
      options: q.options,
    };
  }

  serializePlayerPrivateState(match, mp) {
    const q = mp.status === 'active' ? this.getQuestionAt(match, mp.currentQuestionIndex) : null;
    return {
      userId: mp.userId,
      energy: mp.energy,
      score: mp.score,
      questionsSolved: mp.questionsSolved,
      correctAnswers: mp.correctAnswers,
      incorrectAnswers: mp.incorrectAnswers,
      status: mp.status,
      questionNumber: mp.currentQuestionIndex + 1,
      question: q ? this.sanitizeQuestionForClient(q) : null,
      questionStartedAtMs: mp.currentQuestionStartedAtMs,
    };
  }

  serializeMatchForClient(match) {
    return {
      matchId: match.id,
      roomCode: match.roomCode,
      roomName: match.roomName,
      difficulty: match.difficulty,
      durationSeconds: match.durationSeconds,
      startedAtMs: match.startedAtMs,
      endsAtMs: match.endsAtMs,
      status: match.status,
      leaderboard: this.computeRankings(match),
    };
  }

  computeRankings(match) {
    const list = Array.from(match.players.values());
    list.sort((a, b) => {
      // 1. Survival status (active/disconnected > eliminated)
      const aAlive = a.status !== 'eliminated' ? 1 : 0;
      const bAlive = b.status !== 'eliminated' ? 1 : 0;
      if (aAlive !== bAlive) return bAlive - aAlive;

      // 2. Remaining energy
      if (a.energy !== b.energy) return b.energy - a.energy;

      // 3. Total score
      if (a.score !== b.score) return b.score - a.score;

      // 4. Correct answers
      if (a.correctAnswers !== b.correctAnswers) return b.correctAnswers - a.correctAnswers;

      // 5. Time taken to solve questions (lower average solve time wins)
      const aAvg = a.questionsSolved > 0 ? a.totalSolveTimeMs / a.questionsSolved : Number.MAX_SAFE_INTEGER;
      const bAvg = b.questionsSolved > 0 ? b.totalSolveTimeMs / b.questionsSolved : Number.MAX_SAFE_INTEGER;
      return aAvg - bAvg;
    });

    return list.map((p, idx) => ({
      rank: idx + 1,
      userId: p.userId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      energy: p.energy,
      score: p.score,
      questionsSolved: p.questionsSolved,
      correctAnswers: p.correctAnswers,
      incorrectAnswers: p.incorrectAnswers,
      totalSolveTimeMs: p.totalSolveTimeMs,
      status: p.status,
      eliminatedAt: p.eliminatedAt,
    }));
  }

  broadcastLeaderboard(match) {
    const rankings = this.computeRankings(match);
    this.io?.to(match.roomCode).emit('leaderboard_updated', {
      matchId: match.id,
      leaderboard: rankings,
      serverTimeMs: Date.now(),
    });
    return rankings;
  }

  async tickMatch(match) {
    if (match.status !== 'in_progress' || match.finalizing) return;

    const now = Date.now();
    let changed = false;

    for (const mp of match.players.values()) {
      if (mp.status === 'eliminated') continue;

      const elapsedMs = now - mp.currentQuestionStartedAtMs;
      const expectedTicks = Math.floor(elapsedMs / 5000);

      if (expectedTicks > mp.timePenaltyTicksApplied) {
        const deltaTicks = expectedTicks - mp.timePenaltyTicksApplied;
        mp.timePenaltyTicksApplied = expectedTicks;
        const prevEnergy = mp.energy;
        mp.energy = Math.max(0, mp.energy - deltaTicks);
        const actualDelta = mp.energy - prevEnergy;

        if (actualDelta !== 0) {
          changed = true;
          this.io?.to(match.roomCode).emit('energy_updated', {
            userId: mp.userId,
            energy: mp.energy,
            delta: actualDelta,
            reason: 'time_decay',
          });
        }

        if (mp.energy <= 0) {
          this.markPlayerEliminated(match, mp, 'energy_depleted');
        }
      }
    }

    if (changed) {
      this.broadcastLeaderboard(match);
    }

    await this.checkMatchTermination(match, now);
  }

  markPlayerEliminated(match, mp, reason = 'energy_depleted') {
    if (mp.status === 'eliminated') return;
    mp.status = 'eliminated';
    mp.energy = 0;
    mp.eliminatedAt = new Date().toISOString();

    this.io?.to(match.roomCode).emit('player_eliminated', {
      userId: mp.userId,
      displayName: mp.displayName,
      reason,
      eliminatedAt: mp.eliminatedAt,
    });
  }

  async submitAnswer({ roomCode, userId, questionNumber, selectedIndex }) {
    const code = String(roomCode || '').toUpperCase();
    const match = this.matches.get(code);
    if (!match || match.status !== 'in_progress') {
      throw new Error('No active match found.');
    }

    const mp = match.players.get(userId);
    if (!mp) throw new Error('You are not a participant in this match.');
    if (mp.status === 'eliminated') {
      throw new Error('You have been eliminated and cannot answer further questions.');
    }

    const expectedQNum = mp.currentQuestionIndex + 1;
    if (Number(questionNumber) !== expectedQNum) {
      throw new Error(`Invalid or duplicate submission for question #${questionNumber}.`);
    }

    const sel = Number(selectedIndex);
    if (!Number.isInteger(sel) || sel < 0 || sel > 3) {
      throw new Error('Selected option must be between 0 and 3.');
    }

    const now = Date.now();
    const timeTakenMs = Math.max(0, now - mp.currentQuestionStartedAtMs);
    const question = this.getQuestionAt(match, mp.currentQuestionIndex);
    const isCorrect = sel === question.correctIndex;

    let energyDelta = 0;
    let scoreDelta = 0;
    const prevEnergy = mp.energy;

    if (isCorrect) {
      mp.energy = Math.min(100, mp.energy + 5);
      energyDelta = mp.energy - prevEnergy;
      const diffBase = question.difficulty === 'hard' ? 20 : question.difficulty === 'medium' ? 15 : 10;
      const speedBonus = Math.max(0, 10 - Math.floor(timeTakenMs / 2000));
      scoreDelta = diffBase + speedBonus;
      mp.score += scoreDelta;
      mp.correctAnswers += 1;
    } else {
      mp.energy = Math.max(0, mp.energy - 5);
      energyDelta = mp.energy - prevEnergy;
      mp.incorrectAnswers += 1;
    }

    mp.questionsSolved += 1;
    mp.totalSolveTimeMs += timeTakenMs;

    // Track category stats for post-match analytics
    const catStats = match.categoryBreakdownByUser[userId];
    if (!catStats[question.category]) {
      catStats[question.category] = { attempted: 0, correct: 0, totalTimeMs: 0 };
    }
    catStats[question.category].attempted += 1;
    if (isCorrect) catStats[question.category].correct += 1;
    catStats[question.category].totalTimeMs += timeTakenMs;

    await this.store.recordAnswer({
      matchId: match.id,
      userId,
      questionId: question.id,
      category: question.category,
      subcategory: question.subcategory,
      questionNumber: expectedQNum,
      selectedIndex: sel,
      isCorrect,
      timeTakenMs,
      energyDelta,
      scoreDelta,
    });

    // Send private result ONLY to the submitting player
    this.emitToUser(userId, 'answer_result', {
      matchId: match.id,
      questionNumber: expectedQNum,
      isCorrect,
      selectedIndex: sel,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      energyDelta,
      scoreDelta,
      energy: mp.energy,
      score: mp.score,
      timeTakenMs,
    });

    this.io?.to(code).emit('energy_updated', {
      userId: mp.userId,
      energy: mp.energy,
      delta: energyDelta,
      reason: isCorrect ? 'correct_answer' : 'wrong_answer',
    });

    if (mp.energy <= 0) {
      this.markPlayerEliminated(match, mp, 'energy_depleted');
      this.broadcastLeaderboard(match);
      await this.checkMatchTermination(match, now);
      return { eliminated: true };
    }

    this.broadcastLeaderboard(match);

    // Advance to next question for this player
    mp.currentQuestionIndex += 1;
    mp.currentQuestionStartedAtMs = now;
    mp.timePenaltyTicksApplied = 0;

    const nextQ = this.getQuestionAt(match, mp.currentQuestionIndex);
    this.emitToUser(userId, 'question_started', {
      matchId: match.id,
      questionNumber: mp.currentQuestionIndex + 1,
      question: this.sanitizeQuestionForClient(nextQ),
      startedAtMs: mp.currentQuestionStartedAtMs,
    });

    return { eliminated: false };
  }

  async checkMatchTermination(match, now = Date.now()) {
    if (match.status !== 'in_progress' || match.finalizing) return;

    const alivePlayers = Array.from(match.players.values()).filter((p) => p.status !== 'eliminated');
    let endReason = null;

    if (alivePlayers.length <= 1) {
      endReason = 'last_survivor';
    } else if (now >= match.endsAtMs) {
      endReason = 'time_expired';
    }

    if (!endReason) return;

    match.finalizing = true;
    match.status = 'completed';
    if (match.ticker) {
      clearInterval(match.ticker);
      match.ticker = null;
    }

    const rankings = this.computeRankings(match);
    const winner = rankings[0] || null;
    const endedAt = new Date().toISOString();

    const room = this.rooms.get(match.roomCode);
    if (room) {
      room.status = 'completed';
      await this.store.upsertRoom(room);
    }

    await this.store.finalizeMatch({
      matchId: match.id,
      winnerUserId: winner ? winner.userId : null,
      endReason,
      endedAt,
      rankings,
      categoryBreakdownByUser: match.categoryBreakdownByUser,
    });

    this.io?.to(match.roomCode).emit('game_finished', {
      matchId: match.id,
      roomCode: match.roomCode,
      roomName: match.roomName,
      endReason,
      endedAt,
      winner,
      rankings,
    });
  }

  async resetRoomForPlayAgain({ roomCode, userId }) {
    const code = String(roomCode || '').toUpperCase();
    const room = this.rooms.get(code);
    if (!room) throw new Error('Room no longer exists.');
    if (room.status !== 'completed') {
      return this.serializeRoom(room);
    }
    if (room.hostUserId !== userId) {
      throw new Error('Only the Host can reset the room for another match.');
    }

    this.matches.delete(code);
    room.status = 'waiting';
    for (const p of room.players.values()) {
      p.isReady = false;
    }
    await this.store.upsertRoom(room);
    await this.store.syncRoomPlayers(room.id, Array.from(room.players.values()));

    const serialized = this.serializeRoom(room);
    this.io?.to(code).emit('room_updated', { room: serialized, resetToLobby: true });
    return serialized;
  }

  cleanupAllTimers() {
    for (const match of this.matches.values()) {
      if (match.ticker) {
        clearInterval(match.ticker);
        match.ticker = null;
      }
    }
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }
}
