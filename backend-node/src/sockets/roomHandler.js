/**
 * Room Handler (Socket.io)
 * Manages all real-time WebSocket events:
 *  - join-room: user joins a jam session
 *  - audio-stream: relay audio to peers + forward to Python for analysis
 *  - disconnect: clean up room state
 *  - Per-user practice tracking + group synergy calculation
 */

const { bufferAndAnalyze, clearUserBuffer } = require('../services/audioAnalysis');
const roomStore = require('../services/roomStore');
const { getSongData } = require('../controllers/songController');

// ---- Per-Room Practice Stats (in-memory) ----
// Structure: { roomId: { users: { userId: { matches: [], username, instrument } }, practiceStartTime } }
const roomPracticeStats = {};

/**
 * Look up the expected chord at a given timestamp in the song timeline.
 */
const getExpectedChord = (chords, elapsed) => {
  if (!chords || chords.length === 0) return 'N/C';
  for (const entry of chords) {
    if (elapsed >= entry.time && elapsed < entry.time + entry.duration) {
      return entry.chord;
    }
  }
  return chords[chords.length - 1]?.chord || 'N/C';
};

/**
 * Compare a played chord against the expected chord.
 * Returns: "perfect", "good", or "off-key"
 */
const compareChords = (playedChord, expectedChord, songKey) => {
  if (!playedChord || !expectedChord || playedChord === 'N/C' || expectedChord === 'N/C') {
    return 'unknown';
  }
  
  const normalizeChord = (c) => c.replace(/[0-9]/g, '').trim();
  const played = normalizeChord(playedChord);
  const expected = normalizeChord(expectedChord);
  
  // Exact match
  if (played === expected) return 'perfect';
  
  // Root match (e.g., played Am7 vs expected Am)
  const playedRoot = played.replace(/m$|dim$|aug$|7$|m7$/g, '');
  const expectedRoot = expected.replace(/m$|dim$|aug$|7$|m7$/g, '');
  if (playedRoot === expectedRoot) return 'good';
  
  // Related chord in key family
  const RELATED_CHORDS = {
    'C Major': ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
    'D Major': ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim'],
    'E Major': ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim'],
    'F Major': ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim'],
    'G Major': ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'],
    'A Major': ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'G#dim'],
    'B Minor': ['Bm', 'C#dim', 'D', 'Em', 'F#m', 'G', 'A'],
    'A Minor': ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
    'D Minor': ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb', 'C'],
    'E Minor': ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'],
  };
  
  if (songKey && RELATED_CHORDS[songKey]) {
    const keyChords = RELATED_CHORDS[songKey];
    if (keyChords.includes(played)) return 'good';
  }
  
  return 'off-key';
};

/**
 * Calculate per-user accuracy stats
 */
const calcUserAccuracy = (matches) => {
  const valid = matches.filter(m => m.status !== 'unknown');
  if (valid.length === 0) return { accuracy: 0, perfect: 0, good: 0, offKey: 0, total: 0 };
  
  const perfect = valid.filter(m => m.status === 'perfect').length;
  const good = valid.filter(m => m.status === 'good').length;
  const offKey = valid.filter(m => m.status === 'off-key').length;
  const score = ((perfect * 1.0 + good * 0.5) / valid.length) * 100;
  
  // Find most missed chords
  const missedChords = {};
  valid.filter(m => m.status === 'off-key').forEach(m => {
    missedChords[m.expected] = (missedChords[m.expected] || 0) + 1;
  });
  const topMissed = Object.entries(missedChords)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([chord, count]) => ({ chord, count }));
  
  return {
    accuracy: Math.round(score),
    perfect,
    good,
    offKey,
    total: valid.length,
    topMissed
  };
};

/**
 * Calculate group synergy — how well all musicians played the correct chord at the same time
 */
