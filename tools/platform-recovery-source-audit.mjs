#!/usr/bin/env node
// Read-only audit against an explicit current integration source tree.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const base=path.resolve(process.argv[2]||''),candidate=path.resolve(process.argv[3]||fileURLToPath(new URL('..',import.meta.url)));
assert.ok(process.argv[2],'Usage: node tools/platform-recovery-source-audit.mjs /path/to/current/integration/repo');
const read=(root,name)=>fs.readFileSync(path.join(root,name),'utf8'),url=(root,name)=>pathToFileURL(path.join(root,name)).href;
const current=(await import(url(base,'web/platform/locales/en.js'))).default,next=(await import(url(candidate,'web/platform/locales/en.js'))).default;
const lost=Object.entries(current).filter(([key,value])=>next[key]!==value).map(([key])=>key);
assert.deepEqual(lost,[],'Candidate must preserve every current English dictionary entry and value.');
const added=Object.keys(next).filter(key=>!Object.hasOwn(current,key));assert.equal(added.length,8,'Only the eight recovery phrases may be added.');
const expectedApp=read(base,'web/platform/app.js')
 .replace("import {capturePageUi,restorePageUi} from './page-ui-state.js';","import {capturePageUi,restorePageUi} from './page-ui-state.js';\nimport {mountPageRecovery} from './page-recovery-ui.js';")
 .replace("onError:()=>toast('浏览器未能自动保存页面，请导出配置备份。',true)","onError:error=>{if(error?.code!=='PAGE_STATE_REVIEW_REQUIRED')toast('浏览器未能自动保存页面，请导出配置备份。',true);}")
 .replace("  if(pageStore){window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});pageRecoveryReady=true;pageAutosave.schedule();}",`  if(pageStore){
    const recovery=mountPageRecovery({statusNode:$('load-status'),menu:$('config-menu'),store:pageStore,snapshot:recoverySnapshot,download,onStatus:message=>{text('load-status',message);toast(message);},onContinue:()=>pageAutosave.schedule()});
    window.addEventListener('pagehide',()=>recovery.dispose(),{once:true});
    window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});pageRecoveryReady=true;pageAutosave.schedule();
  }`);
assert.equal(read(candidate,'web/platform/app.js'),expectedApp,'App must be current source plus exactly the three recovery integration changes.');
const oldState=read(base,'web/platform/page-state.js'),newState=read(candidate,'web/platform/page-state.js');
assert.equal(newState.split('export const MAX_REJECTED_PAGE_ARCHIVE_BYTES')[0],oldState.split('export function createPageStateStore')[0],'Page identity and existing envelope limits must stay current.');
assert.equal(newState.split('export function mountPageAutosave')[1],oldState.split('export function mountPageAutosave')[1],'Existing autosave lifecycle must stay current.');
const {setLocale,t}=await import(url(candidate,'web/platform/i18n.js'));setLocale('en');
const products=JSON.parse(read(base,'web/platform/catalog/products.json')).items,labels=new Set(products.flatMap(p=>[...(p.controls||[]),...(p.interfaces||[])].map(x=>x.name).filter(Boolean)));
assert.deepEqual([...labels].filter(label=>/[\u4e00-\u9fff]/.test(t(label))),[],'Current integration catalog labels must translate with candidate i18n.');setLocale('zh-CN');
// Re-run the integration tree's complete i18n test, reading its current HTML and
// catalog, while importing the candidate dictionary/translator under review.
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'aiesp-recovery-i18n-'));
try{
 const prefix=url(base,'web/platform/'),candidatePrefix=url(candidate,'web/platform/');
 let source=read(base,'tools/platform-i18n-test.mjs').replaceAll('../web/platform/',prefix).replaceAll(prefix+'i18n.js',candidatePrefix+'i18n.js').replaceAll(prefix+'locales/en.js',candidatePrefix+'locales/en.js');
 for(const name of ['firmware-run-ui.js','firmware-history.js']){
  const support=read(base,'web/platform/'+name).replaceAll("'./","'"+prefix).replaceAll(prefix+'i18n.js',candidatePrefix+'i18n.js');
  const target=path.join(temporary,name);fs.writeFileSync(target,support);source=source.replaceAll(prefix+name,pathToFileURL(target).href);
 }
 const entry=path.join(temporary,'current-catalog-i18n-test.mjs');fs.writeFileSync(entry,source);
 const check=spawnSync(process.execPath,['--test',entry],{encoding:'utf8'});process.stdout.write(check.stdout);process.stderr.write(check.stderr);assert.equal(check.status,0,'Current integration i18n suite must pass with candidate translations.');
}finally{fs.rmSync(temporary,{recursive:true,force:true});}
console.log(JSON.stringify({currentSource:base,currentDictionaryEntries:Object.keys(current).length,preservedEntries:Object.keys(current).length,addedRecoveryEntries:added,currentProducts:products.length,currentCatalogLabels:labels.size,appOnlyRecoveryChanges:true,pageStateIdentityAndAutosaveUnchanged:true,currentI18nSuitePassed:true},null,2));
