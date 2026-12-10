import {projectError} from '../../project.js';
import {PROJECT_ZIP_LIMITS,readProjectZip} from '../../project-zip.js';

const PROJECT_ID = 'example-stackoma-v6';
const ARCHIVE = new URL('./stackoma-v6.aiesp.zip',import.meta.url);

export async function openStackomaV6Example({store,validateScene,fetchImpl=globalThis.fetch}) {
  const previous = await store.load(PROJECT_ID);
  if (previous) return previous;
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
  if (project.projectId!==PROJECT_ID) throw projectError('INVALID_EXAMPLE','The Stackoma V6 project package has the wrong identity.');
  try {
    return (await store.importArchive(project,assets,{validateScene,expectedRevision:null})).project;
  } catch(error) {
    if (error.code!=='PROJECT_CONFLICT') throw error;
    const concurrent=await store.load(PROJECT_ID);
    if (!concurrent) throw error;
    return concurrent;
  }
}
