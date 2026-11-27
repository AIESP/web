// Exercise byte identity and failure cases independently of any Git repository.
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {FixtureStore,bundlePath,relativePath} from './m5-qa-fixtures.mjs';
const source=fileURLToPath(new URL('../',import.meta.url)),store=new FixtureStore(),entries=Object.entries(store.entries);
let checked=0;
for(const [key,row]of entries){assert.equal(store.blob(row.commit,row.path).length,row.bytes,key);checked++;}
for(const path of['../escape','/absolute','x/../y','x//y','x\\y','./x'])assert.throws(()=>relativePath(path));
assert.throws(()=>store.blob('0'.repeat(40),'not-retained.json'),/not retained/);
assert.throws(()=>store.blob('HEAD','not-retained.json'),/provenance/);
const temp=mkdtempSync(join(tmpdir(),'m5-fixture-byte-negative-'));
try{
 const bundle=join(temp,bundlePath);mkdirSync(dirname(bundle),{recursive:true});copyFileSync(join(source,bundlePath),bundle);
 const row=entries.find(([,r])=>r.retainedPath)[1],file=join(temp,row.retainedPath);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,'deliberately changed retained artifact');
 assert.throws(()=>new FixtureStore(temp).blob(row.commit,row.path),/byte\/SHA-256 mismatch/);
 writeFileSync(bundle,'deliberately corrupt bundle');assert.throws(()=>new FixtureStore(temp),/bundle SHA-256 mismatch/);
}finally{rmSync(temp,{recursive:true,force:true});}
console.log(JSON.stringify({historicalFiles:checked,pathGuards:6,missingFixtureRejected:true,mutableRetainedBytesRejected:true,corruptBundleRejected:true}));
