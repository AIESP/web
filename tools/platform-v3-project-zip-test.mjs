import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {createProject} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip, isProjectZip, PROJECT_ZIP_LIMITS, readProjectZip}
  from '../web/platform/v3/project-zip.js';
import {firmwareZipEntries} from './fixtures/firmware-zip.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');
const encode = value => new TextEncoder().encode(value);
const fixture = ({
  kind:'aiesp-project-zip',
  schemaVersion:1,
  project:createProject({name:'ZIP fixture'}),
  sources:[],
  assets:[],
});
const manifestFile = (value=fixture, options={}) => ({name:'project.json',data:JSON.stringify(value),...options});

test('a full ZIP round-trip preserves source bytes, local firmware aliases, catalog references and project state', async () => {
  const app = Uint8Array.from([0xe9,3,0,1,255,127,49,0]);
  const sha256 = sha(app);
  const input = createProject({
    projectId:'project-zip-fixture',
    name:'闪灯',
    scene:{schemaVersion:'1',productId:'m5stack-stopwatch'},
    files:{'main/主程序.cpp':'\ufeff// 示例\r\nint main() {}\r\n','main/stub.h':''},
    build:{lastBuild:{format:'build',paths:['firmware-build-app']}},
    system:{enabled:true},
    workspace:{mode:'program',tabs:['code','serial']},
    resources:[
      {id:'firmware-build-app',type:'firmware-file',group:'build',storage:'local',path:'app.bin',bytes:app.length,sha256},
      {id:'firmware-import-app',type:'firmware-file',group:'import',storage:'local',path:'copy.bin',bytes:app.length,sha256},
      {id:'catalog-doc',storage:'remote',url:'../knowledge/example.json'},
    ],
  });
  let requests = 0;
  const zip = await createProjectZip(input,{getAsset:async hash => {
    assert.equal(hash,sha256);
    requests++;
    return {data:app,mime:'application/x-esp-firmware'};
  }});
  assert.equal(requests,1);
  assert.equal(zip.type,'application/zip');
  assert.ok(await isProjectZip(zip));
  assert.equal(await isProjectZip(new Blob([JSON.stringify(input)])),false);
  const {project,assets} = await readProjectZip(zip);
  assert.deepEqual(project,input);
  assert.equal(assets.length,1);
  assert.equal(assets[0].bytes,app.length);
  assert.equal(assets[0].mime,'application/x-esp-firmware');
  assert.deepEqual(assets[0].data,app);
  const physical=Buffer.from(await zip.arrayBuffer());
  for (const path of ['project.json','sources/main/主程序.cpp',`assets/${sha256}`]) {
    assert.ok(physical.includes(path),`independent archive member ${path}`);
  }
  assert.equal(physical.includes('"base64"'),false);
});

test('ordinary tools can repack ZIP files using Deflate and data descriptors', async () => {
  const text='// ready\nvoid app_main(void) {}\n';
  const data=encode(text),path='main/main.c';
  const manifest={...fixture,sources:[{path,bytes:data.length,sha256:sha(data)}]};
  // Existing independent fixture writer uses zlib and supports data descriptors.
  const input=firmwareZipEntries([
    manifestFile(manifest,{method:8,descriptor:true}),
    {name:`sources/${path}`,data,method:8,descriptor:true},
  ]);
  const decoded=await readProjectZip(input);
  assert.deepEqual(decoded.project.files,{[path]:text});
  assert.deepEqual(decoded.assets,[]);
});

test('the reader rejects duplicate, traversal, link-like and extra entries', async () => {
  const rejected=[
    [manifestFile(),manifestFile()],
    [manifestFile(),{name:'sources/../../secret',data:'escaped'}],
    [manifestFile(),{name:'sources/AUX.txt',data:'reserved device name'}],
    [manifestFile(),{name:'sources/FILE.h',data:'x'},{name:'sources/file.h',data:'y'}],
    [manifestFile(),{name:'sources/a',data:'x'},{name:'sources/a/child',data:'y'}],
    [manifestFile(),{name:'sources/unlisted.c',data:'unlisted'}],
    [manifestFile(),{name:'assets/../secret',data:'escaped'}],
  ];
  for (const entries of rejected) await assert.rejects(readProjectZip(firmwareZipEntries(entries)));
  const symlink=firmwareZipEntries([manifestFile(undefined,{method:0})]);
  const central=symlink.readUInt32LE(symlink.length-6);
  symlink.writeUInt32LE((0o120777<<16)>>>0,central+38);
  await assert.rejects(readProjectZip(symlink),{code:'INVALID_PROJECT_ZIP'});
});

