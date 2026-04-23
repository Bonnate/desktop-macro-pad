use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use std::{
    env,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    menu::{MenuBuilder, SubmenuBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Position, Runtime, WindowEvent,
};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

const MENU_SHOW_PAD: &str = "show_pad";
const MENU_HIDE_PAD: &str = "hide_pad";
const MENU_OPEN_OPTIONS: &str = "open_options";
const MENU_OPEN_LOG_FOLDER: &str = "open_log_folder";
const MENU_MOVE_MONITOR_PREFIX: &str = "move_monitor_";
const MENU_QUIT: &str = "quit";
const CREATE_NO_WINDOW: u32 = 0x08000000;
static LOG_FILE_PATH: OnceLock<PathBuf> = OnceLock::new();
static LOG_WRITE_GUARD: OnceLock<Mutex<()>> = OnceLock::new();

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeckAction {
    r#type: String,
    target: String,
    args: Option<Vec<String>>,
    command: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerDefinition {
    id: String,
    name: String,
    description: String,
    working_directory: String,
    start_script_path: String,
    start_arguments: String,
    stop_script_path: Option<String>,
    stop_arguments: String,
    port: Option<u16>,
    health_url: Option<String>,
    browser_url: Option<String>,
    pid_file_path: Option<String>,
    log_paths: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ServerConfigRoot {
    servers: Vec<ServerDefinition>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum ServerState {
    Unknown,
    Stopped,
    Starting,
    Running,
    Error,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ServerSnapshot {
    id: String,
    state: ServerState,
    summary: String,
    detail: String,
    pid: Option<u32>,
    port_listening: bool,
    health_ok: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeSettings {
    startup_monitor_index: Option<usize>,
}

fn runtime_settings_path() -> PathBuf {
    let base = env::var("LOCALAPPDATA")
        .or_else(|_| env::var("APPDATA"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));

    base.join("DesktopMacroPad").join("runtime-settings.json")
}

fn app_data_dir() -> PathBuf {
    let base = env::var("LOCALAPPDATA")
        .or_else(|_| env::var("APPDATA"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));

    base.join("DesktopMacroPad")
}

fn app_server_config_path() -> PathBuf {
    app_data_dir().join("server-config.json")
}

fn app_log_dir() -> PathBuf {
    app_data_dir().join("logs")
}

fn unix_timestamp_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or_default()
}

fn log_write_guard() -> &'static Mutex<()> {
    LOG_WRITE_GUARD.get_or_init(|| Mutex::new(()))
}

fn initialize_run_log() -> Result<PathBuf, String> {
    let log_dir = app_log_dir();
    fs::create_dir_all(&log_dir)
        .map_err(|error| format!("로그 폴더를 만들지 못했습니다: {error}"))?;

    let log_path = log_dir.join(format!("desktop-macro-pad-{}.log", unix_timestamp_millis()));
    fs::write(&log_path, b"")
        .map_err(|error| format!("로그 파일을 만들지 못했습니다: {error}"))?;
    let _ = LOG_FILE_PATH.set(log_path.clone());
    Ok(log_path)
}

fn append_runtime_log(level: &str, source: &str, message: impl AsRef<str>) {
    let Some(log_path) = LOG_FILE_PATH.get() else {
        return;
    };

    let guard = match log_write_guard().lock() {
        Ok(guard) => guard,
        Err(_) => return,
    };

    let timestamp = unix_timestamp_millis();
    let line = format!(
        "[{timestamp}] [{level}] [{source}] {}\n",
        message.as_ref().replace('\n', " ")
    );

    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(log_path) {
        let _ = file.write_all(line.as_bytes());
        let _ = file.flush();
    }

    drop(guard);
}

fn load_runtime_settings() -> RuntimeSettings {
    let path = runtime_settings_path();
    let Ok(content) = fs::read_to_string(path) else {
        return RuntimeSettings::default();
    };

    serde_json::from_str::<RuntimeSettings>(&content).unwrap_or_default()
}

fn save_runtime_settings(settings: &RuntimeSettings) -> Result<(), String> {
    let path = runtime_settings_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("런타임 설정 폴더를 만들지 못했습니다: {error}"))?;
    }

    let content = serde_json::to_string_pretty(settings)
        .map_err(|error| format!("런타임 설정을 직렬화하지 못했습니다: {error}"))?;
    fs::write(path, content).map_err(|error| format!("런타임 설정을 저장하지 못했습니다: {error}"))
}

fn default_monitor_index(monitor_count: usize) -> usize {
    if monitor_count > 1 {
        1
    } else {
        0
    }
}

fn show_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    append_runtime_log("INFO", "window", format!("show_window label={label}"));
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn hide_window<R: Runtime>(app: &AppHandle<R>, label: &str) {
    append_runtime_log("INFO", "window", format!("hide_window label={label}"));
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.hide();
    }
}

fn apply_main_window_placement<R: Runtime>(
    app: &AppHandle<R>,
    requested_monitor_index: usize,
    persist: bool,
) -> Result<(), String> {
    append_runtime_log(
        "INFO",
        "window",
        format!(
            "apply_main_window_placement requested_monitor_index={requested_monitor_index} persist={persist}"
        ),
    );
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "메인 창을 찾지 못했습니다.".to_string())?;

    let monitors = window
        .available_monitors()
        .map_err(|error| format!("모니터 목록을 읽지 못했습니다: {error}"))?;

    if monitors.is_empty() {
        return Err("사용 가능한 모니터가 없습니다.".to_string());
    }

    let monitor_index = requested_monitor_index.min(monitors.len().saturating_sub(1));
    let monitor = monitors
        .get(monitor_index)
        .ok_or_else(|| "선택한 모니터를 찾지 못했습니다.".to_string())?;

    let _ = window.show();
    let _ = window.set_fullscreen(false);
    thread::sleep(Duration::from_millis(80));
    window
        .set_position(Position::Physical(monitor.position().clone()))
        .map_err(|error| format!("창 위치를 옮기지 못했습니다: {error}"))?;
    thread::sleep(Duration::from_millis(80));
    window
        .set_fullscreen(true)
        .map_err(|error| format!("전체화면으로 전환하지 못했습니다: {error}"))?;
    let _ = window.set_focus();

    if persist {
        save_runtime_settings(&RuntimeSettings {
            startup_monitor_index: Some(monitor_index),
        })?;
    }

    Ok(())
}

