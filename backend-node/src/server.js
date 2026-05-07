/**
 * AI Jam Room — Node.js Processing Engine
 * Entry point: sets up Express, Socket.io, and mounts modular handlers.
 * 
 * Runs HTTP on port 3001 (for localhost/desktop).
 * Runs HTTPS on port 3444 (for network/mobile mic access).
 * The HTTPS server also proxies the Vite dev server so mobile
 * devices can access the React app over a secure context.
 */

require('dotenv').config();
const express = require('express');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');
const cors = require('cors');
const { createProxyMiddleware } = require('http-proxy-middleware');
const multer = require('multer');

const { registerHealthRoutes } = require('./controllers/healthController');
const { registerRoomRoutes } = require('./controllers/roomController');
const { registerSongRoutes } = require('./controllers/songController');
const { registerRoomHandlers } = require('./sockets/roomHandler');

// ---- File Upload Config (multer) ----
const uploadsDir = path.resolve(__dirname, '../data/uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
const upload = multer({
  dest: uploadsDir,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB max
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/mp3', 'audio/webm', 'audio/x-wav', 'audio/mp4'];
    if (allowedTypes.includes(file.mimetype) || file.originalname.match(/\.(mp3|wav|ogg|flac|webm|m4a)$/i)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only audio files are allowed.'));
    }
  }
});

// ---- Express App (shared for API routes) ----
const app = express();
app.use(cors());
app.use(express.json());
app.use(upload.single('audioFile')); // Global multer middleware for song uploads

registerHealthRoutes(app);
registerRoomRoutes(app);

// ---- HTTP Server (localhost/desktop) ----
const PORT = process.env.PORT || 3001;
const HOST = '0.0.0.0';
const httpServer = http.createServer(app);

// ---- HTTPS Server (network/mobile) ----
const certPath = path.resolve(__dirname, '../../certs/cert.pem');
const keyPath = path.resolve(__dirname, '../../certs/key.pem');
let httpsServer = null;
let httpsApp = null;

if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  const sslOptions = {
    key: fs.readFileSync(keyPath),
    cert: fs.readFileSync(certPath),
  };

  // Separate Express app for HTTPS that proxies Vite + serves API
  httpsApp = express();
  httpsApp.use(cors());
  httpsApp.use(express.json());

  registerHealthRoutes(httpsApp);
  registerRoomRoutes(httpsApp);

  // Proxy everything else to Vite dev server (for serving the React app over HTTPS)
  httpsApp.use(
    '/',
    createProxyMiddleware({
      target: 'http://localhost:5173',
      changeOrigin: true,
      ws: true, // proxy websockets (Vite HMR)
    })
  );

  httpsServer = https.createServer(sslOptions, httpsApp);
  console.log('[INIT] HTTPS enabled for network/mobile access');
}

// ---- Socket.io ----
const ioOptions = {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
};

const io = new Server(ioOptions);
io.attach(httpServer);
if (httpsServer) {
  io.attach(httpsServer);
}

registerRoomHandlers(io);

// Register song routes (needs io for broadcasting)
registerSongRoutes(app, io);
if (httpsApp) {
  registerSongRoutes(httpsApp, io);
}

// ---- Start Listening ----
httpServer.listen(PORT, HOST, () => {
  console.log(`Node Server (HTTP)  → http://${HOST}:${PORT}`);
});

if (httpsServer) {
  const HTTPS_PORT = parseInt(PORT) + 443; // 3444
  httpsServer.listen(HTTPS_PORT, HOST, () => {
    console.log(`Node Server (HTTPS) → https://${HOST}:${HTTPS_PORT}  ← use this on mobile`);
  });
}
