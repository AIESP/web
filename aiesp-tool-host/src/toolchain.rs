use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

use crate::profile::{BuildChip, COMPILER_VERSION, SDK_VERSION};

pub struct Toolchain {
    sdk: PathBuf,
    tools: PathBuf,
    python_env: PathBuf,
    xtensa: PathBuf,
    developer: PathBuf,
    paths: std::ffi::OsString,
    readable: Vec<PathBuf>,
    home: PathBuf,
}

fn locate(program: &str) -> Result<PathBuf, String> {
    env::split_paths(&env::var_os("PATH").unwrap_or_default())
        .map(|path| path.join(program))
        .find(|path| path.is_file())
        .ok_or_else(|| format!("{program} is required on PATH"))?
        .canonicalize()
        .map_err(|_| format!("Cannot resolve {program}"))
}

fn canonical_dir(path: &Path, label: &str) -> Result<PathBuf, String> {
    path.canonicalize()
        .ok()
        .filter(|p| p.is_dir() && p != Path::new("/"))
        .ok_or_else(|| format!("{label} is not an installed directory"))
}

fn command_text(program: &Path, args: &[&str]) -> Result<String, String> {
    let output = Command::new(program)
        .args(args)
        .env_clear()
        .env("PATH", "/usr/bin:/bin")
        .stdin(Stdio::null())
        .output()
        .map_err(|_| format!("Cannot start {}", program.file_name().unwrap_or_default().to_string_lossy()))?;
    if !output.status.success() {
        return Err(format!("Cannot inspect {}", program.file_name().unwrap_or_default().to_string_lossy()));
    }
    String::from_utf8(output.stdout).map_err(|_| "Non-UTF-8 tool output".into())
}

impl Toolchain {
    pub fn discover(sdk: Option<PathBuf>, tools: Option<PathBuf>, python_env: Option<PathBuf>, targets: &[BuildChip]) -> Result<Self, String> {
        if !cfg!(target_os = "macos") {
            return Err("The isolated native builder requires macOS Seatbelt".into());
        }
        let home = env::var_os("HOME").map(PathBuf::from).ok_or("HOME is required to locate installed tools")?;
        let tools = tools
            .or_else(|| env::var_os("IDF_TOOLS_PATH").map(PathBuf::from))
            .unwrap_or_else(|| home.join(".espressif"));
        let tools = canonical_dir(&tools, "ESP-IDF tools cache")?;
        let sdk = sdk.or_else(|| env::var_os("IDF_PATH").map(PathBuf::from))
            .unwrap_or_else(|| tools.join("frameworks/esp-idf-v5.5.3"));
        let sdk = canonical_dir(&sdk, "ESP-IDF installation")?;
        let version = fs::read_to_string(sdk.join("tools/cmake/version.cmake"))
            .map_err(|_| "ESP-IDF version metadata could not be read")?;
        for line in ["set(IDF_VERSION_MAJOR 5)", "set(IDF_VERSION_MINOR 5)", "set(IDF_VERSION_PATCH 3)"] {
            if !version.lines().any(|actual| actual.trim() == line) {
                return Err(format!("This profile requires ESP-IDF {SDK_VERSION}"));
            }
        }
        let python_env = python_env.or_else(|| env::var_os("IDF_PYTHON_ENV_PATH").map(PathBuf::from))
            .unwrap_or_else(|| tools.join("python_env/idf5.5_py3.11_env"));
        let python_env = canonical_dir(&python_env, "ESP-IDF Python environment")?;
        let python = python_env.join("bin/python");
        let python_base = command_text(&python, &["-I", "-c", "import sys; print(sys.base_prefix)"])?;
        let python_base = canonical_dir(Path::new(python_base.trim()), "Python installation")?;
        let xtensa = canonical_dir(
            &tools.join("tools/xtensa-esp-elf").join(COMPILER_VERSION).join("xtensa-esp-elf"),
            "Pinned Xtensa compiler",
        )?;
        for target in targets {
            let compiler = xtensa.join(format!("bin/xtensa-{}-elf-gcc", target.target()));
            let version = command_text(&compiler, &["--version"])?;
            if !version.lines().next().is_some_and(|line| line.contains(COMPILER_VERSION)) {
                return Err(format!("The {} profile requires the Xtensa compiler {COMPILER_VERSION}", target.target()));
            }
        }
        let developer = command_text(Path::new("/usr/bin/xcode-select"), &["-p"])?;
        let developer = canonical_dir(Path::new(developer.trim()), "Xcode command-line developer tools")?;
        let cmake = locate("cmake")?;
        let ninja = locate("ninja")?;
        let cmake_dir = cmake.parent().ok_or("CMake has no program directory")?;
        let ninja_dir = ninja.parent().ok_or("Ninja has no program directory")?;
        let paths = env::join_paths([
            python_env.join("bin"), xtensa.join("bin"), cmake_dir.to_path_buf(), ninja_dir.to_path_buf(),
            developer.join("usr/bin"), PathBuf::from("/usr/bin"), PathBuf::from("/bin"),
        ]).map_err(|_| "Invalid tool path")?;
        let mut readable = vec![sdk.clone(), python_env.clone(), python_base, xtensa.clone(), developer.clone()];
        if let Some(parent) = developer.parent() {
            let frameworks = parent.join("SharedFrameworks");
            if frameworks.is_dir() {
                readable.push(frameworks);
            }
        }
        for dir in [cmake_dir, ninja_dir] {
            // CMake's Modules tree is installed next to bin. Never allow a home
            // directory or a general-purpose prefix just because a binary is there.
            let prefix = dir.parent().ok_or("Invalid compiler helper directory")?;
            if matches!(prefix.to_str(), Some("/" | "/usr" | "/usr/local" | "/opt/homebrew")) {
                readable.push(dir.to_path_buf());
                for subdir in ["share/cmake", "lib/cmake"] {
                    let path = prefix.join(subdir);
                    if path.is_dir() {
                        readable.push(path);
                    }
                }
            } else if dir.file_name().is_some_and(|name| name == "bin") {
                if prefix == home || !prefix.join("share").is_dir() && !prefix.join("lib").is_dir() {
                    readable.push(dir.to_path_buf());
                } else {
                    readable.push(prefix.to_path_buf());
                }
            } else {
                readable.push(dir.to_path_buf());
            }
        }
        readable.sort();
        readable.dedup();
        let tools = Self { sdk, tools, python_env, xtensa, developer, paths, readable, home };
        let probe = Command::new("/usr/bin/sandbox-exec")
            .args(["-p", "(version 1)(deny default)(import \"system.sb\")(allow process-exec (literal \"/usr/bin/true\"))", "/usr/bin/true"])
            .env_clear()
            .output()
            .map_err(|_| "macOS Seatbelt is unavailable")?;
        if !probe.status.success() {
            return Err("The macOS Seatbelt probe failed".into());
        }
        Ok(tools)
    }

