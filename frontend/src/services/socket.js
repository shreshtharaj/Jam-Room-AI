import { io } from 'socket.io-client';

// Auto-detect backend host and protocol.
// On localhost: connect to http://localhost:3001
// On network (mobile): connect to same origin (HTTPS proxy at port 3444)
const BACKEND_HOST = window.location.hostname || 'localhost';
const isLocalhost = BACKEND_HOST === 'localhost' || BACKEND_HOST === '127.0.0.1';

const URL = isLocalhost
  ? 'http://localhost:3001'
  : `${window.location.protocol}//${window.location.host}`;

export const socket = io(URL, {
  autoConnect: false,
  rejectUnauthorized: false
});
