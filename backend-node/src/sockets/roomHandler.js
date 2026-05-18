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

// ---- Diatonic chord families per key ----
// Used in both practice-mode compareChords() and free-jam chord compatibility scoring.
const RELATED_CHORDS = {
  'C Major':  ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'],
  'D Major':  ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim'],
  'E Major':  ['E', 'F#m', 'G#m', 'A', 'B', 'C#m', 'D#dim'],
  'F Major':  ['F', 'Gm', 'Am', 'Bb', 'C', 'Dm', 'Edim'],
  'G Major':  ['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#dim'],
  'A Major':  ['A', 'Bm', 'C#m', 'D', 'E', 'F#m', 'G#dim'],
  'B Major':  ['B', 'C#m', 'D#m', 'E', 'F#', 'G#m', 'A#dim'],
  'A Minor':  ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'],
  'B Minor':  ['Bm', 'C#dim', 'D', 'Em', 'F#m', 'G', 'A'],
  'D Minor':  ['Dm', 'Edim', 'F', 'Gm', 'Am', 'Bb', 'C'],
  'E Minor':  ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D'],
  'G Minor':  ['Gm', 'Adim', 'Bb', 'Cm', 'Dm', 'Eb', 'F'],
};

// ---- Per-Room Practice Stats (in-memory) ----
// Structure: { roomId: { users: { userId: { matches: [], username, instrument } }, practiceStartTime } }
const roomPracticeStats = {};

// ---- Per-Room Latest Feedback (for live synergy) ----
// Structure: { roomId: { userId: { key, bpm, detected_chord, ... } } }
const roomLatestFeedback = {};

/**
 * Look up the expected chord at a given timestamp in the song timeline.
 * Adds a 0.5s tolerance window to prevent unfair mismatch detection.
 */
const getExpectedChordsWithTolerance = (chords, elapsed) => {
  if (!chords || chords.length === 0) return ['N/C'];
  const expected = [];
  const TOLERANCE = 0.5; // 500ms window
  for (const entry of chords) {
    if (elapsed >= entry.time - TOLERANCE && elapsed <= entry.time + entry.duration + TOLERANCE) {
      expected.push(entry.chord);
    }
  }
  return expected.length > 0 ? expected : [chords[chords.length - 1]?.chord || 'N/C'];
};

/**
 * Compare a played chord against expected chords within the tolerance window.
 * Returns: "perfect", "good", or "off-key"
 */
