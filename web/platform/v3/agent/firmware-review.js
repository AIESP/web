import {isFirmwareSourcePath} from '../firmware/client.js';
import {requestsSerialCheck,requestsBuild,skipBuild,serialTargets,taskFocus} from './tool-discovery.js';
import {GUEST_SERIAL_PORTS} from '../serial-commands.js';
import {sourceBinding} from '../firmware/source-navigation.js';

// Use the same accepted source paths and target ownership as the build panel.
// A generated README, data file or test note alone does not require a build.
export function firmwareFiles(operation){
  return [...operation.filesChanged].filter(path=>isFirmwareSourcePath(path.replace(/^firmware\/[^/]+\//,'')));
}

export function needsBuild(operation){
  if(operation.buildAttempts||operation.buildClaim)return true;
  if(firmwareFiles(operation).length&&!skipBuild.test(operation.prompt))return true;
  return requestsBuild(operation.prompt);
}

export function needsSerialCheck(operation){
  return operation.serialClaim||requestsSerialCheck(operation.prompt);
}

export function claimsSerialCheck(output){
  return typeof output==='string'&&/(?:已(?:经)?(?:成功)?(?:验证|检查)(?:了)?(?:目标主控的)?串口输出|(?:串口|UART\d*)\s*(?:输出|日志)?\s*(?:检查|验证|断言)\s*(?:已(?:经)?)?\s*(?:通过|成功|完成)(?!时|后)|\b(?:serial|uart\d*) (?:output )?(?:check|verification|assertion) (?:passed|succeeded|successful)\b)/i.test(output);
}

export function missingSourceEdit(operation,output){
  if(operation.filesChanged.size)return false;
  const focus=taskFocus(operation.prompt);
  if(focus.source&&focus.smallEdit)return true;
  return focus.source&&typeof output==='string'&&/(?:已(?:经)?(?:成功)?(?:修改|更新|写入|替换|改好|改完|完成修改)|\b(?:i(?:'ve| have)? |successfully )(?:updated|modified|wrote|changed|replaced)\b)/i.test(output);
}

export function editOnly(operation){
  return firmwareFiles(operation).length>0&&!needsBuild(operation);
}

// A claim can require verification. It can never establish it.
export function claimsBuild(output){
  if(typeof output!=='string')return false;
  return /已(?:经)?成功编译|\bsuccessfully (?:compiled|built) (?:the )?(?:firmware|code|source|project)\b|(?:编译|固件构建)(?:验证)?\s*(?:已(?:经)?)?\s*(?:完成|通过|成功)(?!后|时)|\b(?:build|compilation) (?:succeeded|passed|successful|completed)\b|\b(?:compiled|built) successfully\b/i.test(output);
}

// Keep this per operation, including receipts restored after a pause.
export function recordSourceStep(operation,result){
  if(!['project_list_files','project_read_file','project_replace_text','project_write_file','project_apply_files'].includes(result.name))return;
  operation.filesReviewed=true;
  const file=result.value;
  if(result.name==='project_read_file'){
    if(result.ok&&result.stage==='executed'&&file?.startLine===1&&file.truncated===false&&operation.filesChanged.has(file.path)){
      operation.readBack??=new Set();
      operation.readBack.add(file.path);
    }
    return;
  }
  if(result.name==='project_list_files')return;
  operation.unwritten??=new Set();
  if(!result.ok||result.stage!=='applied'){
    const paths=result.attempt?.paths;
    for(const path of paths?.length?paths:[''])operation.unwritten.add(path);
    return;
  }
  for(const item of file?.files??[]){
    operation.unwritten.delete('');
    operation.unwritten.delete(item.path);
    operation.readBack?.delete(item.path);
    if(item.readBack===true){
      operation.readBack??=new Set();
      operation.readBack.add(item.path);
    }else if(item.readBack===false)operation.unwritten.add(item.path);
    operation.filesChanged.add(item.path);
  }
}

// Only host receipts count. Never infer firmware success from the model's
// prose, a prior build, a queued command, or a different controller.
export function recordFirmwareStep(operation,result){
  const scope=result.value??result.attempt;
  const id=scope?.controllerId??'primary';
  if(result.name==='firmware_build'){
    operation.buildAttempts=(operation.buildAttempts||0)+1;
    operation.receipts??=new Map();
    operation.buildErrors??=new Map();
    const build=result.value;
    if(!result.ok||result.stage!=='executed'||!build?.sourceFingerprint){
      operation.buildErrors.set(id,result.error?.code||'BUILD_UNCONFIRMED');
    }else{
      operation.receipts.set(id,build);
      operation.buildErrors.delete(id);
    }
    operation.buildError=operation.buildErrors.values().next().value;
  }
  if(result.name==='run_read'&&result.ok&&result.stage==='executed'&&
      ['running','paused'].includes(scope?.status)&&scope.controllerId&&scope.firmware){
    // Observe only an exact requested literal on the actual target. Never
    // replace a failed assertion or treat a snapshot as a fresh wait.
    for(const {port,includes,fresh} of serialTargets(operation.prompt)){
      if(fresh||!includes||id!==(operation.controllerContext?.id??'primary'))continue;
      const actual=GUEST_SERIAL_PORTS.find(name=>(!port||port===name)&&
        typeof scope.serial?.[name]==='string'&&scope.serial[name].includes(includes));
      if(!actual)continue;
      operation.serialSamples??=new Map();
      operation.serialSamples.set(JSON.stringify([id,actual,includes]),{
        controllerId:id,port:actual,includes,firmware:scope.firmware,productId:scope.productId});
    }
  }
  if(result.name==='accessory_test'&&result.ok&&result.stage==='asserted'&&scope?.outcome==='passed'&&
      (scope.mode==='serial'||scope.mode==='buffer')&&scope.observed?.matched===true){
    const {port,fromNow,serialIncludes}=scope.expectation??{};
    const fresh=scope.mode==='serial';
    if(typeof serialIncludes==='string'&&serialIncludes.trim()&&port===scope.observed.port&&GUEST_SERIAL_PORTS.includes(port)&&
       fresh===fromNow&&scope.observed.source===(fresh?'guest-serial':'serial-buffer')){
      operation.serialChecks??=new Map();
      // A new check on one accessory cannot mask a failed general assertion.
      operation.serialChecks.set(JSON.stringify(['accessory',id,scope.target,port,serialIncludes,fromNow]),{
        controllerId:id,port,fromNow,includes:serialIncludes,productId:scope.productId,firmware:{segments:scope.segments}});
    }
  }
  if(result.name==='run_assert_serial'){
    // A check on a different controller, UART, text or time window cannot
    // clear a failed check. Rechecking the same condition can.
    operation.serialChecks??=new Map();
    const key=JSON.stringify([id,scope?.port??'any',scope?.includes,scope?.fromNow??false]);
    operation.serialChecks.set(key,result.ok&&result.stage==='asserted'?result.value:null);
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
  operation.assertions=0;
  operation.observedPorts=new Set();
  const checks=[],verifyImage=required||firmwareFiles(operation).length>0;
  const currentImage=check=>{
    if(!verifyImage)return true;
    const build=operation.receipts?.get(check.controllerId??'primary');
    const images=build?.artifacts?.filter(item=>item.path?.endsWith('.bin'));
    const segments=check.firmware?.segments;
    // The full flash is assembled on load. Compare every binary and offset.
    return !!images?.length&&segments?.length===images.length&&
      (!build.device?.productId||check.productId===build.device.productId)&&
      images.every(image=>image.sha256&&segments.some(s=>s.offset===image.offset&&s.sha256===image.sha256));
  };
  for(const check of operation.serialChecks?.values()??[]){
    if(!check||!currentImage(check))return 'assertion_failed';
    if((check.controllerId??'primary')===(operation.controllerContext?.id??'primary'))checks.push(check);
    operation.assertions++;
  }
  for(const target of serialTargets(operation.prompt)){
    const matches=check=>(!target.port||target.port===check.port)&&(!target.includes||check.includes?.includes(target.includes))&&
      (!target.fresh||check.fromNow===true);
    if(checks.some(matches))continue;
    const sample=[...operation.serialSamples?.values()??[]].find(item=>matches(item)&&currentImage(item));
    if(!sample)return 'assertion_missing';
    checks.push(sample);
    operation.observedPorts.add(sample.port);
    operation.assertions++;
  }
  if(needsSerialCheck(operation)&&!checks.length)return 'assertion_missing';
  return null;
}
