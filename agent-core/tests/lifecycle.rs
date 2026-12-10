use aiesp_agent_core::Agent;
use serde_json::{json,Value};
fn context()->Value {json!({"projectId":"project-a","revision":0,"epoch":1})}
fn make()->Agent {Agent::from_config(&json!({"taskId":"task-a","context":context(),"prompt":"Read a file then answer","tools":[{"name":"read_file","description":"Read a project file","inputSchema":{"type":"object"}}]}).to_string()).unwrap()}
fn send(agent:&mut Agent,event:Value)->Value {serde_json::from_str(&agent.dispatch_json(&event.to_string())).unwrap()}
fn model(agent:&mut Agent,response:Value)->Value {send(agent,json!({"type":"model_result","context":context(),"requestId":"task-a:model:1","response":response}))}

#[test]
fn real_loop_commits_tools_then_finishes(){
    let mut agent=make();
    let request=send(&mut agent,json!({"type":"next","context":context()}));
    assert_eq!(request["effect"]["type"],"model");
    let effect=model(&mut agent,json!({"toolCalls":[{"id":"call-a","name":"read_file","arguments":{"path":"main.cpp"}}]}));
    assert_eq!(effect["effect"]["type"],"tool");
    let result=send(&mut agent,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":effect["effect"]["requestId"],"result":{"ok":true,"stage":"executed","value":"int main() {}"}}));
    assert_eq!(result["effect"]["type"],"model");
    assert!(result["effect"]["messages"].as_array().unwrap().iter().any(|m|m["role"]=="tool"));
    let complete=send(&mut agent,json!({"type":"model_result","context":context(),"requestId":result["effect"]["requestId"],"response":{"text":"Read the actual source."}}));
    assert_eq!(complete["effect"]["output"],"Read the actual source.");
    assert_eq!(complete["status"],"completed");
}

#[test]
fn stale_context_and_cancel_block_late_responses(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let stale=send(&mut agent,json!({"type":"model_result","context":{"projectId":"other","revision":0,"epoch":1},"requestId":"task-a:model:1","response":{"text":"late"}}));
    assert_eq!(stale["error"]["code"],"STALE_CONTEXT");
    send(&mut agent,json!({"type":"cancel","reason":"user stopped"}));
    assert_eq!(model(&mut agent,json!({"text":"late"}))["error"]["code"],"TERMINAL_TASK");
}

#[test]
fn checkpoint_restores_model_but_refuses_ambiguous_tool_replay(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let mut restored=Agent::restore(&agent.snapshot().unwrap(),&context().to_string()).unwrap();
    assert_eq!(send(&mut restored,json!({"type":"next","context":context()}))["effect"]["requestId"],"task-a:model:1");
    model(&mut agent,json!({"toolCalls":[{"id":"call-a","name":"read_file","arguments":{}}]}));
    assert!(matches!(Agent::restore(&agent.snapshot().unwrap(),&context().to_string()),Err(code) if code=="CHECKPOINT_NEEDS_TOOL_RECONCILIATION"));
}

#[test]
fn unknown_tool_does_not_reach_execution(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let result=model(&mut agent,json!({"toolCalls":[{"id":"bad","name":"unknown_shell","arguments":{}}]}));
    assert_ne!(result["effect"]["type"],"tool");
}

#[test]
fn context_budget_and_config_secrets_are_enforced(){
    let mut config=json!({"taskId":"task-a","context":context(),"prompt":"x".repeat(5000),"maxContextBytes":4096});
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    assert_eq!(send(&mut agent,json!({"type":"next","context":context()}))["effect"]["code"],"CONTEXT_BUDGET");
    config["apiKey"]=json!("credential-marker");
    assert!(Agent::from_config(&config.to_string()).is_err());
}

#[test]
fn imported_checkpoint_cannot_remove_task_limits(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let mut snapshot:Value=serde_json::from_str(&agent.snapshot().unwrap()).unwrap();
    snapshot["config"]["maxTurns"]=json!(usize::MAX);
    assert!(Agent::restore(&snapshot.to_string(),&context().to_string()).is_err());
}
