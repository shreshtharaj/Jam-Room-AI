/**
 * Room Handler (Socket.io)
 * Manages all real-time WebSocket events:
 *  - join-room: user joins a jam session
 *  - audio-stream: relay audio to peers + forward to Python for analysis
 *  - disconnect: clean up room state
 */

const { bufferAndAnalyze, clearUserBuffer } = require('../services/audioAnalysis');
const roomStore = require('../services/roomStore');

/**
 * Registers all socket event handlers on the given Socket.io server.
 * @param {import('socket.io').Server} io
 */
const registerRoomHandlers = (io) => {
  io.on('connection', (socket) => {
    console.log(`[SOCKET] User connected: ${socket.id}`);

    // ---- Join Room ----
    socket.on('join-room', ({ roomId, userId, username, instrument }) => {
      socket.join(roomId);
      
      roomStore.addParticipant(roomId, userId, username, instrument, socket.id);

      console.log(`[SOCKET] ${username || userId} (${instrument}) joined room ${roomId}`);

      // Notify existing members
      socket.to(roomId).emit('room-joined', { userId, username, instrument });
      
      // Send current room state to the new user
      const participants = roomStore.getRoomParticipants(roomId);
      socket.emit('room-state', participants);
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
        console.log(`[SOCKET] Emitting jam-feedback to room ${data.roomId} for user ${data.userId.substring(0, 6)}`);
        io.to(data.roomId).emit('jam-feedback', analysisResult);
      }
    });

    // ---- Disconnect ----
    socket.on('disconnect', () => {
      console.log(`[SOCKET] User disconnected: ${socket.id}`);
      const participant = roomStore.removeParticipant(socket.id);
      if (participant) {
        socket.to(participant.roomId).emit('user-left', { userId: participant.userId });
        clearUserBuffer(participant.userId);
      }
    });
  });
};

module.exports = { registerRoomHandlers };
