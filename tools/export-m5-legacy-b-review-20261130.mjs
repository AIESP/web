// Frozen wrapper: export the actual existing GPS factory, never a substitute scene.
import {readFile} from 'node:fs/promises';
let source=await readFile(new URL('./export-accessory-review.mjs',import.meta.url),'utf8');
const a="const {createManufacturerModel}=await import(new URL('manufacturer-model.js',platform));";
if(source.split(a).length!==2)throw Error('Shared exporter import hook changed');
source=source.replace(a,a+"\nconst {createGpsUnitModel}=await import(new URL('gps-model.js',platform));");
const b='const model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]},null);';
if(source.split(b).length!==2)throw Error('Shared exporter factory hook changed');
source=source.replace(b,"const model=id==='m5stack-gps-u032-v11'?createGpsUnitModel():createManufacturerModel({id,model:{url:`./assets/${id}/model.json`},controls:[]},null);");
source=source.replaceAll('Actual createManufacturerModel','Actual custom GPS factory or createManufacturerModel');
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
