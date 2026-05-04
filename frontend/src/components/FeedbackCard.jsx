import React from 'react';
import './FeedbackCard.css';

const FeedbackCard = ({ feedback, isLocalUser }) => {
  const { 
    userId, 
    dominant_pitch, 
    bpm, 
    onset_strength, 
    key = "Unknown", 
    tip = "Waiting for clearer audio..." 
  } = feedback;

  const energyPercent = Math.min((onset_strength[1] || 0) * 100, 100);

  return (
    <div className="feedback-card">
      <div className="fc-header">
        <div className="fc-user">
          {isLocalUser ? 'You' : `User ${userId.substring(0, 4)}`}
        </div>
        <div className="fc-key-badge">
          {key !== 'Unknown' ? key : 'Detecting...'}
        </div>
      </div>

      <div className="fc-metrics">
        <div className="fc-metric-box">
          <div className="fc-metric-label">Pitch</div>
          <div className="fc-metric-value">{dominant_pitch}</div>
        </div>
        <div className="fc-metric-box">
          <div className="fc-metric-label">BPM</div>
          <div className="fc-metric-value">{bpm}</div>
        </div>
      </div>

      <div className="fc-energy">
        <div className="fc-energy-label">
          <span>Energy Level</span>
          <span>{Math.round(energyPercent)}%</span>
        </div>
        <div className="fc-energy-track">
          <div 
            className="fc-energy-fill" 
            style={{ width: `${energyPercent}%` }}
          ></div>
        </div>
      </div>

      <div className="fc-tip">
        <div className="fc-tip-icon">✨</div>
        <div className="fc-tip-text">{tip}</div>
      </div>
    </div>
  );
};

export default FeedbackCard;