fn toggle_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let is_visible = window.is_visible().unwrap_or(true);
        append_runtime_log(
            "INFO",
            "tray",
            format!("toggle_main_window visible_before={is_visible}"),
        );

        if is_visible {
            let _ = window.hide();
        } else {
            show_window(app, "main");
        }
    }
}

fn handle_tray_action<R: Runtime>(app: &AppHandle<R>, item_id: &str) {
    append_runtime_log("INFO", "tray", format!("menu_action item_id={item_id}"));
    if let Some(index_raw) = item_id.strip_prefix(MENU_MOVE_MONITOR_PREFIX) {
        if let Ok(index) = index_raw.parse::<usize>() {
            let _ = apply_main_window_placement(app, index, true);
        }
        return;
    }

    match item_id {
        MENU_SHOW_PAD => show_window(app, "main"),
        MENU_HIDE_PAD => hide_window(app, "main"),
        MENU_OPEN_OPTIONS => show_window(app, "options"),
        MENU_OPEN_LOG_FOLDER => {
            let _ = open_log_folder();
        }
        MENU_QUIT => app.exit(0),
        _ => {}
    }
}

fn shell_escape(value: &str) -> String {
    value.replace('\'', "''")
}

fn hidden_command(program: &str) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn build_default_server_root() -> ServerConfigRoot {
    let user_profile = env::var("USERPROFILE").unwrap_or_else(|_| ".".to_string());
    let documents = Path::new(&user_profile).join("Documents");
    let sample_root = documents.join("Desktop Macro Pad").join("sample-servers");
    let web_api_dir = sample_root.join("web-api");
    let worker_dir = sample_root.join("background-worker");
    let dashboard_dir = sample_root.join("dashboard");

    ServerConfigRoot {
        servers: vec![
            ServerDefinition {
                id: "sample-web-api".to_string(),
                name: "샘플 웹 API".to_string(),
                description: "로컬 웹 API 예시 서버입니다. 시작 스크립트와 포트를 환경에 맞게 수정하세요."
                    .to_string(),
                working_directory: web_api_dir.to_string_lossy().to_string(),
                start_script_path: web_api_dir
                    .join("start-web-api.cmd")
                    .to_string_lossy()
                    .to_string(),
                start_arguments: String::new(),
                stop_script_path: None,
                stop_arguments: String::new(),
                port: Some(8080),
                health_url: Some("http://127.0.0.1:8080/health".to_string()),
                browser_url: Some("http://127.0.0.1:8080/".to_string()),
                pid_file_path: None,
                log_paths: vec![
                    web_api_dir.join("stdout.log").to_string_lossy().to_string(),
                    web_api_dir.join("stderr.log").to_string_lossy().to_string(),
                ],
            },
            ServerDefinition {
                id: "sample-worker".to_string(),
                name: "샘플 워커".to_string(),
                description: "백그라운드 작업 예시입니다. 큐 워커나 잡 프로세스로 교체해서 사용할 수 있습니다."
                    .to_string(),
                working_directory: worker_dir.to_string_lossy().to_string(),
                start_script_path: worker_dir
                    .join("start-worker.cmd")
                    .to_string_lossy()
                    .to_string(),
                start_arguments: String::new(),
                stop_script_path: None,
                stop_arguments: String::new(),
                port: Some(8090),
                health_url: Some("http://127.0.0.1:8090/health".to_string()),
                browser_url: Some("http://127.0.0.1:8090/".to_string()),
                pid_file_path: None,
                log_paths: vec![
                    worker_dir.join("worker.log").to_string_lossy().to_string(),
                ],
            },
            ServerDefinition {
                id: "sample-dashboard".to_string(),
                name: "샘플 대시보드".to_string(),
                description: "브라우저에서 확인하는 로컬 대시보드 예시입니다.".to_string(),
                working_directory: dashboard_dir.to_string_lossy().to_string(),
                start_script_path: dashboard_dir
                    .join("start-dashboard.cmd")
                    .to_string_lossy()
                    .to_string(),
                start_arguments: String::new(),
                stop_script_path: None,
                stop_arguments: String::new(),
                port: Some(3000),
                health_url: None,
                browser_url: Some("http://127.0.0.1:3000".to_string()),
                pid_file_path: Some(
                    dashboard_dir
                        .join("dashboard.pid")
                        .to_string_lossy()
                        .to_string(),
                ),
                log_paths: vec![
                    dashboard_dir
                        .join("dashboard.log")
                        .to_string_lossy()
                        .to_string(),
                ],
            },
        ],
    }
}

