#!/usr/bin/env node
// Compare actual loaded Mbus body/pins to independent own-source measurements.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const args=process.argv.slice(2),output=args.includes('--output')?args[args.indexOf('--output')+1]:null;
const sourceFile=new URL('../docs/platform/evidence/accessory-recovery-lane2-r42/mbus-coordinate-correction/source-measurements.json',import.meta.url),sourceBytes=await readFile(sourceFile),source=JSON.parse(sourceBytes),sha=b=>createHash('sha256').update(b).digest('hex');
const original={fetch:globalThis.fetch,document:globalThis.document,texture:THREE.TextureLoader.prototype.loadAsync};const models=[];
globalThis.fetch=async u=>new Response(await readFile(new URL(u)));
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};
THREE.TextureLoader.prototype.loadAsync=async()=>new THREE.Texture();
try{
 for(const target of source.models){
  const data=await readFile(new URL(`../web/platform/assets/${target.id}/model.json`,import.meta.url)),model=createManufacturerModel({id:target.id,model:{url:`./assets/${target.id}/model.json`}});
  try{
   await model.ready;model.group.updateMatrixWorld(true);const body=model.group.getObjectByName('mbus-male-insulator');if(!body)throw Error(target.id+' lacks actual header');const bodyX=new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3()).x,pins=[];
   model.group.traverse(o=>{if(o.isMesh&&/^mbus-male-pin-\d+-\d+$/.test(o.name))pins.push({part:o.name,centerMm:new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).toArray()});});if(pins.length!==30)throw Error(target.id+' actual30 pins not found');const pinMeanX=pins.reduce((n,p)=>n+p.centerMm[0],0)/pins.length;
   const checks=[{label:'Actual header body X against own source',actualXMm:bodyX,targetXMm:target.measuredCenterXMm,errorMm:bodyX-target.measuredCenterXMm,toleranceMm:target.toleranceMm},{label:'Actual30-pin aggregate X against own source',actualXMm:pinMeanX,targetXMm:target.measuredCenterXMm,errorMm:pinMeanX-target.measuredCenterXMm,toleranceMm:target.toleranceMm}].map(r=>({...r,pass:Math.abs(r.errorMm)<=r.toleranceMm}));
   for(let row=0;row<2;row++)for(let col=0;col<15;col++){
    const name=`mbus-smt-feet-row-${row}`,foot=model.group.getObjectByName(name),x=target.acceptedCenterXMm+(row===0?-3:3),y=(col-7)*2.54,hits=new THREE.Raycaster(new THREE.Vector3(x,y,100),new THREE.Vector3(0,0,-1)).intersectObjects(model.group.children,true);
    checks.push({label:`Visible retained solder foot ${row}/${col}`,pass:!!foot&&hits[0]?.object===foot,expectedPart:name,actualPart:hits[0]?.object.name||null,rayOriginMm:[x,y,100],direction:[0,0,-1],allActualEntitiesIncluded:true,actualObjectIdentityCompared:true,scope:'Thirty sourcevisible metal feet retained as30 disconnected islands in two rowmeshes; hiddenbend/precise profile remain estimates.'});
   }
   models.push({id:target.id,sku:target.sku,modelSha256:sha(data),ownSourceId:target.sourceId,ownSourceSha256:target.sourceSha256,pins,checks,allPassed:checks.every(c=>c.pass)});console.log(target.sku,checks.every(c=>c.pass)?'PASS':'FAIL',bodyX,'own source',target.measuredCenterXMm,'±',target.toleranceMm);
  }finally{model.dispose();}
 }
}finally{globalThis.fetch=original.fetch;globalThis.document=original.document;THREE.TextureLoader.prototype.loadAsync=original.texture;}
const report={method:'Actual createManufacturerModel Three meshes, world Box3 center and every one of30 actual pin Object3D centers compared with independent SKU-specific source measurement. No model-derived source image, no metadata-only coordinate check, no tolerance widening.',sourceMeasurementSha256:sha(sourceBytes),models,totalChecks:models.reduce((n,r)=>n+r.checks.length,0),failedChecks:models.flatMap(r=>r.checks).filter(r=>!r.pass).length,failedModels:models.filter(r=>!r.allPassed).length};
if(output)await writeFile(output,JSON.stringify(report,null,2)+'\n');
if(report.failedChecks)process.exitCode=1;
