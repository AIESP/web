use std::{
    collections::{BTreeMap, VecDeque},
    fs,
    io::{BufRead, BufReader, Read},
    os::unix::process::CommandExt,
    path::{Path, PathBuf},
    process::{Child, ExitStatus},
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{profile::{BuildChip, BuildDevice, COMPILER_VERSION, FLASH_BYTES, SDK_VERSION}, toolchain::Toolchain};

pub const MAX_REQUEST_BYTES: usize = 768 * 1024;
const MAX_SOURCE: usize = 512 * 1024;
const MAX_FILES: usize = 96;
const MAX_LOGS: usize = 512;
const MAX_DIAGNOSTICS: usize = 64;
const MAX_BUILD_DISK: u64 = 512 * 1024 * 1024;
const BUILD_TIMEOUT: Duration = Duration::from_secs(180);
pub const RESULT_TTL: Duration = Duration::from_secs(15 * 60);

// Keep millisecond UART and control-loop deadlines representable on both chips.
pub const FREERTOS_TICK_HZ: u16 = 1000;
const SDKCONFIG: &str = r#"CONFIG_ESPTOOLPY_FLASHSIZE_4MB=y
CONFIG_ESPTOOLPY_FLASHMODE_DIO=y
CONFIG_FREERTOS_UNICORE=y
CONFIG_ESP_CONSOLE_UART_DEFAULT=y
CONFIG_ESP_CONSOLE_SECONDARY_NONE=y
CONFIG_ESP_TASK_WDT_EN=n
CONFIG_COMPILER_OPTIMIZATION_SIZE=y
CONFIG_APP_REPRODUCIBLE_BUILD=y
"#;

const CMAKE: &str = r#"cmake_minimum_required(VERSION 3.16)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
idf_build_set_property(MINIMAL_BUILD ON)
project(aiesp_firmware)
"#;

#[derive(Clone, Debug, Serialize)]
pub struct BuildError {
    pub code: &'static str,
    pub message: &'static str,
}

impl BuildError {
    pub const fn new(code: &'static str, message: &'static str) -> Self {
        Self { code, message }
    }
}

const FILE_ERROR: BuildError = BuildError::new("INVALID_SOURCE", "Use text C/C++ sources and headers inside main/.");
const ARTIFACT_ERROR: BuildError = BuildError::new("INVALID_BUILD_OUTPUT", "The ESP-IDF flash layout or files failed validation.");
const CANCELLED: BuildError = BuildError::new("BUILD_CANCELLED", "The firmware build was cancelled.");

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct BuildRequest {
    pub id: String,
    pub files: BTreeMap<String, String>,
    pub profile: Option<String>,
    pub device: Option<BuildDevice>,
}

pub fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn safe_parts(path: &str) -> bool {
    path.len() <= 200 && path.split('/').all(|part| {
        !part.starts_with('.') && !part.is_empty()
            && part.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
    })
}

fn source_extension(path: &str) -> bool {
    path.ends_with(".c") || path.ends_with(".cpp")
}

impl BuildRequest {
    pub fn select_target(&self, enabled: &[BuildChip]) -> Result<BuildChip, BuildError> {
        let unavailable = BuildError::new("BUILD_TARGET_UNAVAILABLE", "Enable this firmware profile when launching the local host.");
        let mismatch = BuildError::new("BUILD_TARGET_MISMATCH", "The profile does not match the catalog product, board and chip.");
        let chip = match (&self.profile, &self.device) {
            (None, None) => BuildChip::Esp32s3,
            (Some(id), Some(device)) => {
                let chip = BuildChip::from_id(id).ok_or_else(|| unavailable.clone())?;
                if device.chip != chip || !device.is_trusted() {
                    return Err(mismatch);
                }
                chip
            }
            _ => return Err(mismatch),
        };
        if !enabled.contains(&chip) {
            return Err(unavailable);
        }
        Ok(chip)
    }

    pub fn validate(&self) -> Result<(), BuildError> {
        if !valid_id(&self.id) {
            return Err(BuildError::new("INVALID_BUILD_ID", "Build IDs must be 32 lowercase hexadecimal characters."));
        }
        if self.files.is_empty() || self.files.len() > MAX_FILES || !self.files.keys().any(|path| source_extension(path)) {
            return Err(FILE_ERROR);
        }
        let mut bytes = 0;
        let mut folded_paths = std::collections::HashSet::new();
        for (path, text) in &self.files {
            if !path.starts_with("main/") || !safe_parts(path) || path.split('/').count() > 8
                || !(source_extension(path) || path.ends_with(".h") || path.ends_with(".hpp"))
                || !folded_paths.insert(path.to_ascii_lowercase())
                || text.contains('\0')
            {
                return Err(FILE_ERROR);
            }
            bytes += path.len() + text.len();
            if bytes > MAX_SOURCE {
                return Err(BuildError::new("SOURCE_LIMIT", "Firmware source must fit in 512 KiB."));
            }
        }
        Ok(())
    }
}

fn sha256(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut hash = String::with_capacity(64);
    for byte in Sha256::digest(bytes) {
        write!(hash, "{byte:02x}").expect("String writes cannot fail");
    }
    hash
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase { Queued, Running, Cancelling, Succeeded, Failed, Cancelled }

impl Phase {
    pub fn terminal(self) -> bool {
        matches!(self, Self::Succeeded | Self::Failed | Self::Cancelled)
    }
}

#[derive(Clone, Serialize)]
struct LogLine { seq: u64, stream: &'static str, text: String }

#[derive(Clone, Serialize)]
struct Diagnostic {
    path: String,
    line: u32,
    column: u32,
    severity: &'static str,
    message: String,
}

fn diagnostic(message: &str) -> Option<Diagnostic> {
    let mut fields = message.splitn(4, ':');
    let path = fields.next()?;
    let path = path.strip_prefix("./").unwrap_or(path);
    if !path.starts_with("main/") || !safe_parts(path) {
        return None;
    }
    let line = fields.next()?.parse().ok()?;
    let column = fields.next()?.parse().ok()?;
    let outcome = fields.next()?.trim_start();
    let (severity, message) = if let Some(detail) = outcome.strip_prefix("fatal error:").or_else(|| outcome.strip_prefix("error:")) {
        ("error", detail)
    } else {
        ("warning", outcome.strip_prefix("warning:")?)
    };
    Some(Diagnostic { path: path.into(), line, column, severity, message: message.trim().into() })
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ArtifactMeta {
    index: usize,
    path: String,
    bytes: usize,
    sha256: String,
    offset: Option<usize>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildReceipt {
    build_id: String,
    profile: &'static str,
    target: BuildChip,
    #[serde(skip_serializing_if = "Option::is_none")]
    device: Option<BuildDevice>,
    sdk_version: &'static str,
    compiler_version: &'static str,
    source_sha256: String,
    freertos_tick_hz: u16,
    flash_bytes: usize,
    artifacts: Vec<ArtifactMeta>,
}

struct Output { receipt: BuildReceipt, files: Vec<Arc<[u8]>> }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    id: String,
    profile: &'static str,
    target: BuildChip,
    #[serde(skip_serializing_if = "Option::is_none")]
    device: Option<BuildDevice>,
    phase: Phase,
    elapsed_ms: u128,
    cursor: u64,
    lost_logs: u64,
    logs: Vec<LogLine>,
    diagnostics: Vec<Diagnostic>,
    error: Option<BuildError>,
    receipt: Option<BuildReceipt>,
}

struct Live {
    phase: Phase,
    closed: Option<Instant>,
    cursor: u64,
    logs: VecDeque<LogLine>,
    diagnostics: Vec<Diagnostic>,
    error: Option<BuildError>,
    output: Option<Output>,
}

pub struct Job {
    pub id: String,
    target: BuildChip,
    device: Option<BuildDevice>,
    started: Instant,
    cancelled: AtomicBool,
    live: Mutex<Live>,
}

impl Job {
    pub fn new(request: &BuildRequest, target: BuildChip) -> Self {
        Self {
            id: request.id.clone(), target, device: request.device.clone(),
            started: Instant::now(), cancelled: AtomicBool::new(false),
            live: Mutex::new(Live {
                phase: Phase::Queued, closed: None, cursor: 0, logs: VecDeque::new(),
                diagnostics: Vec::new(), error: None, output: None,
            }),
        }
    }

    pub fn phase(&self) -> Phase { self.live.lock().unwrap().phase }

    pub fn expired(&self) -> bool {
        self.live.lock().unwrap().closed.is_some_and(|time| time.elapsed() >= RESULT_TTL)
    }

    pub fn cancel(&self) {
        let mut live = self.live.lock().unwrap();
        if !live.phase.terminal() {
            self.cancelled.store(true, Ordering::Release);
            live.phase = Phase::Cancelling;
        }
    }

    fn cancelled(&self) -> bool { self.cancelled.load(Ordering::Acquire) }

    fn log(&self, stream: &'static str, text: String) {
        if text.is_empty() {
            return;
        }
        let mut live = self.live.lock().unwrap();
        if live.diagnostics.len() < MAX_DIAGNOSTICS {
            if let Some(diagnostic) = diagnostic(&text) {
                live.diagnostics.push(diagnostic);
            }
        }
        live.cursor += 1;
        if live.logs.len() == MAX_LOGS {
            live.logs.pop_front();
        }
        let seq = live.cursor;
        live.logs.push_back(LogLine { seq, stream, text });
    }

    pub fn snapshot(&self, after: u64) -> Status {
        let live = self.live.lock().unwrap();
        let after = after.min(live.cursor);
        let logs = live.logs.iter().filter(|line| line.seq > after).take(64).cloned().collect::<Vec<_>>();
        Status {
            id: self.id.clone(), profile: self.target.id(), target: self.target, device: self.device.clone(), phase: live.phase,
            elapsed_ms: live.closed.unwrap_or_else(Instant::now).duration_since(self.started).as_millis(),
            cursor: logs.last().map_or(after, |line| line.seq),
            lost_logs: live.logs.front().map_or(0, |line| line.seq.saturating_sub(after + 1)),
            logs, diagnostics: live.diagnostics.clone(), error: live.error.clone(),
            receipt: live.output.as_ref().map(|output| output.receipt.clone()),
        }
    }

    pub fn artifact(&self, index: usize) -> Option<Arc<[u8]>> {
        self.live.lock().unwrap().output.as_ref()?.files.get(index).cloned()
    }

    pub fn run(self: Arc<Self>, request: BuildRequest, toolchain: Arc<Toolchain>, scratch: PathBuf) {
        {
            let mut live = self.live.lock().unwrap();
            if !self.cancelled() {
                live.phase = Phase::Running;
            }
        }
        let output = self.execute(&request, toolchain, &scratch);
        let mut live = self.live.lock().unwrap();
        live.closed = Some(Instant::now());
        if self.cancelled() {
            live.phase = Phase::Cancelled;
            live.error = Some(CANCELLED);
            return;
        }
        match output {
            Ok(output) => { live.phase = Phase::Succeeded; live.output = Some(output); }
            Err(error) => { live.phase = Phase::Failed; live.error = Some(error); }
        }
    }

    fn execute(self: &Arc<Self>, request: &BuildRequest, toolchain: Arc<Toolchain>, scratch: &Path) -> Result<Output, BuildError> {
        if self.cancelled() {
            return Err(CANCELLED);
        }
        let scratch_error = BuildError::new("BUILD_STORAGE", "Could not create the isolated build files.");
        let project = tempfile::Builder::new().prefix("build-").tempdir_in(scratch).map_err(|_| scratch_error.clone())?;
        let path = project.path();
        let mut files = Vec::new();
        for (name, content) in &request.files {
            let file = path.join(name);
            let parent = file.parent().ok_or_else(|| scratch_error.clone())?;
            fs::create_dir_all(parent).and_then(|()| fs::write(&file, content)).map_err(|_| scratch_error.clone())?;
            if source_extension(name) {
                let source = name.strip_prefix("main/").ok_or(FILE_ERROR)?;
                files.push(format!("\"{source}\""));
            }
        }
        let component = format!(
            "idf_component_register(SRCS {} INCLUDE_DIRS \".\" PRIV_REQUIRES driver esp_driver_gpio esp_driver_i2c esp_driver_ledc esp_driver_uart esp_driver_spi esp_adc esp_timer)\n",
            files.join(" ")
        );
        let sdkconfig = format!("CONFIG_IDF_TARGET=\"{}\"\nCONFIG_FREERTOS_HZ={FREERTOS_TICK_HZ}\n{SDKCONFIG}", self.target.target());
        for (name, content) in [("CMakeLists.txt", CMAKE), ("sdkconfig.defaults", &sdkconfig), ("main/CMakeLists.txt", &component)] {
            fs::write(path.join(name), content).map_err(|_| scratch_error.clone())?;
        }
        if self.cancelled() {
            return Err(CANCELLED);
        }
        let mut command = toolchain.build_command(path, self.target)
            .map_err(|_| BuildError::new("TOOLCHAIN_INVALID", "The isolated build command could not be prepared."))?;
        command.process_group(0);
        // These calls only change the child before exec. It inherits no server
        // credentials, and writes only inside its temporary project.
        unsafe {
            command.pre_exec(|| {
                let limits = [
                    (libc::RLIMIT_FSIZE, 64 * 1024 * 1024),
                    (libc::RLIMIT_CPU, BUILD_TIMEOUT.as_secs() as libc::rlim_t),
                    (libc::RLIMIT_CORE, 0),
                ];
                for (key, max) in limits {
                    if libc::setrlimit(key, &libc::rlimit { rlim_cur: max, rlim_max: max }) != 0 {
                        return Err(std::io::Error::last_os_error());
                    }
                }
                Ok(())
            });
        }
        let mut child = command.spawn()
            .map_err(|_| BuildError::new("TOOLCHAIN_START", "Could not start the isolated ESP-IDF process."))?;
        let stdout = child.stdout.take().expect("stdout piped");
        let stderr = child.stderr.take().expect("stderr piped");
        let stdout = read_logs(stdout, Arc::clone(self), Arc::clone(&toolchain), path.to_path_buf(), "stdout");
        let stderr = read_logs(stderr, Arc::clone(self), toolchain, path.to_path_buf(), "stderr");
        let result = self.wait(&mut child, path);
        let _ = stdout.join();
        let _ = stderr.join();
        let status = result?;
        if !status.success() {
            return Err(BuildError::new("BUILD_FAILED", "ESP-IDF did not produce firmware. See the build output."));
        }
        collect_artifacts(path, request, self.target)
    }

    fn wait(&self, child: &mut Child, project: &Path) -> Result<ExitStatus, BuildError> {
        let mut disk_check = Instant::now();
        loop {
            let stop = if self.cancelled() {
                Some(CANCELLED)
            } else if self.started.elapsed() >= BUILD_TIMEOUT {
                Some(BuildError::new("BUILD_TIMEOUT", "ESP-IDF exceeded the build time limit."))
            } else if disk_check.elapsed() >= Duration::from_secs(1) {
                disk_check = Instant::now();
                disk_exceeded(project).then_some(BuildError::new("BUILD_DISK_LIMIT", "The isolated build exceeded its disk budget."))
            } else {
                None
            };
            if let Some(error) = stop {
                terminate(child);
                return Err(error);
            }
            match child.try_wait() {
                Ok(Some(status)) => return Ok(status),
                Ok(None) => thread::sleep(Duration::from_millis(80)),
                Err(_) => {
                    terminate(child);
                    return Err(BuildError::new("TOOLCHAIN_PROCESS", "Could not wait for the ESP-IDF process."));
                }
            }
        }
    }
}

fn terminate(child: &mut Child) {
    // The spawned process owns this group, including CMake, Ninja and GCC.
    unsafe { libc::kill(-(child.id() as libc::pid_t), libc::SIGKILL); }
    let _ = child.wait();
}

fn disk_exceeded(root: &Path) -> bool {
    let mut dirs = vec![root.to_path_buf()];
    let mut bytes = 0u64;
    while let Some(dir) = dirs.pop() {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                if let Ok(info) = fs::symlink_metadata(entry.path()) {
                    if info.is_dir() {
                        dirs.push(entry.path());
                    } else {
                        bytes = bytes.saturating_add(info.len());
                        if bytes > MAX_BUILD_DISK {
                            return true;
                        }
                    }
                }
            }
        }
    }
    false
}

fn read_logs(
    pipe: impl Read + Send + 'static, job: Arc<Job>, tools: Arc<Toolchain>, project: PathBuf, stream: &'static str,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let mut reader = BufReader::new(pipe);
        let mut buffer = Vec::with_capacity(4096);
        loop {
            buffer.clear();
            let mut part = reader.by_ref().take(4096);
            match part.read_until(b'\n', &mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    let text = String::from_utf8_lossy(&buffer);
                    job.log(stream, tools.clean_log(text.trim_end_matches(['\r', '\n']), &project));
                }
            }
        }
    })
}

