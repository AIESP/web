import {assertSafeJson, createProject, projectError, validateProject} from './project.js';

const MAX_SHARE_BYTES = 16_384;
const MAX_SHARE_CHARS = Math.ceil(MAX_SHARE_BYTES / 3) * 4;
const shareFields = ['kind','version','name','scene','system','models','resources'];

function verifySource(value, base) {
  if (!value) return;
  let url;
  try { url = new URL(value,base); }
  catch { throw projectError('UNSHAREABLE_RESOURCE','A resource has an invalid URL.'); }
  const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  const credential = [...url.searchParams.keys()].some(key => /(?:auth|token|credential|secret|key|signature|sig|password)/i.test(key));
  if (url.username || url.password || credential || (url.protocol!=='https:' && !(local && url.origin===new URL(base).origin))) {
    throw projectError('UNSHAREABLE_RESOURCE','Use public resource URLs or export a file for private transfer.');
  }
}

export function buildProjectShare(project, baseUrl) {
  validateProject(project);
  if (!project.scene) throw projectError('NO_SCENE','Select a controller before sharing.');
  if (!project.scene.firmware && (project.build?.imported || project.build?.lastBuild)) {
    throw projectError('LOCAL_FIRMWARE','This project uses local firmware. Export a project package with its files.');
  }
  if (project.resources.some(item=>item.storage==='local' && item.type!=='firmware-file')) {
    throw projectError('LOCAL_RESOURCE','This project uses local assets. Export a project package with its files.');
  }
  verifySource(project.scene.firmware?.manifestUrl || project.scene.firmware?.url,baseUrl);
  const resources = project.resources.filter(item=>item.storage==='remote');
  for (const item of resources) verifySource(item.url,baseUrl);
  const value = {kind:'aiesp-project-share',version:1,name:project.name,scene:project.scene,system:project.system,
    ...(project.models?.length?{models:project.models}:{}),resources};
  assertSafeJson(value,{maxBytes:MAX_SHARE_BYTES});
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const code = btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const url = new URL(baseUrl);
  url.searchParams.set('workbench','3');
  url.hash = new URLSearchParams({project:code}).toString();
  return url.href;
}

export function readProjectShare(code,baseUrl) {
  if (typeof code!=='string' || code.length>MAX_SHARE_CHARS || !/^[A-Za-z0-9_-]+$/.test(code)) {
    throw projectError('INVALID_PROJECT_SHARE','Invalid project share link.');
  }
  let value;
  try {
    const raw = atob(code.replaceAll('-','+').replaceAll('_','/'));
    value = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw,character=>character.charCodeAt(0))));
  } catch { throw projectError('INVALID_PROJECT_SHARE','Cannot decode this project share link.'); }
  assertSafeJson(value,{maxBytes:MAX_SHARE_BYTES});
  if (value?.kind!=='aiesp-project-share' || value.version!==1 || Object.keys(value).some(key=>!shareFields.includes(key)) ||
    !Array.isArray(value.resources) || value.resources.some(item=>item.storage!=='remote')) {
    throw projectError('INVALID_PROJECT_SHARE','This project share format is unsupported.');
  }
  verifySource(value.scene?.firmware?.manifestUrl || value.scene?.firmware?.url,baseUrl);
  for (const item of value.resources) verifySource(item.url,baseUrl);
  return createProject({name:value.name,scene:value.scene,system:value.system,models:value.models,resources:value.resources});
}
