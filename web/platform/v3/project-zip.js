import {assertSafeJson, importProject, PROJECT_LIMITS, projectError, safeProjectPath} from './project.js';

const MANIFEST_NAME = 'project.json';
const FORMAT = 'aiesp-project-zip';
const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const DESCRIPTOR = 0x08074b50;
const UTF8 = 0x0800;
const STORE = 0;
const DEFLATE = 8;
const MIME = 'application/octet-stream';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
const SHA256 = /^[a-f0-9]{64}$/;
const limits = Object.freeze({
  archiveBytes:128*1024*1024,
  expandedBytes:128*1024*1024,
  assetBytes:64*1024*1024,
  manifestBytes:PROJECT_LIMITS.bytes+512*1024,
  sourceBytes:PROJECT_LIMITS.fileBytes,
  entries:1+PROJECT_LIMITS.files+PROJECT_LIMITS.resources,
  directoryBytes:4*1024*1024,
  nameBytes:1_024,
});
export const PROJECT_ZIP_LIMITS = limits;

const fail = (message, code='INVALID_PROJECT_ZIP') => { throw projectError(code,message); };
const active = signal => {
  if (signal?.aborted) fail('Project archive operation was cancelled.','ARCHIVE_CANCELLED');
};
const asBytes = data => data instanceof Uint8Array ? data :
  data instanceof ArrayBuffer ? new Uint8Array(data) : null;

function decode(data) {
  try { return decoder.decode(data); }
  catch { fail('The project archive contains invalid UTF-8.'); }
}

async function digest(data) {
  if (!globalThis.crypto?.subtle) fail('Project checksums require a secure browser context.','CRYPTO_UNAVAILABLE');
  const value = new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  return Array.from(value,byte=>byte.toString(16).padStart(2,'0')).join('');
}

const crcTable = Uint32Array.from({length:256},(_,base) => {
  let crc=base;
  for (let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1) ? 0xedb88320 : 0);
  return crc;
});
function crc32(data) {
  let crc=0xffffffff;
  for (let index=0;index<data.length;index++) crc=(crc>>>8)^crcTable[(crc^data[index])&255];
  return (crc^0xffffffff)>>>0;
}

