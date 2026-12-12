mod build;
mod profile;
mod relay;
mod toolchain;

use std::{
    collections::VecDeque,
    env, fs,
    io::{self, Write},
    net::{Ipv4Addr, SocketAddrV4},
    os::unix::fs::OpenOptionsExt,
    path::PathBuf,
    sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex},
    time::Duration,
};

use axum::{
    body::Bytes,
    extract::{rejection::JsonRejection, DefaultBodyLimit, Path, Query, Request, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode, Uri},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use subtle::ConstantTimeEq;

use build::{valid_id, BuildError, BuildRequest, Job, MAX_REQUEST_BYTES};
use profile::{BuildChip, COMPILER_VERSION, FLASH_BYTES, SDK_VERSION};
use relay::{Protocol, Relay};
use toolchain::Toolchain;

const MAX_RESULTS: usize = 8;

struct Options {
    port: u16,
    origins: Vec<HeaderValue>,
    sdk: Option<PathBuf>,
    tools: Option<PathBuf>,
    python: Option<PathBuf>,
    work_root: Option<PathBuf>,
    llm_only: bool,
    targets: Vec<BuildChip>,
}

impl Options {
    fn from_args() -> Result<Option<Self>, String> {
        let mut options = Self {
            port: 17839, origins: Vec::new(), sdk: None, tools: None, python: None, work_root: None, llm_only: false,
            targets: Vec::new(),
        };
        let mut args = env::args().skip(1);
        while let Some(flag) = args.next() {
            if flag == "--help" || flag == "-h" {
                println!("aiesp-tool-host --origin <exact browser origin> [--port 17839] [--idf-path <path>] \\
                          \n                [--tools-path <path>] [--python-env <path>] [--work-root <path>] [--llm-only] \\
                          \n                [--target <esp32s3|esp32>] (repeat for both targets; default esp32s3)");
                return Ok(None);
            }
            if flag == "--llm-only" {
                options.llm_only = true;
                continue;
            }
            let value = args.next().ok_or_else(|| format!("Missing value for {flag}"))?;
            match flag.as_str() {
                "--origin" => options.origins.push(parse_origin(&value)?),
                "--port" => options.port = value.parse().map_err(|_| "Invalid port")?,
                "--idf-path" => options.sdk = Some(value.into()),
                "--tools-path" => options.tools = Some(value.into()),
                "--python-env" => options.python = Some(value.into()),
                "--work-root" => options.work_root = Some(value.into()),
                "--target" => {
                    let target = BuildChip::from_target(&value).ok_or("Build target must be esp32 or esp32s3")?;
                    if !options.targets.contains(&target) {
                        options.targets.push(target);
                    }
                }
                _ => return Err(format!("Unknown option {flag}")),
            }
        }
        if options.origins.is_empty() || options.origins.len() > 8 {
            return Err("Supply one to eight --origin values for the workbench pages you trust".into());
        }
        if options.llm_only && !options.targets.is_empty() {
            return Err("Model-only mode cannot enable firmware targets".into());
        }
        if !options.llm_only && options.targets.is_empty() {
            options.targets.push(BuildChip::Esp32s3);
        }
        Ok(Some(options))
    }
}

fn parse_origin(value: &str) -> Result<HeaderValue, String> {
    let uri = value.parse::<Uri>().map_err(|_| "Invalid browser origin")?;
    let valid = matches!(uri.scheme_str(), Some("http" | "https"))
        && uri.authority().is_some_and(|a| !a.as_str().contains('@'))
        && uri.path() == "/" && uri.query().is_none() && !value.ends_with('/');
    if !valid {
        return Err("Origin must contain only an HTTP(S) scheme, hostname and optional port".into());
    }
    HeaderValue::from_str(value).map_err(|_| "Invalid browser origin".into())
}

#[derive(Default)]
struct Jobs {
    entries: VecDeque<Arc<Job>>,
    abandoned: VecDeque<String>,
}

struct Host {
    toolchain: Option<Arc<Toolchain>>,
    targets: Vec<BuildChip>,
    relay: Option<Relay>,
    scratch: PathBuf,
    origins: Vec<HeaderValue>,
    authorization: Vec<u8>,
    port: u16,
    jobs: Mutex<Jobs>,
    closing: AtomicBool,
}

type Shared = Arc<Host>;
type ApiError = (StatusCode, Json<BuildError>);

fn fail(status: StatusCode, code: &'static str, message: &'static str) -> ApiError {
    (status, Json(BuildError::new(code, message)))
}

impl Host {
    fn primary_target(&self) -> Option<BuildChip> {
        self.targets.iter().copied().find(|chip| *chip == BuildChip::Esp32s3)
            .or_else(|| self.targets.first().copied())
    }

    fn job(&self, id: &str) -> Result<Arc<Job>, ApiError> {
        if !valid_id(id) {
            return Err(fail(StatusCode::BAD_REQUEST, "INVALID_BUILD_ID", "Invalid build ID."));
        }
        let mut jobs = self.jobs.lock().unwrap();
        jobs.entries.retain(|job| !job.expired());
        jobs.entries.iter().find(|job| job.id == id).cloned()
            .ok_or_else(|| fail(StatusCode::NOT_FOUND, "BUILD_NOT_FOUND", "The build was not found or has expired."))
    }

    fn cancel_all(&self) {
        self.closing.store(true, Ordering::Release);
        if let Some(relay) = &self.relay {
            relay.close();
        }
        for job in &self.jobs.lock().unwrap().entries {
            job.cancel();
        }
    }
}

fn token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| "Could not create a pairing token")?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn valid_preflight(headers: &HeaderMap) -> bool {
    let method = headers.get(header::ACCESS_CONTROL_REQUEST_METHOD).and_then(|m| m.to_str().ok());
    if !matches!(method, Some("GET" | "POST" | "DELETE")) {
        return false;
    }
    headers.get(header::ACCESS_CONTROL_REQUEST_HEADERS).is_none_or(|names| {
        names.to_str().is_ok_and(|names| names.split(',').all(|name| {
            name.trim().eq_ignore_ascii_case("authorization") || name.trim().eq_ignore_ascii_case("content-type")
        }))
    })
}

async fn authenticate(State(host): State<Shared>, request: Request, next: Next) -> Response {
    let headers = request.headers();
    if !headers.get(header::HOST).is_some_and(|value| {
        value == format!("127.0.0.1:{}", host.port).as_str()
            || value == format!("localhost:{}", host.port).as_str()
    }) {
        return fail(StatusCode::MISDIRECTED_REQUEST, "HOST_DENIED", "Use the loopback address shown by the host.").into_response();
    }
    let origin = headers.get(header::ORIGIN).cloned();
    if origin.as_ref().is_some_and(|value| !host.origins.contains(value)) {
        return fail(StatusCode::FORBIDDEN, "ORIGIN_DENIED", "This browser origin is not paired with the host.").into_response();
    }
    let preflight = request.method() == Method::OPTIONS;
    let private_network = headers.get("access-control-request-private-network").is_some_and(|value| value == "true");
    let authenticated = headers.get(header::AUTHORIZATION)
        .is_some_and(|value| bool::from(value.as_bytes().ct_eq(&host.authorization)));
    let mut response = if preflight {
        if origin.is_some() && valid_preflight(headers) {
            StatusCode::NO_CONTENT.into_response()
        } else {
            fail(StatusCode::FORBIDDEN, "PREFLIGHT_DENIED", "The requested method or headers are not allowed.").into_response()
        }
    } else if !authenticated {
        fail(StatusCode::UNAUTHORIZED, "PAIRING_REQUIRED", "Enter the host's current pairing token.").into_response()
    } else {
        let wait_seconds = if request.uri().path().starts_with("/v1/llm/") { 80 } else { 10 };
        tokio::time::timeout(Duration::from_secs(wait_seconds), next.run(request)).await.unwrap_or_else(|_| {
            fail(StatusCode::REQUEST_TIMEOUT, "REQUEST_TIMEOUT", "The request was too slow.").into_response()
        })
    };
    let headers = response.headers_mut();
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    headers.insert(header::VARY, HeaderValue::from_static("Origin, Access-Control-Request-Method, Access-Control-Request-Headers"));
    headers.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    if let Some(origin) = origin {
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    if preflight && response.status() == StatusCode::NO_CONTENT {
        let headers = response.headers_mut();
        headers.insert(header::ACCESS_CONTROL_ALLOW_METHODS, HeaderValue::from_static("GET, POST, DELETE"));
        headers.insert(header::ACCESS_CONTROL_ALLOW_HEADERS, HeaderValue::from_static("Authorization, Content-Type"));
        if private_network {
            headers.insert("access-control-allow-private-network", HeaderValue::from_static("true"));
        }
    }
    response
}

async fn health(State(host): State<Shared>) -> Json<Value> {
    let builds = host.toolchain.is_some();
    let primary = host.primary_target();
    let profiles: Vec<_> = host.targets.iter().map(|target| json!({
        "profile":target.id(), "target":target, "flashBytes":FLASH_BYTES,
    })).collect();
    Json(json!({
        "version": 1, "available": true, "scope": "local", "buildAvailable": builds,
        "isolation": builds.then_some("macos-seatbelt"), "profile": primary.map(BuildChip::id), "profiles": profiles,
        "freertosTickHz": builds.then_some(build::FREERTOS_TICK_HZ),
        "target": primary, "sdkVersion": builds.then_some(SDK_VERSION),
        "compilerVersion": builds.then_some(COMPILER_VERSION), "flashBytes": builds.then_some(FLASH_BYTES),
        "llm": host.relay.as_ref().map_or_else(|| json!({"available":false}), Relay::description),
    }))
}

async fn start(State(host): State<Shared>, payload: Result<Json<BuildRequest>, JsonRejection>) -> Result<impl IntoResponse, ApiError> {
    let toolchain = host.toolchain.as_ref().cloned()
        .ok_or_else(|| fail(StatusCode::SERVICE_UNAVAILABLE, "BUILD_UNAVAILABLE", "This host is running in model-only mode."))?;
    let Json(request) = payload.map_err(|error| {
        fail(error.status(), "INVALID_BUILD_REQUEST", "Send a bounded JSON request with an ID and source files.")
    })?;
    request.validate().map_err(|error| (StatusCode::UNPROCESSABLE_ENTITY, Json(error)))?;
    let target = request.select_target(&host.targets).map_err(|error| (StatusCode::UNPROCESSABLE_ENTITY, Json(error)))?;
    let job = {
        let mut jobs = host.jobs.lock().unwrap();
        jobs.entries.retain(|job| !job.expired());
        if host.closing.load(Ordering::Acquire) {
            return Err(fail(StatusCode::SERVICE_UNAVAILABLE, "HOST_CLOSING", "The build host is shutting down."));
        }
        if jobs.abandoned.contains(&request.id) {
            return Err(fail(StatusCode::CONFLICT, "BUILD_CANCELLED", "This build request was already cancelled."));
        }
        if jobs.entries.iter().any(|job| job.id == request.id) {
            return Err(fail(StatusCode::CONFLICT, "DUPLICATE_BUILD_ID", "This build ID is already in use."));
        }
        if jobs.entries.iter().any(|job| !job.phase().terminal()) {
            return Err(fail(StatusCode::CONFLICT, "BUILD_BUSY", "Wait for the current build or cancel it."));
        }
        while jobs.entries.len() >= MAX_RESULTS {
            jobs.entries.pop_front();
        }
        let job = Arc::new(Job::new(&request, target));
        jobs.entries.push_back(Arc::clone(&job));
        job
    };
    let status = job.snapshot(0);
    tokio::task::spawn_blocking(move || job.run(request, toolchain, host.scratch.clone()));
    Ok((StatusCode::ACCEPTED, Json(status)))
}

#[derive(Deserialize, Default)]
struct Cursor { after: Option<u64> }

async fn status(State(host): State<Shared>, Path(id): Path<String>, Query(query): Query<Cursor>) -> Result<impl IntoResponse, ApiError> {
    Ok(Json(host.job(&id)?.snapshot(query.after.unwrap_or_default())))
}

async fn cancel(State(host): State<Shared>, Path(id): Path<String>) -> Result<Response, ApiError> {
    if !valid_id(&id) {
        return Err(fail(StatusCode::BAD_REQUEST, "INVALID_BUILD_ID", "Invalid build ID."));
    }
    let mut jobs = host.jobs.lock().unwrap();
    if let Some(job) = jobs.entries.iter().find(|job| job.id == id) {
        job.cancel();
        return Ok(Json(job.snapshot(0)).into_response());
    }
    // Abort may arrive before the POST of the same client-generated ID.
    if !jobs.abandoned.contains(&id) {
        if jobs.abandoned.len() == 32 {
            jobs.abandoned.pop_front();
        }
        jobs.abandoned.push_back(id);
    }
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn artifact(State(host): State<Shared>, Path((id, index)): Path<(String, usize)>) -> Result<impl IntoResponse, ApiError> {
    let data = host.job(&id)?.artifact(index)
        .ok_or_else(|| fail(StatusCode::NOT_FOUND, "ARTIFACT_NOT_FOUND", "There is no verified artifact with this index."))?;
    Ok(([(header::CONTENT_TYPE, "application/octet-stream")], Bytes::from_owner(data)))
}

fn relay_for<'a>(host: &'a Host, uri: &Uri) -> Result<&'a Relay, ApiError> {
    if uri.query().is_some() {
        return Err(fail(StatusCode::BAD_REQUEST, "MODEL_QUERY_DENIED", "Queries are unavailable on the paired model route."));
    }
    host.relay.as_ref().ok_or_else(|| {
        fail(StatusCode::SERVICE_UNAVAILABLE, "MODEL_RELAY_UNAVAILABLE", "Configure a model API when starting the local host.")
    })
}

async fn models(State(host): State<Shared>, uri: Uri) -> Result<Response, ApiError> {
    relay_for(&host, &uri)?.models().await
}

async fn completion(host: Shared, uri: Uri, payload: Result<Json<Value>, JsonRejection>, protocol: Protocol) -> Result<Response, ApiError> {
    let Json(body) = payload.map_err(|error| {
        fail(error.status(), "MODEL_REQUEST_INVALID", "Send a bounded JSON model request.")
    })?;
    relay_for(&host, &uri)?.completion(protocol, body).await
}

async fn openai(State(host): State<Shared>, uri: Uri, payload: Result<Json<Value>, JsonRejection>) -> Result<Response, ApiError> {
    completion(host, uri, payload, Protocol::OpenAi).await
}

async fn anthropic(State(host): State<Shared>, uri: Uri, payload: Result<Json<Value>, JsonRejection>) -> Result<Response, ApiError> {
    completion(host, uri, payload, Protocol::Anthropic).await
}

async fn shutdown(host: Shared) {
    let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {},
        _ = term.recv() => {},
    }
    host.cancel_all();
}

