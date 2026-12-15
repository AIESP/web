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
    send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":effect["effect"]["requestId"]}));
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
    let pending=model(&mut agent,json!({"toolCalls":[{"id":"call-a","name":"read_file","arguments":{}}]}));
    send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":pending["effect"]["requestId"]}));
    assert!(matches!(Agent::restore(&agent.snapshot().unwrap(),&context().to_string()),Err(code) if code=="CHECKPOINT_NEEDS_TOOL_RECONCILIATION"));
}

#[test]
fn unknown_tool_does_not_reach_execution(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let result=model(&mut agent,json!({"toolCalls":[{"id":"bad","name":"unknown_shell","arguments":{}}]}));
    assert_ne!(result["effect"]["type"],"tool");
    assert_eq!(result["error"]["code"],"UNKNOWN_TOOL_CALL");
}

#[test]
fn last_turn_only_reports_receipts_even_if_the_model_requests_another_tool(){
    let config=json!({"taskId":"task-a","context":context(),"prompt":"Inspect the screen","maxTurns":2,
        "tools":[{"name":"run_capture","inputSchema":{"type":"object"}}]});
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    let first=send(&mut agent,json!({"type":"next","context":context()}));
    assert_eq!(first["effect"]["finalTurn"],false);
    let call=json!({"toolCalls":[{"id":"a","name":"run_capture","arguments":{}}]});
    let tool=model(&mut agent,call.clone())["effect"].clone();
    send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":tool["requestId"]}));
    let last=send(&mut agent,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":tool["requestId"],"result":{"ok":true,"value":{"frameId":"a"}}}))["effect"].clone();
    assert_eq!(last["turn"],2);
    assert_eq!(last["maxTurns"],2);
    assert_eq!(last["finalTurn"],true);
    assert_eq!(last["tools"],json!([]));
    let snapshot=agent.snapshot().unwrap();
    let mut resumed=Agent::restore(&snapshot,&context().to_string()).unwrap();
    let reply=send(&mut resumed,json!({"type":"model_result","context":context(),"requestId":last["requestId"],"response":{"text":"Photo captured."}}));
    assert_eq!(reply["effect"]["output"],"Photo captured.");
    assert_eq!(reply["effect"]["toolReceipts"].as_array().unwrap().len(),1);
    let rejected=send(&mut agent,json!({"type":"model_result","context":context(),"requestId":last["requestId"],"response":call}));
    assert_eq!(rejected["effect"]["code"],"TURN_BUDGET");
    assert_eq!(rejected["status"],"failed");
}

#[test]
fn one_turn_run_reports_rig_exhaustion_without_exposing_history(){
    let config=json!({"taskId":"task-a","context":context(),"prompt":"not returned in errors","maxTurns":1,
        "tools":[{"name":"read_file","inputSchema":{"type":"object"}}]});
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    send(&mut agent,json!({"type":"next","context":context()}));
    let tool=model(&mut agent,json!({"toolCalls":[{"id":"a","name":"read_file","arguments":{}}]}))["effect"].clone();
    send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":tool["requestId"]}));
    let stopped=send(&mut agent,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":tool["requestId"],"result":{"ok":true}}));
    assert_eq!(stopped["effect"]["code"],"TURN_BUDGET");
    assert!(!stopped.to_string().contains("not returned in errors"));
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
fn final_answer_at_token_limit_completes_but_another_tool_is_blocked(){
    let config=json!({"taskId":"task-a","context":context(),"prompt":"Finish within the budget","maxTotalTokens":20,
        "tools":[{"name":"read_file","inputSchema":{"type":"object"}}]});
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    send(&mut agent,json!({"type":"next","context":context()}));
    let done=model(&mut agent,json!({"text":"The requested inspection is complete.","inputTokens":20,"outputTokens":1}));
    assert_eq!(done["status"],"completed");
    assert_eq!(done["effect"]["usage"]["totalTokens"],21);
    let mut unfinished=Agent::from_config(&config.to_string()).unwrap();
    send(&mut unfinished,json!({"type":"next","context":context()}));
    let blocked=model(&mut unfinished,json!({"toolCalls":[{"id":"late","name":"read_file","arguments":{}}],"inputTokens":20,"outputTokens":1}));
    assert_eq!(blocked["effect"]["type"],"error");
    assert_eq!(blocked["effect"]["code"],"TOKEN_BUDGET");
    assert_eq!(blocked["status"],"failed");
}

#[test]
fn opt_out_is_explicit_and_keeps_the_turn_and_output_limits(){
    let mut config=json!({"taskId":"task-a","context":context(),"prompt":"Inspect the data","maxTurns":2,
        "maxOutputTokens":4096,"tools":[{"name":"read_file","inputSchema":{"type":"object"}}]});
    let response=json!({"toolCalls":[{"id":"a","name":"read_file","arguments":{}}],"inputTokens":97000,"outputTokens":35});
    // A caller that did not opt out retains the SDK's default budget.
    let mut limited=Agent::from_config(&config.to_string()).unwrap();
    send(&mut limited,json!({"type":"next","context":context()}));
    let error=model(&mut limited,response.clone());
    assert_eq!(error["effect"]["code"],"TOKEN_BUDGET");
    assert_eq!(error["usage"]["totalTokens"],97035);

    config["maxTotalTokens"]=Value::Null;
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    send(&mut agent,json!({"type":"next","context":context()}));
    let call=model(&mut agent,response);
    assert_eq!(call["effect"]["type"],"tool");
    let id=&call["effect"]["requestId"];
    send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":id}));
    let last=send(&mut agent,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":id,"result":{"ok":true}}));
    assert_eq!(last["effect"]["finalTurn"],true);
    assert_eq!(last["effect"]["maxOutputTokens"],4096);
    assert_eq!(last["effect"]["tools"],json!([]));
    let done=send(&mut agent,json!({"type":"model_result","context":context(),"requestId":last["effect"]["requestId"],"response":{"text":"OK","totalTokens":50000}}));
    assert_eq!(done["status"],"completed");
    assert_eq!(done["usage"]["totalTokens"],147035);
    for field in ["pauseEveryTokens","maxTotalTokens"]{
        let mut invalid=config.clone();
        invalid[field]=json!(0);
        assert!(Agent::from_config(&invalid.to_string()).is_err());
    }
}

#[test]
fn token_pause_precedes_the_whole_batch_and_keeps_usage_across_resume(){
    let config=json!({"taskId":"task-a","context":context(),"prompt":"Process the files","maxTotalTokens":null,
        "pauseEveryTokens":100,"tools":[{"name":"read_file","inputSchema":{"type":"object"}}]});
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    send(&mut agent,json!({"type":"next","context":context()}));
    let batch=json!([{"id":"a","name":"read_file","arguments":{}},{"id":"b","name":"read_file","arguments":{}}]);
    let blocked=model(&mut agent,json!({"toolCalls":batch,"inputTokens":110,"outputTokens":20}));
    assert_eq!(blocked["status"],"paused");
    assert_eq!(blocked["effect"],json!({"type":"paused","reason":"TOKEN_BUDGET","interval":100,"nextTool":"read_file"}));
    assert_eq!(send(&mut agent,json!({"type":"next","context":context()}))["effect"]["type"],"paused");
    let snapshot=agent.snapshot().unwrap();
    let mut altered:Value=serde_json::from_str(&snapshot).unwrap();
    assert_eq!(altered["toolReceipts"],json!([]));
    assert_eq!(altered["lastTokenPause"],json!({"total":130,"turn":1,"nextTool":"read_file"}));
    altered["lastTokenPause"]["total"]=json!(131);
    assert!(Agent::restore(&altered.to_string(),&context().to_string()).is_err());

    let mut resumed=Agent::restore(&snapshot,&context().to_string()).unwrap();
    let mut next=send(&mut resumed,json!({"type":"resume","context":context()}));
    for id in ["a","b"]{
        assert_eq!(next["effect"]["call"]["id"],id);
        let request=next["effect"]["requestId"].clone();
        send(&mut resumed,json!({"type":"tool_started","context":context(),"requestId":request}));
        next=send(&mut resumed,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":request,"result":{"ok":true}}));
    }
    assert_eq!(next["effect"]["turn"],2);
    // A complete answer at the next threshold should not require a resume.
    let done=send(&mut resumed,json!({"type":"model_result","context":context(),"requestId":next["effect"]["requestId"],"response":{"text":"Read both.","inputTokens":99,"outputTokens":1}}));
    assert_eq!(done["status"],"completed");
    assert_eq!(done["usage"]["totalTokens"],230);
    assert_eq!(done["effect"]["toolReceipts"].as_array().unwrap().len(),2);
}

#[test]
fn imported_checkpoint_cannot_remove_task_limits(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let mut snapshot:Value=serde_json::from_str(&agent.snapshot().unwrap()).unwrap();
    snapshot["config"]["maxTurns"]=json!(usize::MAX);
    assert!(Agent::restore(&snapshot.to_string(),&context().to_string()).is_err());
}

#[test]
fn paused_model_rejects_late_response_and_explicitly_resumes(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    assert_eq!(send(&mut agent,json!({"type":"pause","context":context()}))["status"],"paused");
    assert_eq!(model(&mut agent,json!({"text":"late"}))["error"]["code"],"TASK_PAUSED");
    assert_eq!(send(&mut agent,json!({"type":"next","context":context()}))["effect"]["type"],"paused");
    let mut restored=Agent::restore(&agent.snapshot().unwrap(),&context().to_string()).unwrap();
    assert_eq!(send(&mut restored,json!({"type":"resume","context":context()}))["effect"]["requestId"],"task-a:model:1");
}

#[test]
fn pause_waits_for_receipt_and_restores_only_the_next_unstarted_tool(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let first=model(&mut agent,json!({"toolCalls":[{"id":"call-a","name":"read_file","arguments":{"path":"a.cpp"}},{"id":"call-b","name":"read_file","arguments":{"path":"b.cpp"}}]}));
    assert_eq!(send(&mut agent,json!({"type":"tool_started","context":context(),"requestId":first["effect"]["requestId"]}))["effect"]["type"],"tool_in_flight");
    assert_eq!(send(&mut agent,json!({"type":"pause","context":context()}))["error"]["code"],"TOOL_IN_FLIGHT");
    let next=send(&mut agent,json!({"type":"tool_result","context":context(),"currentContext":context(),"requestId":first["effect"]["requestId"],"result":{"ok":true,"stage":"executed","value":"a"}}));
    assert_eq!(next["effect"]["call"]["id"],"call-b");
    send(&mut agent,json!({"type":"pause","context":context()}));
    let snapshot=agent.snapshot().unwrap();
    let mut restored=Agent::restore(&snapshot,&context().to_string()).unwrap();
    let resumed=send(&mut restored,json!({"type":"resume","context":context()}));
    assert_eq!(resumed["effect"]["call"]["id"],"call-b");
    let stored:Value=serde_json::from_str(&snapshot).unwrap();
    assert_eq!(stored["toolReceipts"].as_array().unwrap().len(),1);
    assert_eq!(stored["toolInFlight"],false);
}

#[test]
fn safe_legacy_model_checkpoint_migrates_but_cancelled_cannot_resume(){
    let mut agent=make();send(&mut agent,json!({"type":"next","context":context()}));
    let mut legacy:Value=serde_json::from_str(&agent.snapshot().unwrap()).unwrap();
    legacy["format"]=json!(1);legacy.as_object_mut().unwrap().remove("toolInFlight");
    let migrated=Agent::restore(&legacy.to_string(),&context().to_string()).unwrap();
    assert_eq!(serde_json::from_str::<Value>(&migrated.snapshot().unwrap()).unwrap()["format"],2);
    send(&mut agent,json!({"type":"cancel"}));
    assert!(matches!(Agent::restore(&agent.snapshot().unwrap(),&context().to_string()),Err(code) if code=="TERMINAL_CHECKPOINT"));
}

#[test]
fn host_model_revision_keeps_the_same_request_and_single_tool_receipt(){
    let mut agent=make();
    let pending=send(&mut agent,json!({"type":"next","context":context()}));
    let mut revised=context();revised["revision"]=json!(3);
    let event=json!({"type":"model_revision","requestId":pending["effect"]["requestId"],"context":context(),"currentContext":revised});
    let followed=send(&mut agent,event.clone());
    assert_eq!(followed["effect"]["type"],"model_revision");
    assert_eq!(followed["turn"],pending["turn"]);
    assert_eq!(followed["usage"],pending["usage"]);
    assert_eq!(send(&mut agent,event)["error"]["code"],"STALE_CONTEXT");
    let tool=send(&mut agent,json!({"type":"model_result","requestId":pending["effect"]["requestId"],"context":revised,
        "response":{"toolCalls":[{"id":"a","name":"read_file","arguments":{}}]}}));
    let id=&tool["effect"]["requestId"];
    assert_eq!(tool["effect"]["context"],revised);
    send(&mut agent,json!({"type":"tool_started","requestId":id,"context":revised}));
    let mut current=revised.clone();current["revision"]=json!(4);
    assert_eq!(send(&mut agent,json!({"type":"model_revision","requestId":id,"context":revised,"currentContext":current}))["ok"],true);
    assert_eq!(send(&mut agent,json!({"type":"tool_started","requestId":id,"context":current}))["error"]["code"],"TOOL_ALREADY_STARTED");
    let next=send(&mut agent,json!({"type":"tool_result","requestId":id,"context":current,"currentContext":current,"result":{"ok":true}}));
    let done=send(&mut agent,json!({"type":"model_result","requestId":next["effect"]["requestId"],"context":current,"response":{"text":"Read."}}));
    assert_eq!(done["effect"]["toolReceipts"].as_array().unwrap().len(),1);
}

#[test]
fn host_model_revision_requires_the_current_live_request_and_same_session(){
    let mut agent=make();
    let mut current=context();current["revision"]=json!(1);
    let event=json!({"type":"model_revision","context":context(),"requestId":"task-a:model:1","currentContext":current});
    assert_eq!(send(&mut agent,event.clone())["ok"],false);
    send(&mut agent,json!({"type":"next","context":context()}));
    for (key,value) in [("revision",json!(0)),("epoch",json!(2)),("projectId",json!("other"))] {
        let mut bad=event.clone();bad["currentContext"][key]=value;
        assert_eq!(send(&mut agent,bad)["error"]["code"],"STALE_CONTEXT");
    }
    let mut wrong=event.clone();wrong["requestId"]=json!("another");
    assert_eq!(send(&mut agent,wrong)["error"]["code"],"STALE_REQUEST");
    send(&mut agent,json!({"type":"pause","context":context()}));
    assert_eq!(send(&mut agent,event.clone())["error"]["code"],"TASK_PAUSED");
    send(&mut agent,json!({"type":"cancel","reason":"stop"}));
    assert_eq!(send(&mut agent,event)["error"]["code"],"TERMINAL_TASK");
}

#[test]
fn model_backoff_allows_only_the_same_pending_request_without_resetting_retries(){
    let mut agent=make();
    let id=send(&mut agent,json!({"type":"next","context":context()}))["effect"]["requestId"].clone();
    let mut current=context();
    for revision in 1..=3 {
        let error=send(&mut agent,json!({"type":"failure","context":current,"requestId":id,"code":"MODEL_TIMEOUT","retryable":true}));
        assert_eq!(error["effect"]["retryable"],revision<=2);
        let mut newer=current.clone();newer["revision"]=json!(revision);
        let update=json!({"type":"model_revision","requestId":id,"context":current,"currentContext":newer});
        if revision==3 {
            assert_eq!(send(&mut agent,update)["error"]["code"],"TERMINAL_TASK");
            break;
        }
        let mut wrong=update.clone();wrong["requestId"]=json!("other");
        assert_eq!(send(&mut agent,wrong)["error"]["code"],"STALE_REQUEST");
        let mut wrong=update.clone();wrong["currentContext"]["epoch"]=json!(9);
        assert_eq!(send(&mut agent,wrong)["error"]["code"],"STALE_CONTEXT");
        assert_eq!(send(&mut agent,update)["status"],"waiting_retry");
        assert_eq!(send(&mut agent,json!({"type":"retry","context":current}))["error"]["code"],"STALE_CONTEXT");
        current=newer;
        let retried=send(&mut agent,json!({"type":"retry","context":current}));
        assert_eq!(retried["effect"]["requestId"],id);
        assert_eq!(retried["turn"],1);
    }
}

#[test]
fn host_selected_schemas_do_not_charge_the_directory_or_disable_validation(){
    let mut config=json!({"taskId":"task-a","context":context(),"prompt":"Inspect","maxContextBytes":4096,
        "tools":[{"name":"read_file","description":"a".repeat(5000),"inputSchema":{"type":"object"}}]});
    let first=|agent:&mut Agent|send(agent,json!({"type":"next","context":context()}));
    assert_eq!(first(&mut Agent::from_config(&config.to_string()).unwrap())["effect"]["code"],"CONTEXT_BUDGET");
    config["hostToolSelection"]=json!(true);
    let mut agent=Agent::from_config(&config.to_string()).unwrap();
    assert_eq!(first(&mut agent)["effect"]["tools"],json!([]));
    assert_eq!(model(&mut agent,json!({"toolCalls":[{"id":"c","name":"unknown","arguments":{}}]}))["error"]["code"],"UNKNOWN_TOOL_CALL");
    assert_eq!(model(&mut agent,json!({"toolCalls":[{"id":"c","name":"read_file","arguments":{}}]}))["effect"]["type"],"tool");
    config["prompt"]=json!("x".repeat(5000));
    assert_eq!(first(&mut Agent::from_config(&config.to_string()).unwrap())["effect"]["code"],"CONTEXT_BUDGET");
}
