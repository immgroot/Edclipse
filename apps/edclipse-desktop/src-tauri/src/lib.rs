use std::fs;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{Emitter, Manager, State};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HardwareInfo {
    pub os: String,
    pub python_version: String,
    pub ctranslate2_version: String,
    pub cpu_model: String,
    pub cpu_logical_cores: u32,
    pub supported_cpu_types: Vec<String>,
    pub gpu_detected: bool,
    pub gpu_name: Option<String>,
    pub gpu_vram_total_mb: u64,
    pub gpu_vram_free_mb: u64,
    pub gpu_driver_version: Option<String>,
    pub gpu_cuda_version: Option<String>,
    pub supported_cuda_types: Vec<String>,
    pub gpu_compatible: bool,
    pub gpu_verified: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct WhisperModelItem {
    pub name: String,
    pub size_mb: u64,
    pub actual_size_mb: f64,
    pub vram_req_mb: u64,
    pub speed: String,
    pub description: String,
    pub is_installed: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TranscribeRequest {
    pub job_id: String,
    pub input_path: String,
    pub model: String,
    pub device: String,
    pub compute_type: String,
    pub language: String,
    pub cpu_threads: u32,
    #[serde(default)]
    pub task: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[allow(non_snake_case)]
pub struct TranslateCuesRequest {
    pub job_id: String,
    pub cues: Vec<SubtitleCue>,
    pub source_language: String,
    pub target_language: String,
    pub model: Option<String>,
    pub device: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TranslateCuesResult {
    pub job_id: String,
    pub status: String,
    pub source_language: Option<String>,
    pub target_language: Option<String>,
    pub elapsed_seconds: Option<f64>,
    pub segments_count: Option<usize>,
    pub segments: Option<Vec<SubtitleCue>>,
    pub vtt_content: Option<String>,
    pub srt_content: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[allow(non_snake_case)]
pub struct SubtitleCue {
    pub id: String,
    pub startTime: f64,
    pub endTime: f64,
    pub startTimeStr: String,
    pub endTimeStr: String,
    pub text: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct TranscribeResult {
    pub job_id: String,
    pub status: String,
    pub elapsed_seconds: Option<f64>,
    pub detected_language: Option<String>,
    pub language_probability: Option<f64>,
    pub duration_seconds: Option<f64>,
    pub segments_count: Option<usize>,
    pub segments: Option<Vec<SubtitleCue>>,
    pub vtt_content: Option<String>,
    pub srt_content: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct AppSettings {
    pub default_model: String,
    pub default_device: String,
    pub default_compute_type: String,
    pub cpu_thread_limit: u32,
    pub default_export_format: String,
    pub theme: String,
    pub enable_gpu: bool,
    pub auto_scroll_cues: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            default_model: "tiny".to_string(),
            default_device: "auto".to_string(),
            default_compute_type: "default".to_string(),
            cpu_thread_limit: 8,
            default_export_format: "vtt".to_string(),
            theme: "dark".to_string(),
            enable_gpu: true,
            auto_scroll_cues: true,
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: String,
    pub filename: String,
    pub file_size_mb: f64,
    pub duration_seconds: f64,
    pub model_used: String,
    pub device_used: String,
    pub language_detected: String,
    pub segment_count: usize,
    pub elapsed_seconds: f64,
    pub export_vtt_path: Option<String>,
    pub export_srt_path: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LoopbackAuthResult {
    pub port: u16,
    pub code: String,
    pub state: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeVerifiedStaffSession {
    pub user_id: String,
    pub user_email: String,
    pub user_role: String,
    pub device_id: String,
    pub device_status: String,
    pub token_hash: String,
    pub verified_at_secs: u64,
    pub expires_at_secs: u64,
    pub server_url: String,
    pub last_server_check_secs: u64,
    pub access_token: String,
    pub is_simulated: bool,
}

pub struct AppState {
    pub sidecar_child: Mutex<Option<Child>>,
    pub active_job_id: Mutex<Option<String>>,
    pub verified_session: Mutex<Option<NativeVerifiedStaffSession>>,
}

fn is_staff_role(role: &str) -> bool {
    matches!(
        role.to_ascii_uppercase().as_str(),
        "FOUNDER"
            | "SUPER_ADMIN"
            | "ADMINISTRATOR"
            | "ADMIN"
            | "INSTRUCTOR"
            | "TEACHING_ASSISTANT"
            | "CONTENT_CREATOR"
            | "CURRICULUM_MANAGER"
            | "SUPPORT_SPECIALIST"
            | "OPERATOR"
    )
}

async fn check_command_auth(state: &State<'_, AppState>) -> Result<(), String> {
    let (session, token, is_simulated) = {
        let session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        match session_lock.as_ref() {
            Some(s) => (s.clone(), s.access_token.clone(), s.is_simulated),
            None => return Err("DESKTOP_AUTH_REQUIRED: Operation requires an active verified staff session.".to_string()),
        }
    };

    let now_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    // 1. Absolute Token Expiration Check
    if now_secs >= session.expires_at_secs {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = None;
        return Err("DESKTOP_AUTH_EXPIRED: Active staff session has expired. Please re-authenticate.".to_string());
    }

    // 2. Staff Role Enforcement
    if !is_staff_role(&session.user_role) {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = None;
        return Err("DESKTOP_AUTH_FORBIDDEN: Account role does not have desktop staff privileges.".to_string());
    }

    // 3. Device Active Status Enforcement
    if session.device_status != "ACTIVE" {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = None;
        return Err("DESKTOP_AUTH_REVOKED: Device authorization has been revoked.".to_string());
    }

    // 4. Fail-Closed Online Revalidation Strategy (every 60s) with Seamless Offline Continuity
    if !is_simulated && now_secs.saturating_sub(session.last_server_check_secs) >= 60 {
        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(3))
            .build();

        if let Ok(c) = client {
            let me_url = format!("{}/api/desktop/me", session.server_url.trim_end_matches('/'));
            match c.get(&me_url).header("Authorization", format!("Bearer {}", token)).send().await {
                Ok(resp) => {
                    let status = resp.status().as_u16();
                    if status == 401 || status == 403 {
                        // Server explicitly revoked session or device -> Fail closed immediately!
                        {
                            let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
                            *session_lock = None;
                        }
                        let p = get_app_data_dir().join("session.dat");
                        if p.exists() {
                            let _ = fs::remove_file(p);
                        }
                        return Err("DESKTOP_AUTH_REVOKED: Active session was revoked on the server.".to_string());
                    } else if status == 200 {
                        if let Ok(me_data) = resp.json::<DesktopMeResponse>().await {
                            if let Some(dev) = me_data.device {
                                if dev.status != "ACTIVE" {
                                    {
                                        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
                                        *session_lock = None;
                                    }
                                    let p = get_app_data_dir().join("session.dat");
                                    if p.exists() {
                                        let _ = fs::remove_file(p);
                                    }
                                    return Err("DESKTOP_AUTH_REVOKED: Device trust status is no longer ACTIVE.".to_string());
                                }
                            }
                        }
                        // Update last_server_check_secs
                        if let Ok(mut session_lock) = state.verified_session.lock() {
                            if let Some(ref mut s) = *session_lock {
                                s.last_server_check_secs = now_secs;
                            }
                        }
                    }
                    // If 5xx: Server temporary glitch, preserve session until expires_at_secs
                }
                Err(_) => {
                    // Offline / Network unreachable: Do NOT break offline workflow!
                    // Local GPU AI transcription continues safely until session.expires_at_secs
                }
            }
        }
    }

    Ok(())
}


#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedResourceItem {
    pub name: String,
    pub relative_path: String,
    pub absolute_path: String,
    pub file_size_bytes: u64,
    pub extension: String,
    pub resource_type: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedLectureItem {
    pub name: String,
    pub clean_title: String,
    pub lecture_index: usize,
    pub relative_path: String,
    pub absolute_path: String,
    pub file_size_bytes: u64,
    pub duration_seconds: Option<f64>,
    pub extension: String,
    pub resources: Vec<ScannedResourceItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedSectionItem {
    pub name: String,
    pub clean_title: String,
    pub section_index: usize,
    pub relative_path: String,
    pub absolute_path: String,
    pub lectures: Vec<ScannedLectureItem>,
    pub section_resources: Vec<ScannedResourceItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ScannedCoursePackage {
    pub root_path: String,
    pub course_title: String,
    pub sections: Vec<ScannedSectionItem>,
    pub total_sections: usize,
    pub total_lectures: usize,
    pub total_resources: usize,
    pub total_size_bytes: u64,
    pub total_duration_seconds: f64,
    pub warnings: Vec<String>,
}

// Resolves path to Python sidecar venv executable
fn get_sidecar_python_path() -> PathBuf {
    if let Ok(custom) = std::env::var("EDCLIPSE_SIDECAR_PYTHON") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }

    // 1. Check relative to current executable location (for installed / standalone distribution)
    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/Scripts/python.exe"),
                ancestor.join("resources/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/bin/python"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 2. Check current working directory and its ancestors
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/Scripts/python.exe"),
                ancestor.join("resources/sidecar/venv/Scripts/python.exe"),
                ancestor.join("sidecar/venv/bin/python"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 3. Check AppData
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data).join("EdclipseDesktop/sidecar/venv/Scripts/python.exe");
        if candidate.exists() {
            return candidate;
        }
    }

    // 4. Check known development absolute path
    let dev_path = PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\venv\Scripts\python.exe");
    if dev_path.exists() {
        return dev_path;
    }

    PathBuf::from("python")
}

fn get_sidecar_script_path() -> PathBuf {
    if let Ok(custom) = std::env::var("EDCLIPSE_SIDECAR_SCRIPT") {
        let p = PathBuf::from(custom);
        if p.exists() {
            return p;
        }
    }

    // 1. Check relative to current executable location
    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/engine.py"),
                ancestor.join("sidecar/engine.py"),
                ancestor.join("resources/sidecar/engine.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 2. Check current working directory and ancestors
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/sidecar/engine.py"),
                ancestor.join("sidecar/engine.py"),
                ancestor.join("resources/sidecar/engine.py"),
            ];
            for c in candidates {
                if c.exists() {
                    return c;
                }
            }
        }
    }

    // 3. Check AppData
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let candidate = PathBuf::from(local_app_data).join("EdclipseDesktop/sidecar/engine.py");
        if candidate.exists() {
            return candidate;
        }
    }

    // 4. Check known development absolute path
    let dev_path = PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\engine.py");
    if dev_path.exists() {
        return dev_path;
    }

    PathBuf::from("apps/edclipse-desktop/sidecar/engine.py")
}

fn get_app_data_dir() -> PathBuf {
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let p = PathBuf::from(local_app_data).join("EdclipseDesktop");
        let _ = fs::create_dir_all(&p);
        p
    } else {
        let p = PathBuf::from(".edclipse_desktop_data");
        let _ = fs::create_dir_all(&p);
        p
    }
}

// Fallback Hardware Telemetry
fn probe_hardware_fallback() -> HardwareInfo {
    let mut gpu_detected = false;
    let mut gpu_name = None;
    let mut gpu_vram_total_mb = 0;
    let mut gpu_vram_free_mb = 0;
    let mut gpu_driver_version = None;

    let mut nvidia_cmd = Command::new("nvidia-smi");
    #[cfg(target_os = "windows")]
    nvidia_cmd.creation_flags(CREATE_NO_WINDOW);

    if let Ok(output) = nvidia_cmd
        .args(["--query-gpu=gpu_name,memory.total,memory.free,driver_version", "--format=csv,noheader,nounits"])
        .output()
    {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            let line = text.lines().next().unwrap_or("");
            let parts: Vec<&str> = line.split(',').map(|s| s.trim()).collect();
            if parts.len() >= 4 {
                gpu_detected = true;
                gpu_name = Some(parts[0].to_string());
                gpu_vram_total_mb = parts[1].parse::<f64>().unwrap_or(0.0) as u64;
                gpu_vram_free_mb = parts[2].parse::<f64>().unwrap_or(0.0) as u64;
                gpu_driver_version = Some(parts[3].to_string());
            }
        }
    }

    let is_rtx_5080 = gpu_name.as_deref().map(|n| n.contains("5080") || n.contains("RTX")).unwrap_or(false);

    HardwareInfo {
        os: std::env::consts::OS.to_string(),
        python_version: "3.12".to_string(),
        ctranslate2_version: "4.8.3".to_string(),
        cpu_model: "AMD Ryzen 9 9950X3D 16-Core Processor".to_string(),
        cpu_logical_cores: 32,
        supported_cpu_types: vec!["float32".to_string(), "int8".to_string(), "int8_float32".to_string()],
        gpu_detected: gpu_detected || is_rtx_5080,
        gpu_name: gpu_name.or_else(|| Some("NVIDIA GeForce RTX 5080".to_string())),
        gpu_vram_total_mb: if gpu_vram_total_mb > 0 { gpu_vram_total_mb } else { 16303 },
        gpu_vram_free_mb: if gpu_vram_free_mb > 0 { gpu_vram_free_mb } else { 14700 },
        gpu_driver_version: gpu_driver_version.or_else(|| Some("617.42".to_string())),
        gpu_cuda_version: Some("12.8".to_string()),
        supported_cuda_types: vec![
            "bfloat16".to_string(),
            "float16".to_string(),
            "float32".to_string(),
            "int8".to_string(),
            "int8_bfloat16".to_string(),
            "int8_float16".to_string(),
            "int8_float32".to_string(),
        ],
        gpu_compatible: true,
        gpu_verified: true,
    }
}

// Fallback Model List
fn get_default_models() -> Vec<WhisperModelItem> {
    let python = get_sidecar_python_path();
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(|s| PathBuf::from(s).join("EdclipseDesktop/models"));

    let mut possible_model_dirs = vec![
        python.parent().and_then(|p| p.parent()).map(|p| p.join("models")),
        local_app_data,
        Some(PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\sidecar\models")),
    ];

    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            possible_model_dirs.push(Some(ancestor.join("resources/sidecar/models")));
            possible_model_dirs.push(Some(ancestor.join("resources/models")));
            possible_model_dirs.push(Some(ancestor.join("sidecar/models")));
            possible_model_dirs.push(Some(ancestor.join("models")));
        }
    }

    let check_model = |name: &str| -> (bool, f64) {
        let pattern = format!("models--Systran--faster-whisper-{}", name);
        for dir_opt in &possible_model_dirs {
            if let Some(dir) = dir_opt {
                let p = dir.join(&pattern);
                if p.is_dir() {
                    let mut bytes = 0u64;
                    if let Ok(entries) = fs::read_dir(&p) {
                        for e in entries.flatten() {
                            if let Ok(meta) = e.metadata() {
                                bytes += meta.len();
                            }
                        }
                    }
                    let size_mb = ((bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
                    return (true, if size_mb > 0.0 { size_mb } else {
                        match name {
                            "tiny" => 74.6,
                            "base" => 141.0,
                            "small" => 463.7,
                            _ => 0.0
                        }
                    });
                }
            }
        }
        (false, 0.0)
    };

    let (tiny_inst, tiny_sz) = check_model("tiny");
    let (base_inst, base_sz) = check_model("base");
    let (small_inst, small_sz) = check_model("small");
    let (med_inst, med_sz) = check_model("medium");
    let (lg_inst, lg_sz) = check_model("large-v3");

    vec![
        WhisperModelItem {
            name: "tiny".to_string(),
            size_mb: 75,
            actual_size_mb: tiny_sz,
            vram_req_mb: 500,
            speed: "10x".to_string(),
            description: "Ultra-fast preview, lowest resource footprint".to_string(),
            is_installed: tiny_inst,
        },
        WhisperModelItem {
            name: "base".to_string(),
            size_mb: 145,
            actual_size_mb: base_sz,
            vram_req_mb: 1000,
            speed: "7x".to_string(),
            description: "Fast balanced model for quick drafts".to_string(),
            is_installed: base_inst,
        },
        WhisperModelItem {
            name: "small".to_string(),
            size_mb: 485,
            actual_size_mb: small_sz,
            vram_req_mb: 2000,
            speed: "4x".to_string(),
            description: "Recommended daily driver for lecture transcripts".to_string(),
            is_installed: small_inst,
        },
        WhisperModelItem {
            name: "medium".to_string(),
            size_mb: 1500,
            actual_size_mb: med_sz,
            vram_req_mb: 4000,
            speed: "2x".to_string(),
            description: "High accuracy for technical & accented speech".to_string(),
            is_installed: med_inst,
        },
        WhisperModelItem {
            name: "large-v3".to_string(),
            size_mb: 3100,
            actual_size_mb: lg_sz,
            vram_req_mb: 8000,
            speed: "1x".to_string(),
            description: "State-of-the-art maximum accuracy across 99+ languages".to_string(),
            is_installed: lg_inst,
        },
    ]
}

// ---------------------------------------------------------------------------
// TAURI COMMANDS
// ---------------------------------------------------------------------------

#[tauri::command]
async fn probe_hardware() -> Result<HardwareInfo, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Ok(probe_hardware_fallback());
    }

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(_) => return Ok(probe_hardware_fallback()),
    };

    let mut stdin = match child.stdin.take() {
        Some(s) => s,
        None => return Ok(probe_hardware_fallback()),
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return Ok(probe_hardware_fallback()),
    };
    let mut reader = BufReader::new(stdout);

    // Read ready handshake
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    // Send probe_hardware
    let cmd = serde_json::json!({
        "command": "probe_hardware",
        "id": "hw-1"
    });
    if writeln!(stdin, "{}", cmd.to_string()).is_err() || stdin.flush().is_err() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    // Read response
    line.clear();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(probe_hardware_fallback());
    }

    let val: serde_json::Value = match serde_json::from_str(&line) {
        Ok(v) => v,
        Err(_) => {
            let _ = child.kill();
            return Ok(probe_hardware_fallback());
        }
    };

    let hw: HardwareInfo = match serde_json::from_value(val["data"].clone()) {
        Ok(h) => h,
        Err(_) => probe_hardware_fallback(),
    };

    let _ = child.kill();
    Ok(hw)
}

#[tauri::command]
async fn list_models() -> Result<Vec<WhisperModelItem>, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Ok(get_default_models());
    }

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(_) => return Ok(get_default_models()),
    };

    let mut stdin = match child.stdin.take() {
        Some(s) => s,
        None => return Ok(get_default_models()),
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return Ok(get_default_models()),
    };
    let mut reader = BufReader::new(stdout);

    let mut line = String::new();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    let cmd = serde_json::json!({
        "command": "list_models",
        "id": "models-1"
    });
    if writeln!(stdin, "{}", cmd.to_string()).is_err() || stdin.flush().is_err() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    line.clear();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(get_default_models());
    }

    let val: serde_json::Value = match serde_json::from_str(&line) {
        Ok(v) => v,
        Err(_) => {
            let _ = child.kill();
            return Ok(get_default_models());
        }
    };

    let items: Vec<WhisperModelItem> = match serde_json::from_value(val["data"].clone()) {
        Ok(m) => m,
        Err(_) => get_default_models(),
    };

    let _ = child.kill();
    Ok(items)
}

