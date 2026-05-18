/**
 * Audio Analysis Service
 * Batches raw audio chunks from users and forwards them
 * to the Python Feedback Module (FastAPI + Librosa) for analysis.
 *
 * KEY INSIGHT: MediaRecorder outputs WebM container chunks where ONLY the
 * first chunk contains the valid EBML/Segment header (init segment).
 * Subsequent chunks are bare Cluster data. We prepend the init segment
 * to every small batch we send to Python to produce a valid WebM file
 * without accumulating all chunks forever.
 */

const axios = require('axios');
const FormData = require('form-data');

const PYTHON_BACKEND_URL = process.env.PYTHON_BACKEND_URL || 'http://localhost:8000';
const CHUNKS_BEFORE_ANALYSIS = 5;       // ~1.25 seconds at 250ms per chunk

// Per-socket audio buffer store
const userAudioBuffers = {};

/**
 * Ensure audioData is a proper Node.js Buffer regardless of
 * what format Socket.io delivers.
 */
const toBuffer = (audioData) => {
  if (Buffer.isBuffer(audioData)) return audioData;
  if (audioData instanceof ArrayBuffer) return Buffer.from(audioData);
  if (audioData instanceof Uint8Array) return Buffer.from(audioData);
  if (typeof audioData === 'object' && audioData.type === 'Buffer' && Array.isArray(audioData.data)) {
    return Buffer.from(audioData.data);
  }
  return Buffer.from(audioData);
};

/**
 * Buffers an incoming audio chunk and triggers analysis
 * once enough chunks have accumulated.
 */
const bufferAndAnalyze = async (userId, audioData) => {
  if (!userId || !audioData) return null;

  if (!userAudioBuffers[userId]) {
    userAudioBuffers[userId] = { headerChunk: null, dataChunks: [], totalCount: 0, isAnalyzing: false };
  }

  const chunk = toBuffer(audioData);
  const store = userAudioBuffers[userId];

  // Detect WebM EBML header (0x1A 0x45 0xDF 0xA3)
  const isHeader = chunk.length > 4 && chunk[0] === 0x1A && chunk[1] === 0x45 && chunk[2] === 0xDF && chunk[3] === 0xA3;

  if (isHeader) {
    store.headerChunk = chunk;
    store.dataChunks = []; // Reset data chunks on new header
    console.log(`[AUDIO] User ${userId.substring(0, 6)}: initialized new WebM header (${chunk.length} bytes)`);
  } else if (!store.headerChunk) {
    // Fallback if we missed the header
    store.headerChunk = chunk;
  } else {
    store.dataChunks.push(chunk);
  }

  store.totalCount++;

  // Trigger analysis every CHUNKS_BEFORE_ANALYSIS chunks
  if (store.dataChunks.length < CHUNKS_BEFORE_ANALYSIS) {
    return null;
  }

  if (store.isAnalyzing) {
    // Drop chunks if we are falling behind to prevent stale data buildup
    return null;
  }

  store.isAnalyzing = true;

  // Build a valid WebM stream from the header + current data chunks
  const bufferToAnalyze = Buffer.concat([store.headerChunk, ...store.dataChunks]);

  console.log(`[AUDIO] User ${userId.substring(0, 6)}: sending batch of ${bufferToAnalyze.length} bytes to Python`);

  // Reset data chunks for the next batch (keep the header!)
  store.dataChunks = [];

  try {
    const formData = new FormData();
    formData.append('userId', userId);
    formData.append('sampleRate', '44100');
    formData.append('audioData', bufferToAnalyze, {
      filename: 'audio.webm',
      contentType: 'audio/webm'
    });

    const response = await axios.post(
      `${PYTHON_BACKEND_URL}/api/v1/analyze`,
      formData,
      { 
        headers: formData.getHeaders(),
        timeout: 5000 // 5 second timeout
      }
    );

    if (response.data && response.data.status === 'success') {
      return response.data.data;
    }
    return null;
  } catch (err) {
    const errDetail = err.response?.data?.message || err.message || err.code || 'Unknown error';
    console.error(`[AUDIO ERROR] User ${userId.substring(0, 6)}: ${errDetail}`);
    return null;
  } finally {
    store.isAnalyzing = false;
  }
};

/**
 * Cleans up buffers for a disconnected user.
 */
const clearUserBuffer = (userId) => {
  delete userAudioBuffers[userId];
};

module.exports = { bufferAndAnalyze, clearUserBuffer };
