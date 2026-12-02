import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const opt=n=>{const i=process.argv.indexOf(n);assert.ok(i>=0&&process.argv[i+1],n+' required');return resolve(process.argv[i+1]);};
const evidence=opt('--evidence'),root=opt('--root'),sourceRoot=opt('--source-root');
const digest=b=>createHash('sha256').update(b).digest('hex');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const plan=await read(resolve(evidence,'replay-plan.json')),baseline=await read(resolve(evidence,'baseline-source-receipt.json'));
const source=await readFile(resolve(sourceRoot,'tools/platform-knowledge-test.mjs'),'utf8');assert.equal(digest(source),baseline.commonSources.find(r=>r.path==='tools/platform-knowledge-test.mjs').sha256);
const start=source.indexOf('export function validateKnowledge(record) {'),end=source.indexOf('\n}\n\nconst index =',start)+2;assert.ok(start>=0&&end>start);const original=source.slice(start,end);
const utc=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value)&&Number.isFinite(Date.parse(value));
const actual=new Function('assert','utc',original.replace('export function','return function'))(assert,utc);
function calendar(s){assert.match(s,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);const[y,m,d,h,n,sec]=s.slice(0,19).match(/\d+/g).map(Number);assert.ok(m>=1&&m<=12&&h<24&&n<60&&sec<60);const leap=y%4===0&&(y%100!==0||y%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];assert.ok(d>=1&&d<=days[m-1]);}
function dates(v){if(Array.isArray(v))v.forEach(dates);else if(v&&typeof v==='object')for(const[k,x]of Object.entries(v)){if(['updatedAt','fetchedAt','attemptedAt','generatedAt'].includes(k)&&typeof x==='string')calendar(x);dates(x);}}
const rows=[];
for(const p of plan.products){const raw=await readFile(resolve(root,'web/platform/knowledge/'+p.id+'.json'));assert.equal(digest(raw),p.afterKnowledgeSha256);const k=JSON.parse(raw);assert.equal(actual(k),true);dates(k);rows.push({id:p.id,actualValidateKnowledge:true,explicitCalendar:true});}
for(const s of ['2027-02-30T12:00:00Z','2026-13-01T01:00:00Z','2026-12-02T25:00:00Z','2026-12-02T01:61:00Z','2026-12-02T01:00:61Z','2026-12-02T01:00:00+00:00','2026-12-02'])assert.throws(()=>calendar(s));
console.log(JSON.stringify({sourceSha256:digest(source),actualFunctionTextSha256:digest(original),records:rows.length,rows,explicitUTCCalendarNegativesRejected:7,actualSourceNotModified:true,noBrowserRun:true}));