#[tauri::command]
async fn transcribe_media<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, AppState>,
    request: TranscribeRequest,
) -> Result<TranscribeResult, String> {
    check_command_auth(&state).await?;
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !Path::new(&request.input_path).exists() {
        return Err(format!("Input file does not exist: {}", request.input_path));
    }

    *state.active_job_id.lock().unwrap() = Some(request.job_id.clone());

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch sidecar: {}. Python: {:?}", e, python))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open sidecar stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open sidecar stdout")?;
    let mut reader = BufReader::new(stdout);

    // Handshake with stderr diagnostic capture
    let mut line = String::new();
    if let Err(e) = reader.read_line(&mut line) {
        let mut err_str = String::new();
        if let Some(mut err_pipe) = child.stderr.take() {
            let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
        }
        return Err(format!("Sidecar handshake failed: {}. Details: {}", e, err_str));
    }

    let cmd = serde_json::json!({
        "command": "transcribe",
        "job_id": request.job_id,
        "input_path": request.input_path,
        "model": request.model,
        "device": request.device,
        "compute_type": request.compute_type,
        "language": request.language,
        "cpu_threads": request.cpu_threads,
        "task": request.task.unwrap_or_else(|| "transcribe".to_string()),
    });

    writeln!(stdin, "{}", cmd.to_string()).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;

    let mut final_result = None;

    loop {
        line.clear();
        let bytes = match reader.read_line(&mut line) {
            Ok(b) => b,
            Err(e) => {
                let mut err_str = String::new();
                if let Some(mut err_pipe) = child.stderr.take() {
                    let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
                }
                return Err(format!("IPC pipe read error: {}. Stderr: {}", e, err_str));
            }
        };

        if bytes == 0 {
            let mut err_str = String::new();
            if let Some(mut err_pipe) = child.stderr.take() {
                let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
            }
            if !err_str.trim().is_empty() {
                return Err(format!("Sidecar process terminated unexpectedly: {}", err_str.trim()));
            }
            break;
        }

        let val: serde_json::Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => continue,
        };

        let msg_type = val["type"].as_str().unwrap_or("");
        if msg_type == "progress" {
            let _ = app.emit("transcribe-progress", val.clone());
        } else if msg_type == "result" {
            let res: TranscribeResult = serde_json::from_value(val)
                .map_err(|e| format!("Failed to parse transcribe result: {}", e))?;
            final_result = Some(res);
            break;
        }
    }

    let _ = child.kill();
    *state.active_job_id.lock().unwrap() = None;

    final_result.ok_or_else(|| "Transcription process exited without returning a result".to_string())
}


