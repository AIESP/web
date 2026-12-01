#!/usr/bin/env node
// Actual loader and complete-entity first-hit checks. No guessed cable anchors.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as T from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const id='m5stack-atomic-poe-base-a091',args=process.argv.slice(2),out=args.includes('--output')?args[args.indexOf('--output')+1]:null;
const bytes=await readFile(new URL('../web/platform/assets/'+id+'/model.json',import.meta.url)),meta=JSON.parse(bytes),checks=[];
const save={fetch:globalThis.fetch,document:globalThis.document,texture:T.TextureLoader.prototype.loadAsync};
globalThis.fetch=async u=>new Response(await readFile(new URL(u)));globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},measureText:()=>({width:10})})})};T.TextureLoader.prototype.loadAsync=async()=>new T.Texture();
let model,foreign;
const check=(pass,label,detail={})=>checks.push({label,pass:!!pass,...detail});
const ray=(objects,p,d)=>new T.Raycaster(new T.Vector3(...p),new T.Vector3(...d).normalize()).intersectObjects(objects,true);
try{
 model=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});await model.ready;model.group.updateMatrixWorld(true);
 const get=name=>{const p=model.group.getObjectByName(name);assert.ok(p,name);return p;};
 check(model.buttons.length===0&&Object.keys(model.connectors).length===0,'No unimplemented inputs or connected cables');
 check(!!model.group.userData.inspection,'Actual inspection loaded without warning');
 const sourceIds=new Set(meta.provenance.sources.map(s=>s.id));
 for(const p of [...meta.parts,...meta.derivedParts]){check((p.sourceIds||[]).every(s=>sourceIds.has(s)),'Own provenance references '+(p.name||p.id));check(!p.controlId&&!p.encoderId&&p.ledIndex===undefined,'No guest interaction binding '+(p.name||p.id));}
 const size=new T.Box3().setFromObject(model.group).getSize(new T.Vector3()).toArray();check(size.every((x,n)=>Math.abs(x-[24,64,17.5][n])<.005),'Whole actual Box3 agrees source envelope',{actualMm:size,officialMm:[24,64,17.5],toleranceMm:.005,scope:'Drawing envelope only; not physical metrology.'});
 const contact=(name,point,normal)=>{const target=get(name),origin=point.map((v,n)=>v+normal[n]*100),direction=normal.map(v=>-v),h=ray(model.group.children,origin,direction)[0];check(h?.object===target,'Source exposed contact first entity '+name,{originMm:origin,direction,expectedPart:name,actualPart:h?.object.name||null,pointMm:h?.point.toArray()||null,exactObjectIdentity:true,allPhysicalEntitiesIncluded:true});};
 for(const[x,count,first]of[[-7.8,4,-20],[7.8,5,-17.44]])for(let i=0;i<count;i++)contact(`exposed-round-post-${x}-${i}`,[x,first-i*2.56,10.3],[0,0,1]);
 for(let i=0;i<8;i++){const x=(i-3.5)*1.02;contact('rj45-mouth-spring-'+i,[x,32,12.8],[0,1,0]);contact('rj45-back-end-'+i,[x,27.8,.85],[0,0,-1]);}
 for(const x of[-11.4,11.4]){const h=ray(model.group.children,[x,20.3,-100],[0,0,1])[0];check(h?.object===get('source-static-side-tongue-'+x),'Source sidechannel retains own gray static tongue '+x,{actualPart:h?.object.name||null,firstZMm:h?.point.z});}
 // Whole assemblies, including estimatedcarrier, must retain both real bores.
 for(const x of[-8,8])for(const[dx,dy]of[[0,0],[1.8,0],[-1.8,0],[0,1.8],[0,-1.8]]){const h=ray(model.group.children,[x+dx,-12+dy,-100],[0,0,1])[0];check(!h,'Full-entity mountingbore '+[x,dx,dy],{actualPart:h?.object.name||null,pointMm:h?.point.toArray()||null});}
 for(const p of[[1.4,16.2],[-1.8,10.8],[1.8,10.8]]){const h=ray(model.group.children,[...p,-100],[0,0,1])[0];check(h&&h.point.z>=1.6,'Own traced split-hook floor clearance '+p,{actualPart:h?.object.name||null,firstZMm:h?.point.z,scope:'Only observed floorvoid, hiddenfullchannel not verified.'});}
 {const h=ray(model.group.children,[0,16.2,-100],[0,0,1])[0];check(h?.object===get('shell-back-floor')&&Math.abs(h.point.z)<.005,'Source central hook tongue remains solid',{sourcePixel:[397,241],firstPart:h?.object.name,firstZMm:h?.point.z});}
 for(const p of meta.derivedParts.filter(p=>p.kind==='label'&&p.basis!=='unknown')){
  const label=get(p.id),normal=new T.Vector3(0,0,1).transformDirection(label.matrixWorld),objects=[];model.group.traverse(o=>{if(o.isMesh&&o!==label)objects.push(o);});
  for(const[u,v]of[[0,0],[-.45,0],[.45,0],[0,-.44],[0,.44],[-.44,-.4],[.44,.4]]){const point=label.localToWorld(new T.Vector3(u*p.geometry.sizeMm[0],v*p.geometry.sizeMm[1],0)),h=ray(objects,point.clone().addScaledVector(normal,.1).toArray(),normal.clone().negate().toArray())[0];check(h&&Math.abs(h.distance-.1)<.005,'Source paper actual support '+p.id+' '+u+','+v,{actualPart:h?.object.name||null,gapMm:h?h.distance-.1:null,allOtherPhysicalEntitiesIncluded:true});}
 }
 const shells=new Set(model.group.userData.shellMeshes||[]),nonshell=[];model.group.traverse(o=>{if(o.isMesh&&!shells.has(o))nonshell.push([o,o.material.color.getHex(),o.material.opacity]);});
 for(const shell of shells)applyShellAppearance(shell,{shell:{color:'#d7ab52',opacity:1,finish:'metal'}});
 check(nonshell.every(([o,h,a])=>o.material.color.getHex()===h&&o.material.opacity===a),'Gold preserves paper/contact/PCB/retainer material');
 for(const shell of shells)applyShellAppearance(shell,{shell:{color:'#8456cf',opacity:.36,finish:'plastic'}});
 check(nonshell.every(([o,h,a])=>o.material.color.getHex()===h&&o.material.opacity===a),'Purpleclear preserves paper/contact/PCB/retainer material');
 const board=get('pcb-partial-unknown'),post=get('exposed-round-post--7.8-0'),relative=post.getWorldPosition(new T.Vector3()).sub(board.getWorldPosition(new T.Vector3())),original=post.getWorldPosition(new T.Vector3());model.group.userData.inspection.setProgress(1);model.group.updateMatrixWorld(true);check(post.getWorldPosition(new T.Vector3()).sub(board.getWorldPosition(new T.Vector3())).distanceTo(relative)<1e-9,'Nineposts/partialcarrier rigid in inspection');model.group.userData.inspection.setProgress(0);model.group.updateMatrixWorld(true);check(post.getWorldPosition(new T.Vector3()).distanceTo(original)<1e-9,'Inspection reset exact');
 foreign=createManufacturerModel({id,model:{url:`./assets/${id}/model.json`}});await foreign.ready;foreign.group.position.z=80;foreign.group.updateMatrixWorld(true);const fake=foreign.group.getObjectByName(post.name),h=ray([...model.group.children,...foreign.group.children],[-7.8,-20,200],[0,0,-1])[0];check(h?.object===fake&&h.object.name===post.name&&h.object!==post,'Foreign same-name loaded instance rejected by exact identity',{sameNameNaiveCheckWouldPass:h?.object.name===post.name,foreignFirstHit:h?.object===fake,targetAccepted:h?.object===post,allPhysicalEntitiesIncluded:true});
}finally{foreign?.dispose();model?.dispose();globalThis.fetch=save.fetch;globalThis.document=save.document;T.TextureLoader.prototype.loadAsync=save.texture;}
const report={id,modelSha256:createHash('sha256').update(bytes).digest('hex'),method:'Actual createManufacturerModel+Three fullscene/Object3D identity; only tested zero-thickness label excludes itself in support ray. Textures are decode doubles; separate CPU visual review.',checks,failures:checks.filter(c=>!c.pass)};
if(out)await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(checks.length+' checks, '+report.failures.length+' failures');if(report.failures.length){console.log(JSON.stringify(report.failures,null,2));process.exitCode=1;}
