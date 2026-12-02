import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { checkProductionSections } from './check-wasm-sections.mjs';

function policy(overrides = {}) {
  const env = { ...process.env };
  for (const key of ['RUSTFLAGS', 'CARGO_ENCODED_RUSTFLAGS', 'CARGO_PROFILE_RELEASE_DEBUG', 'CARGO_PROFILE_RELEASE_STRIP']) delete env[key];
  Object.assign(env, overrides);
  return execFileSync('sh', ['-c', '. ./tools/wasm-rustflags.sh; printf "%s\\n%s\\n%s" "$CARGO_PROFILE_RELEASE_DEBUG" "$CARGO_PROFILE_RELEASE_STRIP" "$RUSTFLAGS"'], { env, encoding: 'utf8' }).split('\n');
}
test('unset and empty Cargo debug/strip use production defaults', () => {
  for (const overrides of [{}, { CARGO_PROFILE_RELEASE_DEBUG: '', CARGO_PROFILE_RELEASE_STRIP: '' }]) {
    assert.deepEqual(policy(overrides).slice(0, 2), ['0', 'debuginfo']);
  }
});
test('debug 1/2 and strip overrides remain explicit choices', () => {
  for (const debug of ['1', '2']) {
    assert.deepEqual(policy({ CARGO_PROFILE_RELEASE_DEBUG: debug }).slice(0, 2), [debug, 'none']);
  }
  assert.equal(policy({ CARGO_PROFILE_RELEASE_STRIP: 'none' })[1], 'none');
  assert.equal(policy({ RUSTFLAGS: '' })[2], '');
});
const header = [0, 97, 115, 109, 1, 0, 0, 0];
function moduleWith(...names) {
  return Uint8Array.from([...header, ...names.flatMap(name => [0, name.length + 1, name.length, ...Buffer.from(name)])]);
}
test('production guard accepts name but rejects DWARF, stripped names and malformed WASM', () => {
  assert.equal(checkProductionSections(moduleWith('name')).dwarfAbsent, true);
  for (const debug of ['.debug_info', '.debug_line', '.zdebug_info']) {
    assert.throws(() => checkProductionSections(moduleWith('name', debug)), /DWARF/);
  }
  assert.throws(() => checkProductionSections(moduleWith()), /name section/);
  assert.throws(() => checkProductionSections(Uint8Array.of(0)), WebAssembly.CompileError);
});

// The shared EX154/EX120 defaults stay unchanged; privacy remaps are added only
// by the publishing build and encoded as individual Cargo arguments.
import {encodedProductionRustflags,checkWasmPrivatePaths} from './wasm-path-policy.mjs';
import {mkdtempSync,mkdirSync,symlinkSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const remapFixture={root:'/home/alice/repository with spaces',sysroot:'/home/alice/rust toolchain',env:{HOME:'/home/alice',CARGO_HOME:'/cache/cargo home',RUSTUP_HOME:'/cache/rustup home'}};
const flags=env=>encodedProductionRustflags({...remapFixture,env:{...remapFixture.env,...env}}).split('\x1f');
test('EX154 default and explicit RUSTFLAGS retain their selected compiler flags before mandatory remaps',()=>{
 assert.equal(policy()[2],'-Cllvm-args=-inline-threshold=2000');
 assert.equal(flags({RUSTFLAGS:policy()[2]})[0],'-Cllvm-args=-inline-threshold=2000');
 assert(flags({RUSTFLAGS:''}).every(f=>f.startsWith('--remap-path-prefix=')));
 assert.deepEqual(flags({RUSTFLAGS:' -Copt-level=2\t--cfg example '}).slice(0,3),['-Copt-level=2','--cfg','example']);
 assert.deepEqual(flags({RUSTFLAGS:'ignored',CARGO_ENCODED_RUSTFLAGS:'--cfg\x1fvalue with spaces'}).slice(0,2),['--cfg','value with spaces']);
 assert(flags({RUSTFLAGS:'ignored',CARGO_ENCODED_RUSTFLAGS:''}).every(f=>f.startsWith('--remap-path-prefix=')));
});
test('home, repository, Cargo, rustup and rust-src remaps stay whole with spaces and specific rules win',()=>{
 const actual=flags({RUSTFLAGS:''});
 for(const expected of ['--remap-path-prefix='+remapFixture.env.HOME+'=/build/user','--remap-path-prefix=/home/alice/repository with spaces=/src/esp32sim','--remap-path-prefix=/cache/cargo home=/cargo','--remap-path-prefix=/cache/rustup home=/rustup','--remap-path-prefix=/home/alice/rust toolchain=/rustc/sysroot','--remap-path-prefix=/home/alice/rust toolchain/lib/rustlib/src/rust/library=/rustc/library'])assert(actual.includes(expected),expected);
 const source='/home/alice/rust toolchain/lib/rustlib/src/rust/library/core/src/slice/mod.rs',matching=actual.map(f=>f.slice('--remap-path-prefix='.length)).filter(f=>source.startsWith(f.slice(0,f.lastIndexOf('='))));assert(matching.at(-1).endsWith('=/rustc/library'));
 assert.throws(()=>encodedProductionRustflags({...remapFixture,root:'/invalid\x1fpath'}),/Unsupported/);
});
test('symlinked source roots remap the logical and physical names',()=>{
 const scratch=mkdtempSync(join(tmpdir(),'wasm policy spaces '));try{const physical=join(scratch,'physical source'),logical=join(scratch,'logical source');mkdirSync(physical);symlinkSync(physical,logical);const actual=encodedProductionRustflags({...remapFixture,root:logical}).split('\x1f');for(const root of [realpathSync(physical),logical])assert(actual.includes('--remap-path-prefix='+root+'=/src/esp32sim'));assert.throws(()=>checkWasmPrivatePaths(artifactWithData(realpathSync(physical)+'/secret.rs'),{...remapFixture,root:logical}),error=>{assert.equal(error.code,'WASM_PRIVATE_BUILD_PATH');assert(error.findings.some(f=>f.rules.includes('repository-prefix')));return true;});}finally{rmSync(scratch,{recursive:true,force:true});}
});
function artifactWithData(text){const name=Buffer.from('path-probe'),data=Buffer.from(text),payload=Buffer.concat([Buffer.from([name.length]),name,data]);let n=payload.length;const length=[];do{let b=n&127;n>>>=7;if(n)b|=128;length.push(b);}while(n);return Buffer.concat([Buffer.from(header),Buffer.from([0,...length]),payload]);}
test('actual whole-module scan rejects private paths in data/custom contents without trusting markers',()=>{
 for(const path of ['/home/alice/.rustup/toolchains/stable/library/core.rs','/Users/alice/repo/source.rs','C:\\Users\\alice\\project\\main.rs','/cache/cargo home/registry/src/example.rs',remapFixture.root+'/src/lib.rs',remapFixture.sysroot+'/lib/std.rs']){
  const bytes=artifactWithData('REMAP_OK /src/esp32sim '+path);assert.throws(()=>checkWasmPrivatePaths(bytes,remapFixture),error=>{assert.equal(error.code,'WASM_PRIVATE_BUILD_PATH');assert(error.totalFindings>0);assert(!JSON.stringify(error.findings).includes(path));return true;});
 }
 assert.equal(checkWasmPrivatePaths(artifactWithData('/rustc/library/core/src/slice/mod.rs /src/esp32sim/wasm/src/lib.rs'),remapFixture).matchCount,0);
 assert.throws(()=>checkWasmPrivatePaths(Uint8Array.of(0),remapFixture),WebAssembly.CompileError);
});
