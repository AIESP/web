import {forkProjectDocument,projectError} from './project.js';
import {readTemplateAsset} from './examples/template-asset.js';
import {readProjectZip} from './project-zip.js';

const benchUrl=new URL('./examples/servo-bench/servo-bench.aiesp.zip',import.meta.url);
const benchDigest='b4e7d32d99c801e523b8360ac1c11bb72ee49dbfbcf5fab17e1e54680841afc1';
export const PROJECT_STARTERS=['blank','copy','servo-bench','stackoma-v6','seeed-xiao-robot-kit'];

async function readBench({fetchImpl,validateScene,onProgress}){
  const url=new URL(benchUrl);
  url.searchParams.set('v',benchDigest.slice(0,12));
  const bytes=await readTemplateAsset(url,{bytes:207361,sha256:benchDigest},{fetchImpl,onProgress});
  onProgress?.({phase:'verify'});
  const result=await readProjectZip(bytes,{validateScene});
  if(result.project.projectId!=='example-servo-bench')throw projectError('INVALID_EXAMPLE','Wrong bench project.');
  return result;
}

// Save a new identity first. The caller decides whether to open it. This
// allows an agent to make a backup without changing its active target.
// Physical Flash/TF stores and task checkpoints belong to the old identity.
export async function createProjectFromStarter({starter,name,productId},
  {controller,fresh,catalog,store,validateScene,fetchImpl,onProgress,checkCurrent=()=>{},commit=fn=>fn()}){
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
  const {project,assets}=await template({fetchImpl,validateScene,onProgress});
  checkCurrent();
  return commit(()=>store.importArchive(independent(project),assets,options));
}
