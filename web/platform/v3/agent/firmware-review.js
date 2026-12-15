import {isFirmwareSourcePath} from '../firmware/client.js';
import {sourceBinding} from '../firmware/source-navigation.js';

// Use the same accepted source paths and target ownership as the build panel.
// A generated README, data file or test note alone does not require a build.
export function firmwareFiles(operation){
  return [...operation.filesChanged].filter(path=>isFirmwareSourcePath(path.replace(/^firmware\/[^/]+\//,'')));
}

export function needsBuild(operation){
  if(operation.buildAttempts||firmwareFiles(operation).length||operation.buildClaim)return true;
  // “请编译，不要运行” still requires a receipt. Only negate the build itself.
  return (operation.prompt||'').split(/[，。！？、,!?;；\n]/).some(clause=>{
    if(/只(?:读|看)|如何|怎么|为什么|\b(?:how to|why)\b/i.test(clause))return false;
    if(/(?:不(?:要|用|必|需(?:要)?)?|无需|跳过|先别|禁止)\s*(?:重新|再|进行|执行)?\s*(?:编译|构建固件)/.test(clause))return false;
    if(/\b(?:don't|do not|without|skip)\s+(?:re)?(?:build|compil)/i.test(clause))return false;
    // A request to “build a case” is a model task.
    return /编译|构建固件|\b(?:re)?compile\b|\b(?:re)?build\b(?=\s*(?:(?:the |this |my )?(?:code|project|firmware|source|app)\b|only\b|it\b|[.]?$))/i.test(clause);
  });
}

// A claim can require verification. It can never establish it.
export function claimsBuild(output){
  if(typeof output!=='string')return false;
  return /(?:编译|固件构建)(?:验证)?\s*(?:已(?:经)?)?\s*(?:完成|通过|成功)(?!后|时)|\b(?:build|compilation) (?:succeeded|passed|successful|completed)\b|\b(?:compiled|built) successfully\b/i.test(output);
}

// Only host receipts count. Never infer firmware success from the model's
// prose, a prior build, a queued command, or a different controller.
export function recordFirmwareStep(operation,result){
  if(result.name==='firmware_build'){
    operation.buildAttempts=(operation.buildAttempts||0)+1;
    operation.receipts??=new Map();
    const build=result.value;
    if(!result.ok||result.stage!=='executed'||!build?.sourceFingerprint){
      operation.buildError=result.error?.code||'BUILD_UNCONFIRMED';
    }else{
      operation.receipts.set(build.controllerId??'primary',build);
      operation.buildError=null;
    }
  }
  if(result.name==='run_assert_serial'){
    operation.assertionError=!result.ok||result.stage!=='asserted';
    if(!operation.assertionError)operation.assertions=(operation.assertions||0)+1;
  }
}

export function matchesBuild(build,status){
  return !!build?.sourceFingerprint&&status?.buildState==='current'&&
    status.controllerId===(build.controllerId??'primary')&&
    (!build.device?.productId||build.device.productId===status.productId)&&
    status.builtFingerprint===build.sourceFingerprint&&status.sourceFingerprint===build.sourceFingerprint;
}

export async function reviewFirmware(operation,{project,inspect}){
  const required=needsBuild(operation);
  if(required){
    const target=operation.controllerContext,files=firmwareFiles(operation);
    if(operation.buildError||!operation.receipts?.size)return 'unverified';
    const verified=new Set();
    for(const [id,build] of operation.receipts){
      const status=await inspect(id);
      if(!matchesBuild(build,status))return 'unverified';
      if(target?.id===id&&((target.productId&&target.productId!==status.productId)||
        (target.firmwareRoot!=null&&target.firmwareRoot!==status.root)))return 'unverified';
      verified.add(id);
    }
    if(files.length){
      for(const path of files){
        const {owners}=sourceBinding(project,path,target?.id);
        if(!owners.some(id=>verified.has(id)))return 'unverified';
        if(owners.includes(target?.id)&&!verified.has(target.id))return 'unverified';
      }
    }else if(!verified.has(target?.id??'primary'))return 'unverified';
    operation.builds=verified.size;
  }
  return operation.assertionError?'assertion_failed':null;
}
