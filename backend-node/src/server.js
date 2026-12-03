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
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');
const multer = require('multer');

const { registerHealthRoutes } = require('./controllers/healthController');
const { registerRoomRoutes } = require('./controllers/roomController');
const { registerSongRoutes } = require('./controllers/songController');
const { registerRoomHandlers } = require('./sockets/roomHandler');

// ---- Security & Rate Limiting Config ----
const allowedOrigins = process.env.ALLOWED_ORIGINS 
  ? process.env.ALLOWED_ORIGINS.split(',').map(origin => origin.trim()).filter(Boolean)
  : [
      'http://localhost:5173',
      'https://localhost:5173',
      'http://localhost:3001',
      'https://localhost:3444',
    ];

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (curl, mobile apps, Postman)
    if (!origin) return callback(null, true);
    // Allow any 192.168.x.x (LAN phones)
    if (origin.startsWith('http://192.168.') || origin.startsWith('https://192.168.')) {
      return callback(null, true);
    }
    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
};

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // limit each IP to 200 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
});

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
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: '50mb' }));
app.use('/api/', apiLimiter);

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

  // Separate Express app for HTTPS that serves API + proxies Vite
  httpsApp = express();
  
  // Disable CSP for proxy routes as it might break Vite HMR
  httpsApp.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  }));
  httpsApp.use(cors(corsOptions));
  httpsApp.use(express.json({ limit: '50mb' }));
  httpsApp.use('/api/', apiLimiter);

  // Register ALL API routes FIRST (before the Vite proxy catch-all)
  registerHealthRoutes(httpsApp);
  registerRoomRoutes(httpsApp);

  httpsServer = https.createServer(sslOptions, httpsApp);
  console.log('[INIT] HTTPS enabled for network/mobile access');
}

// ---- Socket.io ----
const ioOptions = {
  cors: {
    origin: corsOptions.origin,
    methods: ['GET', 'POST'],
    credentials: true
  }
};

const io = new Server(ioOptions);
io.attach(httpServer);
if (httpsServer) {
  io.attach(httpsServer);
}

registerRoomHandlers(io);

// Register song routes (needs io for broadcasting)
registerSongRoutes(app, io, upload);
if (httpsApp) {
  registerSongRoutes(httpsApp, io, upload);

  // Vite proxy MUST be last — it catches all unmatched routes.
  // target must be HTTPS because Vite is also running with SSL certs.
  // secure:false bypasses the self-signed cert rejection.
  httpsApp.use(
    '/',
    createProxyMiddleware({
      target: 'https://localhost:5173',
      changeOrigin: true,
      secure: false, // allow self-signed cert from Vite
      ws: true, // proxy websockets (Vite HMR)
      on: {
        error: (err, req, res) => {
          console.error('[Proxy Error]', err.message);
          // res can be a net.Socket (WebSocket upgrade) — only call HTTP methods
          // on a real HTTP ServerResponse object.
          if (res && typeof res.writeHead === 'function' && !res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'text/plain' });
            res.end('Proxy error: Vite dev server may not be running on port 5173.');
          }
        },
      },
    })
  );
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
