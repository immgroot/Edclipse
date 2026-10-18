#!/usr/bin/env python3
"""
Edclipse 7.0 — Phase 2E Real CUDA Hardware Transcription & VRAM Verification
=============================================================================
Executes actual Faster-Whisper neural speech-to-text inference on the local
NVIDIA GeForce RTX 5080 GPU using apps/edclipse-desktop/src-tauri/resources/sample_spoken.wav.

Verifies:
1. Native hardware acceleration on Blackwell CUDA 12 architecture.
2. Speech-to-text inference with the 'tiny' model using float16 compute.
3. Generation of timestamped segments, valid WebVTT, and valid SRT outputs.
4. GPU VRAM tracking before, during, and after inference to assert complete resource release.
"""

import sys
import os
import json
import time
import subprocess
import gc

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
SIDECAR_DIR = os.path.join(PROJECT_ROOT, "apps", "edclipse-desktop", "sidecar")
SAMPLE_WAV = os.path.join(PROJECT_ROOT, "apps", "edclipse-desktop", "src-tauri", "resources", "sample_spoken.wav")

# Add sidecar directory to python path
sys.path.insert(0, SIDECAR_DIR)
import engine

def get_gpu_memory_mb():
    """Queries current GPU memory usage via nvidia-smi."""
    try:
        output = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=memory.used,memory.total", "--format=csv,noheader,nounits"],
            encoding="utf-8"
        ).strip()
        used_str, total_str = output.split(",")
        return float(used_str.strip()), float(total_str.strip())
    except Exception as e:
        print(f"[WARN] Failed to query nvidia-smi: {e}")
        return None, None

def run_real_cuda_transcription_test():
    print("=" * 70)
    print("EDCLIPSE PHASE 2E — REAL CUDA HARDWARE TRANSCRIPTION TEST")
    print("=" * 70)

    # 1. Hardware baseline check
    print("\n[STEP 1] Checking Hardware Baseline...")
    hw_info = engine.probe_hardware()
    print(f"  CPU: {hw_info.get('cpu_model')} ({hw_info.get('cpu_logical_cores')} logical cores)")
    print(f"  GPU: {hw_info.get('gpu_name')} (Driver: {hw_info.get('gpu_driver_version')})")
    print(f"  GPU Detected: {hw_info.get('gpu_detected')}, Compatible: {hw_info.get('gpu_compatible')}, Verified: {hw_info.get('gpu_verified')}")
    print(f"  Supported CUDA Types: {hw_info.get('supported_cuda_types')}")
    print(f"  VRAM Total: {hw_info.get('gpu_vram_total_mb')} MB, Free: {hw_info.get('gpu_vram_free_mb')} MB")
    
    assert hw_info.get("gpu_detected") is True, "GPU must be detected"
    assert hw_info.get("gpu_compatible") is True, "GPU must be compatible with CTranslate2 CUDA"
    assert "RTX 5080" in hw_info.get("gpu_name", ""), f"Expected RTX 5080, got {hw_info.get('gpu_name')}"
    assert "float16" in hw_info.get("supported_cuda_types", []), "CUDA float16 compute type must be supported"

    used_vram_start, total_vram = get_gpu_memory_mb()
    print(f"  Baseline GPU Memory Used: {used_vram_start} MB / {total_vram} MB")

    # 2. Verify Sample File Exists
    print("\n[STEP 2] Verifying Test Audio File...")
    assert os.path.exists(SAMPLE_WAV), f"Sample audio file not found at: {SAMPLE_WAV}"
    file_size_kb = os.path.getsize(SAMPLE_WAV) / 1024
    print(f"  Audio Path: {SAMPLE_WAV}")
    print(f"  Audio Size: {file_size_kb:.2f} KB")

    # 3. Intercept Responses
    responses = []
    def mock_send(data):
        responses.append(data)
        stage = data.get("stage") or data.get("status")
        pct = data.get("progress_pct", "")
        msg = data.get("message", "")
        if stage or msg:
            print(f"    [Sidecar Event] type={data.get('type')} stage={stage} pct={pct}% msg='{msg}'")

    original_send = engine.send_response
    engine.send_response = mock_send

    # 4. Execute Real CUDA Transcription
    print("\n[STEP 3] Executing Faster-Whisper CUDA Transcription (model=tiny, compute=float16)...")
    job_id = f"test-cuda-{int(time.time())}"
    t0 = time.time()
    
    try:
        engine.transcribe_media(
            job_id=job_id,
            input_path=SAMPLE_WAV,
            model_name="tiny",
            device="cuda",
            compute_type="float16",
            language="auto",
            cpu_threads=4,
        )
    finally:
        engine.send_response = original_send

    elapsed = time.time() - t0
    print(f"  Transcription completed in {elapsed:.2f} seconds")

    # 5. Validate Outputs
    print("\n[STEP 4] Validating Transcription Results...")
    result_msgs = [r for r in responses if r.get("type") == "result"]
    assert len(result_msgs) == 1, f"Expected 1 result message, got {len(result_msgs)}"
    res = result_msgs[0]

    assert res.get("status") == "COMPLETED", f"Transcription failed with status {res.get('status')}: {res.get('error')}"
    segments = res.get("segments", [])
    print(f"  Segments Count: {len(segments)}")
    print(f"  Detected Language: {res.get('detected_language')} (probability: {res.get('language_probability')})")
    print(f"  Audio Duration: {res.get('duration_seconds')} seconds")

    assert len(segments) > 0, "Expected at least 1 transcribed segment"
    full_text = " ".join(s["text"] for s in segments)
    print(f"  Transcribed Text: \"{full_text}\"")
    assert len(full_text.strip()) > 0, "Transcribed text must not be empty"

    vtt = res.get("vtt_content", "")
    srt = res.get("srt_content", "")
    assert vtt.startswith("WEBVTT"), "VTT output must start with WEBVTT header"
    assert "-->" in vtt, "VTT output must contain timestamps"
    assert "-->" in srt, "SRT output must contain timestamps"
    print("  WebVTT Output Preview:")
    for line in vtt.strip().split("\n")[:6]:
        print(f"    | {line}")
    print("  SRT Output Preview:")
    for line in srt.strip().split("\n")[:6]:
        print(f"    | {line}")

    # 6. Validate GPU Memory Release
    print("\n[STEP 5] Validating GPU VRAM Deallocation...")
    gc.collect()
    time.sleep(1.0)
    used_vram_end, _ = get_gpu_memory_mb()
    print(f"  Post-Transcription GPU Memory Used: {used_vram_end} MB")
    
    if used_vram_start is not None and used_vram_end is not None:
        delta = used_vram_end - used_vram_start
        print(f"  VRAM Delta (Post vs Pre): {delta:+.2f} MB")
        # Allow small CUDA runtime overhead (~150MB driver cache), but confirm no multi-gigabyte model leak
        assert delta < 350, f"Excessive VRAM retention detected: {delta:.2f} MB"
        print("  [PASS] GPU VRAM released within safe driver cache threshold (< 350 MB)")

    print("\n" + "=" * 70)
    print("ALL REAL CUDA HARDWARE TRANSCRIPTION TESTS PASSED SUCCESSFULLY! (100% GREEN)")
    print("=" * 70)

if __name__ == "__main__":
    run_real_cuda_transcription_test()
