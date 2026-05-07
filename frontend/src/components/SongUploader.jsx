import React, { useState, useRef } from 'react';
import { uploadSong } from '../services/api';
import './SongUploader.css';

/**
 * SongUploader — Drag-and-drop file upload for practice mode.
 * Uploads a song, sends to Python for chord analysis, and returns the result.
 *
 * Props:
 *  - roomId: string
 *  - onSongLoaded: (songData) => void
 */
const SongUploader = ({ roomId, onSongLoaded }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const handleFile = async (file) => {
    if (!file) return;

    // Validate file type
    const validTypes = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/mp3', 'audio/webm', 'audio/x-wav', 'audio/mp4'];
    const validExtensions = /\.(mp3|wav|ogg|flac|webm|m4a)$/i;
    if (!validTypes.includes(file.type) && !validExtensions.test(file.name)) {
      setError('Invalid file type. Upload MP3, WAV, OGG, or FLAC.');
      return;
    }

    setIsUploading(true);
    setError('');
    setProgress('Uploading & analyzing chords...');

    try {
      const songData = await uploadSong(roomId, file);
      setProgress('');
      onSongLoaded(songData);
    } catch (err) {
      setError(err.message || 'Upload failed');
      setProgress('');
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    handleFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    handleFile(file);
  };

  return (
    <div className="song-uploader">
      <div
        className={`su-dropzone ${isDragging ? 'dragging' : ''} ${isUploading ? 'uploading' : ''}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !isUploading && fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.ogg,.flac,.webm,.m4a"
          onChange={handleFileSelect}
          style={{ display: 'none' }}
          id="song-file-input"
        />

        {isUploading ? (
          <div className="su-uploading">
            <div className="su-spinner"></div>
            <div className="su-progress-text">{progress}</div>
            <div className="su-progress-sub">Extracting chords, key, and BPM...</div>
          </div>
        ) : (
          <div className="su-prompt">
            <div className="su-icon">🎵</div>
            <div className="su-text">
              <strong>Upload a song to practice</strong>
              <span>Drag & drop or click to browse</span>
              <span className="su-formats">MP3, WAV, OGG, FLAC</span>
            </div>
          </div>
        )}
      </div>

      {error && <div className="su-error">{error}</div>}
    </div>
  );
};

export default SongUploader;
