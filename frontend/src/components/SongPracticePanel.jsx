import React, { useMemo, useState, useEffect, useRef } from 'react';
import './SongPracticePanel.css';

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const INSTRUMENT_EMOJI = {
  'Guitar': '🎸', 'Bass': '🎸', 'Vocals': '🎤',
  'Drums': '🥁', 'Keys': '🎹', 'Unknown': '🎵'
};

/**
 * SongPracticePanel — Enhanced with upcoming chords, per-user accuracy, and error indicators.
 */
const SongPracticePanel = ({
  songData,
  practiceElapsed = 0,
  latestChordMatch,
  chordMatchHistory = [],
  userAccuracies = {},
  participants = [],
  isRecording,
  onRemoveSong,
  localUserId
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

  // Auto-scroll the chord timeline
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

  // Upcoming chords (next 4)
  const upcomingChords = useMemo(() => {
    if (!songData?.chords || currentChordIndex < 0) return [];
    return songData.chords.slice(currentChordIndex + 1, currentChordIndex + 5);
  }, [songData, currentChordIndex]);

  // Overall accuracy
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

      {/* Current Chord + Upcoming Queue */}
      <div className="spp-chord-display">
        <div className="spp-current-section">
          <div className="spp-current-chord-area">
            <div className="spp-current-label">NOW PLAYING</div>
            <div className={`spp-current-chord ${matchFlash ? `flash-${matchFlash.status}` : ''}`}>
              {currentChord ? currentChord.chord : (isRecording ? '...' : 'Press Record')}
            </div>
          </div>

          {/* Match Status Badge */}
          {matchFlash && matchFlash.status !== 'unknown' && (
            <div className={`spp-match-badge ${statusConfig[matchFlash.status].className}`}>
              <span className="spp-match-emoji">{statusConfig[matchFlash.status].emoji}</span>
              <span className="spp-match-label">{statusConfig[matchFlash.status].label}</span>
            </div>
          )}

          {accuracy !== null && (
            <div className="spp-accuracy">
              <div className="spp-accuracy-value">{accuracy}%</div>
              <div className="spp-accuracy-label">Accuracy</div>
            </div>
          )}
        </div>

        {/* Upcoming Chords Queue */}
        {upcomingChords.length > 0 && (
          <div className="spp-upcoming">
            <div className="spp-upcoming-label">UPCOMING</div>
            <div className="spp-upcoming-chords">
              {upcomingChords.map((chord, i) => (
                <div key={i} className={`spp-upcoming-chord ${i === 0 ? 'next' : ''}`}>
                  {chord.chord}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Last Error Indicator */}
      {matchFlash && matchFlash.status === 'off-key' && (
        <div className="spp-error-indicator">
          <span className="spp-error-icon">⚠️</span>
          <span className="spp-error-text">
            Played <strong>{matchFlash.played}</strong> — expected <strong>{matchFlash.expected}</strong>
          </span>
        </div>
      )}

      {/* Per-User Accuracy Cards */}
      {Object.keys(userAccuracies).length > 0 && isRecording && (
        <div className="spp-user-cards">
          <div className="spp-user-cards-title">Band Members Performance</div>
          <div className="spp-user-cards-grid">
            {Object.entries(userAccuracies).map(([userId, stats]) => (
              <div key={userId} className={`spp-user-card ${userId === localUserId ? 'you' : ''}`}>
                <div className="spp-user-card-header">
                  <span className="spp-user-emoji">{INSTRUMENT_EMOJI[stats.instrument] || '🎵'}</span>
                  <div className="spp-user-card-info">
                    <span className="spp-user-name">
                      {stats.username}{userId === localUserId ? ' (You)' : ''}
                    </span>
                    <span className="spp-user-instrument">{stats.instrument}</span>
                  </div>
                  <div className={`spp-user-score ${stats.accuracy >= 75 ? 'high' : stats.accuracy >= 40 ? 'mid' : 'low'}`}>
                    {stats.accuracy}%
                  </div>
                </div>
                <div className="spp-user-bar">
                  <div className="spp-bar-segment perfect" style={{ width: `${stats.total > 0 ? (stats.perfect / stats.total) * 100 : 0}%` }} />
                  <div className="spp-bar-segment good" style={{ width: `${stats.total > 0 ? (stats.good / stats.total) * 100 : 0}%` }} />
                  <div className="spp-bar-segment off-key" style={{ width: `${stats.total > 0 ? (stats.offKey / stats.total) * 100 : 0}%` }} />
                </div>
                <div className="spp-user-counts">
                  <span className="spp-count perfect">🎯 {stats.perfect}</span>
                  <span className="spp-count good">👍 {stats.good}</span>
                  <span className="spp-count off-key">⚠️ {stats.offKey}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