function sourcePath(path) {
  safeProjectPath(path);
  // Keep the archive extractable on case-insensitive filesystems and Windows.
  if (path.split('/').some(part => part.trim() !== part || part.endsWith('.') ||
    /[<>"|?*\x7f-\x9f]/u.test(part) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(part))) {
    fail('A project source has a name that cannot be safely extracted on every platform.','INVALID_FILE_PATH');
  }
  return `sources/${path}`;
}

function entryLimit(name) {
  if (name === MANIFEST_NAME) return limits.manifestBytes;
  if (name.startsWith('sources/')) {
    sourcePath(name.slice('sources/'.length));
    return limits.sourceBytes;
  }
  if (name.startsWith('assets/') && SHA256.test(name.slice('assets/'.length))) return limits.assetBytes;
  fail('The archive contains a member outside the project format.');
}

function verifyPaths(names) {
  const files = new Set();
  for (const name of names) {
    const key = name.normalize('NFC').toLowerCase();
    if (files.has(key)) fail('The archive has duplicate or conflicting member names.');
    files.add(key);
  }
  for (const key of files) {
    for (let at=key.indexOf('/'); at!==-1; at=key.indexOf('/',at+1)) {
      if (files.has(key.slice(0,at))) fail('An archive member conflicts with a parent directory.');
    }
  }
}

function referencedAssets(project) {
  const refs = new Map();
  for (const resource of project.resources) {
    if (resource.storage !== 'local') continue;
    const group = refs.get(resource.sha256) || [];
    group.push(resource);
    refs.set(resource.sha256,group);
  }
  return refs;
}

function validMime(mime) {
  return typeof mime === 'string' && mime.length <= 160 &&
    /^[a-z0-9!#$%&'+.^_`~-]+\/[a-z0-9!#$%&'+.^_`~-]+$/i.test(mime);
}

function fields(record, keys) {
  return record && typeof record === 'object' && !Array.isArray(record) &&
    Object.keys(record).length === keys.length && keys.every(key=>Object.hasOwn(record,key));
}

function writeZip(members, signal) {
  if (members.length>limits.entries) fail('The project archive has too many members.','BUNDLE_LIMIT');
  verifyPaths(members.map(member=>member.name));
  const localParts=[];
  const centralParts=[];
  let localLength=0, centralLength=0, expandedLength=0;
  for (const {name,data} of members) {
    active(signal);
    const filename = encoder.encode(name);
    const size = data.byteLength;
    if (filename.length>limits.nameBytes || decode(filename)!==name || size>entryLimit(name)) {
      fail('A project archive member exceeds its format limits.','BUNDLE_LIMIT');
    }
    expandedLength += size;
    if (expandedLength>limits.expandedBytes ||
      localLength+centralLength+30+46+2*filename.length+size+22>limits.archiveBytes) {
      fail('The project archive exceeds its byte budget.','BUNDLE_LIMIT');
    }
    const crc=crc32(data);
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,LOCAL,true);
    local.setUint16(4,20,true);
    local.setUint16(6,UTF8,true);
    local.setUint16(12,33,true); // DOS date 1980-01-01.
    local.setUint32(14,crc,true);
    local.setUint32(18,size,true);
    local.setUint32(22,size,true);
    local.setUint16(26,filename.length,true);

    const central=new DataView(new ArrayBuffer(46));
    central.setUint32(0,CENTRAL,true);
    central.setUint16(4,(3<<8)|20,true); // UNIX creator, ZIP specification 2.0.
    central.setUint16(6,20,true);
    central.setUint16(8,UTF8,true);
    central.setUint16(14,33,true);
    central.setUint32(16,crc,true);
    central.setUint32(20,size,true);
    central.setUint32(24,size,true);
    central.setUint16(28,filename.length,true);
    central.setUint32(38,0o100644<<16,true);
    central.setUint32(42,localLength,true);
    localParts.push(local.buffer,filename,data);
    centralParts.push(central.buffer,filename);
    localLength+=30+filename.length+size;
    centralLength+=46+filename.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,END,true);
  end.setUint16(8,members.length,true);
  end.setUint16(10,members.length,true);
  end.setUint32(12,centralLength,true);
  end.setUint32(16,localLength,true);
  return new Blob([...localParts,...centralParts,end.buffer],{type:'application/zip'});
}

/**
 * Store source text once and package each local project asset by its hash.
 * Shared catalog references stay in the saved project metadata.
 */
export async function createProjectZip(input,{getAsset,forbiddenValues,signal}={}) {
  active(signal);
  const project=importProject(input,{forbiddenValues});
  const members=[];
  const sources=[];
  const assets=[];
  let expanded=0;
  for (const path of Object.keys(project.files).sort()) {
    active(signal);
    const text=project.files[path];
    const data=encoder.encode(text);
    if (decode(data)!==text) fail('A source file cannot be encoded without changing its contents.','INVALID_UTF8');
    sources.push({path,bytes:data.byteLength,sha256:await digest(data)});
    members.push({name:sourcePath(path),data});
    expanded+=data.byteLength;
  }
  const local=referencedAssets(project);
  for (const sha256 of [...local.keys()].sort()) {
    active(signal);
    const resources=local.get(sha256);
    const loaded=await getAsset?.(sha256);
    const data=asBytes(loaded) || asBytes(loaded?.data);
    if (!data) fail('A referenced local project file is missing.','MISSING_ASSET');
    if (data.byteLength>limits.assetBytes || (expanded+=data.byteLength)>limits.expandedBytes) {
      fail('The project archive exceeds its byte budget.','BUNDLE_LIMIT');
    }
    if (resources.some(value=>value.bytes!==undefined && value.bytes!==data.byteLength) || await digest(data)!==sha256) {
      fail('A local project file does not match its checksum.','ASSET_HASH_MISMATCH');
    }
    const type=loaded?.mime ?? resources.find(value=>validMime(value.mime))?.mime;
    assets.push({sha256,bytes:data.byteLength,mime:validMime(type)?type:MIME});
    members.push({name:`assets/${sha256}`,data});
  }
  const manifest={kind:FORMAT,schemaVersion:1,project:{...project,files:{}},sources,assets};
  const data=encoder.encode(JSON.stringify(manifest,null,2)+'\n');
  return writeZip([{name:MANIFEST_NAME,data},...members],signal);
}

export async function isProjectZip(input) {
  const header=typeof Blob!=='undefined' && input instanceof Blob
    ? new Uint8Array(await input.slice(0,4).arrayBuffer()) : asBytes(input);
  if (!header || header.byteLength<4) return false;
  const signature=new DataView(header.buffer,header.byteOffset,4).getUint32(0,true);
  return signature===LOCAL || signature===END || signature===DESCRIPTOR;
}

function readDirectory(bytes, signal) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u16=at=>view.getUint16(at,true);
  const u32=at=>view.getUint32(at,true);
  let end=-1;
  for (let at=bytes.length-22;at>=Math.max(0,bytes.length-65_557);at--) {
    if (u32(at)===END && at+22+u16(at+20)===bytes.length) { end=at; break; }
  }
  if (end<0 || u16(end+4) || u16(end+6) || u16(end+8)!==u16(end+10)) {
    fail('Expected a single-volume ZIP archive.');
  }
  const count=u16(end+10), directory=u32(end+16), directorySize=u32(end+12);
  if (!count || count>limits.entries || directorySize>limits.directoryBytes || directory+directorySize!==end) {
    fail('Invalid project ZIP central directory.');
  }
  let cursor=directory, expandedLength=0;
  const entries=new Map();
  for (let index=0;index<count;index++) {
    active(signal);
    if (cursor+46>end || u32(cursor)!==CENTRAL) fail('Truncated ZIP directory member.');
    const flags=u16(cursor+8), method=u16(cursor+10), crc=u32(cursor+16);
    const packed=u32(cursor+20), size=u32(cursor+24), nameSize=u16(cursor+28);
    const length=46+nameSize+u16(cursor+30)+u16(cursor+32), local=u32(cursor+42);
    const attributes=u32(cursor+38), type=(attributes>>>16)&0xf000;
    if (cursor+length>end || !nameSize || nameSize>limits.nameBytes || u16(cursor+34) ||
      (type && type!==0x8000) || (attributes&0x10) || u16(cursor+6)>20 || (flags&~0x080e) ||
      (method!==STORE && method!==DEFLATE)) {
      fail('ZIP member must be a regular, unencrypted UTF-8 file stored or deflated in ZIP32.');
    }
    const nameBytes=bytes.subarray(cursor+46,cursor+46+nameSize);
    if (!(flags&UTF8) && nameBytes.some(byte=>byte>127)) fail('Non-ASCII ZIP member names must use the UTF-8 flag.');
    const name=decode(nameBytes);
    expandedLength+=size;
    if (size>entryLimit(name) || expandedLength>limits.expandedBytes) {
      fail('ZIP expanded data exceeds the project byte budget.','BUNDLE_LIMIT');
    }
    if (entries.has(name)) fail('The ZIP contains duplicate member names.');
    if (local+30>directory || u32(local)!==LOCAL || u16(local+4)>20 ||
      u16(local+6)!==flags || u16(local+8)!==method || u16(local+26)!==nameSize ||
      (method===STORE && size!==packed) || (method===DEFLATE && packed<1)) {
      fail('ZIP local record does not match its directory.');
    }
    const start=local+30+nameSize+u16(local+28), finish=start+packed;
    if (finish>directory || decode(bytes.subarray(local+30,local+30+nameSize))!==name) {
      fail('ZIP member data or name falls outside its local record.');
    }
    let tail=finish;
    if (flags&8) {
      const at=finish+((finish+4<=directory && u32(finish)===DESCRIPTOR)?4:0);
      tail=at+12;
      if (tail>directory || u32(at)!==crc || u32(at+4)!==packed || u32(at+8)!==size) {
        fail('Invalid ZIP data descriptor.');
      }
      const localFields=[u32(local+14),u32(local+18),u32(local+22)];
      if (localFields.some((value,index)=>value!==0 && value!==[crc,packed,size][index])) {
        fail('ZIP local size metadata disagrees with its data descriptor.');
      }
    } else if (u32(local+14)!==crc || u32(local+18)!==packed || u32(local+22)!==size) {
      fail('ZIP local checksum or size disagrees with its directory.');
    }
    entries.set(name,{name,local,start,finish,tail,size,method,crc});
    cursor+=length;
  }
  if (cursor!==end) fail('Unlisted data in ZIP directory.');
  verifyPaths(entries.keys());
  let next=0;
  for (const entry of [...entries.values()].sort((a,b)=>a.local-b.local)) {
    if (entry.local!==next) fail('Overlapping ZIP members or unlisted archive data.');
    next=entry.tail;
  }
  if (next!==directory || !entries.has(MANIFEST_NAME)) fail('The project ZIP manifest or directory is incomplete.');
  return entries;
}

async function inflate(packed, size, signal) {
  let decompressor;
  try { decompressor=new DecompressionStream('deflate-raw'); }
  catch { fail('This browser cannot read deflated ZIP entries.','ZIP_DEFLATE_UNAVAILABLE'); }
  const reader=new Blob([packed]).stream().pipeThrough(decompressor).getReader();
  const cancel=()=>{ void reader.cancel().catch(()=>{}); };
  const output=new Uint8Array(size);
  let used=0;
  signal?.addEventListener('abort',cancel,{once:true});
  try {
    for (;;) {
      active(signal);
      const {value,done}=await reader.read();
      active(signal);
      if (done) break;
      if (used+value.length>size) fail('ZIP expansion exceeds its declared member size.');
      output.set(value,used);
      used+=value.length;
    }
  } catch (error) {
    if (error?.code) throw error;
    fail('A deflated ZIP member could not be decoded.');
  } finally {
    signal?.removeEventListener('abort',cancel);
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  if (used!==size) fail('A deflated ZIP member has the wrong expanded size.');
  return output;
}

async function payload(bytes,entry,signal) {
  active(signal);
  const packed=bytes.subarray(entry.start,entry.finish);
  const data=entry.method===STORE ? packed : await inflate(packed,entry.size,signal);
  if (crc32(data)!==entry.crc) fail('ZIP member CRC-32 mismatch.');
  return data;
}

/**
 * Validate all members and hashes before returning data for an atomic store
 * transaction. The archive is never extracted to the host filesystem.
 */
export async function readProjectZip(input,{validateScene,forbiddenValues,signal}={}) {
  active(signal);
  const isBlob=typeof Blob!=='undefined' && input instanceof Blob;
  const byteLength=isBlob ? input.size : asBytes(input)?.byteLength;
  if (!byteLength || byteLength<22 || byteLength>limits.archiveBytes) {
    fail('Project ZIP size is outside its archive byte budget.','BUNDLE_LIMIT');
  }
  const bytes=isBlob ? new Uint8Array(await input.arrayBuffer()) : new Uint8Array(asBytes(input));
  active(signal);
  const entries=readDirectory(bytes,signal);
  const raw=decode(await payload(bytes,entries.get(MANIFEST_NAME),signal));
  let manifest;
  try { manifest=JSON.parse(raw); } catch { fail('Invalid project ZIP manifest JSON.'); }
  assertSafeJson(manifest,{maxBytes:limits.manifestBytes});
  if (!fields(manifest,['kind','schemaVersion','project','sources','assets']) ||
    manifest.kind!==FORMAT || manifest.schemaVersion!==1 ||
    !Array.isArray(manifest.sources) || manifest.sources.length>PROJECT_LIMITS.files ||
    !Array.isArray(manifest.assets) || manifest.assets.length>PROJECT_LIMITS.resources) {
    fail('Unsupported or invalid project ZIP manifest.');
  }
  const options={validateScene,forbiddenValues};
  const project=importProject(manifest.project,options);
  if (Object.keys(project.files).length) fail('ZIP project sources belong in individual files.');
  const local=referencedAssets(project);
  const wanted=new Map();
  function expect(name,item) {
    const entry=entries.get(name);
    if (!entry || wanted.has(name) || item.bytes!==entry.size || !SHA256.test(item.sha256)) {
      fail('ZIP project membership or size differs from the manifest.');
    }
    wanted.set(name,entry);
  }
  for (const item of manifest.sources) {
    if (!fields(item,['path','sha256','bytes'])) fail('Invalid source member record.');
    expect(sourcePath(item.path),item);
  }
  for (const item of manifest.assets) {
    if (!fields(item,['sha256','bytes','mime']) || !local.has(item.sha256) || !validMime(item.mime) ||
      local.get(item.sha256).some(value=>value.bytes!==undefined && value.bytes!==item.bytes)) {
      fail('Invalid or unrelated local asset member record.');
    }
    expect(`assets/${item.sha256}`,item);
  }
  if (wanted.size+1!==entries.size || manifest.assets.length!==local.size) {
    fail('Project ZIP does not contain exactly its declared sources and assets.');
  }
  const files=[];
  const assets=[];
  async function verified(name,sha256) {
    const data=await payload(bytes,wanted.get(name),signal);
    if (await digest(data)!==sha256) fail('Project ZIP member SHA-256 mismatch.','ARCHIVE_HASH_MISMATCH');
    active(signal);
    return data;
  }
  for (const item of manifest.sources) files.push([item.path,decode(await verified(sourcePath(item.path),item.sha256))]);
  for (const item of manifest.assets) {
    assets.push({...item,data:await verified(`assets/${item.sha256}`,item.sha256)});
  }
  const restored=importProject({...project,files:Object.fromEntries(files)},options);
  return {project:restored,assets};
}
