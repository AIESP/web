import {projectError} from '../../project.js';
import {PROJECT_ZIP_LIMITS,readProjectZip} from '../../project-zip.js';

export const STACKOMA_EXAMPLE_ID = 'example-stackoma-v6-drive';
const ARCHIVE = new URL('./stackoma-v6.aiesp.zip',import.meta.url);

async function readExample({validateScene,fetchImpl}) {
  const response = await fetchImpl(ARCHIVE,{credentials:'same-origin',redirect:'error'});
  if (!response.ok || !response.body) throw projectError('EXAMPLE_UNAVAILABLE','Could not download the Stackoma V6 project.');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      bytes+=value.byteLength;
      if (bytes>PROJECT_ZIP_LIMITS.archiveBytes) throw projectError('BUNDLE_LIMIT','The example project package is too large.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  const {project,assets} = await readProjectZip(new Blob(chunks),{validateScene});
  if (project.projectId!==STACKOMA_EXAMPLE_ID) throw projectError('INVALID_EXAMPLE','The Stackoma V6 project package has the wrong identity.');
  return {project,assets};
}

export async function restoreStackomaV6Assets(project,{store,validateScene,fetchImpl=globalThis.fetch}) {
  if (project.projectId!==STACKOMA_EXAMPLE_ID) return false;
  const {assets}=await readExample({validateScene,fetchImpl});
  const hashes=new Set(project.resources.filter(resource=>resource.storage==='local').map(resource=>resource.sha256));
  const known=assets.filter(asset=>hashes.has(asset.sha256));
  if (!known.length) return false;
  // Restore only verified files from the seed. Keep the saved project revision,
  // including any custom firmware, layout and playground settings.
  await store.importArchive(project,known,{validateScene,expectedRevision:project.revision});
  return true;
}

export async function readStackomaV6ControllerDefinitions({validateScene,fetchImpl=globalThis.fetch}={}) {
  const {project}=await readExample({validateScene,fetchImpl});
  return project.controllers.targets.map(target=>({id:target.id,name:target.name,
    scene:structuredClone(target.id==='primary'?project.scene:target.scene),
    system:structuredClone(target.id==='primary'?project.system:target.system)}));
}

export async function openStackomaV6Example({store,validateScene,fetchImpl=globalThis.fetch}) {
  const previous = await store.load(STACKOMA_EXAMPLE_ID);
  if (previous) return previous;
  const {project,assets}=await readExample({validateScene,fetchImpl});
  try {
    return (await store.importArchive(project,assets,{validateScene,expectedRevision:null})).project;
  } catch(error) {
    if (error.code!=='PROJECT_CONFLICT') throw error;
    const concurrent=await store.load(STACKOMA_EXAMPLE_ID);
    if (!concurrent) throw error;
    return concurrent;
  }
}