test('both checksums and the declared expansion limits are enforced', async () => {
  const text='void app_main(void) {}\n',path='main/main.c',data=encode(text);
  const manifest={...fixture,sources:[{path,bytes:data.length,sha256:sha(data)}]};
  const zip=firmwareZipEntries([manifestFile(manifest),{name:`sources/${path}`,data,method:0}]);
  const offset=zip.indexOf(data);
  assert.ok(offset>0);
  const tampered=Buffer.from(zip);
  tampered[offset]^=1;
  await assert.rejects(readProjectZip(tampered),/CRC-32/);
  const wrongSha=firmwareZipEntries([manifestFile(manifest),{
    name:`sources/${path}`,data:encode(text.replace('void app','vold app')),method:0,
  }]);
  await assert.rejects(readProjectZip(wrongSha),{code:'ARCHIVE_HASH_MISMATCH'});

  const declaration=Buffer.from(zip);
  const cd=declaration.readUInt32LE(declaration.length-6);
  const second=cd+46+declaration.readUInt16LE(cd+28);
  declaration.writeUInt32LE(PROJECT_ZIP_LIMITS.sourceBytes+1,second+24);
  await assert.rejects(readProjectZip(declaration),{code:'BUNDLE_LIMIT'});

  const large=encode('x'.repeat(1_024));
  const truncated=firmwareZipEntries([manifestFile(manifest),{name:`sources/${path}`,data:large,method:8}]);
  const start=truncated.readUInt32LE(truncated.length-6);
  const member=start+46+truncated.readUInt16LE(start+28);
  const local=truncated.readUInt32LE(member+42);
  truncated.writeUInt32LE(data.length,member+24);
  truncated.writeUInt32LE(data.length,local+22);
  await assert.rejects(readProjectZip(truncated),/expansion exceeds/);
});

test('missing assets, changed bytes, private values and cancelled reads never yield a project archive', async () => {
  const data=encode('firmware');
  const project=createProject({resources:[{id:'asset',storage:'local',bytes:data.length,sha256:sha(data)}]});
  await assert.rejects(createProjectZip(project),{code:'MISSING_ASSET'});
  await assert.rejects(createProjectZip(project,{getAsset:()=>encode('tampered')}),{code:'ASSET_HASH_MISMATCH'});
  const secret='secret-fixture-value';
  const source=createProject({files:{'main/main.c':secret}});
  await assert.rejects(createProjectZip(source,{forbiddenValues:[secret]}),{code:'FORBIDDEN_DATA'});
  const zip=await createProjectZip(source);
  await assert.rejects(readProjectZip(zip,{forbiddenValues:[secret]}),{code:'FORBIDDEN_DATA'});
  const aborted=AbortSignal.abort();
  await assert.rejects(readProjectZip(zip,{signal:aborted}),{code:'ARCHIVE_CANCELLED'});
});

test('decoded archives restore project and firmware assets in one store operation', async () => {
  const input=encode('local firmware image');
  const sha256=sha(input);
  const project=createProject({
    projectId:'archive-store-roundtrip',
    resources:[{id:'firmware',storage:'local',type:'firmware-file',path:'app.bin',sha256,bytes:input.length}],
    files:{'main/main.c':'void app_main(void) {}\n'},
  });
  const store=createProjectStore({name:'archive-store-fixture',indexedDB:null,quotaBytes:4_096});
  try {
    const {assets}=await readProjectZip(await createProjectZip(project,{getAsset:()=>input}));
    const altered=[{...assets[0],data:assets[0].data.slice()}];
    altered[0].data[0]^=1;
    await assert.rejects(store.importArchive(project,altered),{code:'ASSET_HASH_MISMATCH'});
    assert.equal(await store.load(project.projectId),null);
    assert.equal(await store.getAsset(sha256),null);
    await store.importArchive(project,assets);
    assert.deepEqual(await store.load(project.projectId),project);
    assert.deepEqual(await store.getAsset(sha256),input);
  } finally {
    store.close();
  }
});
