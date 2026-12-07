import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SEED_QUESTIONS } from '../data/questionBank.js';

export class SqliteStore {
  constructor(dbPath) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedQuestions();
  }

  initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE,
        password_hash TEXT,
        auth_provider TEXT NOT NULL DEFAULT 'guest',
        is_guest INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS player_profiles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'cyber-fox',
        bio TEXT DEFAULT '',
        sound_enabled INTEGER NOT NULL DEFAULT 1,
        preferred_difficulty TEXT NOT NULL DEFAULT 'mixed',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_profiles_username ON player_profiles(username);

      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL UNIQUE,
        room_name TEXT NOT NULL,
        host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        max_players INTEGER NOT NULL CHECK (max_players BETWEEN 2 AND 10),
        visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
        difficulty TEXT NOT NULL DEFAULT 'mixed' CHECK (difficulty IN ('easy', 'medium', 'hard', 'mixed')),
        duration_seconds INTEGER NOT NULL DEFAULT 300 CHECK (duration_seconds BETWEEN 60 AND 1800),
        status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'completed')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(room_code);
      CREATE INDEX IF NOT EXISTS idx_rooms_status_vis ON rooms(status, visibility);

      CREATE TABLE IF NOT EXISTS room_players (
        id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'cyber-fox',
        is_host INTEGER NOT NULL DEFAULT 0,
        is_ready INTEGER NOT NULL DEFAULT 0,
        connection_status TEXT NOT NULL DEFAULT 'connected',
        joined_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (room_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS questions (
        id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        subcategory TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        question_text TEXT NOT NULL,
        options_json TEXT NOT NULL,
        correct_index INTEGER NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
        explanation TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_questions_diff ON questions(difficulty);

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
        room_code TEXT NOT NULL,
        room_name TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        duration_seconds INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'in_progress',
        winner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        end_reason TEXT,
        started_at TEXT NOT NULL DEFAULT (datetime('now')),
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS match_players (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'cyber-fox',
        energy INTEGER NOT NULL DEFAULT 100,
        score INTEGER NOT NULL DEFAULT 0,
        questions_solved INTEGER NOT NULL DEFAULT 0,
        correct_answers INTEGER NOT NULL DEFAULT 0,
        incorrect_answers INTEGER NOT NULL DEFAULT 0,
        total_solve_time_ms INTEGER NOT NULL DEFAULT 0,
        rank_position INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'active',
        eliminated_at TEXT,
        UNIQUE (match_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS player_answers (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_id TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        subcategory TEXT NOT NULL DEFAULT '',
        question_number INTEGER NOT NULL,
        selected_index INTEGER NOT NULL,
        is_correct INTEGER NOT NULL,
        time_taken_ms INTEGER NOT NULL,
        energy_delta INTEGER NOT NULL,
        score_delta INTEGER NOT NULL,
        answered_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (match_id, user_id, question_number)
      );

      CREATE TABLE IF NOT EXISTS player_statistics (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        matches_played INTEGER NOT NULL DEFAULT 0,
        matches_won INTEGER NOT NULL DEFAULT 0,
        total_questions_attempted INTEGER NOT NULL DEFAULT 0,
        correct_answers INTEGER NOT NULL DEFAULT 0,
        incorrect_answers INTEGER NOT NULL DEFAULT 0,
        total_solve_time_ms INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        total_score INTEGER NOT NULL DEFAULT 0,
        category_stats_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS leaderboard (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'cyber-fox',
        rating INTEGER NOT NULL DEFAULT 1000,
        matches_won INTEGER NOT NULL DEFAULT 0,
        matches_played INTEGER NOT NULL DEFAULT 0,
        best_score INTEGER NOT NULL DEFAULT 0,
        win_rate REAL NOT NULL DEFAULT 0.0,
        rank_position INTEGER DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
  }

  seedQuestions() {
    const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM questions').get();
    if (countRow.cnt > 0) return;

    const insert = this.db.prepare(`
      INSERT INTO questions (id, category, subcategory, difficulty, question_text, options_json, correct_index, explanation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      for (const q of SEED_QUESTIONS) {
        insert.run(
          crypto.randomUUID(),
          q.category,
          q.subcategory,
          q.difficulty,
          q.questionText,
          JSON.stringify(q.options),
          q.correctIndex,
          q.explanation || ''
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // ---- Users & Profiles ----
  async createUser({ id, email = null, passwordHash = null, authProvider = 'guest', isGuest = true, username, avatarId = 'cyber-fox' }) {
    const userId = id || crypto.randomUUID();
    const profileId = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        INSERT INTO users (id, email, password_hash, auth_provider, is_guest, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(userId, email, passwordHash, authProvider, isGuest ? 1 : 0, now, now);

      this.db.prepare(`
        INSERT INTO player_profiles (id, user_id, username, avatar_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(profileId, userId, username, avatarId, now, now);

      this.db.prepare(`
        INSERT INTO player_statistics (user_id, updated_at) VALUES (?, ?)
      `).run(userId, now);

      this.db.prepare(`
        INSERT INTO leaderboard (user_id, username, avatar_id, updated_at) VALUES (?, ?, ?, ?)
      `).run(userId, username, avatarId, now);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return this.getUserWithProfileById(userId);
  }

  async getUserByEmail(email) {
    const row = this.db.prepare(`
      SELECT u.*, p.username, p.avatar_id, p.bio, p.sound_enabled, p.preferred_difficulty
      FROM users u
      JOIN player_profiles p ON p.user_id = u.id
      WHERE lower(u.email) = lower(?)
    `).get(email);
    return row ? this.mapUserRow(row) : null;
  }

  async getUserWithProfileById(userId) {
    const row = this.db.prepare(`
      SELECT u.*, p.username, p.avatar_id, p.bio, p.sound_enabled, p.preferred_difficulty
      FROM users u
      JOIN player_profiles p ON p.user_id = u.id
      WHERE u.id = ?
    `).get(userId);
    return row ? this.mapUserRow(row) : null;
  }

  mapUserRow(row) {
    return {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      authProvider: row.auth_provider,
      isGuest: Boolean(row.is_guest),
      username: row.username,
      avatarId: row.avatar_id,
      bio: row.bio || '',
      soundEnabled: Boolean(row.sound_enabled),
      preferredDifficulty: row.preferred_difficulty || 'mixed',
      createdAt: row.created_at,
    };
  }

  async updateProfile(userId, { username, avatarId, bio, soundEnabled, preferredDifficulty }) {
    const now = new Date().toISOString();
    const existing = await this.getUserWithProfileById(userId);
    if (!existing) return null;

    const nextUsername = username ?? existing.username;
    const nextAvatar = avatarId ?? existing.avatarId;
    const nextBio = bio ?? existing.bio;
    const nextSound = soundEnabled !== undefined ? (soundEnabled ? 1 : 0) : (existing.soundEnabled ? 1 : 0);
    const nextDiff = preferredDifficulty ?? existing.preferredDifficulty;

    this.db.prepare(`
      UPDATE player_profiles
      SET username = ?, avatar_id = ?, bio = ?, sound_enabled = ?, preferred_difficulty = ?, updated_at = ?
      WHERE user_id = ?
    `).run(nextUsername, nextAvatar, nextBio, nextSound, nextDiff, now, userId);

    this.db.prepare(`
      UPDATE leaderboard SET username = ?, avatar_id = ?, updated_at = ? WHERE user_id = ?
    `).run(nextUsername, nextAvatar, now, userId);

    return this.getUserWithProfileById(userId);
  }

  // ---- Questions ----
  async getQuestionsForMatch(difficulty = 'mixed', limit = 60) {
    let rows;
    if (difficulty === 'mixed') {
      rows = this.db.prepare('SELECT * FROM questions ORDER BY RANDOM() LIMIT ?').all(limit);
    } else {
      rows = this.db.prepare('SELECT * FROM questions WHERE difficulty = ? ORDER BY RANDOM() LIMIT ?').all(difficulty, limit);
      if (rows.length < limit) {
        const extra = this.db.prepare('SELECT * FROM questions WHERE difficulty != ? ORDER BY RANDOM() LIMIT ?').all(difficulty, limit - rows.length);
        rows = [...rows, ...extra];
      }
    }
    return rows.map((r) => ({
      id: r.id,
      category: r.category,
      subcategory: r.subcategory,
      difficulty: r.difficulty,
      questionText: r.question_text,
      options: JSON.parse(r.options_json),
      correctIndex: r.correct_index,
      explanation: r.explanation,
    }));
  }

  async getQuestionStats() {
    const rows = this.db.prepare(`
      SELECT category, subcategory, difficulty, COUNT(*) AS count
      FROM questions
      GROUP BY category, subcategory, difficulty
    `).all();
    return rows;
  }

  // ---- Rooms persistence ----
  async upsertRoom(room) {
    const now = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO rooms (id, room_code, room_name, host_user_id, max_players, visibility, difficulty, duration_seconds, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        room_name = excluded.room_name,
        host_user_id = excluded.host_user_id,
        max_players = excluded.max_players,
        visibility = excluded.visibility,
        difficulty = excluded.difficulty,
        duration_seconds = excluded.duration_seconds,
        status = excluded.status,
        updated_at = excluded.updated_at
    `).run(
      room.id,
      room.roomCode,
      room.roomName,
      room.hostUserId,
      room.maxPlayers,
      room.visibility,
      room.difficulty,
      room.durationSeconds,
      room.status,
      room.createdAt || now,
      now
    );
  }

  async syncRoomPlayers(roomId, players) {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM room_players WHERE room_id = ?').run(roomId);
      const insert = this.db.prepare(`
        INSERT INTO room_players (id, room_id, user_id, display_name, avatar_id, is_host, is_ready, connection_status, joined_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of players) {
        insert.run(
          crypto.randomUUID(),
          roomId,
          p.userId,
          p.displayName,
          p.avatarId,
          p.isHost ? 1 : 0,
          p.isReady ? 1 : 0,
          p.connectionStatus || 'connected',
          p.joinedAt || new Date().toISOString()
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // ---- Matches & Answers ----
  async createMatch(match) {
    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        INSERT INTO matches (id, room_id, room_code, room_name, difficulty, duration_seconds, status, started_at)
        VALUES (?, ?, ?, ?, ?, ?, 'in_progress', ?)
      `).run(
        match.id,
        match.roomId,
        match.roomCode,
        match.roomName,
        match.difficulty,
        match.durationSeconds,
        match.startedAt
      );

      const insertMp = this.db.prepare(`
        INSERT INTO match_players (id, match_id, user_id, display_name, avatar_id, energy, score, status)
        VALUES (?, ?, ?, ?, ?, 100, 0, 'active')
      `);
      for (const p of match.players) {
        insertMp.run(crypto.randomUUID(), match.id, p.userId, p.displayName, p.avatarId);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async recordAnswer(ans) {
    this.db.prepare(`
      INSERT OR IGNORE INTO player_answers
        (id, match_id, user_id, question_id, category, subcategory, question_number, selected_index, is_correct, time_taken_ms, energy_delta, score_delta, answered_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      ans.matchId,
      ans.userId,
      ans.questionId,
      ans.category,
      ans.subcategory,
      ans.questionNumber,
      ans.selectedIndex,
      ans.isCorrect ? 1 : 0,
      ans.timeTakenMs,
      ans.energyDelta,
      ans.scoreDelta,
      new Date().toISOString()
    );
  }

  async finalizeMatch({ matchId, winnerUserId, endReason, endedAt, rankings, categoryBreakdownByUser }) {
    this.db.exec('BEGIN');
    try {
      this.db.prepare(`
        UPDATE matches SET status = 'completed', winner_user_id = ?, end_reason = ?, ended_at = ?
        WHERE id = ?
      `).run(winnerUserId, endReason, endedAt, matchId);

      const updateMp = this.db.prepare(`
        UPDATE match_players
        SET energy = ?, score = ?, questions_solved = ?, correct_answers = ?, incorrect_answers = ?,
            total_solve_time_ms = ?, rank_position = ?, status = ?, eliminated_at = ?
        WHERE match_id = ? AND user_id = ?
      `);

      for (const p of rankings) {
        updateMp.run(
          p.energy,
          p.score,
          p.questionsSolved,
          p.correctAnswers,
          p.incorrectAnswers,
          p.totalSolveTimeMs,
          p.rank,
          p.status,
          p.eliminatedAt || null,
          matchId,
          p.userId
        );

        // Update player_statistics
        const statsRow = this.db.prepare('SELECT * FROM player_statistics WHERE user_id = ?').get(p.userId);
        if (statsRow) {
          const existingCat = JSON.parse(statsRow.category_stats_json || '{}');
          const userCat = categoryBreakdownByUser[p.userId] || {};
          for (const [cat, vals] of Object.entries(userCat)) {
            if (!existingCat[cat]) {
              existingCat[cat] = { attempted: 0, correct: 0, totalTimeMs: 0 };
            }
            existingCat[cat].attempted += vals.attempted;
            existingCat[cat].correct += vals.correct;
            existingCat[cat].totalTimeMs += vals.totalTimeMs;
          }

          const isWinner = p.userId === winnerUserId ? 1 : 0;
          const newPlayed = statsRow.matches_played + 1;
          const newWon = statsRow.matches_won + isWinner;
          const newAttempted = statsRow.total_questions_attempted + p.questionsSolved;
          const newCorrect = statsRow.correct_answers + p.correctAnswers;
          const newIncorrect = statsRow.incorrect_answers + p.incorrectAnswers;
          const newSolveTime = statsRow.total_solve_time_ms + p.totalSolveTimeMs;
          const newBest = Math.max(statsRow.best_score, p.score);
          const newTotalScore = statsRow.total_score + p.score;

          this.db.prepare(`
            UPDATE player_statistics
            SET matches_played = ?, matches_won = ?, total_questions_attempted = ?,
                correct_answers = ?, incorrect_answers = ?, total_solve_time_ms = ?,
                best_score = ?, total_score = ?, category_stats_json = ?, updated_at = ?
            WHERE user_id = ?
          `).run(
            newPlayed,
            newWon,
            newAttempted,
            newCorrect,
            newIncorrect,
            newSolveTime,
            newBest,
            newTotalScore,
            JSON.stringify(existingCat),
            endedAt,
            p.userId
          );

          // Update global leaderboard rating
          const lbRow = this.db.prepare('SELECT rating FROM leaderboard WHERE user_id = ?').get(p.userId);
          const prevRating = lbRow ? lbRow.rating : 1000;
          const ratingDelta = isWinner ? 25 + Math.min(15, Math.floor(p.score / 50)) : (p.rank === 2 ? 5 : -8);
          const nextRating = Math.max(100, prevRating + ratingDelta);
          const winRate = newPlayed > 0 ? Number(((newWon / newPlayed) * 100).toFixed(2)) : 0;

          this.db.prepare(`
            UPDATE leaderboard
            SET rating = ?, matches_won = ?, matches_played = ?, best_score = ?, win_rate = ?, updated_at = ?
            WHERE user_id = ?
          `).run(nextRating, newWon, newPlayed, newBest, winRate, endedAt, p.userId);
        }
      }

      // Recompute leaderboard ranks
      const orderedLb = this.db.prepare('SELECT user_id FROM leaderboard ORDER BY rating DESC, best_score DESC, matches_won DESC').all();
      const updRank = this.db.prepare('UPDATE leaderboard SET rank_position = ? WHERE user_id = ?');
      orderedLb.forEach((row, idx) => updRank.run(idx + 1, row.user_id));

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  // ---- Stats, History & Leaderboard Queries ----
  async getPlayerStats(userId) {
    const stats = this.db.prepare('SELECT * FROM player_statistics WHERE user_id = ?').get(userId);
    const lb = this.db.prepare('SELECT rating, rank_position, win_rate FROM leaderboard WHERE user_id = ?').get(userId);
    const user = await this.getUserWithProfileById(userId);
    if (!stats || !user) return null;

    const recentMatches = this.db.prepare(`
      SELECT m.id AS match_id, m.room_name, m.room_code, m.difficulty, m.started_at, m.ended_at, m.winner_user_id,
             mp.score, mp.energy, mp.questions_solved, mp.correct_answers, mp.incorrect_answers, mp.rank_position, mp.status
      FROM match_players mp
      JOIN matches m ON m.id = mp.match_id
      WHERE mp.user_id = ? AND m.status = 'completed'
      ORDER BY m.ended_at DESC
      LIMIT 20
    `).all(userId);

    const avgTimeMs = stats.total_questions_attempted > 0
      ? Math.round(stats.total_solve_time_ms / stats.total_questions_attempted)
      : 0;
    const winPercentage = stats.matches_played > 0
      ? Number(((stats.matches_won / stats.matches_played) * 100).toFixed(1))
      : 0;

    return {
      user: {
        id: user.id,
        username: user.username,
        avatarId: user.avatarId,
        isGuest: user.isGuest,
      },
      matchesPlayed: stats.matches_played,
      matchesWon: stats.matches_won,
      winPercentage,
      totalQuestionsAttempted: stats.total_questions_attempted,
      correctAnswers: stats.correct_answers,
      incorrectAnswers: stats.incorrect_answers,
      averageAnsweringTimeMs: avgTimeMs,
      bestScore: stats.best_score,
      totalScore: stats.total_score,
      rating: lb?.rating ?? 1000,
      currentRanking: lb?.rank_position ?? null,
      categoryStats: JSON.parse(stats.category_stats_json || '{}'),
      recentMatches: recentMatches.map((m) => ({
        matchId: m.match_id,
        roomName: m.room_name,
        roomCode: m.room_code,
        difficulty: m.difficulty,
        startedAt: m.started_at,
        endedAt: m.ended_at,
        won: m.winner_user_id === userId,
        score: m.score,
        energy: m.energy,
        questionsSolved: m.questions_solved,
        correctAnswers: m.correct_answers,
        incorrectAnswers: m.incorrect_answers,
        rank: m.rank_position,
        status: m.status,
      })),
    };
  }

  async getMatchHistory(userId, limit = 30) {
    const matches = this.db.prepare(`
      SELECT m.*, mp.rank_position, mp.score, mp.energy, mp.questions_solved, mp.correct_answers, mp.incorrect_answers, mp.status AS player_status
      FROM match_players mp
      JOIN matches m ON m.id = mp.match_id
      WHERE mp.user_id = ? AND m.status = 'completed'
      ORDER BY m.ended_at DESC
      LIMIT ?
    `).all(userId, limit);

    return matches.map((m) => {
      const participants = this.db.prepare(`
        SELECT user_id, display_name, avatar_id, energy, score, questions_solved, correct_answers, incorrect_answers, rank_position, status
        FROM match_players
        WHERE match_id = ?
        ORDER BY rank_position ASC
      `).all(m.id);

      return {
        matchId: m.id,
        roomName: m.room_name,
        roomCode: m.room_code,
        difficulty: m.difficulty,
        durationSeconds: m.duration_seconds,
        endReason: m.end_reason,
        startedAt: m.started_at,
        endedAt: m.ended_at,
        winnerUserId: m.winner_user_id,
        won: m.winner_user_id === userId,
        myResult: {
          rank: m.rank_position,
          score: m.score,
          energy: m.energy,
          questionsSolved: m.questions_solved,
          correctAnswers: m.correct_answers,
          incorrectAnswers: m.incorrect_answers,
          status: m.player_status,
        },
        participants: participants.map((p) => ({
          userId: p.user_id,
          displayName: p.display_name,
          avatarId: p.avatar_id,
          energy: p.energy,
          score: p.score,
          questionsSolved: p.questions_solved,
          correctAnswers: p.correct_answers,
          incorrectAnswers: p.incorrect_answers,
          rank: p.rank_position,
          status: p.status,
        })),
      };
    });
  }

  async getGlobalLeaderboard(limit = 50) {
    const rows = this.db.prepare(`
      SELECT l.*, s.best_score, s.correct_answers, s.total_questions_attempted
      FROM leaderboard l
      LEFT JOIN player_statistics s ON s.user_id = l.user_id
      ORDER BY l.rating DESC, l.best_score DESC, l.matches_won DESC
      LIMIT ?
    `).all(limit);

    return rows.map((r, i) => ({
      rank: r.rank_position || i + 1,
      userId: r.user_id,
      username: r.username,
      avatarId: r.avatar_id,
      rating: r.rating,
      matchesWon: r.matches_won,
      matchesPlayed: r.matches_played,
      winRate: r.win_rate,
      bestScore: r.best_score || 0,
      accuracy: r.total_questions_attempted > 0
        ? Number(((r.correct_answers / r.total_questions_attempted) * 100).toFixed(1))
        : 0,
    }));
  }
}