fn ensure_app_server_config_path() -> Result<PathBuf, String> {
    let app_path = app_server_config_path();
    if app_path.exists() {
        return Ok(app_path);
    }

    if let Some(parent) = app_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("앱 설정 폴더를 만들지 못했습니다: {error}"))?;
    }

    let default_root = build_default_server_root();
    save_server_root(&app_path.to_string_lossy(), &default_root)?;
    Ok(app_path)
}

fn load_server_root(config_path: &str) -> Result<ServerConfigRoot, String> {
    let path = PathBuf::from(config_path);
    let content = fs::read_to_string(&path)
        .map_err(|error| format!("서버 설정 파일을 읽지 못했습니다: {error}"))?;
    serde_json::from_str::<ServerConfigRoot>(&content)
        .map_err(|error| format!("서버 설정 JSON을 파싱하지 못했습니다: {error}"))
}

fn save_server_root(config_path: &str, root: &ServerConfigRoot) -> Result<(), String> {
    let path = PathBuf::from(config_path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("설정 폴더를 만들지 못했습니다: {error}"))?;
    }

    let content = serde_json::to_string_pretty(root)
        .map_err(|error| format!("서버 설정을 직렬화하지 못했습니다: {error}"))?;
    fs::write(path, content).map_err(|error| format!("서버 설정을 저장하지 못했습니다: {error}"))
}

