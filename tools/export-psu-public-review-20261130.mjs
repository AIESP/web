#!/usr/bin/env node
// Export only explicitly uncalibrated isolated appearance models, in display units.
// This preserves loader geometry/UVs/assembly and does not run a browser or guest.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const args=process.argv.slice(2),arg=name=>args[args.indexOf(name)+1];
if(!args.includes('--repo')||!args.includes('--output')||!args.includes('--ids'))throw Error('Usage: node export-display-review.mjs --repo PATH --output PATH --ids ID,ID');
if(!args.includes('--runtime-repo'))throw Error('Explicit current public runtime checkout required');
const repository=resolve(arg('--repo')),runtime=resolve(arg('--runtime-repo')),output=resolve(arg('--output')),ids=arg('--ids').split(',');
if(!ids.length||ids.length>32||ids.some(id=>!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)))throw Error('Use explicit valid catalog ids, at most32.');
await mkdir(output,{recursive:true});
const platform=pathToFileURL(join(runtime,'web/platform/')),assetPlatform=pathToFileURL(join(repository,'web/platform/'));
const mapAsset=input=>{const u=new URL(input),prefix=new URL('assets/',platform);if(u.protocol!=='file:'||!u.pathname.startsWith(prefix.pathname))throw Error('Only explicit ownasset mapping allowed');return new URL('assets/'+u.pathname.slice(prefix.pathname.length),assetPlatform);};
const THREE=await import(new URL('vendor/three.module.min.js',platform));
const {createSceneProductModel}=await import(new URL('scene-model-factory.js',platform));
const {applyShellAppearance}=await import(new URL('shell-appearance.js',platform));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const originals={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};
const report={schemaVersion:'1',method:'Actual createManufacturerModel mesh/UV/world matrices exported in Node; TextureLoader retains local source paths, CanvasTexture drawing commands retained. Independent Blender Cycles CPU visual review; no browser, shader, texture-sort or 1:1 photo-fit acceptance.',models:[]};
try{
  globalThis.fetch=async input=>{const url=new URL(input);if(url.protocol!=='file:')throw Error('Offline model review accepts file URLs only.');return new Response(await readFile(mapAsset(url)));};
  globalThis.document={createElement(tag){if(tag!=='canvas')throw Error('Unexpected DOM request '+tag);const canvas={width:0,height:0,reviewCommands:[]};const context={fillStyle:'#000000',font:'10px sans-serif',textAlign:'start',textBaseline:'alphabetic',fillRect(x,y,w,h){canvas.reviewCommands.push({type:'fillRect',x,y,w,h,fillStyle:this.fillStyle});},fillText(text,x,y,maxWidth){canvas.reviewCommands.push({type:'fillText',text,x,y,maxWidth,fillStyle:this.fillStyle,font:this.font,textAlign:this.textAlign,textBaseline:this.textBaseline});},measureText(text){return{width:String(text).length*50};}};canvas.getContext=()=>context;return canvas;}};
  THREE.TextureLoader.prototype.loadAsync=async function(input){const url=new URL(input);if(url.protocol!=='file:')throw Error('External texture is not an offline source.');const texture=new THREE.Texture();texture.userData.reviewSourceFile=fileURLToPath(mapAsset(url));return texture;};
  for(const id of ids){
    const folder=join(repository,'web/platform/assets',id),metaBytes=await readFile(join(folder,'model.json')),metadata=JSON.parse(metaBytes),textures=[],textureIds=new Map(),meshIds=new Map();let textureCounter=0;
    for(const f of metadata.provenance.publicConsumerBaseline.files){if(digest(await readFile(join(runtime,f.file)))!==f.sha256)throw Error('Publicconsumer source changed: '+f.file);}
    if(metadata.unit!=='displayUnits')throw Error('Display review requires explicit displayUnits metadata');
    const assets=[];for(const [name,sha256]of Object.entries(metadata.artifacts||{})){const bytes=await readFile(join(folder,name));if(digest(bytes)!==sha256)throw Error(id+'/'+name+' hash differs from model metadata');assets.push({file:name,sha256,bytes:bytes.length});}
    const model=createSceneProductModel({id,model:{url:`./assets/${id}/model.json`,unit:'displayUnits',scaleCalibration:metadata.scaleCalibration},dimensions:null,controls:[]},null,{isolatedPreview:true});
    try{
      await model.ready;model.group.updateMatrixWorld(true);
      const getTexture=texture=>{if(!texture)return null;if(!textureIds.has(texture)){texture.updateMatrix();const textureId=`${id}-texture-${++textureCounter}`,record={id:textureId,flipY:texture.flipY,offset:texture.offset.toArray(),repeat:texture.repeat.toArray(),rotation:texture.rotation,center:texture.center.toArray(),uvMatrix:texture.matrix.toArray()};if(texture.userData.reviewSourceFile)record.sourceFile=texture.userData.reviewSourceFile;else if(texture.image?.reviewCommands)record.canvas={width:texture.image.width,height:texture.image.height,commands:texture.image.reviewCommands};else throw Error('Texture source not preserved for '+id);textures.push(record);textureIds.set(texture,record);}return textureIds.get(texture);};
      const getMaterial=material=>({type:material.type,color:material.color?.toArray()||[1,1,1],roughness:material.roughness??.7,metalness:material.metalness??0,opacity:material.opacity??1,transparent:material.transparent===true,alphaTest:material.alphaTest??0,side:material.side,depthWrite:material.depthWrite,emissive:material.emissive?.toArray()||[0,0,0],emissiveIntensity:material.emissiveIntensity??0,transmission:material.transmission??0,ior:material.ior??1.5,map:getTexture(material.map)});
      const geometry=[],parts=[];
      model.group.traverse(object=>{if(!object.isMesh)return;if(Array.isArray(object.material))throw Error('Multi-material export requires explicit face group handling.');const meshId=`mesh-${parts.length}`,position=object.geometry.getAttribute('position'),normal=object.geometry.getAttribute('normal'),uv=object.geometry.getAttribute('uv'),vertices=[],normals=[],uvs=[];for(let i=0;i<position.count;i++){vertices.push(position.getX(i),position.getY(i),position.getZ(i));if(normal)normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));if(uv)uvs.push(uv.getX(i),uv.getY(i));}const index=object.geometry.getIndex();geometry.push({id:meshId,name:object.name||object.parent?.name||meshId,vertices,normals,uv:uvs,index:index?Array.from(index.array):null});parts.push(object);meshIds.set(object,meshId);});
      const snapshot=()=>{model.group.updateMatrixWorld(true);return parts.map(object=>{let visible=object.visible;for(let p=object.parent;p;p=p.parent)visible&&=p.visible;return{id:meshIds.get(object),name:object.name||object.parent?.name,visible,matrixWorld:object.matrixWorld.toArray(),material:getMaterial(object.material),shell:(model.group.userData.shellMeshes||[]).includes(object),unknown:/unknown/.test(object.name)}});};
      const assembled=snapshot(),bounds=new THREE.Box3().setFromObject(model.group),variants={original:assembled};
      for(const [name,shell]of Object.entries({gold:{color:'#d7ab52',opacity:1,finish:'metal'},'purple-clear':{color:'#8456cf',opacity:.36,finish:'plastic'}})){for(const object of model.group.userData.shellMeshes||[])applyShellAppearance(object,{shell});variants[name]=snapshot();}
      // Restore each exact original shell parameter via a new model is unnecessary:
      // expanded snapshot only needs its transformed assembly; original materials
      // are read from the saved assembled records, never inferred from recolors.
      let expanded=null;if(model.group.userData.inspection){model.group.userData.inspection.setProgress(1);expanded=snapshot().map((part,index)=>({...part,material:assembled[index].material}));model.group.userData.inspection.setProgress(0);}
      const document={schemaVersion:'1',id,modelSha256:digest(metaBytes),sourceModelFile:join(folder,'model.json'),unit:'displayUnits',publicConsumerBaseline:metadata.provenance.publicConsumerBaseline,scaleCalibration:metadata.scaleCalibration,physicalDimensionsMm:null,leadLengthMm:null,geometry,variants,textures,expanded,boundsDisplayUnits:{min:bounds.min.toArray(),max:bounds.max.toArray()},referencePhotos:metadata.referencePhotos||[],limitations:metadata.limitations||[],assets};
      await writeFile(join(output,id+'.json'),JSON.stringify(document));report.models.push({id,modelSha256:document.modelSha256,meshCount:geometry.length,triangles:geometry.reduce((total,item)=>total+(item.index?.length||item.vertices.length/3)/3,0),textures:textures.length,unknownMeshes:assembled.filter(item=>item.unknown).map(item=>item.name),unit:'displayUnits',scaleCalibration:metadata.scaleCalibration,boundsDisplayUnits:document.boundsDisplayUnits,inspection:!!expanded});console.log(id,geometry.length+' meshes',textures.length+' textures');
    }finally{model.dispose();}
  }
  await writeFile(join(output,'export-receipt.json'),JSON.stringify(report,null,2)+'\n');
}finally{globalThis.fetch=originals.fetch;globalThis.document=originals.document;THREE.TextureLoader.prototype.loadAsync=originals.texture;}
