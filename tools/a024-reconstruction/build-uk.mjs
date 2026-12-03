#!/usr/bin/env node
// Fresh, photo-based estimated geometry. The old normalized binary is never read.
import * as THREE from '../../web/platform/vendor/three.module.min.js';
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const args=process.argv.slice(2),oldRoot=resolve(args[0]||''),out=resolve(args[1]||'');
if(args.length!==2)throw Error('Usage: node tools/a024-reconstruction/build-uk.mjs <read-only-asset-root> <owned-output-dir>');
const id='m5stack-psu-uk-a024-d',hash=b=>createHash('sha256').update(b).digest('hex'),parts=[],buffers=[],sourceIds=['photo-0','photo-2','uk-pin-standard-reference','uk-photo-fit'];let offset=0;
mkdirSync(out,{recursive:true});
function mesh(name,g,color,role='component',sources=sourceIds){
 if(g.index)g=g.toNonIndexed();g.computeVertexNormals();const pos=g.attributes.position,n=g.attributes.normal,v=Buffer.alloc(pos.count*24);
 for(let i=0;i<pos.count;i++)for(let k=0;k<3;k++){v.writeFloatLE(pos.array[i*3+k],i*24+k*4);v.writeFloatLE(n.array[i*3+k],i*24+12+k*4);}
 if(pos.count%3||!Array.from(new Float32Array(v.buffer,v.byteOffset,v.length/4)).every(Number.isFinite))throw Error('Invalid generated mesh');
 parts.push({name,byteOffset:offset,vertexCount:pos.count,color,role,sourceIds:sources});buffers.push(v);offset+=v.length;return parts.at(-1);
}
function rect(w,h,r){const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
function plate(name,w,h,r,z,depth,color,xy=[0,0],role='component',sources=sourceIds){const g=new THREE.ExtrudeGeometry(rect(w,h,r),{depth,bevelEnabled:false,curveSegments:10,steps:1});g.translate(xy[0],xy[1],z);return mesh(name,g,color,role,sources);}
function box(name,size,p,color,sources=sourceIds){const g=new THREE.BoxGeometry(...size);g.translate(...p);return mesh(name,g,color,'component',sources);}
// Long/width98×62mm are the rounded midpoint of the bounded pin-reference fit;
// ±25/±15mm include projection, landmark, cap-depth and revision assumptions.
// Thickness32±12mm is unmeasured, inferred from the two exact UK views.
// Curved outer silhouette follows both exact photographed faces. Shell wall and
// shallow decorative groove depths are explicit estimates, not native CAD.
function groovedFace(name,z,sign){
 const face=rect(88,52,10);
 for(let i=0;i<11;i++)for(const side of [-1,1]){
  const cut=rect(.9,8,.4).getPoints(5).map(p=>new THREE.Vector2(p.x-36+i*7.2,p.y+side*20));
  face.holes.push(new THREE.Path(cut));
 }
 const g=new THREE.ExtrudeGeometry(face,{depth:.35,bevelEnabled:false,curveSegments:10,steps:1});
 if(sign<0)g.scale(1,1,-1);g.translate(0,0,z);mesh(name,g,'#202521','shell');
 plate(name+'-groove-backing',88,52,10,sign>0?14.2:-15.65,1.45,'#151b16',[0,0],'shell');
}
groovedFace('shell-front-photo-envelope',15.65,1);groovedFace('shell-back-photo-envelope',-15.65,-1);
const profiles=[[-16,88,52],[-14,94,58],[-10,97,61],[0,98,62],[10,97,61],[14,94,58],[16,88,52]],verts=[];
function quad(a,b,c,d){for(const q of [a,b,c,a,c,d])verts.push(...q);}
for(let layer=0;layer<profiles.length-1;layer++){
 const [za,wa,ha]=profiles[layer],[zb,wb,hb]=profiles[layer+1],a=rect(wa,ha,10).getPoints(12),b=rect(wb,hb,10).getPoints(12);
 for(let i=0;i<a.length-1;i++){
  const p=a[i],q=a[i+1],r=b[i+1],t=b[i];
  // Lead exit is an intentionally clear, unmeasured aperture around its centre.
  if(layer>=2&&layer<=3&&p.x<-47&&q.x<-47&&Math.min(p.y,q.y)<3.4&&Math.max(p.y,q.y)>-3.4){
   const ys=[Math.min(p.y,q.y),-3.4,3.4,Math.max(p.y,q.y)].sort((x,y)=>x-y),lo=layer===2?-3.4:0,hi=layer===2?0:3.4;
   for(let j=0;j<ys.length-1;j++){
    if(ys[j]===ys[j+1])continue;
    const across=ys[j]>=-3.4&&ys[j+1]<=3.4;
    for(const [z1,z2]of [[za,lo],[lo,hi],[hi,zb]])if(z2>z1&&!(across&&z1===lo&&z2===hi))quad([p.x,ys[j],z1],[p.x,ys[j+1],z1],[t.x,ys[j+1],z2],[t.x,ys[j],z2]);
   }
  }else quad([p.x,p.y,za],[q.x,q.y,za],[r.x,r.y,zb],[t.x,t.y,zb]);
 }
}
const wall=new THREE.BufferGeometry();wall.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));mesh('shell-curved-sidewalls-estimated-empty-interior',wall,'#202521','shell');
// Exact photographed label bytes retained; projection/size are appearance estimates.
const label=plate('photo-nameplate',38,27,1,16.02,.02,'#1e211f',[-22,0],'component',['photo-0']);
label.texture={file:'own-visible-black-nameplate.webp',mode:'decal',projection:'xy',side:'front',boundsMm:[-41,-13.5,-3,13.5],minZMm:16.03,maxZMm:16.05,minNormalZ:.9};
// Attached cap footprint and depth estimated from the same photograph, not a removal claim.
plate('uk-cap-visible-flange',46,42,10,16,2.5,'#171b18',[20,0]);
plate('uk-cap-visible-raised-carrier',40,36,9,18.5,5.5,'#121713',[20,0]);
for(let i=0;i<2;i++){
 const y=(i?1:-1)*11.115;
 box(`uk-visible-insulated-prong-${i}`,[3.975,6.35,9],[10,y,28.5],'#101612');
 box(`uk-visible-metal-tip-${i}`,[3.975,6.35,8.7],[10,y,37.35],'#b8b7aa');
}
box('uk-visible-third-black-post',[7.925,3.975,22.73],[32.23,0,35.365],'#111713');
// Cable diameter/length and arrangement are explicitly unmeasured appearance estimates.
const points=[[-48,0,0],[-62,0,-3],[-80,12,-5]];
for(let k=0;k<4;k++)for(let i=0;i<=32;i++){const t=i/32*Math.PI*2;points.push([-117+36*Math.cos(t),-14-4*k+19*Math.sin(t),-5-k*.35]);}
points.push([-90,-42,-6],[-95,-56,-6.2]);
const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),false,'centripetal');mesh('lead-display-layout-length-unmeasured',new THREE.TubeGeometry(curve,560,1.8,10,false),'#171c18','component',['photo-0','photo-2']);
for(let i=0;i<5;i++){const g=new THREE.CylinderGeometry(3.4-i*.25,3.4-i*.25,1.4,24);g.rotateZ(Math.PI/2);g.translate(-50.5-i*2.0,0,0);mesh(`lead-strain-relief-${i}`,g,'#131914','component',['photo-0','photo-2']);}
plate('dc-heatshrink-visible-envelope',10.2,5.2,1.3,-8,7.4,'#151c17',[-95,-56],'component',['photo-1','photo-2']);
const end=rect(10.2,5.2,1.3);for(const x of [-2.5,2.5]){const h=new THREE.Path();h.absarc(x,0,1.75,0,Math.PI*2,true);end.holes.push(h);}
const plug=new THREE.ExtrudeGeometry(end,{depth:6,bevelEnabled:false,curveSegments:24,steps:1});plug.translate(-95,-56,0);mesh('dc-xt30u-visible-open-shell',plug,'#f2c020','component',['photo-1','amass-xt30u-reference']);
for(let i=0;i<2;i++){
 const r=new THREE.Shape();r.absarc(0,0,1.73,0,Math.PI*2,false);const h=new THREE.Path();h.absarc(0,0,1.43,0,Math.PI*2,true);r.holes.push(h);const g=new THREE.ExtrudeGeometry(r,{depth:.5,bevelEnabled:false,curveSegments:24});g.translate(-95+(i?2.5:-2.5),-56,5.45);mesh(`dc-visible-metal-rim-${i}`,g,'#bd9d42','component',['photo-1']);
}
const binary=Buffer.concat(buffers),packed=gzipSync(binary,{level:6,mtime:0}),binaryName='geometry-photo-estimated.bin.gz';writeFileSync(join(out,binaryName),packed);
const old=JSON.parse(readFileSync(join(oldRoot,id,'model.json'))),sources=old.provenance.sources.filter(x=>['photo-0','photo-1','photo-2','exact-retailer','official-shop','manufacturer-ean','historical-photo'].includes(x.id));
sources.push({id:'uk-pin-standard-reference',kind:'standard-geometry-reference',title:'BS1363 pin geometry in a manufacturer-hosted Intertek report; no A024 certification claim',url:'https://www.globtek.info/certs/GT-43007%20Interchangeable/cETLus-REPORT-GT-43007%20UL1310%20Sixth%20Edition%20May%2030%202014%20CSA%20C22.2%20No.223-M91.pdf',sha256:'18dd92bbecf816d2288e6b654596a18347f18a231e5961927c699148396d5ebd',page:16,printedPage:22,scope:'Standard-reference hypothesis only; exact M5 manufactured dimensions not verified.'},{id:'amass-xt30u-reference',kind:'manufacturer-drawing',title:'AMASS authored XT30U-F drawing, distributor-hosted',url:'https://www.micros.com.pl/mediaserver/Z_XT30U-F_AMASS_0001.pdf',sha256:'02561197cd62420a5db5f1a20dd2ee96a79f78cd57a58da230a0a602ece505aa',bytes:239051,scope:'Photograph marking matches XT30U-F. Drawing numbers5.2/10.2/5.0/12.4; millimetre interpretation is explicit conventional-unit hypothesis because this sheet omits unit label. No electrical permissions inferred.'},{id:'uk-photo-fit',kind:'reconstruction-analysis',title:'Bounded camera fit with manual landmarks',artifact:'uk-photo-fit.json',scope:'Estimated-mm visual reconstruction. Not physical fit, plug compliance, cable length or hidden topology calibration.'});
const estimation={status:'estimated-mm',method:'New procedural geometry from exact UK photographs and a bounded pin-standard-reference hypothesis. No old normalized geometry is rescaled or relabelled.',bodySizeMm:[98,62,32],bodyEstimatedUncertaintyMm:[25,15,12],uncertaintyMeaning:"Plausibility estimates for appearance, not guaranteed error bounds, manufacturing tolerances or statistical confidence intervals.",fitShellLongRangeMm:[81.48548157784253,115.0221290127669],fitShellWidthRangeMm:[56.582152766353374,65.92187709327834],fitRmsPixels:4.850533514949059,fitMaxPixels:11.292427247837864,capDepthMm:{estimate:8,range:[6,12]},leadDiameterMm:{estimate:3.6,range:[2.5,5]},leadLengthMm:null,displayPathLengthMm:curve.getLength(),leadLayout:'Display arrangement only; actual free length and bends unknown.',wallThicknessMm:{estimate:1.8,range:[.8,3]},hiddenInternalStructure:'Not reconstructed. No PCB, transformer, contact assignment, polarity, insulation or safety topology is invented.',electricalPermissions:'none',revision:'NH121500E12V1.5A exact retailer photograph; historical official1A poster remains a distinct unresolved revision. Current shipment and manufacture date unknown.',warningZh:'照片估算外观：外壳98×62×32mm，估计误差±25/15/12mm；线长未知。仅对应NH121500E照片版次，不用于插合、制造或供电判断。'};
const samples=[];for(const x of [-2.5,2.5])for(const [dx,dy]of [[0,0],[.9,0],[-.9,0],[0,.9],[0,-.9]])samples.push([-95+x+dx,-56+dy,6.08]);
const model={schemaVersion:1,id,unit:'mm',strideFloats:6,binary:binaryName,binaryCompression:'gzip',dimensions:null,parts,derivedParts:[],connectorAnchors:[{id:'dc-output-photo',type:'XT30U-F-photo-estimate',parentPart:'dc-xt30u-visible-open-shell',positionMm:[-95,-56,6.08],normal:[0,0,1],tangent:[1,0,0],mouthViewSamplesMm:samples,sourceIds:['photo-1','amass-xt30u-reference'],allowConnections:false,pin1Verified3d:false,positionStatus:'Unmeasured free-lead display pose; absolute placement not calibrated',scaleEstimatedUncertaintyMm:[25,15,12],normalEvidence:'Outward from the two photographed front openings; world orientation is an illustrative free-lead pose.',scope:'Visual mouth frame only. No graph alias, physical socket, polarity or power path.'}],presentation:{bodySizeMm:[98,62,32],inspectionGroups:[{id:'attached-cap-view-separation',parts:parts.filter(p=>p.name.startsWith('uk-')).map(p=>p.name),offsetMm:[25,0,35],sourceIds:['photo-0','photo-2'],notes:'Viewing separation only. Actual cap removability, latches and hidden geometry are unknown.'},{id:'dc-end-view-separation',parts:parts.filter(p=>p.name.startsWith('dc-')).map(p=>p.name),offsetMm:[0,0,25],sourceIds:['photo-1','photo-2'],notes:'Viewing separation only; flexible cable length and end transform are not mechanical calibration.'}],focusTargets:[{id:'dc-output-photo',label:'XT30U-F照片估算端头 · 不允许接线',partId:'dc-xt30u-visible-open-shell'}]},provenance:{visualStatus:'visualPartial',sources,cadStatus:'No exact CAD adopted. Fresh estimated-mm exterior candidate with explicit broad errors and unresolved photographed revision.',estimation,priorInvestigation:{commit:'cd97f2c5cd36f8a1775a3e2f55afa81e0b6c718f',sha256:'935868db5d1d3ce71589404dd11c90e08ccec5adbf7b5876053977f22a09ff64',preservedNegative:'Old displayUnits model remains rejected by normal factory; candidate is not a unit rename.'}},artifacts:{[binaryName]:hash(packed)}};
for(const f of ['own-visible-black-nameplate.webp','reference-photo-0.jpg','reference-photo-1.jpg','reference-photo-2.jpg','reference-historical-photo.jpg']){const b=readFileSync(join(oldRoot,id,f));copyFileSync(join(oldRoot,id,f),join(out,f));model.artifacts[f]=hash(b);}
const parameterTable=[
 {feature:'body-long/width/thickness',estimateMm:[98,62,32],plausibilityRangeMm:[[73,123],[47,77],[20,44]],basis:'Long/width selected within pin-reference fit sweep, expanded for manual landmarks and unproved standard match. Thickness from two exact UK views only.',sourceIds},
 {feature:'body-corner-radius',estimateMm:10,plausibilityRangeMm:[5,16],basis:'Photo silhouette, no measured radius.',sourceIds:['photo-0','photo-2']},
 {feature:'wall-thickness',estimateMm:1.8,plausibilityRangeMm:[.8,3],basis:'Unmeasured modelling allowance; hidden wall construction unknown.',sourceIds:['photo-0','photo-2']},
 {feature:'groove-width/depth/length',estimateMm:[.9,.35,8],plausibilityRangeMm:[[.4,2],[.1,1],[5,14]],countPerEdge:11,basis:'Visible decorative grooves; count/profile approximated, no ventilation or functional role.',sourceIds:['photo-0','photo-2']},
 {feature:'cap-flange-long/width/thickness',estimateMm:[46,42,2.5],plausibilityRangeMm:[[36,56],[34,50],[1,4]],basis:'Attached UK cap appearance; hidden mounting interface and removability unknown.',sourceIds:['photo-0']},
 {feature:'cap-carrier-long/width/depth',estimateMm:[40,36,5.5],plausibilityRangeMm:[[32,48],[28,44],[2,9]],basis:'Photo hypothesis; partly occluded.',sourceIds:['photo-0']},
 {feature:'two-visible-short-prongs-projection/cross-section',estimateMm:[17.7,6.35,3.975],referenceRangeMm:[[17.2,18.2],[6.22,6.48],[3.90,4.05]],basis:'Nominal standard-reference hypothesis. These intervals describe the cited standard drawing, not measurements or compliance of this A024.',sourceIds:['uk-pin-standard-reference','photo-0']},
 {feature:'visible-silver-tip-length',estimateMm:8.7,plausibilityRangeMm:[6,9.2],basis:'Visible metal region;9.2mm is standard-reference maximum, actual part unmeasured.',sourceIds:['uk-pin-standard-reference','photo-0']},
 {feature:'third-visible-black-post-projection/cross-section',estimateMm:[22.73,7.925,3.975],referenceRangeMm:[[22.23,23.23],[7.8,8.05],[3.9,4.05]],basis:'Visible appearance and nominal geometry hypothesis only; no electrical role assigned.',sourceIds:['uk-pin-standard-reference','photo-0']},
 {feature:'prong-layout-short-pitch/row-pitch',estimateMm:[22.23,22.23],referenceRangeMm:[[22.10,22.36],[22.10,22.36]],basis:'Reference standard layout used for camera-fit hypothesis; exact actual standard/fit not verified.',sourceIds:['uk-pin-standard-reference','photo-0']},
 {feature:'lead-diameter/actual-length',estimateMm:[3.6,null],plausibilityRangeMm:[[2.5,5],null],basis:'Diameter photo-estimated; length unknown. Procedural four-loop routing is a display layout, not an actual lead path.',sourceIds:['photo-0','photo-2']},
 {feature:'strain-relief-radius/pitch',estimateMm:[3.4,2],plausibilityRangeMm:[[2.5,5],[1,3]],basis:'Photo exterior approximation; bend limits and hidden grip unknown.',sourceIds:['photo-0','photo-2']},
 {feature:'XT30U-F-front-long/width/mouth-pitch/depth',estimateMm:[10.2,5.2,5,6],plausibilityRangeMm:[[9.5,11],[4.5,6],[4.5,5.5],[4.5,8]],basis:'Exact raised XT30U-F marking. AMASS drawing numbers match; sheet omits unit label, so interpreting these numbers as mm is an explicit conventional-unit hypothesis, not a verified title-block fact.',sourceIds:['photo-1','amass-xt30u-reference']},
 {feature:'XT30U-F-mouth-hole-radius',estimateMm:1.75,plausibilityRangeMm:[1.3,2],basis:'Photographed opening ratio. No hidden socket depth, contact or polarity reconstruction.',sourceIds:['photo-1']},
 {feature:'visible-metal-rim-outer/inner-radius/depth',estimateMm:[1.73,1.43,.5],plausibilityRangeMm:[[1.4,2],[1.1,1.8],[.1,1]],basis:'Only visible gold-coloured rim; not a socket-contact specification.',sourceIds:['photo-1']},
 {feature:'heatshrink-visible-length',estimateMm:7.4,plausibilityRangeMm:[4,15],basis:'Photo exterior approximation; under-wrap structure unknown.',sourceIds:['photo-1','photo-2']},
 {feature:'body/cap/DC-end-display-poses',basis:'Explicit builder coordinates, selected to resemble own photographs. Cable-end free pose and cap separation are viewing arrangements, not attachment calibration.',sourceIds:['photo-0','photo-1','photo-2']}
];
const internalPlan={schemaVersion:1,id,parameterTable,status:'PRIVATE_APPEARANCE_CANDIDATE_ESTIMATED_MM',estimation,rawGeometrySha256:hash(binary),geometryGzipSha256:hash(packed),generator:'tools/a024-reconstruction/build-uk.mjs',sourceGeometryNotRead:true,unknowns:['manufactured dimensions','actual wire length','hidden electronics','polarity and pin1','mechanical mating','current revision'],normalFactoryScope:'Visual candidate only; no runtime, connection or power permissions.',oldInvestigationPreserved:true};
writeFileSync(join(out,'model-plan.json'),JSON.stringify(internalPlan,null,2)+'\n');model.artifacts['model-plan.json']=hash(readFileSync(join(out,'model-plan.json')));
writeFileSync(join(out,'model.json'),JSON.stringify(model,null,2)+'\n');
writeFileSync(join(out,'geometry-build.json'),JSON.stringify({schemaVersion:1,rawBytes:binary.length,rawSha256:hash(binary),gzipBytes:packed.length,gzipSha256:hash(packed),gzipLevel:6,partCount:parts.length,triangles:parts.reduce((a,p)=>a+p.vertexCount/3,0),geometryGeneratedFresh:true,oldGeometryRead:false},null,2)+'\n');
console.log(JSON.stringify({parts:parts.length,triangles:parts.reduce((a,p)=>a+p.vertexCount/3,0),rawBytes:binary.length,gzipBytes:packed.length,modelSha256:hash(readFileSync(join(out,'model.json')))}));
