/**
 * Room Handler (Socket.io)
 * Manages all real-time WebSocket events:
 *  - join-room: user joins a jam session
 *  - audio-stream: relay audio to peers + forward to Python for analysis
 *  - disconnect: clean up room state
 */

const { bufferAndAnalyze, clearUserBuffer } = require('../services/audioAnalysis');

const roomUsers = {};      // roomId -> [{ userId, username, instrument, socketId }]
const socketRoomMap = {};   // socketId -> { roomId, userId, username, instrument }

/**
 * Registers all socket event handlers on the given Socket.io server.
 * @param {import('socket.io').Server} io
 */
const registerRoomHandlers = (io) => {
  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);

    // ---- Join Room ----
    socket.on('join-room', ({ roomId, userId, username, instrument }) => {
      socket.join(roomId);
      socketRoomMap[socket.id] = { roomId, userId, username, instrument };

      if (!roomUsers[roomId]) roomUsers[roomId] = [];
      // Prevent duplicate entries for the same user
      roomUsers[roomId] = roomUsers[roomId].filter(u => u.userId !== userId);
      roomUsers[roomId].push({ userId, username, instrument, socketId: socket.id });

      console.log(`${username || userId} (${instrument}) joined room ${roomId}`);

      // Notify existing members
      socket.to(roomId).emit('room-joined', { userId, username, instrument });
      // Send current room state to the new user
      socket.emit('room-state', roomUsers[roomId]);
    });

    // ---- Audio Stream ----
    socket.on('audio-stream', async (data) => {
      // 1. Relay audio to other users in the room (peer broadcast)
      socket.to(data.roomId).emit('audio-stream', {
        userId: data.userId,
        audioData: data.audioData
      });

      // 2. Buffer and forward to Python for AI analysis
      const analysisResult = await bufferAndAnalyze(data.userId, data.audioData);
      if (analysisResult) {
        io.to(data.roomId).emit('jam-feedback', analysisResult);
      }
    });

    // ---- Disconnect ----
    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
      const userData = socketRoomMap[socket.id];
      if (userData) {
        const { roomId, userId } = userData;
        if (roomUsers[roomId]) {
          roomUsers[roomId] = roomUsers[roomId].filter(u => u.socketId !== socket.id);
          socket.to(roomId).emit('user-left', { userId });
        }
        clearUserBuffer(userId);
        delete socketRoomMap[socket.id];
      }
    });
  });
};

module.exports = { registerRoomHandlers };
