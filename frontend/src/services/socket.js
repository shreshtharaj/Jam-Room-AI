import { io } from 'socket.io-client';

// Auto-detect backend host and protocol.
// On localhost: connect to http://localhost:3001 (Node HTTP)
// On network (mobile): connect to https://<ip>:3444 (Node HTTPS)
const BACKEND_HOST = window.location.hostname || 'localhost';
const isLocalhost = BACKEND_HOST === 'localhost' || BACKEND_HOST === '127.0.0.1';

const ENV_BACKEND = import.meta.env.VITE_BACKEND_URL;
const URL = ENV_BACKEND !== undefined
  ? (ENV_BACKEND || undefined)
  : isLocalhost
  ? 'http://localhost:3001'
  : `https://${BACKEND_HOST}:3444`;

console.log('[SOCKET] Connecting to:', URL);

export const socket = io(URL, {
  autoConnect: false,
  rejectUnauthorized: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
});
