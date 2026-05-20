import { io } from 'socket.io-client';

// Auto-detect the correct Socket.io server URL.
//
// Case 1: localhost:5173 (Vite dev)         → http://localhost:3001
// Case 2: <ip>:3444      (Node HTTPS proxy) → https://<ip>:3444  (same server the page came from)
// Case 3: <ip>:5173      (Vite on network)  → https://<ip>:3444
const BACKEND_HOST = window.location.hostname || 'localhost';
const BACKEND_PORT = window.location.port;
const isLocalhost = BACKEND_HOST === 'localhost' || BACKEND_HOST === '127.0.0.1';

// When served from the Node HTTPS proxy (port 3444), the socket server is the same host.
// Explicitly pass the full URL so socket.io doesn't guess the wrong port.
const BACKEND_URL = isLocalhost
  ? 'http://localhost:3001'
  : `https://${BACKEND_HOST}:3444`;

console.log('[SOCKET] Backend URL:', BACKEND_URL);

export const socket = io(BACKEND_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
  // Tell socket.io to use WebSocket transport first for lower latency
  transports: ['websocket', 'polling'],
});

