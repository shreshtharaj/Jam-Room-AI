import React, { useMemo } from 'react';
import './SessionSummary.css';

/**
 * Format seconds into mm:ss
 */
const formatDuration = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Generate a human-readable AI performance summary based on stats.
 */
const generatePerformanceSummary = (stats) => {
  const parts = [];

  if (stats.duration > 0) {
    parts.push(`Your jam session lasted ${formatDuration(stats.duration)}.`);
  }

  if (stats.dominantKey && stats.dominantKey !== 'Unknown') {
    parts.push(`You primarily played in the key of ${stats.dominantKey}.`);
  }

  if (stats.avgBpm > 0) {
    if (stats.avgBpm < 90) {
      parts.push(`The tempo was a relaxed ${Math.round(stats.avgBpm)} BPM — great for soulful, melodic exploration.`);
    } else if (stats.avgBpm < 130) {
      parts.push(`You kept a solid mid-tempo groove around ${Math.round(stats.avgBpm)} BPM.`);
    } else {
      parts.push(`High-energy performance at ${Math.round(stats.avgBpm)} BPM! Impressive rhythmic drive.`);
    }
  }

  if (stats.peakEnergy > 0.7) {
    parts.push('Energy levels peaked high — your intensity really came through!');
  } else if (stats.peakEnergy > 0.3) {
    parts.push('Good dynamic range in your performance. Try pushing the energy even higher next time!');
  }

  if (stats.pitchRange && stats.pitchRange.length === 2) {
    parts.push(`Your pitch range spanned from ${stats.pitchRange[0]} to ${stats.pitchRange[1]}.`);
  }

  if (parts.length === 0) {
    return 'Keep jamming! The more you play, the better insights we can provide.';
  }

  return parts.join(' ');
};

/**
 * SessionSummary
 * Modal overlay showing a summary of the completed jam session.
 * 
 * Props:
 *  - feedbackHistory: array of feedback objects from the session
 *  - sessionDuration: number (seconds)
 *  - onClose: function to close the modal
 *  - onBackToLobby: function to navigate back to landing
 */