fn find_server(config_path: &str, server_id: &str) -> Result<ServerDefinition, String> {
    let root = load_server_root(config_path)?;
    root.servers
        .into_iter()
        .find(|server| server.id == server_id)
        .ok_or_else(|| format!("설정 파일에서 '{server_id}' 서버를 찾지 못했습니다."))
}

fn ps_quote(value: &str) -> String {
    format!("'{}'", shell_escape(value))
}

fn run_start_target(target_path: &str, arguments: &str, working_directory: &str) -> Result<(), String> {
    if !Path::new(target_path).exists() {
        return Err(format!("시작 대상 파일이 없습니다: {target_path}"));
    }

    let argument_clause = if arguments.trim().is_empty() {
        String::new()
    } else {
        format!(" -ArgumentList {}", ps_quote(arguments))
    };

    let command_text = format!(
        "Start-Process -FilePath {} -WorkingDirectory {} -WindowStyle Minimized{}",
        ps_quote(target_path),
        ps_quote(working_directory),
        argument_clause
    );

    hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &command_text,
        ])
        .spawn()
        .map_err(|error| format!("대상을 시작하지 못했습니다: {error}"))?;

    Ok(())
}

fn run_wait_target(target_path: &str, arguments: &str, working_directory: &str) -> Result<(), String> {
    if !Path::new(target_path).exists() {
        return Err(format!("대상 파일이 없습니다: {target_path}"));
    }

    let command_text = if arguments.trim().is_empty() {
        format!(
            "Set-Location -Path {}; & {}; exit $LASTEXITCODE",
            ps_quote(working_directory),
            ps_quote(target_path),
        )
    } else {
        format!(
            "Set-Location -Path {}; & {} {}; exit $LASTEXITCODE",
            ps_quote(working_directory),
            ps_quote(target_path),
            arguments,
        )
    };

    let status = hidden_command("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &command_text,
        ])
        .status()
        .map_err(|error| format!("대상을 실행하지 못했습니다: {error}"))?;

    if !status.success() {
        return Err(format!(
            "대상 프로세스가 종료 코드 {}로 실패했습니다.",
            status.code().unwrap_or(-1)
        ));
    }

    Ok(())
}

fn try_read_pid_file(pid_file_path: Option<&str>) -> Option<u32> {
    let path = pid_file_path?;
    let content = fs::read_to_string(path).ok()?;
    content.trim().parse::<u32>().ok()
}

fn is_process_running(pid: u32) -> bool {
    let output = hidden_command("tasklist")
        .args(["/FI", &format!("PID eq {pid}")])
        .output();

    match output {
        Ok(result) => {
            let stdout = String::from_utf8_lossy(&result.stdout);
            stdout.contains(&pid.to_string())
        }
        Err(_) => false,
    }
}

fn get_listening_pids(port: u16) -> Result<Vec<u32>, String> {
    let output = hidden_command("netstat")
        .args(["-ano", "-p", "tcp"])
        .output()
        .map_err(|error| format!("TCP 포트 상태를 확인하지 못했습니다: {error}"))?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut pids = Vec::new();
    let suffix = format!(":{port}");

    for raw_line in stdout.lines() {
        let line = raw_line.trim();
        if !line.starts_with("TCP") {
            continue;
        }

        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 5 {
            continue;
        }

        let local_address = parts[1];
        let state = parts[3];
        let pid_raw = parts[4];

        if !state.eq_ignore_ascii_case("LISTENING") || !local_address.ends_with(&suffix) {
            continue;
        }

        if let Ok(pid) = pid_raw.parse::<u32>() {
            if !pids.contains(&pid) {
                pids.push(pid);
            }
        }
    }

    Ok(pids)
}

fn check_health(health_url: Option<&str>) -> bool {
    let Some(url) = health_url else {
        return false;
    };

    let client = Client::builder()
        .timeout(Duration::from_secs(2))
        .build();

    match client {
        Ok(client) => client
            .get(url)
            .send()
            .map(|response| response.status().is_success())
            .unwrap_or(false),
        Err(_) => false,
    }
}