async fn run(options: Options) -> Result<(), String> {
    let relay = Relay::from_env()?;
    if options.llm_only && relay.is_none() {
        return Err("Model-only mode needs AIESP_LLM_BASE_URL".into());
    }
    let toolchain = if options.llm_only {
        None
    } else {
        Some(Arc::new(Toolchain::discover(options.sdk, options.tools, options.python, &options.targets)?))
    };
    let mut job_dir = tempfile::Builder::new();
    job_dir.prefix("aiesp-tool-host-");
    let root = match options.work_root {
        Some(path) => job_dir.tempdir_in(path),
        None => job_dir.tempdir(),
    }.map_err(|_| "Cannot create a private work directory")?;
    let scratch = root.path().canonicalize().map_err(|_| "Cannot resolve the private work directory")?;
    let listener = tokio::net::TcpListener::bind(SocketAddrV4::new(Ipv4Addr::LOCALHOST, options.port))
        .await.map_err(|error| format!("Cannot listen on loopback: {error}"))?;
    let port = listener.local_addr().map_err(|_| "Cannot read the listening port")?.port();
    let base_url = format!("http://127.0.0.1:{port}");
    let secret = token()?;
    let pairing = scratch.join("pairing.json");
    let mut file = fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&pairing)
        .map_err(|_| "Cannot store the private pairing file")?;
    serde_json::to_writer(&mut file, &json!({ "baseUrl": base_url, "token": secret }))
        .map_err(|_| "Cannot write the pairing file")?;
    drop(file);
    let host = Arc::new(Host {
        toolchain, targets: options.targets, relay, scratch: scratch.clone(), origins: options.origins, port,
        authorization: format!("Bearer {secret}").into_bytes(), jobs: Mutex::new(Jobs::default()),
        closing: AtomicBool::new(false),
    });
    let router = Router::new()
        .route("/v1/health", get(health))
        .route("/v1/builds", post(start))
        .route("/v1/builds/{id}", get(status).delete(cancel))
        .route("/v1/builds/{id}/artifacts/{index}", get(artifact))
        .route("/v1/llm/models", get(models))
        .route("/v1/llm/chat/completions", post(openai))
        .route("/v1/llm/messages", post(anthropic))
        .layer(DefaultBodyLimit::max(MAX_REQUEST_BYTES))
        .layer(middleware::from_fn_with_state(Arc::clone(&host), authenticate))
        .with_state(Arc::clone(&host));
    println!("{}", json!({"event":"listening", "baseUrl": base_url, "pairingFile": pairing, "profile": host.primary_target().map(BuildChip::id)}));
    io::stdout().flush().map_err(|_| "Cannot report the listening address")?;
    let result = axum::serve(listener, router).with_graceful_shutdown(shutdown(Arc::clone(&host))).await;
    host.cancel_all();
    loop {
        if host.jobs.lock().unwrap().entries.iter().all(|job| job.phase().terminal()) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    result.map_err(|error| format!("Local build host failed: {error}"))
}

#[tokio::main]
async fn main() -> std::process::ExitCode {
    let result = match Options::from_args() {
        Ok(Some(options)) => run(options).await,
        Ok(None) => Ok(()),
        Err(error) => Err(error),
    };
    if let Err(error) = result {
        eprintln!("aiesp-tool-host: {error}");
        return std::process::ExitCode::FAILURE;
    }
    std::process::ExitCode::SUCCESS
}
