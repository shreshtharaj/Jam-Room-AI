import { io } from 'socket.io-client';
import { SOCKET_URL } from './backendConfig';

console.log('[SOCKET] Backend URL:', SOCKET_URL);

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
  // Tell socket.io to use WebSocket transport first for lower latency
  transports: ['websocket', 'polling'],
});

