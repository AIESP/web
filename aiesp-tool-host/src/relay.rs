use std::{env, io, sync::Arc, time::Duration};

use axum::{
    body::{Body, Bytes},
    http::{header, HeaderValue, Method, StatusCode},
    response::Response,
};
use futures_util::{Stream, StreamExt};
use reqwest::{redirect::Policy, Client, Url};
use serde_json::{json, Value};
use tokio::sync::{watch, Semaphore};

use crate::{fail, ApiError};

const MAX_MODEL_BYTES: usize = 2 * 1024 * 1024;
const MAX_MODEL_ROUNDS: usize = 2;

#[derive(Clone, Copy, PartialEq)]
pub enum Protocol { OpenAi, Anthropic }

impl Protocol {
    fn name(self) -> &'static str {
        match self {
            Self::OpenAi => "openai-compatible",
            Self::Anthropic => "anthropic",
        }
    }

    fn path(self) -> &'static str {
        match self {
            Self::OpenAi => "chat/completions",
            Self::Anthropic => "messages",
        }
    }
}

pub struct Relay {
    base: Url,
    protocol: Protocol,
    model: Option<String>,
    authorization: Option<HeaderValue>,
    redact: Arc<[u8]>,
    client: Client,
    limit: Arc<Semaphore>,
    closing: watch::Sender<bool>,
}

fn is_model(value: &str) -> bool {
    !value.is_empty() && value.len() <= 256 && !value.chars().any(char::is_control)
}

