// Current TRMNL-only entry point. Historical 0.3mm receipts remain unchanged.
// Rechecks use adopted after hashes, actual complete runtime focusSamples,
// epsilon0.001mm and connector-visual first-hit semantics; no staged overlay.
import assert from 'node:assert/strict';
import {runSeeedRound02} from './seeed-round02-verify-20261201.mjs';
const opts=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,all)=>i%2===0?[...a,[v.replace(/^--/,''),all[i+1]]]:a,[]));
for(const k of ['source-root','evidence'])assert(opts[k],'Required --'+k);
await runSeeedRound02({sourceRoot:opts['source-root'],evidence:opts.evidence,output:opts.output||'output/seeed-trmnl-round02-check.json',productIds:['seeed-trmnl-75-diy']});
