require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const axios = require('axios');
const FormData = require('form-data');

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

  const userAudioBuffers = {};

  socket.on('audio-stream', async (data) => {
    // Broadcast audio to other users in the room
    socket.to(data.roomId).emit('audio-stream', {
      userId: data.userId,
      audioData: data.audioData
    });

    if (!userAudioBuffers[data.userId]) {
      userAudioBuffers[data.userId] = [];
    }
    userAudioBuffers[data.userId].push(data.audioData);

    // After ~2 seconds of audio (8 chunks of 250ms)
    if (userAudioBuffers[data.userId].length >= 8) {
      const bufferToAnalyze = Buffer.concat(userAudioBuffers[data.userId]);
      userAudioBuffers[data.userId] = []; // reset

      try {
        const formData = new FormData();
        formData.append('userId', data.userId);
        formData.append('sampleRate', 44100);
        formData.append('audioData', bufferToAnalyze, {
          filename: 'audio.webm',
          contentType: 'audio/webm'
        });

        const response = await axios.post('http://localhost:8002/api/v1/analyze', formData, {
          headers: formData.getHeaders()
        });

        if (response.data && response.data.status === 'success') {
          io.to(data.roomId).emit('jam-feedback', response.data.data);
        }
      } catch (err) {
        console.error('Error forwarding to Python:', err.message);
      }
    }
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Node Server running on port ${PORT}`);
});
