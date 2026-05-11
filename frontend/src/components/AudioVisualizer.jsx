import React, { useRef, useEffect, useCallback } from 'react';

/**
 * AudioVisualizer
 * Renders a real-time, glowing waveform on an HTML5 canvas
 * by connecting to the Web Audio API AnalyserNode from a live MediaStream.
 *
 * Props:
 *  - stream: MediaStream | null — the active microphone stream
 *  - isActive: boolean — whether to animate the visualizer
 */
const AudioVisualizer = ({ stream, isActive }) => {
  const canvasRef = useRef(null);
  const animFrameRef = useRef(null);
  const analyserRef = useRef(null);
  const audioCtxRef = useRef(null);
  const sourceRef = useRef(null);

  // Set up (or tear down) the Web Audio graph when stream changes
  useEffect(() => {
    if (!stream) {
      // Clean up previous context if stream goes away
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
        analyserRef.current = null;
        sourceRef.current = null;
      }
      return;
    }

    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.82;

    const source = audioCtx.createMediaStreamSource(stream);
    source.connect(analyser);

    audioCtxRef.current = audioCtx;
    analyserRef.current = analyser;
    sourceRef.current = source;

    return () => {
      source.disconnect();
      audioCtx.close();
      audioCtxRef.current = null;
      analyserRef.current = null;
      sourceRef.current = null;
    };
  }, [stream]);

  // Animation loop — draws the waveform on the canvas
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      animFrameRef.current = requestAnimationFrame(render);
      analyser.getByteTimeDomainData(dataArray);

      // Fade-out trail effect
      ctx.fillStyle = 'rgba(10, 10, 15, 0.25)';
      ctx.fillRect(0, 0, width, height);

      // Compute current loudness for dynamic glow intensity
      let maxAmplitude = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = Math.abs(dataArray[i] - 128);
        if (v > maxAmplitude) maxAmplitude = v;
      }
      const intensity = Math.min(maxAmplitude / 80, 1);

      // Primary waveform (purple -> pink -> cyan gradient)
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, `rgba(139, 92, 246, ${0.6 + intensity * 0.4})`); // Primary
      gradient.addColorStop(0.5, `rgba(236, 72, 153, ${0.6 + intensity * 0.4})`); // Secondary
      gradient.addColorStop(1, `rgba(6, 182, 212, ${0.6 + intensity * 0.4})`); // Accent

      ctx.lineWidth = 2.5;
      ctx.strokeStyle = gradient;
      ctx.shadowColor = `rgba(139, 92, 246, ${intensity * 0.8})`;
      ctx.shadowBlur = 12 + intensity * 20;

      ctx.beginPath();
      const sliceWidth = width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      // Secondary ghost line (lighter, wider, more blur) for depth
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(236, 72, 153, ${0.15 + intensity * 0.2})`;
      ctx.shadowColor = `rgba(236, 72, 153, ${intensity * 0.5})`;
      ctx.shadowBlur = 25 + intensity * 15;

      ctx.beginPath();
      x = 0;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * height) / 2;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        x += sliceWidth;
      }
      ctx.lineTo(width, height / 2);
      ctx.stroke();

      // Reset shadow so it doesn't affect other draws
      ctx.shadowBlur = 0;
    };

    render();
  }, []);

  // Idle animation — subtle sine wave when no stream is connected
  const drawIdle = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    let phase = 0;

    const render = () => {
      animFrameRef.current = requestAnimationFrame(render);
      phase += 0.02;

      ctx.fillStyle = 'rgba(7, 7, 10, 0.15)'; // Match new bg-dark
      ctx.fillRect(0, 0, width, height);

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.2)'; // Primary
      ctx.shadowColor = 'rgba(139, 92, 246, 0.15)';
      ctx.shadowBlur = 10;

      ctx.beginPath();
      for (let x = 0; x < width; x++) {
        const y = height / 2 + Math.sin((x / width) * 4 * Math.PI + phase) * 8;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    render();
  }, []);

  // Start / stop animation based on props
  useEffect(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }

    if (isActive && stream && analyserRef.current) {
      draw();
    } else {
      drawIdle();
    }

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [isActive, stream, draw, drawIdle]);

  // Resize canvas to match its CSS size for sharp rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resizeObserver = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      // Override canvas internal resolution so drawing code uses CSS dimensions
      canvas.width = width;
      canvas.height = height;
    });

    resizeObserver.observe(canvas);
    return () => resizeObserver.disconnect();
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="audio-visualizer-canvas"
      id="audio-visualizer"
    />
  );
};

export default AudioVisualizer;
