import {accessoryEvidence,accessorySubject} from '../accessory-evidence.js';
import {courseEvidence} from '../playground/course-evidence.js';
import {confirmedLap} from '../playground/lap-result.js';
import {taskFocus} from './tool-discovery.js';

// Status is about the measured check, independently of whether dispatch
// succeeded. Restored receipts use this same path without rerunning inputs.
export function checkEvidence(result,tr){
  if(!result?.ok)return;
  if(result.name!=='accessory_test')return courseEvidence(result,tr);
  const info=accessoryEvidence(result.value,tr);
  if(!info||info.outcome==='passed'&&result.stage!=='asserted')
    return {state:tr('未验证','Unverified'),status:'interrupted'};
  return {state:info.state,status:info.status,
    note:[accessorySubject(result.value,tr),info.source+info.time,info.note].filter(Boolean).join(' · ')};
}

export function recordCheck(operation,result,info){
  // A successful dispatch, a status query or a pass from an earlier run
  // must never establish that this task drove the requested route.
  if(result.ok&&result.stage==='executed'){
    const v=result.value;
    if(result.name==='playground_lap_run'&&confirmedLap(v))operation.verifiedDrive=v.scenarioId;
    if(result.name==='playground_lap_status'&&confirmedLap(v))operation.verifiedHistory=v.scenarioId;
    if(result.name==='playground_lap_stop'&&v?.requested===true&&v.stopped===true&&
      v.wheelStopConfirmed===true&&v.simulationPaused===true)operation.verifiedStop=true;
  }
  if(result.name!=='accessory_test'&&result.name!=='playground_trial_finish')return;
  const stats=operation.checks??={passed:0,failed:0,recorded:0,unverified:0};
  if(!result.ok||!info||info.status==='interrupted')stats.unverified++;
  else if(info.status==='error')stats.failed++;
  else if(result.value?.outcome==='passed'){
    stats.passed++;
    const v=result.value;
    if(result.name==='accessory_test'&&v.mode==='serial'&&v.input?.type==='accessory-button'&&
       v.input.pressed===true&&v.target==='accessory:'+v.input.accessoryId)operation.pressVerified=true;
  }
  else stats.recorded++;
}

// Explicit press tests need evidence for the stimulus as well as the read.
// A successful old-log lookup, or a prior turn, cannot verify this action.
// Explanations and ordinary log requests remain independent.
export function reviewChecks(operation,output,tr){
  const summary=checkSummary(operation.checks,tr);
  if(summary?.warning||!output)return summary;
  const focus=taskFocus(operation.prompt);
  if(focus.lap){
    const claimsSeries=/(?:道路联测|整套|全套|(?:[两二三四五六七八九十]+|[2-9]|[1-9]\d+)\s*项|\d+\s*\/\s*\d+)\s*(?:道路)?(?:测试|路测)?(?:均|全部|都|已|成功)*通过(?!时|后|才)|\b(?:road[- ](?:series|tests|suite)|all (?:\w+ )?(?:road )?(?:cases|tests)|\d+\s*\/\s*\d+) (?:have |has )?passed\b/i.test(output);
    const claimsPass=claimsSeries||/(?:测试|联测|路测|各项|全部|1\s*项|直道(?:保持)?|斑马线(?:让行)?|桥面|隧道|发[夹卡]弯|[sＳ]\s*弯|双移线|坡道起步|前车急刹|项目|路线|本次|本轮|跑一圈|已)(?:均|全部|都|已|成功)*通过(?!时|后|才)|\b(?:passed|completed successfully)\b/i.test(output);
    const verified=focus.driveRequested?operation.verifiedDrive:operation.verifiedHistory;
    if((focus.driveRequested||claimsPass)&&(!verified||focus.routeId&&verified!==focus.routeId)||
        claimsSeries&&verified!=='road-series')
      return {warning:true,label:tr('本次路线测试未验证通过','Driving test not verified'),
        message:tr('未取得所请求路线的完整通过记录。请核对上方实测结果和停车状态。',
          'No complete pass was verified for the requested route. Check the measurements and stop status above.')};
    if(focus.stopOnly&&!operation.verifiedStop)
      return {warning:true,label:tr('未确认停车','Stop unconfirmed'),
        message:tr('请查看本次停车回执，核对是否有正在运行的测试以及车辆是否停稳。',
          'Check the stop receipt for an active test and confirmation that the wheels stopped.')};
  }
  const press=/按下(?:一次|一下)?(?:外接|外置|配件)(?:按[钮键]|按钮开关)|\bpress (?:the )?external button\b/i;
  const passed=/(?:按[钮键]|配件)(?:的)?(?:测试|检查|验证)\s*(?:已(?:经)?)?\s*(?:通过|成功)(?!后|时|才)|\b(?:button|accessory) (?:test|check) (?:passed|succeeded)\b/i;
  if(!operation.pressVerified&&press.test(operation.prompt)&&passed.test(output)){
    return {warning:true,label:tr('未验证外接按钮反馈','External button feedback unverified'),
      message:tr('本次没有匹配的按下动作与固件新输出。请在配件测试中选择“按下后自动释放”，核对对应串口。',
        'No matching button press and fresh firmware output in this task. Run the press-and-release check and inspect its serial port.')};
  }
  return summary;
}

export function checkSummary(stats,tr){
  if(!stats)return;
  const {passed,failed,recorded,unverified}=stats;
  const parts=[];
  if(passed)parts.push(tr('通过 '+passed+' 项',passed+' passed'));
  if(failed)parts.push(tr('未通过 '+failed+' 项',failed+' failed'));
  if(unverified)parts.push(tr('未验证 '+unverified+' 项',unverified+' unverified'));
  if(recorded)parts.push(tr('仅记录 '+recorded+' 项',recorded+' recorded without grading'));
  return {warning:!!(failed||unverified),label:tr('工作台实测','Workbench checks')+' · '+parts.join(' · ')};
}
