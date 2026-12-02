#!/usr/bin/env node
// Source-level remapping plus an independent scan of the actual linked artifact.
import {readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
const separator='\x1f',toolRoot=dirname(dirname(fileURLToPath(import.meta.url)));
export function privateBuildRoots({root=toolRoot,sysroot,env=process.env}={}){
 const home=env.HOME||homedir();
 const roots=[];for(const[kind,value]of [['home',home],['cargo',env.CARGO_HOME||resolve(home,'.cargo')],['rustup',env.RUSTUP_HOME||resolve(home,'.rustup')],['repository',root],...(sysroot?[['sysroot',sysroot]]:[])]){const path=resolve(value);roots.push({kind,path});try{const physical=realpathSync(path);if(physical!==path)roots.push({kind,path:physical});}catch(error){if(error.code!=='ENOENT')throw error;}}return roots;
}
export function encodedProductionRustflags({root=toolRoot,sysroot,env=process.env}={}){
 if(!sysroot)throw Error('Production source remapping requires the actual compiler sysroot');
 // Match Cargo's precedence and whitespace splitting, without shell eval/quoting.
 const flags=Object.hasOwn(env,'CARGO_ENCODED_RUSTFLAGS')?(env.CARGO_ENCODED_RUSTFLAGS?env.CARGO_ENCODED_RUSTFLAGS.split(separator):[]):(env.RUSTFLAGS||'').trim().split(/\s+/u).filter(Boolean);
 const virtual={home:'/build/user',cargo:'/cargo',rustup:'/rustup',repository:'/src/esp32sim',sysroot:'/rustc/sysroot'},rules=[];
 for(const{kind,path}of privateBuildRoots({root,sysroot,env}))rules.push({from:path,to:virtual[kind]});
 // rust-src paths from prebuilt std's inlined MIR need their own specific rule.
 for(const from of [resolve(sysroot,'lib/rustlib/src/rust/library'),...rules.filter(r=>r.to===virtual.sysroot).map(r=>resolve(r.from,'lib/rustlib/src/rust/library'))])if(!rules.some(r=>r.from===from&&r.to==='/rustc/library'))rules.push({from,to:'/rustc/library'});
 rules.sort((a,b)=>a.from.length-b.from.length); // rustc: last matching rule wins.
 for(const{from,to}of rules){if(/[\x00-\x1f\x7f]/.test(from)||from==='/')throw Error('Unsupported source-remap root');flags.push('--remap-path-prefix='+from+'='+to);}
 return flags.join(separator);
}
export function checkWasmPrivatePaths(bytes,{root=toolRoot,sysroot,env=process.env}={}){
 new WebAssembly.Module(bytes);
 const body=Buffer.from(bytes),text=body.toString('latin1'),matches=new Map(),add=(offset,rule)=>{if(!matches.has(offset))matches.set(offset,new Set());matches.get(offset).add(rule);};
 // No marker, receipt or remap-string presence can substitute for scanning bytes.
 for(const pattern of [/\/(?:Users|home)\/[A-Za-z0-9_.-]+/g,/[A-Za-z]:[\\/]Users[\\/][^\s\x00\\/]+/g])for(const match of text.matchAll(pattern))add(match.index,'personal-home-path');
 for(const{kind,path}of privateBuildRoots({root,sysroot,env})){if(path==='/')continue;let at=-1;while((at=body.indexOf(path,at+1))!==-1)add(at,kind+'-prefix');}
 const findings=[...matches].sort((a,b)=>a[0]-b[0]).map(([offset,rules])=>({offset,rules:[...rules].sort()}));
 if(findings.length){const error=Error(`WASM contains ${findings.length} private build path occurrence(s)`);error.code='WASM_PRIVATE_BUILD_PATH';error.findings=findings.slice(0,64);error.totalFindings=findings.length;throw error;}
 return{privateBuildPathsAbsent:true,bytes:body.length,matchCount:0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const[command,...args]=process.argv.slice(2);if(command==='flags'&&args.length===2)process.stdout.write(encodedProductionRustflags({root:args[0],sysroot:args[1]}));else if(command==='check'&&args.length>=1&&args.length<=3){const sysroot=args[2]||execFileSync(process.env.RUSTC||'rustc',['--print','sysroot'],{encoding:'utf8'}).trim();console.log(JSON.stringify(checkWasmPrivatePaths(readFileSync(args[0]),{root:args[1]||toolRoot,sysroot})));}else throw Error('Usage: wasm-path-policy.mjs flags <repository> <sysroot> | check <module.wasm> [repository] [sysroot]');}
 catch(error){console.error(JSON.stringify({error:error.message,...(error.code?{code:error.code}:{}),...(error.findings?{totalFindings:error.totalFindings,findings:error.findings}:{})}));process.exitCode=1;}
}