fn get_server_snapshot(definition: &ServerDefinition) -> Result<ServerSnapshot, String> {
    let pid_from_file = try_read_pid_file(definition.pid_file_path.as_deref());
    let pid_running = pid_from_file.map(is_process_running).unwrap_or(false);
    let listening_pids = definition
        .port
        .map(get_listening_pids)
        .transpose()?
        .unwrap_or_default();
    let port_listening = !listening_pids.is_empty();
    let health_ok = check_health(definition.health_url.as_deref());
    let active_pid = if pid_running {
        pid_from_file
    } else {
        listening_pids.first().copied()
    };
    let has_health = definition
        .health_url
        .as_deref()
        .map(|url| !url.trim().is_empty())
        .unwrap_or(false);

    let (state, summary, detail) = if health_ok {
        (
            ServerState::Running,
            "실행 중".to_string(),
            format!("{} 서버가 정상 응답 중입니다.", definition.name),
        )
    } else if port_listening || pid_running {
        if has_health {
            (
                ServerState::Starting,
                "시작 중".to_string(),
                format!("{} 프로세스는 올라왔지만 상태 확인은 아직 준비되지 않았습니다.", definition.name),
            )
        } else {
            (
                ServerState::Running,
                "실행 중".to_string(),
                format!("{} 프로세스가 실행 중입니다.", definition.name),
            )
        }
    } else {
        (
            ServerState::Stopped,
            "중지됨".to_string(),
            format!("{} 서버가 중지된 상태입니다.", definition.name),
        )
    };

    Ok(ServerSnapshot {
        id: definition.id.clone(),
        state,
        summary,
        detail,
        pid: active_pid,
        port_listening,
        health_ok,
    })
}

fn start_server(definition: &ServerDefinition) -> Result<(), String> {
    if definition.start_script_path.trim().is_empty() {
        return Err(format!("{} 서버의 시작 스크립트가 없습니다.", definition.name));
    }

    run_start_target(
        &definition.start_script_path,
        &definition.start_arguments,
        &definition.working_directory,
    )
}