#[derive(Deserialize)]
struct Layout {
    flash_files: BTreeMap<String, String>,
    extra_esptool_args: Esptool,
    flash_settings: FlashSettings,
}

#[derive(Deserialize)]
struct Esptool { chip: BuildChip }

#[derive(Deserialize)]
struct FlashSettings { flash_size: String, flash_mode: String }

fn load_artifact(root: &Path, path: &str, max_bytes: usize) -> Result<Vec<u8>, BuildError> {
    if !safe_parts(path) {
        return Err(ARTIFACT_ERROR);
    }
    let file = root.join(path).canonicalize().map_err(|_| ARTIFACT_ERROR)?;
    if !file.starts_with(root) {
        return Err(ARTIFACT_ERROR);
    }
    let file = fs::File::open(file).map_err(|_| ARTIFACT_ERROR)?;
    if !file.metadata().is_ok_and(|meta| meta.is_file() && meta.len() > 0 && meta.len() <= max_bytes as u64) {
        return Err(ARTIFACT_ERROR);
    }
    let mut data = Vec::new();
    file.take(max_bytes as u64 + 1).read_to_end(&mut data).map_err(|_| ARTIFACT_ERROR)?;
    if data.is_empty() || data.len() > max_bytes { return Err(ARTIFACT_ERROR); }
    Ok(data)
}