const SessionSummary = ({ feedbackHistory = [], sessionDuration = 0, chordMatchHistory = [], songData = null, onClose, onBackToLobby }) => {

  const stats = useMemo(() => {
    if (!feedbackHistory.length) {
      return {
        duration: sessionDuration,
        avgBpm: 0,
        dominantKey: 'Unknown',
        pitchRange: null,
        peakEnergy: 0,
        totalAnalyses: 0,
      };
    }

    // Average BPM
    const bpms = feedbackHistory.map(f => f.bpm).filter(b => b > 0);
    const avgBpm = bpms.length > 0 ? bpms.reduce((a, b) => a + b, 0) / bpms.length : 0;

    // Dominant Key (most frequent)
    const keyCounts = {};
    feedbackHistory.forEach(f => {
      if (f.key && f.key !== 'Unknown') {
        keyCounts[f.key] = (keyCounts[f.key] || 0) + 1;
      }
    });
    const dominantKey = Object.entries(keyCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';

    // Pitch range
    const pitches = feedbackHistory
      .map(f => f.dominant_pitch)
      .filter(p => p && p !== 'N/A');
    const pitchRange = pitches.length >= 2 ? [pitches[0], pitches[pitches.length - 1]] : 
                       pitches.length === 1 ? [pitches[0], pitches[0]] : null;

    // Peak energy
    const energies = feedbackHistory.map(f => (f.onset_strength?.[1] || 0));
    const peakEnergy = Math.max(...energies, 0);

    return {
      duration: sessionDuration,
      avgBpm,
      dominantKey,
      pitchRange,
      peakEnergy,
      totalAnalyses: feedbackHistory.length,
    };
  }, [feedbackHistory, sessionDuration]);

  const summaryText = useMemo(() => generatePerformanceSummary(stats), [stats]);

  const handleCopyStats = () => {
    const text = [
      '🎸 AI Jam Room Session Summary',
      `⏱️ Duration: ${formatDuration(stats.duration)}`,
      `🥁 Avg BPM: ${stats.avgBpm > 0 ? Math.round(stats.avgBpm) : 'N/A'}`,
      `🎼 Key: ${stats.dominantKey}`,
      `⚡ Peak Energy: ${Math.round(stats.peakEnergy * 100)}%`,
      stats.pitchRange ? `🎵 Pitch Range: ${stats.pitchRange[0]} → ${stats.pitchRange[1]}` : '',
      '',
      summaryText,
    ].filter(Boolean).join('\n');

    navigator.clipboard.writeText(text).catch(() => {});
  };

  return (
    <div className="session-summary-overlay" onClick={onClose}>
      <div className="session-summary-modal glass-panel" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="ss-header">
          <span className="ss-header-icon">🎉</span>
          <h2 className="ss-title">Session Complete</h2>
          <p className="ss-subtitle">Here's how your jam went</p>
        </div>

        {/* Stats Grid */}
        <div className="ss-stats-grid">
          <div className="ss-stat">
            <div className="ss-stat-icon">⏱️</div>
            <div className="ss-stat-value">{formatDuration(stats.duration)}</div>
            <div className="ss-stat-label">Duration</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">🥁</div>
            <div className="ss-stat-value">{stats.avgBpm > 0 ? Math.round(stats.avgBpm) : '—'}</div>
            <div className="ss-stat-label">Avg BPM</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">🎼</div>
            <div className="ss-stat-value" style={{ fontSize: stats.dominantKey.length > 8 ? '1.1rem' : '1.5rem' }}>
              {stats.dominantKey !== 'Unknown' ? stats.dominantKey : '—'}
            </div>
            <div className="ss-stat-label">Dominant Key</div>
          </div>
          <div className="ss-stat">
            <div className="ss-stat-icon">⚡</div>
            <div className="ss-stat-value">{Math.round(stats.peakEnergy * 100)}%</div>
            <div className="ss-stat-label">Peak Energy</div>
          </div>
          {stats.pitchRange && (
            <div className="ss-stat full-width">
              <div className="ss-stat-icon">🎵</div>
              <div className="ss-stat-info">
                <div className="ss-stat-value">
                  {stats.pitchRange[0]} → {stats.pitchRange[1]}
                </div>
                <div className="ss-stat-label">Pitch Range</div>
              </div>
            </div>
          )}
        </div>

        {/* AI Performance Summary */}
        <div className="ss-ai-summary">
          <div className="ss-ai-summary-header">
            <span>✨</span>
            AI Performance Review
          </div>
          <div className="ss-ai-summary-text">{summaryText}</div>
        </div>

        {/* Song Practice Report */}
        {chordMatchHistory.length > 0 && songData && (() => {
          const validMatches = chordMatchHistory.filter(m => m.status !== 'unknown');
          const perfectCount = validMatches.filter(m => m.status === 'perfect').length;
          const goodCount = validMatches.filter(m => m.status === 'good').length;
          const offKeyCount = validMatches.filter(m => m.status === 'off-key').length;
          const total = validMatches.length;
          const accuracyScore = total > 0 ? Math.round(((perfectCount + goodCount * 0.5) / total) * 100) : 0;

          return (
            <div className="ss-practice-report">
              <div className="ss-practice-header">
                <span>🎼</span>
                Song Practice Report
              </div>
              <div className="ss-practice-song">
                <span className="ss-practice-song-name">{songData.filename}</span>
                <span className="ss-practice-song-meta">{songData.key} • {Math.round(songData.bpm)} BPM</span>
              </div>

              {/* Accuracy Score */}
              <div className="ss-practice-accuracy">
                <div className="ss-practice-accuracy-value">{accuracyScore}%</div>
                <div className="ss-practice-accuracy-label">Overall Accuracy</div>
              </div>

              {/* Match Breakdown Bar */}
              <div className="ss-practice-breakdown">
                <div className="ss-practice-bar">
                  {perfectCount > 0 && (
                    <div className="ss-bar-segment perfect" style={{ width: `${(perfectCount / total) * 100}%` }} title={`Perfect: ${perfectCount}`} />
                  )}
                  {goodCount > 0 && (
                    <div className="ss-bar-segment good" style={{ width: `${(goodCount / total) * 100}%` }} title={`Good: ${goodCount}`} />
                  )}
                  {offKeyCount > 0 && (
                    <div className="ss-bar-segment off-key" style={{ width: `${(offKeyCount / total) * 100}%` }} title={`Off-Key: ${offKeyCount}`} />
                  )}
                </div>
                <div className="ss-practice-legend">
                  <span className="ss-legend-item"><span className="ss-legend-dot perfect"></span>Perfect: {perfectCount}</span>
                  <span className="ss-legend-item"><span className="ss-legend-dot good"></span>Good: {goodCount}</span>
                  <span className="ss-legend-item"><span className="ss-legend-dot off-key"></span>Off-Key: {offKeyCount}</span>
                </div>
              </div>

              {/* Recent Chord Matches */}
              <div className="ss-practice-matches">
                {validMatches.slice(-8).map((m, i) => (
                  <div key={i} className={`ss-match-row ${m.status}`}>
                    <span className="ss-match-expected">{m.expected}</span>
                    <span className="ss-match-arrow">→</span>
                    <span className="ss-match-played">{m.played}</span>
                    <span className="ss-match-status">
                      {m.status === 'perfect' ? '🎯' : m.status === 'good' ? '👍' : '⚠️'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Action Buttons */}
        <div className="ss-actions">
          <button className="ss-btn secondary" onClick={handleCopyStats}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            Copy Stats
          </button>
          <button className="ss-btn primary" onClick={onBackToLobby || onClose}>
            Back to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};

export default SessionSummary;
