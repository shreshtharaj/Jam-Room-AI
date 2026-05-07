/**
 * AI Jam Room — Node.js Processing Engine
 * Entry point: sets up Express, Socket.io, and mounts modular handlers.
 */

require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const { registerHealthRoutes } = require('./controllers/healthController');
const { registerRoomRoutes } = require('./controllers/roomController');
const { registerRoomHandlers } = require('./sockets/roomHandler');

// ---- Express App ----
const app = express();
app.use(cors());
app.use(express.json());

// Mount REST routes
registerHealthRoutes(app);
registerRoomRoutes(app);

// ---- HTTP + Socket.io Server ----
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Mount WebSocket handlers
registerRoomHandlers(io);

// ---- Start Listening ----
const PORT = process.env.PORT || 3001;
const HOST = '0.0.0.0'; // Bind to all interfaces for cross-device access
server.listen(PORT, HOST, () => {
  console.log(`Node Server running on http://${HOST}:${PORT}`);
});
