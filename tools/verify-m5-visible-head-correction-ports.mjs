// Keep original published port-check code and its evidence immutable.
import {readFile} from 'node:fs/promises';
const script=await readFile(new URL('./verify-m5-legacy-port-ownership.mjs',import.meta.url),'utf8');
const hook="'/legacy-a/port-ownership-check.json'";
if(script.split(hook).length!==2)throw Error('Published port-check output hook changed');
const source=script.replace(hook,"'/head-visible-face-correction/port-ownership-check.json'");
// A real temporary sibling module preserves relative imports and the checker body.
const {writeFile,unlink}=await import('node:fs/promises');
const target=new URL('./.visible-head-port-check.tmp.mjs',import.meta.url);
try{await writeFile(target,source);await import(target.href);}finally{await unlink(target);}
