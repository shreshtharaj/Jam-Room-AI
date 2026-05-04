/**
 * Room Store Service (SQLite)
 * Manages persistent storage for rooms and their active status.
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Ensure data directory exists
const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'jamroom.db');
const db = new Database(dbPath);

// Initialize tables
db.exec(`
  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    isActive BOOLEAN DEFAULT 1
  );
  
  CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    roomId TEXT,
    userId TEXT,
    username TEXT,
    instrument TEXT,
    socketId TEXT,
    joinedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    leftAt DATETIME,
    FOREIGN KEY(roomId) REFERENCES rooms(id)
  );
`);

/**
 * Creates a new room
 * @param {string} roomId
 * @returns {object} The created room details
 */
const createRoom = (roomId) => {
  const stmt = db.prepare('INSERT INTO rooms (id) VALUES (?)');
  stmt.run(roomId);
  return getRoom(roomId);
};

/**
 * Gets room details by ID
 * @param {string} roomId
 */
const getRoom = (roomId) => {
  const stmt = db.prepare('SELECT * FROM rooms WHERE id = ?');
  return stmt.get(roomId);
};

/**
 * Lists active rooms with participant counts
 */
const getActiveRooms = () => {
  const stmt = db.prepare(`
    SELECT r.id, r.createdAt, COUNT(p.id) as participantCount
    FROM rooms r
    LEFT JOIN participants p ON r.id = p.roomId AND p.leftAt IS NULL
    WHERE r.isActive = 1
    GROUP BY r.id
    ORDER BY r.createdAt DESC
  `);
  return stmt.all();
};

/**
 * Adds a participant to a room
 */
const addParticipant = (roomId, userId, username, instrument, socketId) => {
  // Check if room exists
  const room = getRoom(roomId);
  if (!room) {
    // Automatically create room if it doesn't exist (e.g., custom code)
    createRoom(roomId);
  }

  // Soft delete any existing active participant with same userId in this room
  db.prepare('UPDATE participants SET leftAt = CURRENT_TIMESTAMP WHERE roomId = ? AND userId = ? AND leftAt IS NULL').run(roomId, userId);

  const stmt = db.prepare('INSERT INTO participants (roomId, userId, username, instrument, socketId) VALUES (?, ?, ?, ?, ?)');
  stmt.run(roomId, userId, username, instrument, socketId);
};

/**
 * Removes a participant from a room
 */
const removeParticipant = (socketId) => {
  const participant = db.prepare('SELECT * FROM participants WHERE socketId = ? AND leftAt IS NULL').get(socketId);
  if (participant) {
    db.prepare('UPDATE participants SET leftAt = CURRENT_TIMESTAMP WHERE socketId = ?').run(socketId);
    return participant;
  }
  return null;
};

/**
 * Gets all active participants in a room
 */
const getRoomParticipants = (roomId) => {
  const stmt = db.prepare('SELECT userId, username, instrument, socketId FROM participants WHERE roomId = ? AND leftAt IS NULL');
  return stmt.all(roomId);
};

module.exports = {
  createRoom,
  getRoom,
  getActiveRooms,
  addParticipant,
  removeParticipant,
  getRoomParticipants
};
