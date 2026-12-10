import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {checkWasmPrivatePaths} from './wasm-path-policy.mjs';

const upstreamModuleHash = '02dc6a4e2fffc013bab08fbb44fa68f501d8303615e9afe4c7d89ad4eedda0d0';
const upstreamWasmHash = '17cfa80eebd8de0291b948496dbffba724b98b489687f8272ca236a7bbf1dd4b';
const sha256 = value => createHash('sha256').update(value).digest('hex');

function productWasm(upstream) {
  if (sha256(upstream) !== upstreamWasmHash) throw new Error('Unexpected Rapier WASM input');
  const bytes = Buffer.from(upstream);
  const uleb = cursor => {
    let value = 0;
    let factor = 1;
    for (let i = 0; i < 5 && cursor.offset < bytes.length; i++) {
      const digit = bytes[cursor.offset++];
      value += (digit & 127) * factor;
      if (!(digit & 128)) return value;
      factor *= 128;
    }
    throw new Error('Invalid section length in Rapier WASM');
  };
  const cursor = {offset: 8};
  let replacements = 0;
  while (cursor.offset < bytes.length) {
    const id = bytes[cursor.offset++];
    const length = uleb(cursor);
    const start = cursor.offset;
    const end = start + length;
    if (end > bytes.length) throw new Error('Truncated Rapier WASM');
    if (id === 11) {
      const data = bytes.toString('latin1', start, end);
      // Upstream embedded these diagnostic source paths in its data section.
      // The replacement has the same length so string pointers and data offsets stay valid.
      for (const match of data.matchAll(/\/home\/[A-Za-z0-9_.-]+(?=\/(?:\.cargo\/registry\/|work\/))/g)) {
        const neutral = '/build'.padEnd(match[0].length, '_');
        bytes.write(neutral, start + match.index, neutral.length, 'latin1');
        replacements++;
      }
    }
    cursor.offset = end;
  }
  if (replacements !== 229) throw new Error('Unexpected number of Rapier diagnostic paths');
  checkWasmPrivatePaths(bytes);
  return bytes;
}

const upstreamModule = readFileSync(process.argv[2] ?? 0);
if (sha256(upstreamModule) !== upstreamModuleHash) throw new Error('Expected the official rapier3d-compat 0.21.0 ESM bytes');
const source = upstreamModule.toString('utf8');
const inlineWasm = source.match(/["'](AGFzbQEAAAA[A-Za-z0-9+/=]+)["']/)?.[1];
if (!inlineWasm) throw new Error('Rapier package has no embedded WebAssembly');
const wasm = productWasm(Buffer.from(inlineWasm, 'base64'));
const notice = '// AIESP sanitizes diagnostic source paths in the embedded WASM. See VENDOR.json.\n';
process.stdout.write(notice + source.replace(inlineWasm, wasm.toString('base64')).replace(/^\/\/# sourceMappingURL=rapier\.mjs\.map\n$/m, ''));
