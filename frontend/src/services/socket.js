import { io } from 'socket.io-client';

// Auto-detect backend host — use current page hostname so devices on the
// same network (phones, tablets) connect to the correct backend IP.
const BACKEND_HOST = window.location.hostname || 'localhost';
const URL = `http://${BACKEND_HOST}:3001`;

export const socket = io(URL, {
  autoConnect: false
});
