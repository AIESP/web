import {accessoryEvidence,accessorySubject} from '../accessory-evidence.js';
import {courseEvidence} from '../playground/course-evidence.js';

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
