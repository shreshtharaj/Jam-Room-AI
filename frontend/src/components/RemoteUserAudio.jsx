import React, { useEffect, useRef } from 'react';
import { socket } from '../services/socket';

const RemoteUserAudio = ({ userId }) => {
  const audioRef = useRef(null);
  const mediaSourceRef = useRef(null);
  const sourceBufferRef = useRef(null);
  const queueRef = useRef([]);

  useEffect(() => {
    const mediaSource = new MediaSource();
    mediaSourceRef.current = mediaSource;
    
    if (audioRef.current) {
      audioRef.current.src = URL.createObjectURL(mediaSource);
    }

    const onSourceOpen = () => {
      try {
        if (mediaSource.readyState !== 'open') return;
        const sourceBuffer = mediaSource.addSourceBuffer('audio/webm; codecs="opus"');
        sourceBufferRef.current = sourceBuffer;

        sourceBuffer.addEventListener('updateend', () => {
          if (queueRef.current.length > 0 && !sourceBuffer.updating) {
            sourceBuffer.appendBuffer(queueRef.current.shift());
          }
        });
      } catch (err) {
        console.error("Error adding source buffer for user", userId, err);
      }
    };

    mediaSource.addEventListener('sourceopen', onSourceOpen);

    const handleAudioStream = (data) => {
      if (data.userId === userId) {
        if (sourceBufferRef.current && !sourceBufferRef.current.updating) {
          try {
            sourceBufferRef.current.appendBuffer(data.audioData);
          } catch(e) {
            queueRef.current.push(data.audioData);
          }
        } else {
          queueRef.current.push(data.audioData);
        }
        
        // Attempt to play if paused (browsers require user interaction first)
        if (audioRef.current && audioRef.current.paused) {
          audioRef.current.play().catch(e => console.warn('Autoplay blocked:', e.message));
        }
      }
    };

    socket.on('audio-stream', handleAudioStream);

    return () => {
      socket.off('audio-stream', handleAudioStream);
      if (mediaSourceRef.current && mediaSourceRef.current.readyState === 'open') {
        mediaSourceRef.current.endOfStream();
      }
    };
  }, [userId]);

  return (
    <audio ref={audioRef} autoPlay style={{ display: 'none' }} />
  );
};

export default RemoteUserAudio;
