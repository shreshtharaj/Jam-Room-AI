require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3001;

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'AI Jam Room Node Backend' });
});

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  socket.on('join-room', ({ roomId, userId, instrument }) => {
    socket.join(roomId);
    console.log(`${userId} (${instrument}) joined room ${roomId}`);
    socket.to(roomId).emit('room-joined', { userId, instrument });
  });

  socket.on('audio-stream', (data) => {
    // Broadcast audio to other users in the room
    socket.to(data.roomId).emit('audio-stream', {
      userId: data.userId,
      audioData: data.audioData
    });
    // Further integration: route to Python backend
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Node Server running on port ${PORT}`);
});