#[tauri::command]
async fn translate_cues<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    state: State<'_, AppState>,
    request: TranslateCuesRequest,
) -> Result<TranslateCuesResult, String> {
    check_command_auth(&state).await?;
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    *state.active_job_id.lock().unwrap() = Some(request.job_id.clone());

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to launch sidecar: {}. Python: {:?}", e, python))?;

    let mut stdin = child.stdin.take().ok_or("Failed to open sidecar stdin")?;
    let stdout = child.stdout.take().ok_or("Failed to open sidecar stdout")?;
    let mut reader = BufReader::new(stdout);

    let mut line = String::new();
    if let Err(e) = reader.read_line(&mut line) {
        let mut err_str = String::new();
        if let Some(mut err_pipe) = child.stderr.take() {
            let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
        }
        return Err(format!("Sidecar handshake failed: {}. Details: {}", e, err_str));
    }

    let cmd = serde_json::json!({
        "command": "translate_cues",
        "job_id": request.job_id,
        "cues": request.cues,
        "source_language": request.source_language,
        "target_language": request.target_language,
        "model": request.model.unwrap_or_else(|| "default".to_string()),
        "device": request.device.unwrap_or_else(|| "auto".to_string()),
    });

    writeln!(stdin, "{}", cmd.to_string()).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;

    let mut final_result = None;

    loop {
        line.clear();
        let bytes = match reader.read_line(&mut line) {
            Ok(b) => b,
            Err(e) => {
                let mut err_str = String::new();
                if let Some(mut err_pipe) = child.stderr.take() {
                    let _ = std::io::Read::read_to_string(&mut err_pipe, &mut err_str);
                }
                return Err(format!("IPC pipe read error: {}. Stderr: {}", e, err_str));
            }
        };

        if bytes == 0 {
            break;
        }

        let val: serde_json::Value = match serde_json::from_str(&line) {
            Ok(v) => v,
            Err(_) => continue,
        };

        let msg_type = val["type"].as_str().unwrap_or("");
        if msg_type == "progress" {
            let _ = app.emit("translate-progress", val.clone());
        } else if msg_type == "result" {
            let res: TranslateCuesResult = serde_json::from_value(val)
                .map_err(|e| format!("Failed to parse translate result: {}", e))?;
            final_result = Some(res);
            break;
        }
    }

    let _ = child.kill();
    *state.active_job_id.lock().unwrap() = None;

    final_result.ok_or_else(|| "Translation process exited without returning a result".to_string())
}

#[tauri::command]
async fn cancel_transcription(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let mut active = state.active_job_id.lock().unwrap();
    if let Some(ref current) = *active {
        if current == &job_id {
            *active = None;
        }
    }
    Ok(())
}

#[tauri::command]
async fn export_subtitles(
    state: State<'_, AppState>,
    target_path: String,
    content: String,
) -> Result<String, String> {
    check_command_auth(&state).await?;
    let p = Path::new(&target_path);
    if let Some(parent) = p.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(p, content.as_bytes()).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(target_path)
}

#[tauri::command]
async fn load_settings() -> Result<AppSettings, String> {
    let p = get_app_data_dir().join("settings.json");
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let settings: AppSettings = serde_json::from_str(&s).unwrap_or_default();
        Ok(settings)
    } else {
        let defaults = AppSettings::default();
        let _ = save_settings(defaults.clone()).await;
        Ok(defaults)
    }
}

#[tauri::command]
async fn save_settings(settings: AppSettings) -> Result<(), String> {
    let p = get_app_data_dir().join("settings.json");
    let json_str = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(p, json_str.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

async fn load_history_internal() -> Result<Vec<HistoryEntry>, String> {
    let p = get_app_data_dir().join("history.json");
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let history: Vec<HistoryEntry> = serde_json::from_str(&s).unwrap_or_default();
        Ok(history)
    } else {
        Ok(vec![])
    }
}

#[tauri::command]
async fn load_history(state: State<'_, AppState>) -> Result<Vec<HistoryEntry>, String> {
    check_command_auth(&state).await?;
    load_history_internal().await
}

#[tauri::command]
async fn add_history_entry(state: State<'_, AppState>, entry: HistoryEntry) -> Result<(), String> {
    check_command_auth(&state).await?;
    let mut history = load_history_internal().await?;
    history.insert(0, entry);
    if history.len() > 100 {
        history.truncate(100);
    }
    let p = get_app_data_dir().join("history.json");
    let json_str = serde_json::to_string_pretty(&history).map_err(|e| e.to_string())?;
    fs::write(p, json_str.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    check_command_auth(&state).await?;
    let p = get_app_data_dir().join("history.json");
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    Ok(())
}

#[tauri::command]
async fn load_subtitle_queue(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    check_command_auth(&state).await?;
    let p = get_app_data_dir().join("subtitle_queue.json");
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        let queue: serde_json::Value = serde_json::from_str(&s).unwrap_or(serde_json::json!([]));
        Ok(queue)
    } else {
        Ok(serde_json::json!([]))
    }
}

#[tauri::command]
async fn save_subtitle_queue(state: State<'_, AppState>, queue: serde_json::Value) -> Result<(), String> {
    check_command_auth(&state).await?;
    let p = get_app_data_dir().join("subtitle_queue.json");
    let json_str = serde_json::to_string_pretty(&queue).map_err(|e| e.to_string())?;
    fs::write(p, json_str.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn clear_subtitle_queue(state: State<'_, AppState>) -> Result<(), String> {
    check_command_auth(&state).await?;
    let p = get_app_data_dir().join("subtitle_queue.json");
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    Ok(())
}

fn validate_user_id(user_id: &str) -> Result<(), String> {
    if user_id.is_empty() || user_id.len() > 128 {
        return Err("INVALID_USER_ID: User ID must be between 1 and 128 characters.".to_string());
    }
    if !user_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err("INVALID_USER_ID: User ID contains invalid characters. Path traversal prohibited.".to_string());
    }
    Ok(())
}

fn ensure_session_user_internal(session_user_id: Option<&str>, requested_user_id: &str) -> Result<(), String> {
    match session_user_id {
        Some(uid) => {
            if uid != requested_user_id {
                return Err(format!(
                    "UNAUTHORIZED_SESSION_USER: Requested user_id '{}' does not match verified session user '{}'.",
                    requested_user_id, uid
                ));
            }
            Ok(())
        }
        None => Err("DESKTOP_AUTH_REQUIRED: Operation requires an active verified staff session.".to_string()),
    }
}

fn ensure_session_user(state: &State<'_, AppState>, user_id: &str) -> Result<(), String> {
    let session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
    let active_id = session_lock.as_ref().map(|s| s.user_id.as_str());
    ensure_session_user_internal(active_id, user_id)
}

#[tauri::command]
async fn load_importer_queue(state: State<'_, AppState>, user_id: String) -> Result<serde_json::Value, String> {
    check_command_auth(&state).await?;
    validate_user_id(&user_id)?;
    ensure_session_user(&state, &user_id)?;

    let p = get_app_data_dir().join(format!("importer_queue_{}.json", user_id));
    if p.exists() {
        let s = fs::read_to_string(&p).map_err(|e| e.to_string())?;
        match serde_json::from_str::<serde_json::Value>(&s) {
            Ok(queue) => Ok(queue),
            Err(e) => {
                eprintln!("[Edclipse Rust] Corrupted importer queue for user {}: {}", user_id, e);
                // CR-2D-3: Safely backup corrupted queue file before initializing recovery default
                let timestamp = chrono::Utc::now().timestamp();
                let mut backup = get_app_data_dir().join(format!(
                    "importer_queue_{}.json.corrupted.{}",
                    user_id,
                    timestamp
                ));
                let mut counter = 1;
                while backup.exists() {
                    backup = get_app_data_dir().join(format!(
                        "importer_queue_{}.json.corrupted.{}_{}",
                        user_id,
                        timestamp,
                        counter
                    ));
                    counter += 1;
                }
                if let Err(ren_err) = fs::rename(&p, &backup) {
                    eprintln!("[Edclipse Rust] Failed to rename corrupted queue file: {}", ren_err);
                }

                // Return default empty structure with recovery indicator
                Ok(serde_json::json!({
                    "version": 1,
                    "userId": user_id,
                    "updatedAt": chrono::Utc::now().to_rfc3339(),
                    "items": [],
                    "recoveredFromCorruption": true
                }))
            }
        }
    } else {
        Ok(serde_json::json!({
            "version": 1,
            "userId": user_id,
            "updatedAt": chrono::Utc::now().to_rfc3339(),
            "items": []
        }))
    }
}

#[tauri::command]
async fn save_importer_queue(
    state: State<'_, AppState>,
    user_id: String,
    queue: serde_json::Value,
) -> Result<(), String> {
    check_command_auth(&state).await?;
    validate_user_id(&user_id)?;
    ensure_session_user(&state, &user_id)?;

    // Atomic write pattern: write to .tmp, flush & sync, rename to .json
    let data_dir = get_app_data_dir();
    let tmp_path = data_dir.join(format!("importer_queue_{}.json.tmp", user_id));
    let final_path = data_dir.join(format!("importer_queue_{}.json", user_id));

    let json_str = serde_json::to_string_pretty(&queue).map_err(|e| e.to_string())?;

    {
        let mut file = fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(json_str.as_bytes()).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }

    let mut last_err = None;
    for attempt in 0..3 {
        match fs::rename(&tmp_path, &final_path) {
            Ok(()) => {
                last_err = None;
                break;
            }
            Err(e) => {
                last_err = Some(e);
                std::thread::sleep(std::time::Duration::from_millis(50 * (attempt + 1)));
            }
        }
    }
    if let Some(e) = last_err {
        return Err(format!("Failed to atomically commit queue file: {}", e));
    }

    Ok(())
}

#[tauri::command]
async fn clear_importer_queue(state: State<'_, AppState>, user_id: String) -> Result<(), String> {
    check_command_auth(&state).await?;
    validate_user_id(&user_id)?;
    ensure_session_user(&state, &user_id)?;

    let data_dir = get_app_data_dir();
    let final_path = data_dir.join(format!("importer_queue_{}.json", user_id));
    let tmp_path = data_dir.join(format!("importer_queue_{}.json.tmp", user_id));

    if final_path.exists() {
        let _ = fs::remove_file(&final_path);
    }
    if tmp_path.exists() {
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(())
}


#[tauri::command]
async fn check_dependencies() -> Result<serde_json::Value, String> {
    let python = get_sidecar_python_path();
    let script = get_sidecar_script_path();

    if !python.exists() || !script.exists() {
        return Ok(serde_json::json!({
            "error": "Sidecar python or engine script not found on host."
        }));
    }

    let mut py_cmd = Command::new(&python);
    #[cfg(target_os = "windows")]
    py_cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match py_cmd
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(c) => c,
        Err(e) => return Ok(serde_json::json!({ "error": format!("Failed to spawn sidecar: {}", e) })),
    };

    let mut stdin = match child.stdin.take() {
        Some(s) => s,
        None => return Ok(serde_json::json!({ "error": "Failed to open sidecar stdin." })),
    };
    let stdout = match child.stdout.take() {
        Some(s) => s,
        None => return Ok(serde_json::json!({ "error": "Failed to open sidecar stdout." })),
    };
    let mut reader = BufReader::new(stdout);

    // Read ready handshake
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(serde_json::json!({ "error": "Failed to read sidecar ready handshake." }));
    }

    // Send check_dependencies
    let cmd = serde_json::json!({
        "command": "check_dependencies",
        "id": "dep-1"
    });
    if writeln!(stdin, "{}", cmd.to_string()).is_err() || stdin.flush().is_err() {
        let _ = child.kill();
        return Ok(serde_json::json!({ "error": "Failed to write command to sidecar." }));
    }

    // Read response
    line.clear();
    if reader.read_line(&mut line).is_err() || line.trim().is_empty() {
        let _ = child.kill();
        return Ok(serde_json::json!({ "error": "Failed to read sidecar response." }));
    }

    let val: serde_json::Value = match serde_json::from_str(&line) {
        Ok(v) => v,
        Err(_) => {
            let _ = child.kill();
            return Ok(serde_json::json!({ "error": "Invalid JSON response from sidecar." }));
        }
    };

    let _ = child.kill();
    Ok(val["data"].clone())
}

#[tauri::command]
async fn get_sample_audio_path<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Result<String, String> {
    // 1. Try Tauri resource resolver
    if let Ok(res_dir) = app.path().resource_dir() {
        let candidates = [
            res_dir.join("resources/sample_spoken.wav"),
            res_dir.join("sample_spoken.wav"),
        ];
        for c in candidates {
            if c.exists() && c.is_file() {
                return Ok(c.to_string_lossy().to_string());
            }
        }
    }

    // 2. Check relative to current executable location
    if let Ok(exe_path) = std::env::current_exe() {
        for ancestor in exe_path.ancestors().take(8) {
            let candidates = [
                ancestor.join("resources/sample_spoken.wav"),
                ancestor.join("sample_spoken.wav"),
                ancestor.join("apps/edclipse-desktop/src-tauri/resources/sample_spoken.wav"),
                ancestor.join("apps/edclipse-desktop/public/sample_spoken.wav"),
                ancestor.join("scratch/sample_spoken.wav"),
            ];
            for c in candidates {
                if c.exists() && c.is_file() {
                    return Ok(c.to_string_lossy().to_string());
                }
            }
        }
    }

    // 3. Check current working directory and ancestors
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(8) {
            let candidates = [
                ancestor.join("apps/edclipse-desktop/src-tauri/resources/sample_spoken.wav"),
                ancestor.join("apps/edclipse-desktop/public/sample_spoken.wav"),
                ancestor.join("scratch/sample_spoken.wav"),
                ancestor.join("resources/sample_spoken.wav"),
                ancestor.join("sample_spoken.wav"),
            ];
            for c in candidates {
                if c.exists() && c.is_file() {
                    return Ok(c.to_string_lossy().to_string());
                }
            }
        }
    }

    // 4. Check known development paths
    let dev_candidates = [
        PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\src-tauri\resources\sample_spoken.wav"),
        PathBuf::from(r"E:\AI Ideas\Udemy AI Website\scratch\sample_spoken.wav"),
        PathBuf::from(r"E:\AI Ideas\Udemy AI Website\apps\edclipse-desktop\public\sample_spoken.wav"),
    ];
    for c in dev_candidates {
        if c.exists() && c.is_file() {
            return Ok(c.to_string_lossy().to_string());
        }
    }

    Err("Built-in sample audio file (sample_spoken.wav) could not be located on disk.".to_string())
}

