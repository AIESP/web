import {projectError} from '../../project.js';
import {PROJECT_ZIP_LIMITS,readProjectZip} from '../../project-zip.js';
import {hashProjectBytes} from '../../project-storage.js';
import {STACKOMA_RECOVERY_ASSETS} from './recovery-assets.js';

export const STACKOMA_EXAMPLE_ID = 'example-stackoma-v6-drive';
const ARCHIVE = new URL('./stackoma-v6.aiesp.zip',import.meta.url);
// Pages can retain an older, still-cacheable ZIP across a firmware release.
ARCHIVE.searchParams.set('v',STACKOMA_RECOVERY_ASSETS.archiveSha256.slice(0,16));

export async function readStackomaV6Template({validateScene,fetchImpl}) {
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
  const archive = new Blob(chunks);
  if (bytes!==STACKOMA_RECOVERY_ASSETS.archiveBytes || await hashProjectBytes(await archive.arrayBuffer())!==STACKOMA_RECOVERY_ASSETS.archiveSha256) {
    throw projectError('INVALID_EXAMPLE','The built-in project package does not match its fixed recovery manifest.');
  }
  const {project,assets} = await readProjectZip(archive,{validateScene});
  if (project.projectId!==STACKOMA_EXAMPLE_ID) throw projectError('INVALID_EXAMPLE','The Stackoma V6 project package has the wrong identity.');
  return {project,assets};
}

export function canRestoreStackomaV6Asset(project,error) {
  if (project.projectId!==STACKOMA_EXAMPLE_ID) return false;
  const pinned = STACKOMA_RECOVERY_ASSETS.assets.find(asset=>asset.sha256===error?.assetSha256);
  if (!['STORAGE_CORRUPT','STORAGE_UNAVAILABLE'].includes(error?.code) || error.assetKind!=='source' || !pinned ||
      error.assetBytes!==pinned.bytes || error.assetMime!==pinned.mime ||
      !project.resources.some(resource=>resource.storage==='local'&&resource.sha256===pinned.sha256&&resource.bytes===pinned.bytes&&(resource.mime===undefined||resource.mime===pinned.mime))) return false;
  return true;
}

export async function restoreStackomaV6Assets(project,{store,validateScene,fetchImpl=globalThis.fetch,error,expectedRevision=project.revision}) {
  if (!canRestoreStackomaV6Asset(project,error)) return false;
  const {assets}=await readStackomaV6Template({validateScene,fetchImpl});
  const hashes=new Set(project.resources.filter(resource=>resource.storage==='local').map(resource=>resource.sha256));
  const known=assets.filter(asset=>hashes.has(asset.sha256)&&STACKOMA_RECOVERY_ASSETS.assets.some(pinned=>
    pinned.sha256===asset.sha256&&pinned.bytes===asset.bytes&&pinned.mime===asset.mime));
  if (!known.length) return false;
  // Restore only verified files from the seed. Keep the saved project revision,
  // including any custom firmware, layout and playground settings.
  const receipt=await store.importArchive(project,known,{validateScene,expectedRevision});
  return {...receipt,recoveredAssetCount:known.length};
}

export async function readStackomaV6ControllerDefinitions({validateScene,fetchImpl=globalThis.fetch}={}) {
  const {project}=await readStackomaV6Template({validateScene,fetchImpl});
  return project.controllers.targets.map(target=>({id:target.id,name:target.name,
    scene:structuredClone(target.id==='primary'?project.scene:target.scene),
    system:structuredClone(target.id==='primary'?project.system:target.system)}));
}

export async function openStackomaV6Example({store,validateScene,fetchImpl=globalThis.fetch}) {
  const previous = await store.load(STACKOMA_EXAMPLE_ID);
  if (previous) return previous;
  const {project,assets}=await readStackomaV6Template({validateScene,fetchImpl});
  try {
    return (await store.importArchive(project,assets,{validateScene,expectedRevision:null})).project;
  } catch(error) {
    if (error.code!=='PROJECT_CONFLICT') throw error;
    const concurrent=await store.load(STACKOMA_EXAMPLE_ID);
    if (!concurrent) throw error;
    return concurrent;
  }
}
