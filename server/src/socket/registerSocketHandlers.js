import { verifyAuthToken } from '../auth/authService.js';

export function registerSocketHandlers(io, store, gameManager) {
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token ||
        null;
      if (!token) {
        return next(new Error('Authentication token required.'));
      }
      const payload = verifyAuthToken(token);
      const user = await store.getUserWithProfileById(payload.sub);
      if (!user) {
        return next(new Error('User not found.'));
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Invalid or expired authentication token.'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    gameManager.registerSocket(user.id, socket.id);

    // Re-attach socket to any active room the user belongs to
    const activeCode = gameManager.userToRoom.get(user.id);
    if (activeCode) {
      socket.join(activeCode);
      const synced = gameManager.handleReconnect(user.id);
      if (synced) {
        socket.emit('state_synced', synced);
      }
    }

    const reply = (cb, payload) => {
      if (typeof cb === 'function') cb(payload);
    };

    socket.on('create_room', async (data, cb) => {
      try {
        const freshUser = (await store.getUserWithProfileById(user.id)) || user;
        const room = await gameManager.createRoom({
          user: freshUser,
          roomName: data?.roomName,
          maxPlayers: data?.maxPlayers ?? 6,
          visibility: data?.visibility ?? 'public',
          difficulty: data?.difficulty ?? 'mixed',
          durationSeconds: data?.durationSeconds ?? 300,
          hostPlayerName: data?.hostPlayerName,
        });
        socket.join(room.roomCode);
        socket.emit('room_created', { room });
        io.emit('public_rooms_changed');
        reply(cb, { ok: true, room });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('join_room', async (data, cb) => {
      try {
        const freshUser = (await store.getUserWithProfileById(user.id)) || user;
        const { room, reconnected } = await gameManager.joinRoom({
          user: freshUser,
          roomCode: data?.roomCode,
          playerName: data?.playerName,
        });
        socket.join(room.roomCode);

        if (!reconnected) {
          const joinedPlayer = room.players.find((p) => p.userId === user.id);
          io.to(room.roomCode).emit('player_joined', {
            player: joinedPlayer,
            room,
          });
        }
        io.to(room.roomCode).emit('room_updated', { room });
        io.emit('public_rooms_changed');

        const synced = gameManager.handleReconnect(user.id);
        reply(cb, { ok: true, room, reconnected, synced });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('player_ready', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const room = await gameManager.setPlayerReady({
          roomCode: code,
          userId: user.id,
          isReady: data?.isReady ?? data?.ready ?? true,
        });
        io.to(room.roomCode).emit('room_updated', { room });
        reply(cb, { ok: true, room });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('update_room_settings', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const room = await gameManager.updateRoomSettings({
          roomCode: code,
          hostUserId: user.id,
          settings: data?.settings || data || {},
        });
        io.to(room.roomCode).emit('room_updated', { room });
        io.emit('public_rooms_changed');
        reply(cb, { ok: true, room });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('kick_player', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const { room, removedPlayer } = await gameManager.kickPlayer({
          roomCode: code,
          hostUserId: user.id,
          targetUserId: data?.targetUserId,
        });

        gameManager.emitToUser(removedPlayer.userId, 'kicked_from_room', {
          roomCode: room.roomCode,
          reason: 'Removed by the Host.',
        });

        // Remove target user's sockets from room
        const targetSockets = gameManager.userSockets.get(removedPlayer.userId);
        if (targetSockets) {
          for (const sid of targetSockets) {
            io.sockets.sockets.get(sid)?.leave(room.roomCode);
          }
        }

        io.to(room.roomCode).emit('player_left', {
          userId: removedPlayer.userId,
          displayName: removedPlayer.displayName,
          kicked: true,
        });
        io.to(room.roomCode).emit('room_updated', { room });
        io.emit('public_rooms_changed');
        reply(cb, { ok: true, room });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('player_left', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        if (!code) return reply(cb, { ok: true });
        socket.leave(code);
        const res = await gameManager.leaveRoom({ roomCode: code, userId: user.id });
        if (res && !res.closed && res.room) {
          io.to(code).emit('player_left', {
            userId: user.id,
            displayName: res.leaving?.displayName,
            newHostUserId: res.newHostUserId || null,
          });
          io.to(code).emit('room_updated', { room: res.room });
        }
        io.emit('public_rooms_changed');
        reply(cb, { ok: true });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('start_game', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const result = await gameManager.startGame({
          roomCode: code,
          hostUserId: user.id,
        });
        io.emit('public_rooms_changed');
        reply(cb, { ok: true, ...result });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('submit_answer', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const result = await gameManager.submitAnswer({
          roomCode: code,
          userId: user.id,
          questionNumber: data?.questionNumber,
          selectedIndex: data?.selectedIndex,
        });
        reply(cb, { ok: true, ...result });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('play_again', async (data, cb) => {
      try {
        const code = data?.roomCode || gameManager.userToRoom.get(user.id);
        const room = await gameManager.resetRoomForPlayAgain({
          roomCode: code,
          userId: user.id,
        });
        io.emit('public_rooms_changed');
        reply(cb, { ok: true, room });
      } catch (err) {
        reply(cb, { ok: false, error: err.message });
      }
    });

    socket.on('sync_state', (data, cb) => {
      const code = data?.roomCode || gameManager.userToRoom.get(user.id);
      if (!code) return reply(cb, { ok: true, room: null, match: null, myState: null });
      const room = gameManager.rooms.get(String(code).toUpperCase());
      if (!room || !room.players.has(user.id)) {
        return reply(cb, { ok: true, room: null, match: null, myState: null });
      }
      socket.join(room.roomCode);
      const match = gameManager.matches.get(room.roomCode);
      const mp = match?.players.get(user.id);
      reply(cb, {
        ok: true,
        room: gameManager.serializeRoom(room),
        match: match ? gameManager.serializeMatchForClient(match) : null,
        myState: match && mp ? gameManager.serializePlayerPrivateState(match, mp) : null,
      });
    });

    socket.on('disconnect', () => {
      gameManager.handleSocketDisconnect(user.id, socket.id);
    });
  });
}
