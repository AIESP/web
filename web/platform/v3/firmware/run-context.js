// Project selection, the latest build and a loaded guest can change independently.
// Only the executable segments carry both a verified hash and a flash address.
function matchesBuild(target,firmware) {
  const receipt=target.build.lastBuild?.receipt,artifacts=receipt?.artifacts;
  const segments=firmware?.localLayout?.segments;
  if(firmware?.source!=='local'||receipt?.device?.productId!==target.scene.productId||
    !Array.isArray(artifacts)||artifacts.length!==4||artifacts[0]?.path!=='flasher_args.json'||
    !Array.isArray(segments)||segments.length!==artifacts.length-1)return false;
  return segments.every((part,index)=>{
    const file=artifacts[index+1];
    return Number.isSafeInteger(part?.offset)&&part.offset>=0&&part.offset===file?.offset&&
      Number.isSafeInteger(part.bytes)&&part.bytes>0&&part.bytes===file.bytes&&
      /^[a-f0-9]{64}$/.test(part.sha256)&&part.sha256===file.sha256;
  });
}

export function projectFirmwareType({scene,build}) {
  const selected=build.selection?.type??(scene.firmware?'scene':build.imported?'import':build.lastBuild?'build':null);
  return selected==='scene'&&!scene.firmware?null:selected;
}

export function firmwareRunContext({target,guest,buildState,edited,tr}) {
  const selected=projectFirmwareType(target);
  const loaded=['ready','running','paused'].includes(guest?.status)&&guest.productId===target.scene.productId;
  const image=loaded?guest.firmware:null;
  const digest=image?.artifacts?.find(item=>['app','flash'].includes(item.kind))?.sha256;
  const current=buildState==='current',verified=current&&loaded&&matchesBuild(target,image);
  const source={
    import:tr('导入固件','Imported firmware'),scene:tr('远程固件','Remote firmware'),build:tr('本机构建','Local build'),
  }[selected];
  const selection=source?tr('项目选用'+source,'Project uses '+source):tr('项目未选择固件','No project firmware selected');
  const origin=verified?tr('本机构建','Local build'):image?.source==='local'?tr('本地固件','Local firmware'):
    image?.source==='remote'?tr('远程固件','Remote firmware'):tr('固件','Firmware');
  const active=loaded?tr('已装载'+origin,'Loaded '+origin)+(/^[a-f0-9]{64}$/.test(digest)?' · '+digest.slice(0,10):''):'';
  let hint='';
  if(verified)hint=tr('已装载的固件与当前源码一致。','Loaded firmware matches the current source.');
  else if(buildState==='checking')hint=tr('正在核对源码与构建记录…','Checking the build against the source…');
  else if(current)hint=loaded||selected!=='build'
    ?tr('要运行当前源码，请装载最新构建产物。','Load the latest build to run this source.')
    :tr('构建产物与当前源码一致。','The build matches the current source.');
  else if(!selected&&!loaded)hint=tr('请选择现有固件，或从源码构建固件并装载。','Choose existing firmware or build and load your code.');
  else if(edited||buildState==='dirty'||buildState==='stale')hint=loaded
    ?tr('保存源码不会更新已装载的固件。请构建并装载后再运行。','Saving code leaves the loaded firmware unchanged. Build and load your edits to run them.')
    :tr('启动不会编译源码。要运行修改，请先构建并装载。','Start does not compile your edits. Build and load them first.');
  else if(selected==='build'&&!loaded)hint=tr('请重新构建或选择其他固件。','Rebuild or choose another firmware.');
  else hint=tr('无法确认固件与源码是否一致。','This firmware has no verified link to the source.');
  const showEditor=buildState!=='unassigned'&&!verified&&(
    edited||['stale','dirty','unavailable','mismatch'].includes(buildState)||current&&(loaded||selected!=='build'));
  return {selection,active,hint,showEditor,verified};
}
