import traceback
import sys
import io
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
import librosa
import numpy as np
import tempfile
import os
import subprocess
from harmony import detect_key, generate_tip
from chord_extractor import match_chord, analyze_full_song

# Fix Windows console encoding for Unicode characters
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

# Find ffmpeg binary — use imageio-ffmpeg's bundled version
try:
    import imageio_ffmpeg
    FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
    print(f"[INIT] Using FFmpeg: {FFMPEG_PATH}")
except ImportError:
    FFMPEG_PATH = 'ffmpeg'
    print("[INIT] imageio-ffmpeg not found, using system ffmpeg")

app = FastAPI(title="AI Jam Room Audio Engine")

# Enable CORS for all origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"status": "ok", "service": "AI Jam Room Feedback Module"}

def convert_webm_to_wav(webm_path, wav_path):
    """Convert WebM/Opus audio to WAV using ffmpeg so librosa can read it."""
    result = subprocess.run(
        [FFMPEG_PATH, '-y', '-i', webm_path, '-ar', '44100', '-ac', '1', wav_path],
        capture_output=True,
        text=True,
        timeout=15
    )
    if result.returncode != 0:
        # Extract the actual error lines (skip ffmpeg version banner)
        error_lines = [l for l in result.stderr.strip().split('\n') 
                      if l.strip() and not l.strip().startswith(('ffmpeg version', 'built with', 'configuration:', 'lib'))]
        error_msg = '\n'.join(error_lines[-3:]) if error_lines else result.stderr[-300:]
        print(f"[FFMPEG ERROR] {error_msg}")
        raise RuntimeError(f"FFmpeg conversion failed: {error_msg}")
    print(f"[FFMPEG] Converted {webm_path} -> {wav_path}")
    return wav_path

@app.post("/api/v1/analyze")
async def analyze_audio(userId: str = Form(...), sampleRate: int = Form(...), audioData: UploadFile = File(...)):
    print(f"\n[ANALYZE] Received audio from user: {userId}, sampleRate: {sampleRate}, filename: {audioData.filename}")
    tmp_webm = None
    tmp_wav = None
    try:
        content = await audioData.read()
        print(f"[ANALYZE] Audio size: {len(content)} bytes")
        if len(content) > 16:
            print(f"[ANALYZE] First 16 bytes: {content[:16].hex()}")
        
        # Save webm to a temp file
        with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as tmp:
            tmp.write(content)
            tmp_webm = tmp.name
        
        # Convert webm -> wav using ffmpeg
        tmp_wav = tmp_webm.replace('.webm', '.wav')
        convert_webm_to_wav(tmp_webm, tmp_wav)
        print(f"[ANALYZE] Converted to WAV: {tmp_wav}")
        
        # Load audio using librosa from the WAV file
        y, sr = librosa.load(tmp_wav, sr=sampleRate)
        print(f"[ANALYZE] Loaded audio: {len(y)} samples, sr={sr}")
        
        # Safety check: ensure audio is long enough and not completely silent
        if len(y) < 2048 or np.max(np.abs(y)) < 0.01:
            print(f"[ANALYZE] Audio too short or silent (len={len(y)}, max_amp={np.max(np.abs(y)):.4f})")
            return {
                "status": "success",
                "data": {
                    "userId": userId,
                    "dominant_pitch": "N/A",
                    "bpm": 0,
                    "onset_strength": [0, 0, 0],
                    "key": "Unknown",
                    "confidence": 0.0,
                    "tip": "Waiting for clearer audio... Try playing a bit louder."
                }
            }

        # 1. Calculate BPM (Tempo)
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        bpm = float(tempo[0]) if isinstance(tempo, np.ndarray) else float(tempo)
        
        # 2. Calculate Dominant Pitch using YIN algorithm
        f0 = librosa.yin(y, fmin=librosa.note_to_hz('C2'), fmax=librosa.note_to_hz('C7'))
        valid_f0 = f0[f0 > 0]
        if len(valid_f0) > 0:
            median_f0 = np.median(valid_f0)
            pitch = librosa.hz_to_note(median_f0)
        else:
            pitch = "N/A"
            
        # 3. Calculate Onset Strength (Energy)
        onset_env = librosa.onset.onset_strength(y=y, sr=sr)
        max_onset = float(np.max(onset_env)) if len(onset_env) > 0 else 0.0
        avg_onset = float(np.mean(onset_env)) if len(onset_env) > 0 else 0.0
        
        # Map recent onset energy to a 0-1 scale for UI visualization
        energy_score = min(max_onset / 10.0, 1.0) 

        # 4. Key Detection
        key, confidence = detect_key(y, sr)
        
        # 5. Chord Detection (for practice mode comparison)
        chromagram = librosa.feature.chroma_cqt(y=y, sr=sr, bins_per_octave=24)
        avg_chroma = np.mean(chromagram, axis=1)
        detected_chord, chord_confidence = match_chord(avg_chroma)

        # 6. Generate AI Tip
        tip = generate_tip(pitch, bpm, energy_score, key)

        result = {
            "status": "success",
            "data": {
                "userId": userId,
                "dominant_pitch": pitch,
                "bpm": round(bpm, 1),
                "onset_strength": [round(avg_onset, 3), round(energy_score, 3), round(max_onset, 3)],
                "key": key,
                "confidence": confidence,
                "detected_chord": detected_chord,
                "chord_confidence": chord_confidence,
                "tip": tip
            }
        }
        print(f"[ANALYZE] Result: pitch={pitch}, bpm={round(bpm,1)}, key={key}, confidence={confidence}")
        return result
                
    except Exception as e:
        print(f"[ANALYZE ERROR] {e}")
        print(traceback.format_exc())
        return {"status": "error", "message": str(e)}
    finally:
        # Cleanup temp files
        for path in [tmp_webm, tmp_wav]:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass


@app.post("/api/v1/analyze-song")
async def analyze_song(audioData: UploadFile = File(...)):
    """
    Analyze a full song file to extract chord progression, key, and BPM.
    Accepts MP3, WAV, OGG, FLAC, WebM formats.
    """
    print(f"\n[SONG] Received song for analysis: {audioData.filename}")
    tmp_input = None
    tmp_wav = None
    try:
        content = await audioData.read()
        print(f"[SONG] File size: {len(content)} bytes")

        # Determine file extension from filename
        ext = os.path.splitext(audioData.filename or 'audio.mp3')[1] or '.mp3'

        # Save to temp file
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(content)
            tmp_input = tmp.name

        # Convert to WAV via FFmpeg
        tmp_wav = tmp_input.rsplit('.', 1)[0] + '.wav'
        convert_webm_to_wav(tmp_input, tmp_wav)
        print(f"[SONG] Converted to WAV: {tmp_wav}")

        # Load audio
        y, sr = librosa.load(tmp_wav, sr=22050)  # Lower SR for faster processing
        print(f"[SONG] Loaded: {len(y)} samples, sr={sr}, duration={len(y)/sr:.1f}s")

        # Full analysis
        result = analyze_full_song(y, sr)
        print(f"[SONG] Extracted {result['chord_count']} chord segments, key={result['key']}, bpm={result['bpm']}")

        return {"status": "success", "data": result}

    except Exception as e:
        print(f"[SONG ERROR] {e}")
        print(traceback.format_exc())
        return {"status": "error", "message": str(e)}
    finally:
        for path in [tmp_input, tmp_wav]:
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass

