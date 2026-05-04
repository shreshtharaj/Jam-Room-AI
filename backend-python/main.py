from fastapi import FastAPI, UploadFile, File, Form
import librosa
import numpy as np
import tempfile
import os
from harmony import detect_key, generate_tip

app = FastAPI(title="AI Jam Room Audio Engine")

@app.get("/")
def read_root():
    return {"status": "ok", "service": "AI Jam Room Feedback Module"}

@app.post("/api/v1/analyze")
async def analyze_audio(userId: str = Form(...), sampleRate: int = Form(...), audioData: UploadFile = File(...)):
    try:
        content = await audioData.read()
        
        # Save to a temporary file because soundfile/audioread handle containers (webm/ogg) better from disk
        with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as tmp:
            tmp.write(content)
            tmp_path = tmp.name
            
        try:
            # Load audio using librosa
            y, sr = librosa.load(tmp_path, sr=sampleRate)
            
            # Safety check: ensure audio is long enough and not completely silent
            if len(y) < 2048 or np.max(np.abs(y)) < 0.01:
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
            
            # 5. Generate AI Tip
            tip = generate_tip(pitch, bpm, energy_score, key)

            return {
                "status": "success",
                "data": {
                    "userId": userId,
                    "dominant_pitch": pitch,
                    "bpm": round(bpm, 1),
                    "onset_strength": [avg_onset, energy_score, max_onset],
                    "key": key,
                    "confidence": confidence,
                    "tip": tip
                }
            }
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
                
    except Exception as e:
        print(f"Error during analysis: {e}")
        return {"status": "error", "message": str(e)}
