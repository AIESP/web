import {applyProjectChanges} from '../project.js';

// Older projects could reference a compiler cache in an external blob store.
// Only quarantine a proven missing/corrupt derived file. Missing user inputs,
// transient storage failures and bad manifests must use their normal errors.
// Keep the receipt, including its original ids and hashes, until a rebuild.
export async function recoverMissingBuilds(project,store,validateScene){
  const files=project.resources.filter(item=>item.type==='firmware-file'&&item.group==='build'&&item.storage==='local');
  if(!files.length)return project;
  const unavailable=new Set();
  for(const hash of new Set(files.map(item=>item.sha256))){
    try{await store.getAsset(hash);}
    catch(error){
      if(error.code==='STORAGE_CORRUPT'&&error.assetKind==='derived'&&error.assetSha256===hash)unavailable.add(hash);
      else if(error.assetKind!=='source'||!['STORAGE_CORRUPT','STORAGE_UNAVAILABLE'].includes(error.code))throw error; // Original inputs have their own verified restoration path.
    }
  }
  if(!unavailable.size)return project;
  const draft=structuredClone(project);
  const outputs=[draft.build];
  for(const scope of draft.controllers?.firmwareScopes??[]){
    if(scope.build)outputs.push(scope.build);
    for(const output of scope.outputs??[])if(output.build)outputs.push(output.build);
  }
  const byId=new Map(files.map(file=>[file.id,file]));
  const removed=new Set();
  for(const build of outputs){
    const paths=build.lastBuild?.paths;
    if(!Array.isArray(paths)||!paths.length||!paths.every(id=>byId.has(id)))continue;
    if(!paths.some(id=>unavailable.has(byId.get(id).sha256)))continue;
    build.unavailableBuild=build.lastBuild;
    delete build.lastBuild;
    for(const id of paths)removed.add(id);
  }
  if(!removed.size)return project;
  draft.resources=draft.resources.filter(item=>!removed.has(item.id));
  const fields=['build','resources',...(draft.controllers?['controllers']:[])];
  return applyProjectChanges(project,fields.map(field=>({type:'set',field,value:draft[field]})),{validateScene}).project;
}
