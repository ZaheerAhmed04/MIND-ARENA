import { io } from 'socket.io-client';

let socketInstance = null;
let currentToken = null;

export function getSocket(token) {
  const activeToken = token || localStorage.getItem('mind_arena_token');
  if (!activeToken) return null;

  if (socketInstance && currentToken === activeToken) {
    if (!socketInstance.connected) socketInstance.connect();
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }

  const socketUrl = import.meta.env.VITE_API_URL || undefined;
  currentToken = activeToken;
  socketInstance = io(socketUrl, {
    auth: { token: activeToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
  });

  return socketInstance;
}

export function disconnectSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
    currentToken = null;
  }
}

export function emitWithAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    if (!socket) {
      return reject(new Error('Real-time connection unavailable.'));
    }
    socket.emit(event, payload, (res) => {
      if (res && res.ok === false) {
        reject(new Error(res.error || 'Operation failed.'));
      } else {
        resolve(res || { ok: true });
      }
    });
  });
}
