import React, { useMemo, useState, useEffect, useRef } from 'react';
import './SongPracticePanel.css';

/**
 * Format seconds to mm:ss
 */
const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * SongPracticePanel — Scrolling chord timeline with live comparison.
 *
 * Props:
 *  - songData: { filename, chords: [{time, duration, chord}], key, bpm, duration }
 *  - practiceElapsed: number — seconds since practice started
 *  - latestChordMatch: { expected, played, status } | null
 *  - chordMatchHistory: array of { expected, played, status, elapsed }
 *  - isRecording: boolean
 *  - onRemoveSong: function
 */
const SongPracticePanel = ({
  songData,
  practiceElapsed = 0,
  latestChordMatch,
  chordMatchHistory = [],
  isRecording,
  onRemoveSong
}) => {
  const timelineRef = useRef(null);
  const [matchFlash, setMatchFlash] = useState(null);

  // Flash animation for match status
  useEffect(() => {
    if (latestChordMatch && latestChordMatch.status !== 'unknown') {
      setMatchFlash(latestChordMatch);
      const timer = setTimeout(() => setMatchFlash(null), 2000);
      return () => clearTimeout(timer);
    }
  }, [latestChordMatch]);

  // Auto-scroll the chord timeline to keep current position in view
  useEffect(() => {
    if (timelineRef.current && isRecording && songData) {
      const progress = practiceElapsed / songData.duration;
      const scrollWidth = timelineRef.current.scrollWidth - timelineRef.current.clientWidth;
      timelineRef.current.scrollLeft = progress * scrollWidth;
    }
  }, [practiceElapsed, isRecording, songData]);

  // Find the current chord based on elapsed time
  const currentChordIndex = useMemo(() => {
    if (!songData?.chords) return -1;
    return songData.chords.findIndex(
      (c) => practiceElapsed >= c.time && practiceElapsed < c.time + c.duration
    );
  }, [songData, practiceElapsed]);

  const currentChord = currentChordIndex >= 0 ? songData.chords[currentChordIndex] : null;
  const nextChord = currentChordIndex >= 0 && currentChordIndex + 1 < songData.chords.length
    ? songData.chords[currentChordIndex + 1]
    : null;

  // Calculate overall accuracy
  const accuracy = useMemo(() => {
    if (chordMatchHistory.length === 0) return null;
    const validMatches = chordMatchHistory.filter(m => m.status !== 'unknown');
    if (validMatches.length === 0) return null;
    const perfect = validMatches.filter(m => m.status === 'perfect').length;
    const good = validMatches.filter(m => m.status === 'good').length;
    const score = ((perfect * 1.0 + good * 0.5) / validMatches.length) * 100;
    return Math.round(score);
  }, [chordMatchHistory]);

  const progressPercent = songData ? Math.min((practiceElapsed / songData.duration) * 100, 100) : 0;

  // Status badge config
  const statusConfig = {
    'perfect': { emoji: '🎯', label: 'Perfect!', className: 'perfect' },
    'good': { emoji: '👍', label: 'Good', className: 'good' },
    'off-key': { emoji: '⚠️', label: 'Off-Key', className: 'off-key' },
    'unknown': { emoji: '🎵', label: '...', className: 'unknown' },
  };

  return (
    <div className="song-practice-panel glass-panel">
      {/* Header */}
      <div className="spp-header">
        <div className="spp-header-left">
          <span className="spp-header-icon">🎼</span>
          <div className="spp-header-info">
            <h3 className="spp-title">Practice Mode</h3>
            <span className="spp-song-name">{songData.filename}</span>
          </div>
        </div>
        <div className="spp-header-right">
          <div className="spp-song-meta">
            <span className="spp-meta-tag">{songData.key}</span>
            <span className="spp-meta-tag">{Math.round(songData.bpm)} BPM</span>
            <span className="spp-meta-tag">{formatTime(songData.duration)}</span>
          </div>
          {!isRecording && (
            <button className="spp-remove-btn" onClick={onRemoveSong} title="Remove song">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Current Chord Display */}
      <div className="spp-current-section">
        <div className="spp-current-chord-area">
          <div className="spp-current-label">Now Playing</div>
          <div className={`spp-current-chord ${matchFlash ? `flash-${matchFlash.status}` : ''}`}>
            {currentChord ? currentChord.chord : (isRecording ? '...' : 'Press Record')}
          </div>
          {nextChord && (
            <div className="spp-next-chord">
              <span className="spp-next-label">Next:</span>
              <span className="spp-next-value">{nextChord.chord}</span>
            </div>
          )}
        </div>

        {/* Match Status Badge */}
        {matchFlash && matchFlash.status !== 'unknown' && (
          <div className={`spp-match-badge ${statusConfig[matchFlash.status].className}`}>
            <span className="spp-match-emoji">{statusConfig[matchFlash.status].emoji}</span>
            <span className="spp-match-label">{statusConfig[matchFlash.status].label}</span>
          </div>
        )}

        {/* Accuracy Score */}
        {accuracy !== null && (
          <div className="spp-accuracy">
            <div className="spp-accuracy-value">{accuracy}%</div>
            <div className="spp-accuracy-label">Accuracy</div>
          </div>
        )}
      </div>

      {/* Scrolling Chord Timeline */}
      <div className="spp-timeline-wrapper">
        <div className="spp-timeline" ref={timelineRef}>
          {songData.chords.map((chord, i) => {
            const widthPercent = (chord.duration / songData.duration) * 100;
            const isPast = practiceElapsed > chord.time + chord.duration;
            const isCurrent = i === currentChordIndex;
            const matchResult = chordMatchHistory.find(
              m => m.elapsed >= chord.time && m.elapsed < chord.time + chord.duration
            );

            return (
              <div
                key={i}
                className={`spp-chord-block ${isCurrent ? 'current' : ''} ${isPast ? 'past' : ''} ${matchResult ? `matched-${matchResult.status}` : ''}`}
                style={{ width: `${Math.max(widthPercent, 2)}%` }}
                title={`${chord.chord} at ${formatTime(chord.time)}`}
              >
                <span className="spp-chord-name">{chord.chord}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="spp-progress">
        <div className="spp-progress-track">
          <div className="spp-progress-fill" style={{ width: `${progressPercent}%` }} />
        </div>
        <div className="spp-progress-times">
          <span>{formatTime(practiceElapsed)}</span>
          <span>{formatTime(songData.duration)}</span>
        </div>
      </div>
    </div>
  );
};

export default SongPracticePanel;