fn collect_artifacts(project: &Path, request: &BuildRequest, target: BuildChip) -> Result<Output, BuildError> {
    let root = project.join("build").canonicalize().map_err(|_| ARTIFACT_ERROR)?;
    if !root.starts_with(project) {
        return Err(ARTIFACT_ERROR);
    }
    let config = load_artifact(&root, "config/sdkconfig.json", 512 * 1024)?;
    let sdk: serde_json::Value = serde_json::from_slice(&config).map_err(|_| ARTIFACT_ERROR)?;
    if sdk["FREERTOS_HZ"].as_u64() != Some(u64::from(FREERTOS_TICK_HZ)) {
        return Err(BuildError::new("BUILD_TIMING_MISMATCH", "The ESP-IDF tick rate differs from the build profile."));
    }
    let json = load_artifact(&root, "flasher_args.json", 32 * 1024)?;
    let layout: Layout = serde_json::from_slice(&json).map_err(|_| ARTIFACT_ERROR)?;
    if layout.extra_esptool_args.chip != target || layout.flash_files.len() != 3
        || layout.flash_settings.flash_size != "4MB" || layout.flash_settings.flash_mode != "dio"
    {
        return Err(ARTIFACT_ERROR);
    }
    let mut segments = Vec::new();
    for (offset, name) in layout.flash_files {
        let offset = if let Some(offset) = offset.strip_prefix("0x") {
            usize::from_str_radix(offset, 16)
        } else {
            offset.parse()
        }.map_err(|_| ARTIFACT_ERROR)?;
        if !offset.is_multiple_of(4096) || offset >= FLASH_BYTES {
            return Err(ARTIFACT_ERROR);
        }
        let data = load_artifact(&root, &name, FLASH_BYTES - offset)?;
        segments.push((offset, name, data));
    }
    segments.sort_by_key(|(offset, _, _)| *offset);
    let [(boot, _, loader), (table, _, partitions), (app, _, firmware)] = segments.as_slice() else {
        return Err(ARTIFACT_ERROR);
    };
    if *boot != target.boot_offset() || *table < 0x8000 || loader.len() > *table - *boot
        || !target.matches_image(loader) || !target.matches_image(firmware)
        || partitions.len() > 0x1000 || !partitions.starts_with(&[0xaa, 0x50]) || *table + partitions.len() > *app
    {
        return Err(ARTIFACT_ERROR);
    }
    let factory_matches = partitions.as_chunks::<32>().0.iter().take_while(|entry| entry.starts_with(&[0xaa, 0x50])).any(|entry| {
        let offset = u32::from_le_bytes(entry[4..8].try_into().expect("partition offset")) as usize;
        let size = u32::from_le_bytes(entry[8..12].try_into().expect("partition size")) as usize;
        entry[2] == 0 && offset == *app && firmware.len() <= size && size <= FLASH_BYTES - offset
    });
    if !factory_matches {
        return Err(ARTIFACT_ERROR);
    }
    let mut files = Vec::with_capacity(4);
    let mut artifacts = Vec::with_capacity(4);
    let records = std::iter::once((None, "flasher_args.json".into(), json))
        .chain(segments.into_iter().map(|(offset, name, bytes)| (Some(offset), name, bytes)));
    for (index, (offset, path, bytes)) in records.enumerate() {
        artifacts.push(ArtifactMeta { index, path, bytes: bytes.len(), sha256: sha256(&bytes), offset });
        files.push(Arc::from(bytes));
    }
    let source = serde_json::to_vec(&request.files).expect("serializable input map");
    Ok(Output { files, receipt: BuildReceipt {
        build_id: request.id.clone(), profile: target.id(), target, device: request.device.clone(), sdk_version: SDK_VERSION,
        freertos_tick_hz: FREERTOS_TICK_HZ,
        compiler_version: COMPILER_VERSION, source_sha256: sha256(&source), flash_bytes: FLASH_BYTES, artifacts,
    } })
}
