#!/usr/bin/env node
// Emits a historical browser callback for an explicitly supplied evidence server.
// This does not start a browser, execute the callback, or validate a runtime claim.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),get=k=>{const i=args.indexOf(k);if(i<0||!args[i+1])throw Error(`Required ${k}`);return args[i+1];};
const input=get('--input'),expected=get('--sha256'),base=new URL(get('--base-url')),output=get('--output');
if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Supply an explicit HTTP(S) evidence-server origin without credentials or path');
if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Invalid expected source SHA-256');
const original=readFileSync(input),hash=b=>createHash('sha256').update(b).digest('hex');
if(hash(original)!==expected)throw Error('Historical callback source hash mismatch');
if(input===output)throw Error('Use a separate caller-owned output');
const text=original.toString('utf8'),matches=text.match(/https?:\/\/(?:127\.0\.0\.1|localhost):\d+/g)||[];
const emitted=Buffer.from(text.replace(/https?:\/\/(?:127\.0\.0\.1|localhost):\d+/g,base.origin));
writeFileSync(output,emitted,{flag:'wx'});
console.log(JSON.stringify({status:'CALLBACK_PREPARED_NOT_EXECUTED',originalSha256:hash(original),emittedSha256:hash(emitted),replacedOrigins:matches.length,measurementAndAssertionTextUnchanged:true}));