const calcGroupSynergy = (roomId) => {
  const stats = roomPracticeStats[roomId];
  if (!stats) return null;
  
  const userIds = Object.keys(stats.users);
  if (userIds.length < 2) return null;
  
  // Group matches by elapsed time (round to nearest 0.5s to align)
  const timeSlots = {};
  for (const userId of userIds) {
    for (const match of stats.users[userId].matches) {
      if (match.status === 'unknown') continue;
      const slot = Math.round(match.elapsed * 2) / 2; // round to 0.5s
      if (!timeSlots[slot]) timeSlots[slot] = [];
      timeSlots[slot].push({ userId, ...match });
    }
  }
  
  // Count slots where ALL active users had a match, and how many were in sync
  let syncSlots = 0;
  let totalSlots = 0;
  
  for (const [, matches] of Object.entries(timeSlots)) {
    if (matches.length >= 2) { // At least 2 users at this time
      totalSlots++;
      const allCorrect = matches.every(m => m.status === 'perfect' || m.status === 'good');
      if (allCorrect) syncSlots++;
    }
  }
  
  const synergyPercent = totalSlots > 0 ? Math.round((syncSlots / totalSlots) * 100) : 0;
  
  // Per-user stats
  const userStats = {};
  for (const userId of userIds) {
    const u = stats.users[userId];
    userStats[userId] = {
      username: u.username,
      instrument: u.instrument,
      ...calcUserAccuracy(u.matches)
    };
  }
  
  return {
    synergyPercent,
    syncSlots,
    totalSlots,
    userCount: userIds.length,
    userStats
  };
};

/**
 * Registers all socket event handlers on the given Socket.io server.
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

      // If room has a song loaded, send it to the new joiner
      const songData = getSongData(roomId);
      if (songData) {
        socket.emit('song-loaded', songData);
      }
    });

    // ---- Practice Mode: Start/Stop Sync ----
    socket.on('practice-start', ({ roomId, startTime }) => {
      console.log(`[SOCKET] Practice started in room ${roomId}`);
      // Initialize per-room practice stats
      roomPracticeStats[roomId] = { users: {}, practiceStartTime: startTime };
      socket.to(roomId).emit('practice-start', { startTime });
    });

    socket.on('practice-stop', ({ roomId }) => {
      console.log(`[SOCKET] Practice stopped in room ${roomId}`);
      
      // Calculate final group synergy before clearing
      const synergy = calcGroupSynergy(roomId);
      if (synergy) {
        console.log(`[PRACTICE] Group synergy for ${roomId}: ${synergy.synergyPercent}%`);
        io.to(roomId).emit('practice-summary', synergy);
      }
      
      socket.to(roomId).emit('practice-stop');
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
        // 3. If room has a reference song, add chord comparison data
        const songData = getSongData(data.roomId);
        if (songData && songData.chords && analysisResult.detected_chord) {
          const practiceStartTime = data.practiceStartTime || null;
          if (practiceStartTime) {
            const elapsed = (Date.now() - practiceStartTime) / 1000;
            const expectedChord = getExpectedChord(songData.chords, elapsed);
            const matchStatus = compareChords(analysisResult.detected_chord, expectedChord, songData.key);
            
            const chordMatch = {
              expected: expectedChord,
              played: analysisResult.detected_chord,
              status: matchStatus,
              elapsed: Math.round(elapsed * 10) / 10
            };
            
            analysisResult.chordMatch = chordMatch;
            
            // Track per-user practice stats
            if (!roomPracticeStats[data.roomId]) {
              roomPracticeStats[data.roomId] = { users: {}, practiceStartTime };
            }
            const roomStats = roomPracticeStats[data.roomId];
            if (!roomStats.users[data.userId]) {
              // Look up user info from room store
              const participants = roomStore.getRoomParticipants(data.roomId);
              const user = participants.find(p => p.userId === data.userId);
              roomStats.users[data.userId] = {
                username: user?.username || 'Unknown',
                instrument: user?.instrument || 'Unknown',
                matches: []
              };
            }
            roomStats.users[data.userId].matches.push(chordMatch);
            
            // Calculate live per-user accuracy and attach to result
            const userAccuracy = calcUserAccuracy(roomStats.users[data.userId].matches);
            analysisResult.userAccuracy = userAccuracy;
            analysisResult.username = roomStats.users[data.userId].username;
            analysisResult.instrument = roomStats.users[data.userId].instrument;
          }
        }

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
