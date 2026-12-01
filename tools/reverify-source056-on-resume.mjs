// Run frozen verifier unchanged except outputnamespace; preserve original receipts.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const file=new URL('./verify-accessory-batch56.mjs',import.meta.url),raw=await readFile(file),hash=b=>createHash('sha256').update(b).digest('hex'),cpu=JSON.parse(await readFile(new URL('../docs/platform/evidence/m5stack-base26-proto-k026b/cpu-review.json',import.meta.url)));
assert.equal(hash(raw),cpu.codeSha256['tools/verify-accessory-batch56.mjs']);
let source=raw.toString();const output="`../docs/platform/evidence/${id}/`",replacement="`../docs/platform/evidence/source056-resume-20261128/${id}/`";assert.equal(source.split(output).length,2);source=source.replace(output,replacement).replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from '${new URL(path,file).href}'`).replaceAll('import.meta.url',JSON.stringify(file.href));
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