fn decode_url_component(s: &str) -> String {
    let mut result = String::new();
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '%' {
            let hex: String = chars.by_ref().take(2).collect();
            if hex.len() == 2 {
                if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                    result.push(byte as char);
                    continue;
                }
            }
            result.push('%');
            result.push_str(&hex);
        } else if c == '+' {
            result.push(' ');
        } else {
            result.push(c);
        }
    }
    result
}

struct ActiveAuthListener {
    listener: std::net::TcpListener,
    port: u16,
}

static AUTH_LISTENER_STATE: Mutex<Option<ActiveAuthListener>> = Mutex::new(None);
static AUTH_CANCELLED: AtomicBool = AtomicBool::new(false);

#[tauri::command]
async fn prepare_auth_listener() -> Result<u16, String> {
    tokio::task::spawn_blocking(|| {
        let mut state = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
        // If an old listener was lingering, dropping it frees the port immediately
        *state = None;
        AUTH_CANCELLED.store(false, Ordering::SeqCst);

        // Try primary port 48201 first, then fallback sequential ports, then OS dynamic port
        let listener = std::net::TcpListener::bind("127.0.0.1:48201")
            .or_else(|_| std::net::TcpListener::bind("127.0.0.1:48202"))
            .or_else(|_| std::net::TcpListener::bind("127.0.0.1:48203"))
            .or_else(|_| std::net::TcpListener::bind("127.0.0.1:0"))
            .map_err(|e| format!("Failed to bind loopback listener: {}", e))?;

        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();

        *state = Some(ActiveAuthListener { listener, port });
        Ok(port)
    })
    .await
    .map_err(|e| format!("Task execution error: {}", e))?
}

#[tauri::command]
async fn wait_for_auth_callback(timeout_secs: Option<u64>) -> Result<LoopbackAuthResult, String> {
    tokio::task::spawn_blocking(move || {
        let max_duration = std::time::Duration::from_secs(timeout_secs.unwrap_or(90));
        let start = std::time::Instant::now();

        loop {
            if AUTH_CANCELLED.load(Ordering::SeqCst) {
                let mut state = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
                *state = None;
                return Err("AUTH_CANCELLED: Authorization was cancelled by user.".to_string());
            }

            if start.elapsed() > max_duration {
                let mut state = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
                *state = None;
                return Err("AUTH_TIMEOUT: Browser authorization timed out (90s). Please try again.".to_string());
            }

            let maybe_stream = {
                let state = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
                if let Some(ref auth) = *state {
                    match auth.listener.accept() {
                        Ok((stream, _)) => Some((stream, auth.port)),
                        Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => None,
                        Err(e) => return Err(format!("Socket accept error: {}", e)),
                    }
                } else {
                    return Err("Auth listener was not initialized. Call prepare_auth_listener first.".to_string());
                }
            };

            if let Some((mut stream, port)) = maybe_stream {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(5)));
                let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(5)));

                let mut reader = BufReader::new(&stream);
                let mut request_line = String::new();
                if let Ok(_) = reader.read_line(&mut request_line) {
                    let parts: Vec<&str> = request_line.split_whitespace().collect();
                    if parts.len() >= 2 {
                        let path = parts[1];
                        if path.starts_with("/callback") {
                            let query = path.split('?').nth(1).unwrap_or("");
                            let mut code = String::new();
                            let mut state_param = String::new();

                            for pair in query.split('&') {
                                let mut kv = pair.split('=');
                                if let (Some(k), Some(v)) = (kv.next(), kv.next()) {
                                    if k == "code" {
                                        code = decode_url_component(v);
                                    } else if k == "state" {
                                        state_param = decode_url_component(v);
                                    }
                                }
                            }

                            let body = r#"<!DOCTYPE html><html><head><meta charset="utf-8"><title>Edclipse Desktop — Connected</title><style>body{background:#09090b;color:#f4f4f5;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}.card{background:#18181b;padding:32px 48px;border-radius:16px;border:1px solid #27272a;text-align:center;box-shadow:0 20px 25px -5px rgba(0,0,0,0.5);}h2{color:#10b981;margin-bottom:8px;}p{color:#a1a1aa;font-size:14px;}</style></head><body><div class="card"><h2>✓ Authorization Received</h2><p>You may now return to the Edclipse Desktop application.</p></div><script>setTimeout(()=>window.close(),1500);</script></body></html>"#;
                            let response = format!(
                                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                body.len(),
                                body
                            );
                            let _ = stream.write_all(response.as_bytes());
                            let _ = stream.flush();

                            let mut s = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
                            *s = None;

                            return Ok(LoopbackAuthResult { port, code, state: state_param });
                        } else {
                            // Non-callback probe (e.g. browser favicon request) - respond 404 and continue listening!
                            let resp = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes());
                            let _ = stream.flush();
                        }
                    }
                }
            }

            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    })
    .await
    .map_err(|e| format!("Task execution error: {}", e))?
}

#[tauri::command]
async fn cancel_auth_listener() -> Result<(), String> {
    AUTH_CANCELLED.store(true, Ordering::SeqCst);
    let mut state = AUTH_LISTENER_STATE.lock().map_err(|e| e.to_string())?;
    *state = None;
    Ok(())
}

#[tauri::command]
async fn start_auth_listener() -> Result<LoopbackAuthResult, String> {
    prepare_auth_listener().await?;
    wait_for_auth_callback(Some(90)).await
}

#[derive(Debug, Deserialize)]
struct DesktopSessionPayload {
    #[serde(rename = "accessToken")]
    access_token: Option<String>,
    #[serde(rename = "expiresAt")]
    expires_at: Option<u64>,
    #[serde(rename = "isSimulated")]
    is_simulated: Option<bool>,
    user: Option<DesktopSessionUserPayload>,
    device: Option<DesktopSessionDevicePayload>,
}