fn stop_server(definition: &ServerDefinition) -> Result<(), String> {
    if let Some(stop_script_path) = definition.stop_script_path.as_deref() {
        if !stop_script_path.trim().is_empty() {
            return run_wait_target(
                stop_script_path,
                &definition.stop_arguments,
                &definition.working_directory,
            );
        }
    }

    let Some(port) = definition.port else {
        return Err(format!(
            "{} 서버는 중지 스크립트나 포트 기반 중지 설정이 없습니다.",
            definition.name
        ));
    };

    let pids = get_listening_pids(port)?;
    for pid in pids {
        let status = hidden_command("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .status()
            .map_err(|error| format!("PID {pid} 종료에 실패했습니다: {error}"))?;

        if !status.success() {
            return Err(format!("PID {pid} 프로세스를 종료하지 못했습니다."));
        }
    }

    Ok(())
}

fn signal_stop_server(definition: &ServerDefinition) -> Result<(), String> {
    if let Some(stop_script_path) = definition.stop_script_path.as_deref() {
        if !stop_script_path.trim().is_empty() {
            return run_start_target(
                stop_script_path,
                &definition.stop_arguments,
                &definition.working_directory,
            );
        }
    }

    stop_server(definition)
}

fn run_server_control(config_path: &str, server_id: &str, operation: &str) -> Result<(), String> {
    append_runtime_log(
        "INFO",
        "server",
        format!("run_server_control server_id={server_id} operation={operation}"),
    );
    let definition = find_server(config_path, server_id)?;

    match operation {
        "toggle" => {
            let snapshot = get_server_snapshot(&definition)?;
            match snapshot.state {
                ServerState::Running | ServerState::Starting => stop_server(&definition),
                _ => start_server(&definition),
            }
        }
        "start" => start_server(&definition),
        "stop" => stop_server(&definition),
        "restart" => {
            let definition = definition.clone();
            thread::spawn(move || {
                append_runtime_log(
                    "INFO",
                    "server",
                    format!("restart_async_begin server_id={}", definition.id),
                );

                if let Err(error) = signal_stop_server(&definition) {
                    append_runtime_log(
                        "WARN",
                        "server",
                        format!(
                            "restart_async_stop_signal_failed server_id={} error={error}",
                            definition.id
                        ),
                    );
                }

                thread::sleep(Duration::from_secs(1));

                match start_server(&definition) {
                    Ok(()) => append_runtime_log(
                        "INFO",
                        "server",
                        format!("restart_async_start_complete server_id={}", definition.id),
                    ),
                    Err(error) => append_runtime_log(
                        "ERROR",
                        "server",
                        format!(
                            "restart_async_start_failed server_id={} error={error}",
                            definition.id
                        ),
                    ),
                }
            });

            Ok(())
        }
        "openPage" => {
            let url = definition
                .browser_url
                .as_deref()
                .filter(|value| !value.trim().is_empty())
                .ok_or_else(|| format!("{} 서버의 페이지 주소가 없습니다.", definition.name))?;
            open::that(url).map_err(|error| format!("페이지를 열지 못했습니다: {error}"))?;
            Ok(())
        }
        _ => Err(format!("지원하지 않는 서버 동작입니다: {operation}")),
    }
}

#[tauri::command]
fn detect_default_server_config_path() -> Result<String, String> {
    let result = ensure_app_server_config_path().map(|path| path.to_string_lossy().to_string());
    match &result {
        Ok(path) => append_runtime_log("INFO", "server_config", format!("detect_default_server_config_path path={path}")),
        Err(error) => append_runtime_log("ERROR", "server_config", format!("detect_default_server_config_path failed error={error}")),
    }
    result
}

#[tauri::command]
fn load_server_config(config_path: String) -> Result<Vec<ServerDefinition>, String> {
    append_runtime_log("INFO", "server_config", format!("load_server_config path={config_path}"));
    let mut root = load_server_root(&config_path)?;
    if root.servers.is_empty() {
        append_runtime_log(
            "WARN",
            "server_config",
            "server config was empty; restoring default server definitions",
        );
        root = build_default_server_root();
        save_server_root(&config_path, &root)?;
    }
    Ok(root.servers)
}

#[tauri::command]
fn save_server_config(config_path: String, servers: Vec<ServerDefinition>) -> Result<(), String> {
    append_runtime_log(
        "INFO",
        "server_config",
        format!("save_server_config path={config_path} server_count={}", servers.len()),
    );
    if servers.is_empty() {
        let existing_servers = load_server_root(&config_path)
            .map(|root| root.servers)
            .unwrap_or_default();

        if existing_servers.is_empty() {
            append_runtime_log(
                "WARN",
                "server_config",
                "empty server save requested while config is empty; restoring defaults instead",
            );
            let default_root = build_default_server_root();
            return save_server_root(&config_path, &default_root);
        }

        append_runtime_log(
            "WARN",
            "server_config",
            format!(
                "empty server save ignored to avoid wiping {} existing server definitions",
                existing_servers.len()
            ),
        );
        return Ok(());
    }
    save_server_root(&config_path, &ServerConfigRoot { servers })
}

#[tauri::command]
fn get_server_snapshots(config_path: String) -> Result<Vec<ServerSnapshot>, String> {
    append_runtime_log("INFO", "server", format!("get_server_snapshots path={config_path}"));
    let root = load_server_root(&config_path)?;
    root.servers
        .iter()
        .map(get_server_snapshot)
        .collect::<Result<Vec<_>, _>>()
}

#[tauri::command]
fn run_server_action(config_path: String, server_id: String, operation: String) -> Result<(), String> {
    append_runtime_log(
        "INFO",
        "server",
        format!("run_server_action server_id={server_id} operation={operation}"),
    );
    run_server_control(&config_path, &server_id, &operation)
}

#[tauri::command]
fn run_action(action: DeckAction) -> Result<String, String> {
    append_runtime_log(
        "INFO",
        "action",
        format!("run_action type={} target={}", action.r#type, action.target),
    );
    match action.r#type.as_str() {
        "launchApp" => {
            let mut command = Command::new(&action.target);
            if let Some(args) = action.args {
                command.args(args);
            }

            command
                .spawn()
                .map_err(|error| format!("앱을 실행하지 못했습니다: {error}"))?;

            Ok(format!("{} 실행 완료", action.target))
        }
        "openUrl" | "openPath" => {
            open::that(&action.target)
                .map_err(|error| format!("대상을 열지 못했습니다: {error}"))?;

            Ok(format!("{} 열기 완료", action.target))
        }
        "runPowerShell" => {
            let script = action
                .command
                .filter(|command| !command.trim().is_empty())
                .ok_or_else(|| "PowerShell 명령이 비어 있습니다.".to_string())?;

            hidden_command("powershell.exe")
                .args([
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    &script,
                ])
                .spawn()
                .map_err(|error| format!("PowerShell 실행에 실패했습니다: {error}"))?;

            Ok("PowerShell 명령을 실행했습니다.".to_string())
        }
        "note" => Ok("메모 블럭은 실행 동작이 없습니다.".to_string()),
        _ => Err("지원하지 않는 동작입니다.".to_string()),
    }
}

#[tauri::command]
fn log_runtime_event(source: String, message: String) -> Result<(), String> {
    append_runtime_log("INFO", &source, message);
    Ok(())
}

#[tauri::command]
fn open_log_folder() -> Result<(), String> {
    let log_dir = app_log_dir();
    fs::create_dir_all(&log_dir)
        .map_err(|error| format!("로그 폴더를 만들지 못했습니다: {error}"))?;
    append_runtime_log("INFO", "log", format!("open_log_folder path={}", log_dir.display()));
    open::that(log_dir).map_err(|error| format!("로그 폴더를 열지 못했습니다: {error}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let log_path = initialize_run_log().map_err(std::io::Error::other)?;
            append_runtime_log(
                "INFO",
                "app",
                format!("run_started log_path={}", log_path.display()),
            );
            let main_window = app
                .get_webview_window("main")
                .ok_or_else(|| tauri::Error::AssetNotFound("main".into()))?;

            let monitors = main_window.available_monitors()?;
            let monitor_submenu = {
                let mut builder = SubmenuBuilder::new(app, "모니터로 이동");
                for (index, monitor) in monitors.iter().enumerate() {
                    let label = if let Some(name) = monitor.name() {
                        format!("모니터 {} · {}", index + 1, name)
                    } else {
                        format!("모니터 {}", index + 1)
                    };
                    builder = builder.text(format!("{MENU_MOVE_MONITOR_PREFIX}{index}"), label);
                }
                builder.build()?
            };

            let tray_menu = MenuBuilder::new(app)
                .text(MENU_SHOW_PAD, "패드 표시")
                .text(MENU_HIDE_PAD, "패드 숨기기")
                .separator()
                .item(&monitor_submenu)
                .separator()
                .text(MENU_OPEN_OPTIONS, "옵션")
                .text(MENU_OPEN_LOG_FOLDER, "로그 폴더 열기")
                .separator()
                .text(MENU_QUIT, "종료")
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("desktop-macro-pad")
                .menu(&tray_menu)
                .tooltip("데스크톱 매크로 패드")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| handle_tray_action(app, event.id().as_ref()))
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        append_runtime_log("INFO", "tray", "left_click_toggle");
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }

            tray_builder.build(app)?;

            if !monitors.is_empty() {
                let settings = load_runtime_settings();
                let startup_monitor_index = settings
                    .startup_monitor_index
                    .unwrap_or_else(|| default_monitor_index(monitors.len()));
                let _ = apply_main_window_placement(app.handle(), startup_monitor_index, false);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    append_runtime_log("INFO", "window", "main close requested -> hide");
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            detect_default_server_config_path,
            load_server_config,
            save_server_config,
            get_server_snapshots,
            run_server_action,
            run_action,
            log_runtime_event,
            open_log_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