impl Relay {
    pub fn from_env() -> Result<Option<Self>, String> {
        let Ok(url) = env::var("AIESP_LLM_BASE_URL") else {
            return Ok(None);
        };
        let mut base = Url::parse(&url).map_err(|_| "The model base URL is invalid")?;
        if !matches!(base.scheme(), "http" | "https") || base.host_str().is_none()
            || !base.username().is_empty() || base.password().is_some()
            || base.fragment().is_some() || base.query().is_some()
            || !base.path().split('/').all(|piece| piece.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)))
        {
            return Err("Set a model HTTP(S) base URL without credentials, query or fragment".into());
        }
        let protocol = match env::var("AIESP_LLM_PROTOCOL").as_deref() {
            Err(_) | Ok("openai" | "openai-compatible") => Protocol::OpenAi,
            Ok("anthropic") => Protocol::Anthropic,
            _ => return Err("AIESP_LLM_PROTOCOL must be openai-compatible or anthropic".into()),
        };
        let path = base.path().trim_end_matches('/').to_owned() + "/";
        base.set_path(&path);
        let model = env::var("AIESP_LLM_MODEL").ok().filter(|name| !name.is_empty());
        if model.as_deref().is_some_and(|name| !is_model(name)) {
            return Err("AIESP_LLM_MODEL contains an invalid model ID".into());
        }
        let key = env::var("AIESP_LLM_API_KEY").unwrap_or_default();
        if key.len() > 8192 || key.bytes().any(|b| !(0x21..=0x7e).contains(&b)) {
            return Err("The configured model API key is invalid".into());
        }
        let authorization = if key.is_empty() {
            None
        } else {
            let value = match protocol {
                Protocol::OpenAi => format!("Bearer {key}"),
                Protocol::Anthropic => key.clone(),
            };
            let mut header = HeaderValue::try_from(value).map_err(|_| "The configured model API key is invalid")?;
            header.set_sensitive(true);
            Some(header)
        };
        let client = Client::builder()
            .redirect(Policy::none())
            .no_proxy()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(150))
            .build()
            .map_err(|_| "Could not initialize the local model relay")?;
        Ok(Some(Self {
            base, protocol, model, authorization, redact: Arc::from(key.into_bytes()),
            client, limit: Arc::new(Semaphore::new(MAX_MODEL_ROUNDS)), closing: watch::channel(false).0,
        }))
    }

    pub fn description(&self) -> Value {
        json!({"available":true, "protocol":self.protocol.name(), "model":self.model})
    }

    pub fn close(&self) {
        self.closing.send_replace(true);
    }

    fn validate(&self, body: &Value) -> Result<(), ApiError> {
        let object = body.as_object().ok_or_else(model_request_error)?;
        let model = object.get("model").and_then(Value::as_str).ok_or_else(model_request_error)?;
        if !is_model(model) || self.model.as_deref().is_some_and(|name| name != model) {
            return Err(fail(StatusCode::UNPROCESSABLE_ENTITY, "MODEL_NOT_ALLOWED", "Use the model selected by the local host."));
        }
        if !object.get("messages").and_then(Value::as_array).is_some_and(|messages| !messages.is_empty())
            || !object.get("max_tokens").and_then(Value::as_u64).is_some_and(|count| (1..=8192).contains(&count))
            || !object.get("stream").is_none_or(Value::is_boolean)
            || !object.get("tools").is_none_or(|tools| tools.as_array().is_some_and(|items| items.len() <= 64))
        {
            return Err(model_request_error());
        }
        let mut has_thinking_option = false;
        for (field, value) in object {
            // Only explicit opt-outs. Do not turn this into a generic template
            // or provider-parameter passthrough on the paired route.
            let opt_out = match field.as_str() {
                "thinking" => value == &json!({"type":"disabled"}),
                "reasoning_effort" if self.protocol == Protocol::OpenAi => value == "none",
                "enable_thinking" if self.protocol == Protocol::OpenAi => value == false,
                "chat_template_kwargs" if self.protocol == Protocol::OpenAi => value == &json!({"enable_thinking":false}),
                _ => false,
            };
            if opt_out {
                if has_thinking_option {
                    return Err(model_request_error());
                }
                has_thinking_option = true;
                continue;
            }
            let supported = matches!(field.as_str(), "model" | "messages" | "max_tokens" | "stream" | "tools")
                || self.protocol == Protocol::OpenAi && field == "stream_options"
                || self.protocol == Protocol::Anthropic && field == "system";
            if !supported {
                return Err(model_request_error());
            }
        }
        Ok(())
    }

    pub async fn completion(&self, protocol: Protocol, body: Value) -> Result<Response, ApiError> {
        if protocol != self.protocol {
            return Err(fail(StatusCode::NOT_FOUND, "MODEL_PROTOCOL_UNAVAILABLE", "The paired host uses a different model protocol."));
        }
        self.validate(&body)?;
        self.forward(Method::POST, protocol.path(), Some(body)).await
    }

    pub async fn models(&self) -> Result<Response, ApiError> {
        self.forward(Method::GET, "models", None).await
    }

    async fn forward(&self, method: Method, path: &'static str, body: Option<Value>) -> Result<Response, ApiError> {
        let mut closing = self.closing.subscribe();
        if *closing.borrow() {
            return Err(relay_closing());
        }
        let permit = Arc::clone(&self.limit).try_acquire_owned().map_err(|_| {
            fail(StatusCode::TOO_MANY_REQUESTS, "MODEL_RELAY_BUSY", "Wait for a local model request to finish.")
        })?;
        let endpoint = self.base.join(path).expect("fixed relative API path");
        let mut request = self.client.request(method, endpoint)
            .header(header::ACCEPT, "application/json, text/event-stream");
        match self.protocol {
            Protocol::OpenAi => {
                if let Some(secret) = &self.authorization {
                    request = request.header(header::AUTHORIZATION, secret.clone());
                }
            }
            Protocol::Anthropic => {
                request = request.header("anthropic-version", "2023-06-01");
                if let Some(secret) = &self.authorization {
                    request = request.header("x-api-key", secret.clone());
                }
            }
        }
        if let Some(body) = body {
            request = request.json(&body);
        }
        let result = tokio::select! {
            response = request.send() => response,
            _ = closing.changed() => return Err(relay_closing()),
        }.map_err(|_| {
            fail(StatusCode::BAD_GATEWAY, "MODEL_UNREACHABLE", "The configured upstream model did not respond.")
        })?;
        let status = result.status();
        if status.is_redirection() {
            return Err(fail(StatusCode::BAD_GATEWAY, "MODEL_REDIRECT", "The model endpoint attempted to redirect."));
        }
        if !status.is_success() {
            return Err(fail(status, "MODEL_UPSTREAM_REJECTED", "The configured upstream model rejected the request."));
        }
        let content_type = result.headers().get(header::CONTENT_TYPE).and_then(|value| value.to_str().ok())
            .and_then(|value| value.split(';').next()).map(str::trim);
        let content_type = match content_type {
            Some("text/event-stream") => "text/event-stream",
            Some("application/json") => "application/json",
            _ => return Err(fail(StatusCode::BAD_GATEWAY, "MODEL_RESPONSE_FORMAT", "The model returned an unsupported response format.")),
        };
        if result.content_length().is_some_and(|bytes| bytes > MAX_MODEL_BYTES as u64) {
            return Err(fail(StatusCode::BAD_GATEWAY, "MODEL_RESPONSE_LIMIT", "The model response exceeded two MiB."));
        }
        let stream = response_stream(result, Arc::clone(&self.redact), permit, closing);
        Ok(Response::builder()
            .status(status)
            .header(header::CONTENT_TYPE, content_type)
            .body(Body::from_stream(stream))
            .expect("fixed response headers"))
    }
}