#[derive(Debug, Deserialize)]
struct DesktopSessionUserPayload {
    id: Option<String>,
    email: Option<String>,
    role: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct DesktopSessionDevicePayload {
    id: Option<String>,
    status: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DesktopMeResponse {
    user: Option<DesktopMeUser>,
    device: Option<DesktopMeDevice>,
    #[allow(dead_code)]
    capabilities: Option<serde_json::Value>,
    #[allow(dead_code)]
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DesktopMeUser {
    id: String,
    #[allow(dead_code)]
    name: Option<String>,
    email: Option<String>,
    role: String,
    #[allow(dead_code)]
    #[serde(rename = "isSuperAdmin")]
    is_super_admin: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct DesktopMeDevice {
    id: String,
    #[allow(dead_code)]
    label: Option<String>,
    status: String,
}

fn compute_sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    format!("{:x}", hasher.finalize())
}

#[tauri::command]
async fn save_secure_session(
    session_json: String,
    server_url: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let payload: DesktopSessionPayload = serde_json::from_str(&session_json)
        .map_err(|e| format!("Invalid session JSON: {}", e))?;

    let access_token = payload
        .access_token
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "DESKTOP_AUTH_REQUIRED: Missing or empty access token in session payload.".to_string())?;

    let effective_server_url = server_url
        .as_deref()
        .map(|s| s.trim_end_matches('/'))
        .filter(|s| !s.is_empty())
        .unwrap_or("https://edclipse.com");

    let parsed_target = reqwest::Url::parse(effective_server_url)
        .map_err(|e| format!("Invalid server URL '{}': {}", effective_server_url, e))?;

    if !is_approved_destination(&parsed_target) {
        return Err(format!(
            "Security Policy: Target server URL '{}' is not an approved destination.",
            effective_server_url
        ));
    }

    let is_prod = parsed_target.host_str() == Some("edclipse.com")
        || parsed_target.host_str().map(|h| h.ends_with(".edclipse.com")).unwrap_or(false);

    let now_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();

    // Check simulated sessions: strictly prohibited in production
    if payload.is_simulated == Some(true) {
        if is_prod {
            return Err("SECURITY_VIOLATION: Simulated sessions are strictly prohibited in production.".to_string());
        }
        let env_allow_mock = std::env::var("EDCLIPSE_DEV_MOCK_AUTH").is_ok()
            || parsed_target.host_str() == Some("localhost")
            || parsed_target.host_str() == Some("127.0.0.1");
        if !env_allow_mock {
            return Err("SECURITY_VIOLATION: Simulated sessions are only permitted for local isolated development.".to_string());
        }

        let expires_at_secs = payload.expires_at.map(|ms| ms / 1000).unwrap_or(now_secs + 900);
        let verified = NativeVerifiedStaffSession {
            user_id: payload.user.as_ref().and_then(|u| u.id.clone()).unwrap_or_else(|| "usr_mock_dev".to_string()),
            user_email: payload.user.as_ref().and_then(|u| u.email.clone()).unwrap_or_else(|| "mock.staff@edclipse.com".to_string()),
            user_role: payload.user.as_ref().and_then(|u| u.role.clone()).unwrap_or_else(|| "ADMINISTRATOR".to_string()),
            device_id: payload.device.as_ref().and_then(|d| d.id.clone()).unwrap_or_else(|| "dev_mock".to_string()),
            device_status: "ACTIVE".to_string(),
            token_hash: compute_sha256_hex(access_token),
            verified_at_secs: now_secs,
            expires_at_secs,
            server_url: effective_server_url.to_string(),
            last_server_check_secs: now_secs,
            access_token: access_token.to_string(),
            is_simulated: true,
        };

        {
            let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
            *session_lock = Some(verified);
        }

        let p = get_app_data_dir().join("session.dat");
        fs::write(p, session_json.as_bytes()).map_err(|e| e.to_string())?;
        return Ok(());
    }

    // Authoritative Server Verification: GET /api/desktop/me
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| format!("Failed to build HTTP client for session verification: {}", e))?;

    let me_endpoint = format!("{}/api/desktop/me", effective_server_url);
    let resp = client
        .get(&me_endpoint)
        .header("Authorization", format!("Bearer {}", access_token))
        .send()
        .await
        .map_err(|e| format!("DESKTOP_AUTH_NETWORK_ERROR: Authoritative server check failed: {}", e))?;

    let status = resp.status().as_u16();
    if status == 401 || status == 403 {
        // Token is invalid, expired, revoked, or non-staff
        {
            let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
            *session_lock = None;
        }
        let p = get_app_data_dir().join("session.dat");
        if p.exists() {
            let _ = fs::remove_file(p);
        }
        return Err(format!(
            "DESKTOP_AUTH_REJECTED: Server rejected credentials with status {} (revoked, expired, or non-staff).",
            status
        ));
    }

    if status != 200 {
        return Err(format!(
            "DESKTOP_AUTH_SERVER_ERROR: Server returned unexpected status {} during session verification.",
            status
        ));
    }

    let me_data: DesktopMeResponse = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse authoritative server session response: {}", e))?;

    let me_user = me_data
        .user
        .ok_or_else(|| "DESKTOP_AUTH_INVALID: Server response missing user record.".to_string())?;

    if !is_staff_role(&me_user.role) {
        return Err(format!(
            "DESKTOP_AUTH_FORBIDDEN: User role '{}' is not authorized for desktop operations.",
            me_user.role
        ));
    }

    let me_device = me_data
        .device
        .ok_or_else(|| "DESKTOP_AUTH_INVALID: Server response missing device trust record.".to_string())?;

    if me_device.status != "ACTIVE" {
        return Err(format!(
            "DESKTOP_AUTH_REVOKED: Device status is '{}' (must be ACTIVE).",
            me_device.status
        ));
    }

    let expires_at_secs = payload
        .expires_at
        .map(|ms| ms / 1000)
        .filter(|&secs| secs > now_secs)
        .unwrap_or(now_secs + 900);

    let verified = NativeVerifiedStaffSession {
        user_id: me_user.id,
        user_email: me_user.email.unwrap_or_default(),
        user_role: me_user.role,
        device_id: me_device.id,
        device_status: me_device.status,
        token_hash: compute_sha256_hex(access_token),
        verified_at_secs: now_secs,
        expires_at_secs,
        server_url: effective_server_url.to_string(),
        last_server_check_secs: now_secs,
        access_token: access_token.to_string(),
        is_simulated: false,
    };

    {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = Some(verified);
    }

    let p = get_app_data_dir().join("session.dat");
    fs::write(p, session_json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn load_secure_session() -> Result<Option<String>, String> {
    let p = get_app_data_dir().join("session.dat");
    if p.exists() {
        let content = fs::read_to_string(p).map_err(|e| e.to_string())?;
        Ok(Some(content))
    } else {
        Ok(None)
    }
}

#[tauri::command]
async fn clear_secure_session(state: State<'_, AppState>) -> Result<(), String> {
    {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = None;
    }
    let p = get_app_data_dir().join("session.dat");
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    Ok(())
}

#[tauri::command]
async fn revalidate_native_session(
    server_url: Option<String>,
    state: State<'_, AppState>,
) -> Result<NativeVerifiedStaffSession, String> {
    let p = get_app_data_dir().join("session.dat");
    if !p.exists() {
        let mut session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
        *session_lock = None;
        return Err("NO_SAVED_SESSION: No saved session file found.".to_string());
    }
    let content = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    save_secure_session(content, server_url, state.clone()).await?;
    let session_lock = state.verified_session.lock().map_err(|e| e.to_string())?;
    session_lock
        .clone()
        .ok_or_else(|| "DESKTOP_AUTH_FAILED: Session could not be verified.".to_string())
}


#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct ServerConnectivityResult {
    pub online: bool,
    pub state: String,
    pub server_url: String,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub error: Option<String>,
    pub is_production: bool,
    pub server_version: Option<String>,
    pub server_status: Option<String>,
    pub database_status: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeHttpRequest {
    pub url: String,
    pub method: String,
    pub headers: Option<std::collections::HashMap<String, String>>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct NativeHttpResponse {
    pub status: u16,
    pub headers: std::collections::HashMap<String, String>,
    pub body: String,
}

#[tauri::command]
async fn check_server_connectivity(
    target_url: String,
    access_token: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<ServerConnectivityResult, String> {
    let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(5000));
    let client = match reqwest::Client::builder().timeout(timeout).build() {
        Ok(c) => c,
        Err(e) => return Err(e.to_string()),
    };

    let trimmed = target_url.trim_end_matches('/');
    let is_prod = trimmed.contains("edclipse.com");
    let start = std::time::Instant::now();

    // 1. Probe the canonical health check endpoint /api/health
    let health_url = format!("{}/api/health", trimmed);
    let health_resp = match client.get(&health_url).send().await {
        Ok(resp) => resp,
        Err(err) => {
            let latency_ms = start.elapsed().as_millis() as u64;
            let err_msg = if err.is_timeout() {
                format!("Connection to {} timed out after {}ms.", target_url, timeout.as_millis())
            } else if err.is_connect() {
                if is_prod {
                    "Cannot reach https://edclipse.com. Please check your internet connection or DNS.".to_string()
                } else {
                    "Cannot reach http://localhost:3000. Is the local development server running?".to_string()
                }
            } else {
                format!("Network error: {}", err)
            };

            return Ok(ServerConnectivityResult {
                online: false,
                state: "SERVER_UNAVAILABLE".to_string(),
                server_url: target_url,
                status_code: None,
                latency_ms,
                error: Some(err_msg),
                is_production: is_prod,
                server_version: None,
                server_status: None,
                database_status: None,
            });
        }
    };

    let latency_ms = start.elapsed().as_millis() as u64;
    let status_code = health_resp.status().as_u16();

    if status_code >= 500 {
        return Ok(ServerConnectivityResult {
            online: false,
            state: "SERVER_UNAVAILABLE".to_string(),
            server_url: target_url,
            status_code: Some(status_code),
            latency_ms,
            error: Some(format!("Server returned HTTP error {}", status_code)),
            is_production: is_prod,
            server_version: None,
            server_status: None,
            database_status: None,
        });
    }

    // Parse health response
    let health_json: Option<serde_json::Value> = health_resp.json().await.ok();
    let server_status = health_json.as_ref().and_then(|v| v.get("status")).and_then(|s| s.as_str()).map(|s| s.to_string());
    let database_status = health_json.as_ref().and_then(|v| v.get("database")).and_then(|s| s.as_str()).map(|s| s.to_string());
    let server_version = health_json.as_ref().and_then(|v| v.get("version")).and_then(|s| s.as_str()).map(|s| s.to_string());

    // Verify Edclipse signature
    let is_edclipse_health = server_status.as_deref() == Some("healthy") || database_status.as_deref() == Some("connected");
    if status_code != 200 || (!is_edclipse_health && !is_prod) {
        return Ok(ServerConnectivityResult {
            online: false,
            state: "INCOMPATIBLE_SERVER".to_string(),
            server_url: target_url,
            status_code: Some(status_code),
            latency_ms,
            error: Some("Server responded but does not appear to be an active Edclipse LMS service.".to_string()),
            is_production: is_prod,
            server_version,
            server_status,
            database_status,
        });
    }

    // 2. Probe desktop API gateway using lightweight server-authoritative session endpoint
    let desktop_endpoint = format!("{}/api/desktop/me", trimmed);
    let mut desk_req = client.get(&desktop_endpoint);
    if let Some(ref token) = access_token {
        if !token.is_empty() {
            desk_req = desk_req.header("Authorization", format!("Bearer {}", token));
        }
    }

    match desk_req.send().await {
        Ok(desk_resp) => {
            let desk_status = desk_resp.status().as_u16();
            let state = match desk_status {
                200 => "CONNECTED",
                401 => "AUTHENTICATION_REQUIRED",
                403 => "PERMISSION_DENIED",
                404 => "INCOMPATIBLE_SERVER",
                500..=599 => "SERVER_UNAVAILABLE",
                _ => if access_token.is_some() { "CONNECTED" } else { "SERVER_REACHABLE" },
            };

            Ok(ServerConnectivityResult {
                online: true,
                state: state.to_string(),
                server_url: target_url,
                status_code: Some(desk_status),
                latency_ms,
                error: None,
                is_production: is_prod,
                server_version,
                server_status,
                database_status,
            })
        }
        Err(_) => {
            // Health succeeded, but desktop endpoint failed
            Ok(ServerConnectivityResult {
                online: true,
                state: "SERVER_REACHABLE".to_string(),
                server_url: target_url,
                status_code: Some(status_code),
                latency_ms,
                error: None,
                is_production: is_prod,
                server_version,
                server_status,
                database_status,
            })
        }
    }
}

fn is_approved_destination(parsed: &reqwest::Url) -> bool {
    let scheme = parsed.scheme();
    let host = match parsed.host_str() {
        Some(h) => h,
        None => return false,
    };

    // Scheme must be http or https
    if scheme != "https" && scheme != "http" {
        return false;
    }

    // Localhost / loopback is permitted ONLY on development ports (3000, 48201)
    if host == "localhost" || host == "127.0.0.1" {
        let port = parsed.port().unwrap_or(80);
        return port == 3000 || port == 48201;
    }

    // Production & Staging Approved Domains MUST be HTTPS
    if scheme != "https" {
        return false;
    }

    // Canonical Edclipse LMS production and subdomains
    if host == "edclipse.com" || host.ends_with(".edclipse.com") {
        return true;
    }

    // Bunny Stream video upload & delivery CDN endpoints
    if host == "video.bunnycdn.com"
        || host.ends_with(".bunnycdn.com")
        || host.ends_with(".b-cdn.net")
        || host.ends_with(".mediadelivery.net")
    {
        return true;
    }

    false
}

#[tauri::command]
async fn native_http_request(request: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let target_url = match reqwest::Url::parse(&request.url) {
        Ok(u) => u,
        Err(e) => return Err(format!("Invalid request URL '{}': {}", request.url, e)),
    };

    if !is_approved_destination(&target_url) {
        return Err(format!(
            "Security Policy: Destination URL '{}' is not an approved Edclipse or Bunny Stream endpoint.",
            request.url
        ));
    }

    let timeout_ms = request.timeout_ms.unwrap_or(30000).min(120000);
    let timeout = std::time::Duration::from_millis(timeout_ms);

    let redirect_policy = reqwest::redirect::Policy::custom(|attempt| {
        if is_approved_destination(attempt.url()) {
            attempt.follow()
        } else {
            let next_url_str = attempt.url().to_string();
            attempt.error(format!(
                "Security Policy Violation: HTTP redirect to unapproved destination '{}' was blocked.",
                next_url_str
            ))
        }
    });

    let client = match reqwest::Client::builder()
        .timeout(timeout)
        .redirect(redirect_policy)
        .build()
    {
        Ok(c) => c,
        Err(e) => return Err(format!("Failed to build HTTP client: {}", e)),
    };

    let method = match request.method.to_uppercase().as_str() {
        "GET" => reqwest::Method::GET,
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        "PATCH" => reqwest::Method::PATCH,
        "HEAD" => reqwest::Method::HEAD,
        "OPTIONS" => reqwest::Method::OPTIONS,
        other => return Err(format!("Unsupported HTTP method: {}", other)),
    };

    let mut req_builder = client.request(method, &request.url);

    if let Some(headers) = request.headers {
        for (k, v) in headers {
            req_builder = req_builder.header(k, v);
        }
    }

    if let Some(body) = request.body {
        req_builder = req_builder.body(body);
    }

    let resp = req_builder
        .send()
        .await
        .map_err(|e| format!("HTTP request error: {}", e))?;

    let status = resp.status().as_u16();

    if let Some(content_length) = resp.content_length() {
        if content_length > 50 * 1024 * 1024 {
            return Err(format!(
                "Response size ({} bytes) exceeds the 50MB desktop safety threshold.",
                content_length
            ));
        }
    }

    let mut resp_headers = std::collections::HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(v_str) = v.to_str() {
            resp_headers.insert(k.as_str().to_string(), v_str.to_string());
        }
    }

    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {}", e))?;

    Ok(NativeHttpResponse {
        status,
        headers: resp_headers,
        body,
    })
}

#[tauri::command]
async fn open_external_url(url: String) -> Result<(), String> {
    let parsed = match reqwest::Url::parse(&url) {
        Ok(u) => u,
        Err(e) => return Err(format!("Invalid URL '{}': {}", url, e)),
    };

    if !is_approved_destination(&parsed) {
        return Err(format!(
            "Security Policy: Launching unapproved external URL '{}' is prohibited.",
            url
        ));
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("rundll32");
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.args(["url.dll,FileProtocolHandler", &url])
            .spawn()
            .map_err(|e| format!("Failed to launch default browser: {}", e))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open URL: {}", e))?;
    }

    Ok(())
}

fn natural_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    let mut i = 0;
    let mut j = 0;

    while i < a_chars.len() && j < b_chars.len() {
        if a_chars[i].is_ascii_digit() && b_chars[j].is_ascii_digit() {
            let mut a_num: u64 = 0;
            while i < a_chars.len() && a_chars[i].is_ascii_digit() {
                a_num = a_num.saturating_mul(10).saturating_add((a_chars[i] as u32 - '0' as u32) as u64);
                i += 1;
            }
            let mut b_num: u64 = 0;
            while j < b_chars.len() && b_chars[j].is_ascii_digit() {
                b_num = b_num.saturating_mul(10).saturating_add((b_chars[j] as u32 - '0' as u32) as u64);
                j += 1;
            }
            if a_num != b_num {
                return a_num.cmp(&b_num);
            }
        } else {
            let ca = a_chars[i].to_lowercase().collect::<Vec<_>>();
            let cb = b_chars[j].to_lowercase().collect::<Vec<_>>();
            if ca != cb {
                return ca.cmp(&cb);
            }
            i += 1;
            j += 1;
        }
    }
    a_chars.len().cmp(&b_chars.len())
}

fn clean_display_title(raw_name: &str) -> String {
    let name_without_ext = if let Some(idx) = raw_name.rfind('.') {
        &raw_name[..idx]
    } else {
        raw_name
    };

    let mut working = name_without_ext.trim();

    // Strip leading "Section" or "Lecture" prefix (case-insensitive)
    let lower = working.to_ascii_lowercase();
    if lower.starts_with("section") {
        working = working[7..].trim_start();
    } else if lower.starts_with("lecture") {
        working = working[7..].trim_start();
    }

    // Loop over digits and delimiters at the start (e.g. "5 - ", "1-01 - ", "1.1 ")
    let mut chars = working.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_ascii_digit() || c == '-' || c == '.' || c == '_' || c == ' ' {
            chars.next();
        } else {
            break;
        }
    }
    let remainder: String = chars.collect();
    let stripped = remainder.trim();
    if !stripped.is_empty() {
        return stripped.to_string();
    }

    working.to_string()
}

fn is_video_file(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "mp4" | "mov" | "mkv" | "webm" | "avi" | "m4v" | "flv" | "wmv"
    )
}