    fn profile(&self, project: &Path) -> Result<String, String> {
        fn rule(filter: &str, path: &Path) -> Result<String, String> {
            let path = path.to_str().ok_or("Tool paths must be UTF-8")?;
            if path.chars().any(char::is_control) {
                return Err("Invalid tool path".into());
            }
            Ok(format!("({filter} {})", serde_json::to_string(path).expect("string serialization")))
        }
        let mut readable = String::new();
        for path in &self.readable {
            readable.push_str(&rule("subpath", path)?);
            readable.push('\n');
        }
        let project = rule("subpath", project)?;
        let constraints = rule("literal", &self.tools.join("espidf.constraints.v5.5.txt"))?;
        Ok(format!(
            "(version 1)\n(deny default)\n(import \"system.sb\")\n\
             (deny network*)\n(deny file-write*)\n(allow file-read-metadata file-test-existence)\n\
             (allow file-read* file-map-executable {readable} {project} {constraints}\n\
               (subpath \"/usr/bin\") (subpath \"/bin\") (literal \"/private/etc/localtime\"))\n\
             (allow process-exec {readable} (subpath \"/usr/bin\") (subpath \"/bin\"))\n\
             (allow file-write* {project} (literal \"/dev/null\") (literal \"/dev/dtracehelper\"))\n\
             (allow process-fork)\n(allow signal (target self))\n"
        ))
    }

    pub fn build_command(&self, project: &Path, target: BuildChip) -> Result<Command, String> {
        let mut command = Command::new("/usr/bin/sandbox-exec");
        command
            .arg("-p")
            .arg(self.profile(project)?)
            .arg(self.python_env.join("bin/python"))
            .arg(self.sdk.join("tools/idf.py"))
            .args(["--no-hints", "-B", "build", "build"])
            .current_dir(project)
            .env_clear()
            .env("HOME", project)
            .env("TMPDIR", project)
            .env("PATH", &self.paths)
            .env("IDF_PATH", &self.sdk)
            .env("IDF_TOOLS_PATH", &self.tools)
            .env("IDF_PYTHON_ENV_PATH", &self.python_env)
            .env("DEVELOPER_DIR", &self.developer)
            .env("IDF_TARGET", target.target())
            .env("IDF_COMPONENT_MANAGER", "0")
            .env("PYTHONDONTWRITEBYTECODE", "1")
            .env("PYTHONNOUSERSITE", "1")
            .env("PYTHONUTF8", "1")
            .env("LANG", "C")
            .env("LC_ALL", "C")
            .env("SOURCE_DATE_EPOCH", "1700000000")
            .env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_SYSTEM", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_OPTIONAL_LOCKS", "0")
            .env("XCRUN_NO_CACHE", "1")
            .env("CMAKE_BUILD_PARALLEL_LEVEL", "4")
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        Ok(command)
    }

    pub fn clean_log(&self, message: &str, project: &Path) -> String {
        let mut result = message.replace(&*project.to_string_lossy(), ".");
        for (path, label) in [
            (&self.sdk, "<esp-idf>"), (&self.python_env, "<idf-python>"),
            (&self.xtensa, "<xtensa>"), (&self.tools, "<idf-tools>"), (&self.home, "<home>"),
        ] {
            result = result.replace(&*path.to_string_lossy(), label);
        }
        // Workbench output is plain text, even when source emits ANSI escapes.
        result.retain(|c| c == '\t' || !c.is_control());
        result
    }
}