fn response_stream(
    result: reqwest::Response, redact: Arc<[u8]>, permit: tokio::sync::OwnedSemaphorePermit,
    mut closing: watch::Receiver<bool>,
) -> impl Stream<Item = Result<Bytes, io::Error>> + Send {
    let mut replies = result.bytes_stream();
    async_stream::try_stream! {
        // Dropping the browser response drops the upstream request and permit.
        let _permit = permit;
        let mut received = 0usize;
        let mut pending = Vec::new();
        loop {
            let chunk = tokio::select! {
                chunk = replies.next() => Ok(chunk),
                _ = closing.changed() => Err(io::Error::other("The local model relay is closing")),
            }?;
            let Some(chunk) = chunk else { break; };
            let chunk = chunk.map_err(|_| io::Error::other("Upstream model connection ended"))?;
            received += chunk.len();
            if received > MAX_MODEL_BYTES {
                Err(io::Error::other("Upstream model reply exceeded the response limit"))?;
            }
            if redact.is_empty() {
                yield chunk;
            } else {
                pending.extend_from_slice(&chunk);
                let output = redact_chunk(&mut pending, &redact, false);
                if !output.is_empty() {
                    yield Bytes::from(output);
                }
            }
        }
        if !pending.is_empty() {
            yield Bytes::from(redact_chunk(&mut pending, &redact, true));
        }
        Ok::<(), io::Error>(())?;
    }
}

fn model_request_error() -> ApiError {
    fail(StatusCode::UNPROCESSABLE_ENTITY, "MODEL_REQUEST_INVALID", "Send supported model inputs and bounded output tokens.")
}

fn relay_closing() -> ApiError {
    fail(StatusCode::SERVICE_UNAVAILABLE, "MODEL_RELAY_CLOSING", "The local model relay is shutting down.")
}

// The prefix held across transport chunks prevents an echoed header value
// split at a socket boundary from reaching the browser.
fn redact_chunk(pending: &mut Vec<u8>, key: &[u8], eof: bool) -> Vec<u8> {
    let mut start = 0;
    let mut output = Vec::new();
    while let Some(at) = pending[start..].windows(key.len()).position(|window| window == key) {
        output.extend_from_slice(&pending[start..start + at]);
        output.extend_from_slice(b"[REDACTED]");
        start += at + key.len();
    }
    let end = if eof { pending.len() } else { pending.len().saturating_sub(key.len() - 1).max(start) };
    output.extend_from_slice(&pending[start..end]);
    pending.drain(..end);
    output
}