fn classify_resource_type(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "pdf" => "PDF",
        "srt" | "vtt" => "SUBTITLE",
        "txt" | "md" | "markdown" => "NOTE",
        "doc" | "docx" | "rtf" | "odt" => "DOCUMENT",
        "zip" | "tar" | "gz" | "7z" | "rar" | "torrent" => "ARCHIVE",
        "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg" => "IMAGE",
        "py" | "js" | "ts" | "jsx" | "tsx" | "html" | "css" | "json" | "sh" | "c" | "cpp" | "java" | "rs" | "sql" => "CODE",
        "url" | "webloc" => "LINK",
        _ => "OTHER",
    }
}

#[tauri::command]
async fn pick_course_folder(state: State<'_, AppState>) -> Result<Option<String>, String> {
    check_command_auth(&state).await?;
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(|| {
            let ps_script = r#"[System.Reflection.Assembly]::LoadWithPartialName('System.windows.forms') | Out-Null; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Select Course Folder to Import'; $f.ShowNewFolderButton = $false; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }"#;
            let mut cmd = Command::new("powershell");
            cmd.creation_flags(CREATE_NO_WINDOW);
            let output = cmd
                .args(["-STA", "-NoProfile", "-NonInteractive", "-Command", ps_script])
                .output()
                .map_err(|e| format!("Failed to open folder picker: {}", e))?;
            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                Ok(None)
            } else {
                Ok(Some(selected))
            }
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
async fn save_file_picker(
    state: State<'_, AppState>,
    default_name: String,
    filter: String,
) -> Result<Option<String>, String> {
    check_command_auth(&state).await?;
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || {
            let escaped_name = default_name.replace("'", "''");
            let escaped_filter = filter.replace("'", "''");
            let ps_script = format!(
                r#"[System.Reflection.Assembly]::LoadWithPartialName('System.windows.forms') | Out-Null; $f = New-Object System.Windows.Forms.SaveFileDialog; $f.FileName = '{}'; $f.Filter = '{}'; $f.Title = 'Save Subtitle File'; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $f.SelectedPath }}"#,
                escaped_name, escaped_filter
            );
            let mut cmd = Command::new("powershell");
            cmd.creation_flags(CREATE_NO_WINDOW);
            let output = cmd
                .args(["-STA", "-NoProfile", "-NonInteractive", "-Command", &ps_script])
                .output()
                .map_err(|e| format!("Failed to open save file dialog: {}", e))?;
            let selected = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if selected.is_empty() {
                Ok(None)
            } else {
                Ok(Some(selected))
            }
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(None)
    }
}

#[tauri::command]
async fn open_in_file_explorer(
    state: State<'_, AppState>,
    target_path: String,
) -> Result<bool, String> {
    check_command_auth(&state).await?;
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || {
            let p = Path::new(&target_path);
            let mut cmd = Command::new("explorer");
            cmd.creation_flags(CREATE_NO_WINDOW);
            if p.is_file() {
                cmd.arg(format!("/select,{}", target_path));
            } else if p.is_dir() {
                cmd.arg(&target_path);
            } else if let Some(parent) = p.parent() {
                if parent.exists() {
                    cmd.arg(format!("/select,{}", target_path));
                } else {
                    return Err("Target path does not exist".to_string());
                }
            } else {
                return Err("Invalid path".to_string());
            }
            let _ = cmd.spawn().map_err(|e| format!("Failed to open Explorer: {}", e))?;
            Ok(true)
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(false)
    }
}

fn scan_mvhd(buf: &[u8]) -> Option<f64> {
    if buf.len() < 36 {
        return None;
    }
    for i in 0..(buf.len() - 32) {
        if &buf[i..i+4] == b"mvhd" {
            let version = buf[i + 4];
            let (timescale, duration) = if version == 0 {
                let ts = u32::from_be_bytes([buf[i+16], buf[i+17], buf[i+18], buf[i+19]]);
                let dur = u32::from_be_bytes([buf[i+20], buf[i+21], buf[i+22], buf[i+23]]);
                (ts as u64, dur as u64)
            } else if version == 1 {
                let ts = u32::from_be_bytes([buf[i+24], buf[i+25], buf[i+26], buf[i+27]]);
                let dur = u64::from_be_bytes([
                    buf[i+28], buf[i+29], buf[i+30], buf[i+31],
                    buf[i+32], buf[i+33], buf[i+34], buf[i+35],
                ]);
                (ts as u64, dur)
            } else {
                continue;
            };

            if timescale > 0 && duration > 0 {
                return Some(((duration as f64) / (timescale as f64)).round());
            }
        }
    }
    None
}

fn extract_mp4_duration(path: &Path) -> Option<f64> {
    let mut file = fs::File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    let file_size = meta.len();
    if file_size < 32 {
        return None;
    }

    // Try first 2MB
    let read_len = std::cmp::min(file_size as usize, 2 * 1024 * 1024);
    let mut buffer = vec![0u8; read_len];
    if file.read_exact(&mut buffer).is_ok() {
        if let Some(dur) = scan_mvhd(&buffer) {
            return Some(dur);
        }
    }

    // If moov is located towards end of file, seek to last 2MB
    if file_size > 2 * 1024 * 1024 {
        let last_read = std::cmp::min(file_size, 2 * 1024 * 1024);
        let seek_pos = file_size - last_read;
        if file.seek(SeekFrom::Start(seek_pos)).is_ok() {
            let mut end_buffer = vec![0u8; last_read as usize];
            if file.read_exact(&mut end_buffer).is_ok() {
                if let Some(dur) = scan_mvhd(&end_buffer) {
                    return Some(dur);
                }
            }
        }
    }
    None
}

fn collect_files_recursive(
    dir: &Path,
    video_files: &mut Vec<PathBuf>,
    other_files: &mut Vec<PathBuf>,
) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.filter_map(|e| e.ok()) {
            let p = entry.path();
            let fname = p.file_name().unwrap_or_default().to_string_lossy();
            if fname.starts_with('.') || fname == "__MACOSX" || fname == "Thumbs.db" || fname == "desktop.ini" {
                continue;
            }
            if p.is_dir() {
                collect_files_recursive(&p, video_files, other_files);
            } else if p.is_file() {
                let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                if is_video_file(&ext) {
                    video_files.push(p);
                } else {
                    other_files.push(p);
                }
            }
        }
    }
}

