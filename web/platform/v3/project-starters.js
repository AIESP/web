import {forkProjectDocument,projectError} from './project.js';
import {hashProjectBytes} from './project-storage.js';
import {readProjectZip} from './project-zip.js';

const benchUrl=new URL('./examples/servo-bench/servo-bench.aiesp.zip',import.meta.url);
const benchDigest='4494247047735c57e22ead30cac22274a7a8d3ba58b6f23766b6da69d270e62f';
export const PROJECT_STARTERS=['blank','copy','servo-bench','stackoma-v6','seeed-xiao-robot-kit'];

async function readBench({fetchImpl,validateScene}){
  const response=await fetchImpl(benchUrl,{credentials:'same-origin',redirect:'error'});
  if(!response.ok)throw projectError('EXAMPLE_UNAVAILABLE','Could not load the joint and wheel bench.');
  const bytes=await response.arrayBuffer();
  if(await hashProjectBytes(bytes)!==benchDigest)throw projectError('INVALID_EXAMPLE','The joint and wheel bench archive could not be verified.');
  const result=await readProjectZip(bytes,{validateScene});
  if(result.project.projectId!=='example-servo-bench')throw projectError('INVALID_EXAMPLE','Wrong bench project.');
  return result;
}

// Save a new identity first. The caller decides whether to open it. This
// allows an agent to make a backup without changing its active target.
// Physical Flash/TF stores and task checkpoints belong to the old identity.
export async function createProjectFromStarter({starter,name,productId},
  {controller,fresh,catalog,store,validateScene,fetchImpl,checkCurrent=()=>{},commit=fn=>fn()}){
  if(!PROJECT_STARTERS.includes(starter)||!name?.trim()||name.length>240||starter!=='blank'&&productId!==undefined){
    throw projectError('INVALID_PROJECT_STARTER','Choose a template and enter a project name. Only blank projects take a controller.');
  }
  const options={validateScene,expectedRevision:null};
  const independent=source=>forkProjectDocument({...source,checkpoints:[]},{name:name.trim()});
  checkCurrent();
  if(starter==='blank'){
    if(!catalog.products.some(item=>item.id===productId&&item.runtime?.board))throw projectError('INVALID_CONTROLLER','Select a supported controller.');
    const value=fresh({name:name.trim(),productId});
    // The editor template has not been compiled. Do not quietly choose a
    // different catalog program when the user presses Start.
    value.scene.firmware=null;
    return commit(()=>store.save(value,options));
  }
  if(starter==='copy'){
    const value=independent(controller.get());
    return commit(()=>store.save(value,options));
  }
  const template=starter==='servo-bench'?readBench:
    starter==='seeed-xiao-robot-kit'?(await import('./examples/seeed-xiao-robot-kit/starter.js')).readXiaoRobotTemplate:
    (await import('./examples/stackoma-v6/starter.js')).readStackomaV6Template;
  const {project,assets}=await template({fetchImpl,validateScene});
  checkCurrent();
  return commit(()=>store.importArchive(independent(project),assets,options));
}
