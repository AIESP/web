// Model metadata is canonical or explicitly declared by a local catalog URL.
import {readdir,readFile,stat} from 'node:fs/promises';
import {resolve,join,relative,sep,extname} from 'node:path';

export async function catalogModelPaths(sourceWeb){
 const assets=resolve(sourceWeb,'platform/assets'),paths=new Set(),catalog=resolve(sourceWeb,'platform/catalog');
 const collect=value=>{
  if(Array.isArray(value)){value.forEach(collect);return;}
  if(!value||typeof value!=='object')return;
  for(const url of [value.model?.url,value.visual?.modelUrl])if(typeof url==='string'&&/^(?:\.\/)?assets\//.test(url)){
   const name=url.split(/[?#]/)[0];if(extname(name).toLowerCase()!=='.json')continue;
   const path=resolve(sourceWeb,'platform',name);
   if(!path.startsWith(assets+sep))throw Error('Model dependency must stay inside platform/assets.');
   paths.add(path);
  }
  Object.values(value).forEach(collect);
 };
 for(const name of await readdir(catalog).catch(error=>{if(error.code==='ENOENT')return[];throw error;}))if(name.endsWith('.json'))collect(JSON.parse(await readFile(join(catalog,name),'utf8')));
 for(const path of paths)if(!(await stat(path)).isFile())throw Error('Model metadata is not a file: '+relative(assets,path));
 return paths;
}

export async function collectModelPaths({sourceWeb,modelIds}={}){
 const assets=resolve(sourceWeb,'platform/assets'),canonical=[];
 const walk=async directory=>{for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())await walk(path);else if(entry.isFile()&&entry.name==='model.json')canonical.push(path);}};
 await walk(assets);canonical.sort();
 const declared=await catalogModelPaths(sourceWeb),known=new Set(canonical),additional=[...declared].filter(path=>!known.has(path)).sort();
 // Existing canonical consumers/provenance remain the original prefix.
 const paths=[...canonical,...additional];if(modelIds===undefined)return paths;
 const selected=new Set(modelIds),result=paths.filter(path=>selected.has(relative(assets,path).split(sep)[0]));
 for(const id of selected)if(!result.some(path=>relative(assets,path).split(sep)[0]===id))throw Error('Unknown selected model directory: '+id);
 return result;
}