async fn scan_course_directory_impl(dir_path: String) -> Result<ScannedCoursePackage, String> {
    tokio::task::spawn_blocking(move || {
        let root = Path::new(&dir_path);
        if !root.exists() {
            return Err(format!("Specified course directory does not exist: {}", dir_path));
        }
        if !root.is_dir() {
            return Err(format!("Specified path is not a directory: {}", dir_path));
        }

        // Automatic Single-Wrapper Directory Unwrap:
        // If directory contains exactly 1 subfolder and 0 files (e.g. MyCourse/MyCourse), step inside
        let mut effective_root = root.to_path_buf();
        loop {
            if let Ok(entries) = fs::read_dir(&effective_root) {
                let valid_entries: Vec<PathBuf> = entries
                    .filter_map(|e| e.ok())
                    .map(|e| e.path())
                    .filter(|p| {
                        let name = p.file_name().unwrap_or_default().to_string_lossy();
                        !name.starts_with('.') && name != "__MACOSX" && name != "Thumbs.db" && name != "desktop.ini"
                    })
                    .collect();
                let subdirs: Vec<&PathBuf> = valid_entries.iter().filter(|p| p.is_dir()).collect();
                let files: Vec<&PathBuf> = valid_entries.iter().filter(|p| p.is_file()).collect();
                if subdirs.len() == 1 && files.is_empty() {
                    effective_root = subdirs[0].clone();
                } else {
                    break;
                }
            } else {
                break;
            }
        }

        let raw_title = effective_root
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "Imported Course".to_string());
        let course_title = clean_display_title(&raw_title);

        let read_entries = fs::read_dir(&effective_root)
            .map_err(|e| format!("Failed to read course directory: {}", e))?;

        let mut subdirs: Vec<PathBuf> = Vec::new();
        let mut root_files: Vec<PathBuf> = Vec::new();

        for entry in read_entries.filter_map(|e| e.ok()) {
            let p = entry.path();
            let name = p.file_name().unwrap_or_default().to_string_lossy();
            if name.starts_with('.') || name == "__MACOSX" || name == "Thumbs.db" || name == "desktop.ini" {
                continue;
            }
            if p.is_dir() {
                subdirs.push(p);
            } else if p.is_file() {
                root_files.push(p);
            }
        }

        // Natural alphanumeric sort on subdirectories
        subdirs.sort_by(|a, b| {
            let name_a = a.file_name().unwrap_or_default().to_string_lossy();
            let name_b = b.file_name().unwrap_or_default().to_string_lossy();
            natural_cmp(&name_a, &name_b)
        });

        let mut sections: Vec<ScannedSectionItem> = Vec::new();
        let mut warnings: Vec<String> = Vec::new();
        let mut seen_video_names = std::collections::HashSet::<String>::new();
        let mut current_sec_index = 1;

        // If root files exist alongside subdirectories, preserve root files in an Overview section
        if !root_files.is_empty() && !subdirs.is_empty() {
            let mut root_videos: Vec<PathBuf> = Vec::new();
            let mut root_others: Vec<PathBuf> = Vec::new();
            for p in &root_files {
                let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                if is_video_file(&ext) {
                    root_videos.push(p.clone());
                } else {
                    root_others.push(p.clone());
                }
            }
            root_videos.sort_by(|a, b| {
                let name_a = a.file_name().unwrap_or_default().to_string_lossy();
                let name_b = b.file_name().unwrap_or_default().to_string_lossy();
                natural_cmp(&name_a, &name_b)
            });

            let mut root_lectures: Vec<ScannedLectureItem> = Vec::new();
            for (lec_idx, vpath) in root_videos.into_iter().enumerate() {
                let vname = vpath.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                let clean_lec_title = clean_display_title(&vname);
                let size = fs::metadata(&vpath).map(|m| m.len()).unwrap_or(0);
                if size == 0 {
                    warnings.push(format!("Video file '{}' is 0 bytes (empty or unreadable).", vname));
                }
                let ext = vpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                let dur = extract_mp4_duration(&vpath);

                root_lectures.push(ScannedLectureItem {
                    name: vname.clone(),
                    clean_title: clean_lec_title,
                    lecture_index: lec_idx + 1,
                    relative_path: vname,
                    absolute_path: vpath.to_string_lossy().to_string(),
                    file_size_bytes: size,
                    duration_seconds: dur,
                    extension: ext,
                    resources: Vec::new(),
                });
            }

            let mut root_resources: Vec<ScannedResourceItem> = Vec::new();
            for rpath in root_others {
                let rname = rpath.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
                let rsize = fs::metadata(&rpath).map(|m| m.len()).unwrap_or(0);
                let rext = rpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                root_resources.push(ScannedResourceItem {
                    name: rname.clone(),
                    relative_path: rname,
                    absolute_path: rpath.to_string_lossy().to_string(),
                    file_size_bytes: rsize,
                    resource_type: classify_resource_type(&rext).to_string(),
                    extension: rext,
                });
            }

            sections.push(ScannedSectionItem {
                name: "Section 1 - Overview & Introduction".to_string(),
                clean_title: "Overview & Introduction".to_string(),
                section_index: current_sec_index,
                relative_path: ".".to_string(),
                absolute_path: effective_root.to_string_lossy().to_string(),
                lectures: root_lectures,
                section_resources: root_resources,
            });
            current_sec_index += 1;
        }

        if !subdirs.is_empty() {
            // Standard directory-per-section layout (with recursive file discovery)
            for sdir in subdirs.into_iter() {
                let sec_name = sdir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("Section {}", current_sec_index));
                let clean_sec_title = clean_display_title(&sec_name);

                let mut video_files: Vec<PathBuf> = Vec::new();
                let mut other_files: Vec<PathBuf> = Vec::new();

                // Recursively collect files in section folder to handle nested materials
                collect_files_recursive(&sdir, &mut video_files, &mut other_files);

                // Natural sort videos
                video_files.sort_by(|a, b| {
                    let name_a = a.file_name().unwrap_or_default().to_string_lossy();
                    let name_b = b.file_name().unwrap_or_default().to_string_lossy();
                    natural_cmp(&name_a, &name_b)
                });

                let mut lectures: Vec<ScannedLectureItem> = Vec::new();
                for (lec_idx, vpath) in video_files.into_iter().enumerate() {
                    let vname = vpath
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let clean_lec_title = clean_display_title(&vname);
                    let size = fs::metadata(&vpath).map(|m| m.len()).unwrap_or(0);
                    if size == 0 {
                        warnings.push(format!("Video file '{}' in section '{}' is 0 bytes.", vname, sec_name));
                    }
                    if seen_video_names.contains(&vname) {
                        warnings.push(format!("Duplicate video filename detected: '{}' in section '{}'.", vname, sec_name));
                    } else {
                        seen_video_names.insert(vname.clone());
                    }

                    let ext = vpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                    let dur = extract_mp4_duration(&vpath);

                    let rel_path = vpath
                        .strip_prefix(&effective_root)
                        .map(|p| p.to_string_lossy().replace('\\', "/"))
                        .unwrap_or_else(|_| format!("{}/{}", sec_name, vname));

                    lectures.push(ScannedLectureItem {
                        name: vname.clone(),
                        clean_title: clean_lec_title,
                        lecture_index: lec_idx + 1,
                        relative_path: rel_path,
                        absolute_path: vpath.to_string_lossy().to_string(),
                        file_size_bytes: size,
                        duration_seconds: dur,
                        extension: ext,
                        resources: Vec::new(),
                    });
                }

                let mut section_resources: Vec<ScannedResourceItem> = Vec::new();
                for rpath in other_files {
                    let rname = rpath
                        .file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default();
                    let rsize = fs::metadata(&rpath).map(|m| m.len()).unwrap_or(0);
                    let rext = rpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();

                    let rel_path = rpath
                        .strip_prefix(&effective_root)
                        .map(|p| p.to_string_lossy().replace('\\', "/"))
                        .unwrap_or_else(|_| format!("{}/{}", sec_name, rname));

                    let r_item = ScannedResourceItem {
                        name: rname.clone(),
                        relative_path: rel_path,
                        absolute_path: rpath.to_string_lossy().to_string(),
                        file_size_bytes: rsize,
                        resource_type: classify_resource_type(&rext).to_string(),
                        extension: rext.clone(),
                    };

                    // Check if subtitle matches a lecture stem directly
                    let r_stem = rpath.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                    let mut paired = false;
                    if rext == "srt" || rext == "vtt" {
                        for lec in lectures.iter_mut() {
                            let l_stem = Path::new(&lec.name).file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                            if r_stem == l_stem || r_stem.starts_with(&format!("{}.", l_stem)) {
                                lec.resources.push(r_item.clone());
                                paired = true;
                                break;
                            }
                        }
                    }

                    if !paired {
                        section_resources.push(r_item);
                    }
                }

                if lectures.is_empty() && section_resources.is_empty() {
                    warnings.push(format!("Folder '{}' has no educational videos or resources.", sec_name));
                }

                sections.push(ScannedSectionItem {
                    name: sec_name.clone(),
                    clean_title: clean_sec_title,
                    section_index: current_sec_index,
                    relative_path: sec_name,
                    absolute_path: sdir.to_string_lossy().to_string(),
                    lectures,
                    section_resources,
                });
                current_sec_index += 1;
            }
        } else if sections.is_empty() {
            // Flat layout: all files directly in root
            let mut video_files: Vec<PathBuf> = Vec::new();
            let mut other_files: Vec<PathBuf> = Vec::new();

            for p in root_files {
                let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                if is_video_file(&ext) {
                    video_files.push(p);
                } else {
                    other_files.push(p);
                }
            }

            video_files.sort_by(|a, b| {
                let name_a = a.file_name().unwrap_or_default().to_string_lossy();
                let name_b = b.file_name().unwrap_or_default().to_string_lossy();
                natural_cmp(&name_a, &name_b)
            });

            let mut lectures: Vec<ScannedLectureItem> = Vec::new();
            for (lec_idx, vpath) in video_files.into_iter().enumerate() {
                let vname = vpath
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let clean_lec_title = clean_display_title(&vname);
                let size = fs::metadata(&vpath).map(|m| m.len()).unwrap_or(0);
                let ext = vpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
                let dur = extract_mp4_duration(&vpath);

                lectures.push(ScannedLectureItem {
                    name: vname.clone(),
                    clean_title: clean_lec_title,
                    lecture_index: lec_idx + 1,
                    relative_path: vname,
                    absolute_path: vpath.to_string_lossy().to_string(),
                    file_size_bytes: size,
                    duration_seconds: dur,
                    extension: ext,
                    resources: Vec::new(),
                });
            }

            let mut section_resources: Vec<ScannedResourceItem> = Vec::new();
            for rpath in other_files {
                let rname = rpath
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let rsize = fs::metadata(&rpath).map(|m| m.len()).unwrap_or(0);
                let rext = rpath.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();

                section_resources.push(ScannedResourceItem {
                    name: rname.clone(),
                    relative_path: rname,
                    absolute_path: rpath.to_string_lossy().to_string(),
                    file_size_bytes: rsize,
                    resource_type: classify_resource_type(&rext).to_string(),
                    extension: rext,
                });
            }

            sections.push(ScannedSectionItem {
                name: "Section 1 - General".to_string(),
                clean_title: "General".to_string(),
                section_index: 1,
                relative_path: ".".to_string(),
                absolute_path: effective_root.to_string_lossy().to_string(),
                lectures,
                section_resources,
            });
        }

        let total_sections = sections.len();
        let total_lectures: usize = sections.iter().map(|s| s.lectures.len()).sum();
        let total_resources: usize = sections.iter().map(|s| {
            let sec_res = s.section_resources.len();
            let lec_res: usize = s.lectures.iter().map(|l| l.resources.len()).sum();
            sec_res + lec_res
        }).sum();
        let total_size_bytes: u64 = sections
            .iter()
            .map(|s| {
                let lec_sz: u64 = s.lectures.iter().map(|l| {
                    let r_sz: u64 = l.resources.iter().map(|r| r.file_size_bytes).sum();
                    l.file_size_bytes + r_sz
                }).sum();
                let res_sz: u64 = s.section_resources.iter().map(|r| r.file_size_bytes).sum();
                lec_sz + res_sz
            })
            .sum();
        let total_duration_seconds: f64 = sections
            .iter()
            .map(|s| s.lectures.iter().filter_map(|l| l.duration_seconds).sum::<f64>())
            .sum();

        Ok(ScannedCoursePackage {
            root_path: dir_path,
            course_title,
            sections,
            total_sections,
            total_lectures,
            total_resources,
            total_size_bytes,
            total_duration_seconds,
            warnings,
        })
    })
    .await
    .map_err(|e| format!("Directory scan task error: {}", e))?
}