const compareChords = (playedChord, expectedChords, songKey) => {
  if (!playedChord || playedChord === 'N/C') return 'unknown';
  if (!Array.isArray(expectedChords) || expectedChords.length === 0) return 'unknown';
  let bestStatus = 'off-key';
  
  const normalizeChord = (c) => c.replace(/[0-9]/g, '').trim();

  const getSingleChordMatch = (played, expected) => {
    if (!expected || expected === 'N/C') return 'unknown';
    
    const p = normalizeChord(played);
    const e = normalizeChord(expected);
    
    if (p === e) return 'perfect';
    
    const pRoot = p.replace(/m$|dim$|aug$|7$|m7$/g, '');
    const eRoot = e.replace(/m$|dim$|aug$|7$|m7$/g, '');
    if (pRoot === eRoot) return 'good';
    
    if (songKey && RELATED_CHORDS[songKey]) {
      if (RELATED_CHORDS[songKey].includes(p)) return 'good';
    }
    
    return 'off-key';
  };

  for (const exp of expectedChords) {
    const status = getSingleChordMatch(playedChord, exp);
    if (status === 'perfect') return 'perfect';
    if (status === 'good') bestStatus = 'good';
  }
  
  return bestStatus;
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
 * Calculate live synergy — real-time coordination score for the room.
 * Practice mode: chord accuracy + tempo accuracy + group alignment.
 * Free jam mode: key agreement + tempo sync + chord compatibility.
 */
const calcLiveSynergy = (roomId) => {
  const feedbacks = roomLatestFeedback[roomId];
  if (!feedbacks) return null;
  const userIds = Object.keys(feedbacks);
  if (userIds.length === 0) return null;

  const songData = getSongData(roomId);
  const stats = roomPracticeStats[roomId];

  // === PRACTICE MODE (with song) ===
  if (songData && stats) {
    const statUserIds = Object.keys(stats.users).filter(id => (feedbacks[id]?.onset_strength?.[1] || 0) > 0.02);
    if (statUserIds.length === 0) return { percent: 0, userCount: userIds.length, mode: 'practice' };

    const WINDOW = 15;
    let totalChecks = 0, weightedCorrect = 0;

    for (const uid of statUserIds) {
      const recent = stats.users[uid].matches.slice(-WINDOW);
      for (const m of recent) {
        if (m.status === 'unknown') continue;
        totalChecks++;
        if (m.status === 'perfect') weightedCorrect += 1.0;
        else if (m.status === 'good') weightedCorrect += 0.65;
      }
    }
    const chordAccuracy = totalChecks > 0 ? (weightedCorrect / totalChecks) * 100 : 50;

    // Tempo accuracy vs song BPM
    let tempoAccuracy = 100;
    if (songData.bpm > 0) {
      const bpms = userIds.map(id => feedbacks[id]?.bpm).filter(b => b > 0);
      if (bpms.length > 0) {
        const avgDev = bpms.reduce((s, b) => s + Math.abs(b - songData.bpm) / songData.bpm, 0) / bpms.length;
        tempoAccuracy = Math.max(0, (1 - avgDev * 3)) * 100;
      }
    }

    // Group alignment (multi-user)
    let groupScore = chordAccuracy;
    if (statUserIds.length >= 2) {
      const timeSlots = {};
      for (const uid of statUserIds) {
        for (const m of stats.users[uid].matches.slice(-WINDOW)) {
          if (m.status === 'unknown') continue;
          const slot = Math.round(m.elapsed * 2) / 2;
          if (!timeSlots[slot]) timeSlots[slot] = [];
          timeSlots[slot].push(m);
        }
      }
      let syncSlots = 0, totalSlots = 0;
      for (const matches of Object.values(timeSlots)) {
        if (matches.length >= 2) {
          totalSlots++;
          if (matches.every(m => m.status === 'perfect' || m.status === 'good')) syncSlots++;
        }
      }
      groupScore = totalSlots > 0 ? (syncSlots / totalSlots) * 100 : chordAccuracy;
    }

    const hasGroup = statUserIds.length >= 2;
    const percent = hasGroup
      ? Math.round(chordAccuracy * 0.3 + groupScore * 0.4 + tempoAccuracy * 0.3)
      : Math.round(chordAccuracy * 0.6 + tempoAccuracy * 0.4);

    return { percent: Math.min(100, Math.max(0, percent)), userCount: userIds.length, mode: 'practice' };
  }

  // === FREE JAM (no song) ===
  const activeUserIds = userIds.filter(id => (feedbacks[id]?.onset_strength?.[1] || 0) > 0.02);
  if (activeUserIds.length < 2) return { percent: 0, userCount: activeUserIds.length, mode: 'solo' };

  const users = activeUserIds.map(id => feedbacks[id]).filter(Boolean);

  // Key agreement
  const keys = users.map(f => f.key).filter(k => k && k !== 'Unknown');
  let keyScore = 50;
  if (keys.length >= 2) {
    const kc = {};
    keys.forEach(k => { kc[k] = (kc[k] || 0) + 1; });
    keyScore = (Math.max(...Object.values(kc)) / keys.length) * 100;
  }

  // Tempo agreement
  const bpms = users.map(f => f.bpm).filter(b => b > 0);
  let tempoScore = 50;
  if (bpms.length >= 2) {
    const avg = bpms.reduce((a, b) => a + b, 0) / bpms.length;
    const cv = Math.sqrt(bpms.reduce((s, b) => s + (b - avg) ** 2, 0) / bpms.length) / avg;
    tempoScore = Math.max(0, (1 - cv * 4)) * 100;
  }

  // Chord compatibility
  const dominantKey = keys.length > 0
    ? Object.entries(keys.reduce((a, k) => { a[k] = (a[k]||0)+1; return a; }, {})).sort((a,b) => b[1]-a[1])[0][0]
    : null;
  let chordScore = 50;
  if (dominantKey && RELATED_CHORDS[dominantKey]) {
    const familyChords = RELATED_CHORDS[dominantKey];
    const chords = users.map(f => f.detected_chord).filter(c => c && c !== 'N/C' && c !== 'N/A');
    if (chords.length > 0) {
      const norm = c => c.replace(/[0-9]/g, '').trim();
      const compat = chords.filter(c => familyChords.some(fc => norm(fc) === norm(c)));
      chordScore = (compat.length / chords.length) * 100;
    }
  }

  const percent = Math.round(keyScore * 0.4 + tempoScore * 0.3 + chordScore * 0.3);
  return { percent: Math.min(100, Math.max(0, percent)), userCount: userIds.length, mode: 'freeJam' };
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
      const reqTimestamp = Date.now();
      
      // 1. Relay audio to other users in the room (peer broadcast)
      socket.to(data.roomId).emit('audio-stream', {
        userId: data.userId,
        audioData: data.audioData
      });

      // 2. Buffer and forward to Python for AI analysis
      const analysisResult = await bufferAndAnalyze(data.userId, data.audioData);
      if (analysisResult) {
        
        // Prevent out-of-order packets and state races
        if (!roomLatestFeedback[data.roomId]) roomLatestFeedback[data.roomId] = {};
        const prevFeedback = roomLatestFeedback[data.roomId][data.userId];
        const lastTs = prevFeedback?.timestamp || 0;
        
        if (reqTimestamp < lastTs) {
          return; // Out of order packet, discard
        }
        
        analysisResult.timestamp = reqTimestamp;
        
        // Temporal smoothing for chord (hold previous chord if N/C and within 1s)
        if (analysisResult.detected_chord === 'N/C' && prevFeedback && prevFeedback.detected_chord !== 'N/C') {
          if (reqTimestamp - prevFeedback.timestamp < 1000) {
            analysisResult.detected_chord = prevFeedback.detected_chord;
          }
        }
        
        // BPM Rolling average with spike rejection:
        // A jump of >50 BPM in one analysis window is almost certainly
        // a librosa tempo-halving/doubling artifact on a short clip.
        const prevBpms = prevFeedback?.bpmHistory || [];
        if (analysisResult.bpm > 0) {
          const lastValidBpm = prevBpms.length > 0 ? prevBpms[prevBpms.length - 1] : analysisResult.bpm;
          const isSpike = Math.abs(analysisResult.bpm - lastValidBpm) > 50;
          const bpmToAdd = isSpike ? lastValidBpm : analysisResult.bpm; // hold last if spike
          const validBpms = [...prevBpms, bpmToAdd].slice(-3); // keep last 3 samples
          analysisResult.bpm = Math.round((validBpms.reduce((a, b) => a + b, 0) / validBpms.length) * 10) / 10;
          analysisResult.bpmHistory = validBpms;
        } else {
          analysisResult.bpmHistory = prevBpms;
        }

        // 3. If room has a reference song, add chord comparison data
        const songData = getSongData(data.roomId);
        if (songData && songData.chords && analysisResult.detected_chord) {
          const practiceStartTime = data.practiceStartTime || null;
          if (practiceStartTime) {
            const elapsed = (Date.now() - practiceStartTime) / 1000;
            const expectedChords = getExpectedChordsWithTolerance(songData.chords, elapsed);
            const matchStatus = compareChords(analysisResult.detected_chord, expectedChords, songData.key);
            
            const chordMatch = {
              expected: expectedChords[0], // Display the primary active chord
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

        // Store latest feedback and emit live synergy
        if (!roomLatestFeedback[data.roomId]) roomLatestFeedback[data.roomId] = {};
        roomLatestFeedback[data.roomId][data.userId] = analysisResult;
        const liveSynergy = calcLiveSynergy(data.roomId);
        if (liveSynergy) {
          io.to(data.roomId).emit('synergy-update', liveSynergy);
        }
      }
    });

    // ---- Disconnect ----
    socket.on('disconnect', () => {
      console.log(`[SOCKET] User disconnected: ${socket.id}`);
      const participant = roomStore.removeParticipant(socket.id);
      if (participant) {
        socket.to(participant.roomId).emit('user-left', { userId: participant.userId });
        clearUserBuffer(participant.userId);
        // Clean up synergy tracking
        if (roomLatestFeedback[participant.roomId]) {
          delete roomLatestFeedback[participant.roomId][participant.userId];
        }
      }
    });
  });
};

module.exports = { registerRoomHandlers };
