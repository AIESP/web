//! The browser drives effects; Rust owns the conversation, turn policy and scope.
//! Model credentials and network configuration never enter this state machine.
use std::{collections::BTreeSet, sync::Arc};
use rig_agent::run::{AgentRun, AgentRunStep, ModelTurn, ModelTurnOutcome, PendingToolCall, PromptError, TurnPolicy};
use rig_core::{completion::{ToolDefinition, Usage}, message::{AssistantContent, AssistantMessage, Message, ToolCall, ToolFunction, ToolName, ToolResultContent, UserContent}, tool::{ToolOutput, ToolResult}};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const FORMAT: u32 = 2;
const MAX_ENVELOPE_BYTES: usize = 2_097_152;
fn default_turns() -> usize { 12 }
fn default_context_bytes() -> usize { 131_072 }
fn default_tokens() -> Option<u64> { Some(32_768) }
fn default_output_tokens() -> u64 { 4096 }

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct Context { pub project_id: String, pub revision: u64, pub epoch: u64 }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase")]
pub struct ToolSpec {
    pub name: String,
    #[serde(default)] pub description: String,
    pub input_schema: Value,
    #[serde(default)] pub mutates: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct Config {
    pub task_id: String,
    pub context: Context,
    pub prompt: String,
    #[serde(default)] pub system: String,
    #[serde(default)] pub tools: Vec<ToolSpec>,
    #[serde(default="default_turns")] pub max_turns: usize,
    #[serde(default="default_context_bytes")] pub max_context_bytes: usize,
    // The workbench owns schema discovery. Keep the complete allowlist in
    // Rig, but avoid copying the private directory into every model effect.
    // The host checks the selected schemas plus messages against the same cap.
    #[serde(default,skip_serializing_if="std::ops::Not::not")] pub host_tool_selection: bool,
    // Omitting this option retains the SDK's hard cap. Explicit null opts
    // out of the cumulative cap, never the output, turn or context limits.
    #[serde(default="default_tokens")] pub max_total_tokens: Option<u64>,
    #[serde(default,skip_serializing_if="Option::is_none")] pub pause_every_tokens: Option<u64>,
    #[serde(default="default_output_tokens")] pub max_output_tokens: u64,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct Reply {
    #[serde(default)] text: String,
    #[serde(default)] tool_calls: Vec<Call>,
    #[serde(default)] input_tokens: Option<u64>,
    #[serde(default)] output_tokens: Option<u64>,
    #[serde(default)] total_tokens: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct Call { id: String, name: String, arguments: Value }

#[derive(Deserialize)]
#[serde(tag="type", rename_all="snake_case", deny_unknown_fields)]
enum Event {
    Next { context: Context },
    Pause { context: Context },
    Resume { context: Context },
    // Only the host can attest intervening geometry-only revisions. A model
    // reply, tool argument or restored checkpoint cannot supply this event.
    ModelRevision { context: Context, #[serde(rename="currentContext")] current_context: Context, #[serde(rename="requestId")] request_id: String },
    ToolStarted { context: Context, #[serde(rename="requestId")] request_id: String },
    ModelResult { context: Context, #[serde(rename="requestId")] request_id: String, response: Reply },
    ToolResult { context: Context, #[serde(rename="currentContext")] current_context: Context, #[serde(rename="requestId")] request_id: String, result: Value },
    Cancel { #[serde(default)] reason: String },
    Failure { context: Context, #[serde(rename="requestId")] request_id: String, code: String, #[serde(default)] retryable: bool },
    Retry { context: Context },
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
struct TokenPause {
    total: u64,
    turn: usize,
    // Display only. Rig remains the sole authority for what runs on resume.
    next_tool: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all="camelCase", deny_unknown_fields)]
pub struct Agent {
    format: u32,
    config: Config,
    run: AgentRun,
    status: String,
    #[serde(default)] pending: Option<Value>,
    #[serde(default)] failures: u32,
    #[serde(default)] tool_receipts: Vec<Value>,
    #[serde(default)] tool_in_flight: bool,
    #[serde(default,skip_serializing_if="Option::is_none")] last_token_pause: Option<TokenPause>,
}

impl Agent {
    pub fn from_config(source: &str) -> Result<Self, String> {
        if source.len() > MAX_ENVELOPE_BYTES { return Err("CONFIG_TOO_LARGE".into()); }
        let config: Config = serde_json::from_str(source).map_err(|_| "INVALID_CONFIG")?;
        if config.task_id.is_empty() || config.task_id.len()>128 || config.context.project_id.is_empty() || config.prompt.is_empty() || config.max_turns==0 || config.max_turns>100 || !(4096..=MAX_ENVELOPE_BYTES).contains(&config.max_context_bytes) || config.max_total_tokens==Some(0) || config.pause_every_tokens==Some(0) || config.max_output_tokens==0 || config.max_output_tokens>65_536 || config.tools.len()>128 { return Err("INVALID_CONFIG".into()); }
        let mut names=BTreeSet::new();
        for tool in &config.tools {
            if tool.name.is_empty() || tool.name.len()>128 || !names.insert(tool.name.clone()) || !tool.input_schema.is_object() { return Err("INVALID_TOOLS".into()); }
        }
        let run=AgentRun::new(config.prompt.clone()).max_turns(config.max_turns).max_invalid_tool_call_retries(2);
        Ok(Self { format:FORMAT, config, run, status:"running".into(), pending:None, failures:0, tool_receipts:vec![], tool_in_flight:false, last_token_pause:None })
    }

    pub fn restore(snapshot: &str, context: &str) -> Result<Self, String> {
        if snapshot.len()>MAX_ENVELOPE_BYTES { return Err("CHECKPOINT_TOO_LARGE".into()); }
        let mut restored: Self=serde_json::from_str(snapshot).map_err(|_| "INVALID_CHECKPOINT")?;
        let current: Context=serde_json::from_str(context).map_err(|_| "INVALID_CONTEXT")?;
        let legacy=restored.format==1;
        if restored.format!=FORMAT && !legacy { return Err("UNSUPPORTED_CHECKPOINT".into()); }
        if !["running","paused","waiting_retry","completed","cancelled","failed"].contains(&restored.status.as_str()) {return Err("INVALID_CHECKPOINT".into());}
        // Imported snapshots must obey the same bounds as a newly created task.
        Self::from_config(&serde_json::to_string(&restored.config).map_err(|_| "INVALID_CHECKPOINT")?)?;
        restored.check_context(&current)?;
        if restored.last_token_pause.as_ref().is_some_and(|pause|
            restored.config.pause_every_tokens.is_none_or(|interval|pause.total<interval) ||
            pause.total>restored.run.usage().total_tokens.unwrap_or(0) ||
            pause.turn==0 || pause.turn>restored.run.turn() ||
            pause.next_tool.as_ref().is_some_and(|name|!restored.config.tools.iter().any(|tool|&tool.name==name))) {
            return Err("INVALID_CHECKPOINT".into());
        }
        // A tool might have committed before the browser persisted its receipt.
        // Never replay an ambiguous mutating effect automatically after reload.
        if restored.pending.as_ref().and_then(|p|p.get("type")).and_then(Value::as_str)==Some("tool") && (legacy || restored.tool_in_flight || restored.status!="paused") { return Err("CHECKPOINT_NEEDS_TOOL_RECONCILIATION".into()); }
        if restored.status=="cancelled" || restored.status=="failed" { return Err("TERMINAL_CHECKPOINT".into()); }
        if restored.status=="waiting_retry" { restored.status="running".into(); }
        restored.format=FORMAT;
        Ok(restored)
    }

    pub fn snapshot(&self) -> Result<String,String> {
        let source=serde_json::to_string(self).map_err(|_| "CHECKPOINT_FAILED")?;
        if source.len()>MAX_ENVELOPE_BYTES { return Err("CHECKPOINT_TOO_LARGE".into()); }
        Ok(source)
    }

    pub fn dispatch_json(&mut self, source: &str) -> String {
        let result=if source.len()>MAX_ENVELOPE_BYTES { Err("EVENT_TOO_LARGE".into()) } else {
            match serde_json::from_str::<Event>(source) { Ok(event)=>self.dispatch(event), Err(_)=>Err("INVALID_EVENT".into()) }
        };
        match result {
            Ok(effect)=>json!({"ok":true,"effect":effect,"status":self.status,"context":self.config.context,"usage":self.usage(),"turn":self.run.turn(),"maxTurns":self.config.max_turns}).to_string(),
            Err(code)=>json!({"ok":false,"error":{"code":code},"status":self.status,"context":self.config.context}).to_string(),
        }
    }

    fn check_context(&self, current: &Context) -> Result<(), String> {
        if &self.config.context!=current { return Err("STALE_CONTEXT".into()); }
        Ok(())
    }

    fn check_request(&self, id:&str, kind:&str) -> Result<(),String> {
        let pending=self.pending.as_ref().ok_or("NO_PENDING_REQUEST")?;
        if pending.get("requestId").and_then(Value::as_str)!=Some(id) || pending.get("type").and_then(Value::as_str)!=Some(kind) { return Err("STALE_REQUEST".into()); }
        Ok(())
    }

    fn dispatch(&mut self, event: Event) -> Result<Value,String> {
        if let Event::Cancel {reason}=event {
            self.status="cancelled".into();self.pending=None;self.tool_in_flight=false;
            return Ok(json!({"type":"stopped","reason":if reason.is_empty(){"cancelled"}else{&reason}}));
        }
        if self.status=="cancelled" || self.status=="failed" { return Err("TERMINAL_TASK".into()); }
        if self.status=="paused" && !matches!(event,Event::Next {..}|Event::Pause {..}|Event::Resume {..}) {return Err("TASK_PAUSED".into());}
        match event {
            Event::Next {context}=>{self.check_context(&context)?;if self.status=="paused" {Ok(json!({"type":"paused"}))}else{self.advance()}},
            Event::Pause {context}=>{
                self.check_context(&context)?;
                if self.status=="completed" {return Err("TASK_COMPLETED".into());}
                if self.tool_in_flight {return Err("TOOL_IN_FLIGHT".into());}
                self.status="paused".into();Ok(json!({"type":"paused"}))
            },
            Event::Resume {context}=>{self.check_context(&context)?;self.status="running".into();self.advance()},
            Event::ModelRevision {context,current_context,request_id}=>{
                self.check_context(&context)?;
                // During a bounded model backoff only the pending model request
                // can be rebased. This does not grant a retry or reset failures.
                let waiting_model=self.status=="waiting_retry" && self.pending.as_ref().is_some_and(|p|p["type"]=="model");
                if (self.status!="running" && !waiting_model) || current_context.project_id!=context.project_id ||
                    current_context.epoch!=context.epoch || current_context.revision<=context.revision {
                    return Err("STALE_CONTEXT".into());
                }
                let pending=self.pending.as_mut().ok_or("NO_PENDING_REQUEST")?;
                if pending["requestId"].as_str()!=Some(request_id.as_str()) || pending["context"]!=json!(context) {
                    return Err("STALE_REQUEST".into());
                }
                // Retain the same in-flight request, usage, receipts and turn.
                // This never starts a tool, retries a side effect or resumes a pause.
                pending["context"]=json!(current_context);
                self.config.context=current_context;
                Ok(json!({"type":"model_revision","requestId":request_id}))
            },
            Event::ToolStarted {context,request_id}=>{
                self.check_context(&context)?;self.check_request(&request_id,"tool")?;
                if self.tool_in_flight {return Err("TOOL_ALREADY_STARTED".into());}
                self.tool_in_flight=true;Ok(json!({"type":"tool_in_flight","requestId":request_id}))
            },
            Event::Retry {context}=>{
                self.check_context(&context)?;
                if self.status!="waiting_retry" || self.failures>2 {return Err("RETRY_NOT_AVAILABLE".into());}
                self.status="running".into();self.advance()
            },
            Event::Failure {context,request_id,code,retryable}=>{
                self.check_context(&context)?;self.check_request(&request_id,"model")?;self.failures+=1;
                self.status=if retryable && self.failures<=2 {"waiting_retry"}else{"failed"}.into();
                Ok(json!({"type":"error","code":code,"retryable":self.status=="waiting_retry"}))
            },
            Event::ModelResult {context,request_id,response}=>{
                self.check_context(&context)?;self.check_request(&request_id,"model")?;
                if response.tool_calls.len()>16 {return Err("TOO_MANY_TOOL_CALLS".into());}
                // The last request in a multi-turn run is for reporting receipts.
                // A server may still return tool calls when no tools were offered.
                if !response.tool_calls.is_empty() && self.pending.as_ref().and_then(|p|p["finalTurn"].as_bool())==Some(true) {
                    self.pending=None;
                    self.status="failed".into();
                    return Ok(json!({"type":"error","code":"TURN_BUDGET","retryable":false}));
                }
                let mut content=vec![];
                if !response.text.trim().is_empty() {content.push(AssistantContent::text(response.text));}
                let mut ids=BTreeSet::new();
                for (index,call) in response.tool_calls.into_iter().enumerate() {
                    if call.id.len()>256 || call.name.len()>128 {return Err("INVALID_TOOL_CALL".into());}
                    let id=if call.id.is_empty(){format!("{}_{}_{}",self.config.task_id,self.run.turn(),index)}else{call.id};
                    if !ids.insert(id.clone()) {return Err("DUPLICATE_TOOL_CALL_ID".into());}
                    let name=ToolName::new(call.name).map_err(|_| "INVALID_TOOL_NAME")?;
                    if !self.config.tools.iter().any(|tool|tool.name==name.as_str()) {return Err("UNKNOWN_TOOL_CALL".into());}
                    content.push(AssistantContent::ToolCall(ToolCall::from_wire(id, ToolFunction::new(name,call.arguments))));
                }
                if content.is_empty() {return Err("EMPTY_MODEL_RESPONSE".into());}
                let usage:Usage=serde_json::from_value(json!({"input_tokens":response.input_tokens,"output_tokens":response.output_tokens,"total_tokens":response.input_tokens.zip(response.output_tokens).map(|(a,b)|a.saturating_add(b)).or(response.total_tokens)})).map_err(|_| "INVALID_USAGE")?;
                let policy=TurnPolicy::new(self.config.tools.iter().map(|t|t.name.clone()).collect(),None,None).map_err(|_| "INVALID_POLICY")?;
                let turn=ModelTurn::new(AssistantMessage::default(),content,usage,policy,Value::Null);
                let mut outcome=self.run.model_response(turn).map_err(|_| "MODEL_TURN_REJECTED")?;
                while matches!(outcome,ModelTurnOutcome::NeedsResolution(_)) {
                    outcome=self.run.resolve_unhandled_invalid_tool_call().map_err(|_| "INVALID_TOOL_CALL")?;
                }
                self.pending=None;self.failures=0;self.advance()
            },
            Event::ToolResult {context,current_context,request_id,result}=>{
                self.check_request(&request_id,"tool")?;
                if !self.tool_in_flight {return Err("TOOL_NOT_STARTED".into());}
                let prior=&self.config.context;
                let tool_name=self.pending.as_ref().and_then(|p|p.get("call")).and_then(|p|p.get("name")).and_then(Value::as_str).ok_or("INVALID_PENDING_TOOL")?;
                let mutates=self.config.tools.iter().any(|tool|tool.name==tool_name && tool.mutates);
                let transitioned=context.revision!=prior.revision || context.epoch!=prior.epoch;
                if context!=current_context || prior.project_id!=context.project_id || context.epoch<prior.epoch || context.revision<prior.revision || (transitioned && (!mutates || result.get("ok").and_then(Value::as_bool)!=Some(true))) {return Err("STALE_CONTEXT".into());}
                let call_id=self.pending.as_ref().and_then(|p|p.get("call")).and_then(|p|p.get("id")).and_then(Value::as_str).ok_or("INVALID_PENDING_TOOL")?.to_owned();
                let step=self.run.next_step().map_err(|_| "TOOL_STATE_INVALID")?;
                let mut answered=false;
                if let AgentRunStep::CallTools {calls}=step {
                    for pending in calls {
                        if let PendingToolCall::Execute(call)=pending {
                            if call.id().to_string()==call_id {
                                let output=ToolOutput::json(result.clone());
                                let canonical=if result.get("ok").and_then(Value::as_bool)==Some(false) {ToolResult::failed(rig_core::tool::ToolExecutionError::other("Tool returned a structured failure")).with_output(output)}else{ToolResult::success(output)};
                                self.run.answer(call.answer(canonical)).map_err(|_| "TOOL_RESULT_REJECTED")?;answered=true;break;
                            }
                        }
                    }
                }
                if !answered {return Err("UNKNOWN_TOOL_RESULT".into());}
                self.tool_receipts.push(json!({"requestId":request_id,"context":context,"result":result}));
                self.config.context=context;self.pending=None;self.tool_in_flight=false;self.advance()
            },
            Event::Cancel {..}=>unreachable!(),
        }
    }

    fn advance(&mut self) -> Result<Value,String> {
        if self.status=="waiting_retry" {return Err("RETRY_REQUIRED".into());}
        if let Some(effect)=&self.pending {return Ok(effect.clone());}
        loop {
            let step=match self.run.next_step(){
                Ok(step)=>step,
                Err(error)=>{
                    // Never send the underlying error's prompt or chat history to the UI.
                    let code=match error {
                        PromptError::MaxTurns{..}=>"TURN_BUDGET",
                        PromptError::UnknownToolCall{..}=>"UNKNOWN_TOOL_CALL",
                        PromptError::OutputSchemaMismatch{..}=>"INVALID_MODEL_RESPONSE",
                        PromptError::Cancelled{..}=>"AGENT_RUN_STATE",
                        _=>"AGENT_RUN_ERROR",
                    };
                    self.status="failed".into();
                    return Ok(json!({"type":"error","code":code,"retryable":false}));
                }
            };
            // A completed reply needs no more work. Otherwise stop before
            // accepting any effect, including the first tool in a batch.
            let used=self.run.usage().total_tokens.unwrap_or(0);
            if !matches!(&step,AgentRunStep::Done(_)) {
                if self.config.max_total_tokens.is_some_and(|limit|used>=limit) {
                    self.status="failed".into();
                    return Ok(json!({"type":"error","code":"TOKEN_BUDGET","retryable":false}));
                }
                let since_pause=used.saturating_sub(self.last_token_pause.as_ref().map_or(0,|pause|pause.total));
                if let Some(interval)=self.config.pause_every_tokens.filter(|interval|since_pause>=*interval) {
                    // Rig still owns the unstarted step. Its next_step() can
                    // reissue it on resume without replaying previous tools.
                    let next_tool=match &step {
                        AgentRunStep::CallTools {calls}=>calls.first().and_then(|pending|match pending {
                            PendingToolCall::Execute(call)=>Some(call.name().as_str().to_owned()),
                            _=>None,
                        }),
                        _=>None,
                    };
                    let effect=json!({"type":"paused","reason":"TOKEN_BUDGET","interval":interval,"nextTool":next_tool});
                    self.last_token_pause=Some(TokenPause {total:used,turn:self.run.turn(),next_tool});
                    self.status="paused".into();
                    return Ok(effect);
                }
            }
            match step {
                AgentRunStep::CallModel {prompt,history,turn}=>{
                    let mut messages=vec![];
                    let final_turn=self.config.max_turns>1 && turn>=self.config.max_turns;
                    let mut system=self.config.system.clone();
                    if final_turn {
                        system.push_str("\nThis is the last model turn. No tools are available. Answer now in the user's language using completed receipts only. State any unfinished work, failures and the next concrete step. Do not claim an unseen image or unverified result.");
                    }
                    if !system.is_empty(){messages.push(json!({"role":"system","content":system}));}
                    for message in history.iter().chain(std::iter::once(&prompt)){messages.extend(wire_messages(message));}
                    let tools=if final_turn {&[][..]} else {self.config.tools.as_slice()};
                    let definitions=tools.iter().map(|tool|{
                        ToolName::new(tool.name.clone()).map(|name|Arc::new(ToolDefinition::new(name,&tool.description,tool.input_schema.clone())))
                    }).collect::<Result<Vec<_>,_>>().map_err(|_|"INVALID_TOOLS")?;
                    self.run.advertise_tools(turn,definitions);
                    let tools=if self.config.host_tool_selection {&[][..]} else {tools};
                    let remaining=self.config.max_total_tokens.map_or(self.config.max_output_tokens,|limit|limit.saturating_sub(used));
                    let effect=json!({"type":"model","requestId":format!("{}:model:{}",self.config.task_id,turn),"turn":turn,"maxTurns":self.config.max_turns,"finalTurn":final_turn,"context":self.config.context,"messages":messages,"tools":tools,"maxOutputTokens":self.config.max_output_tokens.min(remaining),"usage":self.usage()});
                    if effect.to_string().len()>self.config.max_context_bytes {self.status="failed".into();return Ok(json!({"type":"error","code":"CONTEXT_BUDGET","retryable":false}));}
                    self.pending=Some(effect.clone());return Ok(effect);
                },
                AgentRunStep::CallTools {calls}=>{
                    match calls.into_iter().next().ok_or("EMPTY_TOOL_BATCH")? {
                        PendingToolCall::Execute(call)=>{
                            let id=call.id().to_string();
                            let effect=json!({"type":"tool","requestId":format!("{}:tool:{}:{}",self.config.task_id,self.run.turn(),id),"context":self.config.context,"call":{"id":id,"name":call.name().as_str(),"arguments":call.arguments()}});
                            self.pending=Some(effect.clone());return Ok(effect);
                        },
                        PendingToolCall::Malformed(call)=>{self.run.answer(call.answer(None)).map_err(|_| "MALFORMED_TOOL_CALL")?;},
                        _=>return Err("UNSUPPORTED_TOOL_CALL".into()),
                    }
                },
                AgentRunStep::Done(response)=>{
                    self.status="completed".into();
                    return Ok(json!({"type":"complete","output":response.output(),"usage":self.usage(),"toolReceipts":self.tool_receipts}));
                },
            }
        }
    }

    fn usage(&self)->Value {
        let usage=self.run.usage();
        json!({"inputTokens":usage.input_tokens,"outputTokens":usage.output_tokens,"totalTokens":usage.total_tokens,"partial":!usage.tokens_complete()})
    }
}

fn wire_messages(message:&Message)->Vec<Value> {
    match message {
        Message::System {content}=>vec![json!({"role":"system","content":content})],
        Message::Assistant(head)=>{
            let calls=head.content.iter().filter_map(AssistantContent::as_tool_call).map(|call|json!({"id":call.id.to_string(),"name":call.function.name.as_str(),"arguments":call.function.arguments_value()})).collect::<Vec<_>>();
            vec![json!({"role":"assistant","content":AssistantContent::concat_text(&head.content),"toolCalls":calls})]
        },
        Message::User {content}=>{
            let mut messages=vec![];
            for block in content {
                match block {
                    UserContent::Text(text)=>messages.push(json!({"role":"user","content":text.text})),
                    UserContent::ToolResult(result)=>{
                        let text=result.content.iter().map(|part|match part {ToolResultContent::Text(text)=>text.text.clone(),ToolResultContent::Json {value}=>value.to_string(),_=>String::new()}).collect::<String>();
                        messages.push(json!({"role":"tool","content":text,"toolCallId":result.call.to_string(),"name":result.name.as_str(),"isError":result.is_error}));
                    },
                    _=>{},
                }
            }
            messages
        },
    }
}