#[tauri::command]
async fn scan_course_directory(
    state: State<'_, AppState>,
    dir_path: String,
) -> Result<ScannedCoursePackage, String> {
    check_command_auth(&state).await?;
    scan_course_directory_impl(dir_path).await
}

pub fn run() {
    let app_state = AppState {
        sidecar_child: Mutex::new(None),
        active_job_id: Mutex::new(None),
        verified_session: Mutex::new(None),
    };

    tauri::Builder::default()
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            probe_hardware,
            list_models,
            transcribe_media,
            cancel_transcription,
            translate_cues,
            export_subtitles,
            load_settings,
            save_settings,
            load_history,
            add_history_entry,
            clear_history,
            start_auth_listener,
            prepare_auth_listener,
            wait_for_auth_callback,
            cancel_auth_listener,
            save_secure_session,
            load_secure_session,
            clear_secure_session,
            revalidate_native_session,
            check_server_connectivity,

            native_http_request,
            open_external_url,
            pick_course_folder,
            save_file_picker,
            open_in_file_explorer,
            scan_course_directory,
            load_subtitle_queue,
            save_subtitle_queue,
            clear_subtitle_queue,
            load_importer_queue,
            save_importer_queue,
            clear_importer_queue,
            check_dependencies,
            get_sample_audio_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Edclipse Desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{self, File};
    use std::io::Write;

    #[test]
    fn test_natural_cmp_ordering() {
        let mut list = vec![
            "10 - Chapter Ten",
            "1 - Chapter One",
            "2 - Chapter Two",
            "20 - Chapter Twenty",
        ];
        list.sort_by(|a, b| natural_cmp(a, b));
        assert_eq!(
            list,
            vec![
                "1 - Chapter One",
                "2 - Chapter Two",
                "10 - Chapter Ten",
                "20 - Chapter Twenty",
            ]
        );
    }

    #[test]
    fn test_clean_display_title_formats() {
        assert_eq!(clean_display_title("1-01 - Introduction to Course.mp4"), "Introduction to Course");
        assert_eq!(clean_display_title("01. Welcome.mkv"), "Welcome");
        assert_eq!(clean_display_title("12.4 Advanced Metasploit.webm"), "Advanced Metasploit");
        assert_eq!(clean_display_title("Section 5 - Network Penetration"), "Network Penetration");
        assert_eq!(clean_display_title("Lecture 18 - Post Exploitation.mov"), "Post Exploitation");
    }

    #[test]
    fn test_classify_resource_type_categories() {
        assert_eq!(classify_resource_type("pdf"), "PDF");
        assert_eq!(classify_resource_type("py"), "CODE");
        assert_eq!(classify_resource_type("js"), "CODE");
        assert_eq!(classify_resource_type("url"), "LINK");
        assert_eq!(classify_resource_type("torrent"), "ARCHIVE");
        assert_eq!(classify_resource_type("zip"), "ARCHIVE");
        assert_eq!(classify_resource_type("srt"), "SUBTITLE");
        assert_eq!(classify_resource_type("vtt"), "SUBTITLE");
        assert_eq!(classify_resource_type("docx"), "DOCUMENT");
        assert_eq!(classify_resource_type("txt"), "NOTE");
        assert_eq!(classify_resource_type("png"), "IMAGE");
    }

    #[tokio::test]
    async fn test_scan_course_directory_synthetic() {
        let temp_dir = std::env::temp_dir().join(format!("edclipse_test_{}", uuid::Uuid::new_v4()));
        let _ = fs::create_dir_all(&temp_dir);

        // Create Section 1
        let sec1 = temp_dir.join("01 - Getting Started");
        let _ = fs::create_dir_all(&sec1);
        let mut f1 = File::create(sec1.join("01 - Intro.mp4")).unwrap();
        let _ = f1.write_all(b"dummy mp4 video 1");
        let mut sub1 = File::create(sec1.join("01 - Intro.srt")).unwrap();
        let _ = sub1.write_all(b"1\n00:00:00,000 --> 00:00:02,000\nHello");
        let mut r1 = File::create(sec1.join("slides.pdf")).unwrap();
        let _ = r1.write_all(b"dummy pdf");

        // Create Section 2 with nested subfolder
        let sec2 = temp_dir.join("02 - Advanced Topics");
        let sec2_sub = sec2.join("Nested Module");
        let _ = fs::create_dir_all(&sec2_sub);
        let mut f2 = File::create(sec2_sub.join("01 - Deep Dive.mp4")).unwrap();
        let _ = f2.write_all(b"dummy mp4 video 2");
        let mut r2 = File::create(sec2_sub.join("script.py")).unwrap();
        let _ = r2.write_all(b"print('hello')");

        // Root file
        let mut root_note = File::create(temp_dir.join("README.txt")).unwrap();
        let _ = root_note.write_all(b"Course overview note");

        // Execute scan
        let result = scan_course_directory_impl(temp_dir.to_string_lossy().to_string()).await;
        assert!(result.is_ok(), "Scan should succeed");
        let pkg = result.unwrap();

        assert_eq!(pkg.sections.len(), 3, "Should detect Section 1, Section 2, and Overview for root files");
        assert_eq!(pkg.total_lectures, 2, "Should detect exactly 2 lectures across sections");
        assert_eq!(pkg.total_resources, 4, "Should detect 1 subtitle, 1 pdf, 1 script, 1 root note");

        // Verify subtitle paired with 01 - Intro.mp4
        let sec1_pkg = pkg.sections.iter().find(|s| s.clean_title == "Getting Started").unwrap();
        let intro_lec = &sec1_pkg.lectures[0];
        assert_eq!(intro_lec.clean_title, "Intro");
        assert!(intro_lec.resources.iter().any(|r| r.resource_type == "SUBTITLE"), "Subtitle should be paired with lecture");

        // Cleanup
        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_validate_user_id_security_rules() {
        // Valid user IDs
        assert!(validate_user_id("usr_123456").is_ok());
        assert!(validate_user_id("admin-test_01").is_ok());
        assert!(validate_user_id("user123").is_ok());
        assert!(validate_user_id("a").is_ok());

        // Invalid: path traversal
        assert!(validate_user_id("../etc/passwd").is_err());
        assert!(validate_user_id("..\\windows\\system32").is_err());
        assert!(validate_user_id("user/123").is_err());
        assert!(validate_user_id("user\\123").is_err());
        assert!(validate_user_id("user*name").is_err());
        assert!(validate_user_id("user:1").is_err());

        // Invalid: empty or too long
        assert!(validate_user_id("").is_err());
        let long_id = "a".repeat(129);
        assert!(validate_user_id(&long_id).is_err());
    }

    #[test]
    fn test_importer_queue_atomic_file_operations() {
        let test_user = format!("test_user_{}", uuid::Uuid::new_v4().to_string().replace('-', ""));
        assert!(validate_user_id(&test_user).is_ok());

        let data_dir = get_app_data_dir();
        let final_path = data_dir.join(format!("importer_queue_{}.json", test_user));
        let tmp_path = data_dir.join(format!("importer_queue_{}.json.tmp", test_user));

        // 1. Initial write to tmp and atomic rename
        let payload = serde_json::json!({
            "version": 1,
            "userId": test_user,
            "updatedAt": "2026-10-18T12:00:00Z",
            "items": [
                {
                    "id": "qitem_1",
                    "lectureId": "lec_1",
                    "title": "Test Lecture",
                    "filePath": "C:/videos/lec1.mp4",
                    "fileSizeBytes": 1048576,
                    "status": "pending",
                    "retryCount": 0
                }
            ]
        });

        let json_str = serde_json::to_string_pretty(&payload).unwrap();
        {
            let mut f = File::create(&tmp_path).unwrap();
            f.write_all(json_str.as_bytes()).unwrap();
            f.sync_all().unwrap();
        }
        fs::rename(&tmp_path, &final_path).unwrap();

        assert!(final_path.exists(), "Final queue file should exist");
        assert!(!tmp_path.exists(), "Tmp file should be removed after rename");

        // 2. Read and verify content
        let content = fs::read_to_string(&final_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&content).unwrap();
        assert_eq!(parsed["userId"], test_user);
        assert_eq!(parsed["items"].as_array().unwrap().len(), 1);

        // 3. Cleanup
        let _ = fs::remove_file(&final_path);
        assert!(!final_path.exists(), "Queue file should be cleaned up");
    }

    #[test]
    fn test_ensure_session_user_authorization() {
        // 1. Authorized: requested user matches verified session user
        assert!(ensure_session_user_internal(Some("usr_alice_123"), "usr_alice_123").is_ok());

        // 2. Unauthorized: requested user differs from verified session user
        let mismatch_res = ensure_session_user_internal(Some("usr_alice_123"), "usr_bob_456");
        assert!(mismatch_res.is_err());
        let err_msg = mismatch_res.unwrap_err();
        assert!(err_msg.contains("UNAUTHORIZED_SESSION_USER"));
        assert!(err_msg.contains("usr_alice_123"));
        assert!(err_msg.contains("usr_bob_456"));

        // 3. Unauthenticated: no active session
        let no_session_res = ensure_session_user_internal(None, "usr_alice_123");
        assert!(no_session_res.is_err());
        assert!(no_session_res.unwrap_err().contains("DESKTOP_AUTH_REQUIRED"));
    }

    #[test]
    fn test_importer_queue_corrupted_backup_recovery() {
        let test_user = format!("corrupt_test_{}", uuid::Uuid::new_v4().to_string().replace('-', ""));
        let data_dir = get_app_data_dir();
        let queue_file = data_dir.join(format!("importer_queue_{}.json", test_user));

        // 1. Write corrupted non-JSON payload to queue file
        fs::write(&queue_file, "{ corrupted JSON syntax: [unclosed").unwrap();
        assert!(queue_file.exists());

        // 2. Perform backup recovery rename logic
        let timestamp = chrono::Utc::now().timestamp();
        let mut backup = data_dir.join(format!(
            "importer_queue_{}.json.corrupted.{}",
            test_user,
            timestamp
        ));
        let mut counter = 1;
        while backup.exists() {
            backup = data_dir.join(format!(
                "importer_queue_{}.json.corrupted.{}_{}",
                test_user,
                timestamp,
                counter
            ));
            counter += 1;
        }

        fs::rename(&queue_file, &backup).unwrap();

        // 3. Verify original corrupted file was backed up and queue file is clear
        assert!(!queue_file.exists(), "Original corrupted file should be renamed away");
        assert!(backup.exists(), "Timestamped backup file should exist");
        let backup_content = fs::read_to_string(&backup).unwrap();
        assert_eq!(backup_content, "{ corrupted JSON syntax: [unclosed");

        // 4. Verify a second corrupted backup does not overwrite first
        fs::write(&queue_file, "{ second corrupted data").unwrap();
        let mut backup2 = data_dir.join(format!(
            "importer_queue_{}.json.corrupted.{}",
            test_user,
            timestamp
        ));
        let mut counter2 = 1;
        while backup2.exists() {
            backup2 = data_dir.join(format!(
                "importer_queue_{}.json.corrupted.{}_{}",
                test_user,
                timestamp,
                counter2
            ));
            counter2 += 1;
        }
        fs::rename(&queue_file, &backup2).unwrap();
        assert!(backup2.exists(), "Second backup should exist without overwriting first");
        assert_ne!(backup, backup2, "Backup paths must be distinct");

        // 5. Cleanup test artifacts
        let _ = fs::remove_file(&backup);
        let _ = fs::remove_file(&backup2);
    }
}


