// Real complete-scene first hits, foreign object negatives, UVs and cap support.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {applyShellAppearance} from '../web/platform/shell-appearance.js';
const root=new URL('../',import.meta.url),sha=b=>createHash('sha256').update(b).digest('hex');
const ids=['rgb-u003','pir-u004','angle-u005','hub-u006','button-u027'].map(s=>'m5stack-unit-'+s);
const old={fetch:globalThis.fetch,document:globalThis.document,load:THREE.TextureLoader.prototype.loadAsync};
const visible=h=>{for(let o=h.object;o;o=o.parent)if(!o.visible)return false;return true;};
try {
  globalThis.fetch=async x=>new Response(await readFile(new URL(x)));
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
  THREE.TextureLoader.prototype.loadAsync=async function(x){const t=new THREE.Texture();t.userData.sourceUrl=new URL(x).href;return t;};
  for(const id of ids){
    const base=new URL('web/platform/assets/'+id+'/',root),bytes=await readFile(new URL('model.json',base)),m=JSON.parse(bytes),p=JSON.parse(await readFile(new URL('legacy-a-visual-recipe.json',base)));
    const make=()=>createManufacturerModel({id,model:{url:'./assets/'+id+'/model.json'},controls:[{id:'button',type:'button'}]},null),a=make(),b=make();
    try {
      await Promise.all([a.ready,b.ready]);
      const scene=new THREE.Group(),outer=new THREE.Group(),inner=new THREE.Group();
      outer.position.set(9,-7,3);outer.rotation.set(.3,-.2,.4);inner.position.set(4,8,-2);inner.rotation.set(-.2,.4,-.1);scene.add(outer,b.group);outer.add(inner);inner.add(a.group);b.group.matrixAutoUpdate=false;
      const face=a.parts['rear-head-source-visible-face'],cap=a.parts['rear-head-shallow-detail'],foreign=b.parts[face.name];assert.ok(face?.isMesh&&cap?.isMesh&&foreign?.isMesh);
      const spec=p.additionalDerivedParts.find(x=>x.id===face.name),capSpec=p.additionalDerivedParts.find(x=>x.id===cap.name),source=p.newSources.find(s=>s.id==='legacy-a-back-photo');
      assert.equal(face.userData.stickerSurface,false);assert.ok(!a.group.userData.shellMeshes.includes(face)&&!a.group.userData.shellMeshes.includes(cap));const textureUrl=new URL(face.material.map.userData.sourceUrl),expectedUrl=new URL(source.archiveName,base);assert.equal(textureUrl.pathname,expectedUrl.pathname);assert.equal(textureUrl.searchParams.get('sha256'),source.sha256);assert.equal(capSpec.geometry.holesMm.length,0);
      const uv=face.geometry.getAttribute('uv'),pos=face.geometry.getAttribute('position'),g=spec.geometry,fit=JSON.parse(await readFile(new URL('docs/platform/evidence/'+id+'/head-visible-face-correction/source-head-fit.json',root)));
      const [w,h]=fit.fit.sourcePixels,[cx,cy]=fit.fit.fit.centerPixels,s=fit.mappingPixelsPerMm;
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),px=cx-s*x,py=cy-s*y;
        assert.ok(Math.abs(uv.getX(i)-px/w)<1e-6&&Math.abs(uv.getY(i)-(1-py/h))<1e-6);
        assert.ok(Math.hypot(px-cx,py-cy)<=Math.min(...fit.fit.fit.axesPixels)/2-1.499);
      }
      const rows=[],supports=[],relative=[];let expectedRelative;
      const radius=fit.mappedRadiusMm,points=[[0,0],...Array.from({length:8},(_,i)=>[radius*.72*Math.cos(i*Math.PI/4),radius*.72*Math.sin(i*Math.PI/4)])];
      const first=(point,n)=>new THREE.Raycaster(point.clone().addScaledVector(n,.5),n.clone().negate(),0,20).intersectObject(scene,true).find(visible);
      for(const progress of [0,.5,1,0]){
        a.group.userData.inspection.setProgress(progress);b.group.userData.inspection.setProgress(progress);scene.updateMatrixWorld(true);
        const rel=cap.matrixWorld.clone().invert().multiply(face.matrixWorld).toArray();
        if(!expectedRelative)expectedRelative=rel;else rel.forEach((v,i)=>assert.ok(Math.abs(v-expectedRelative[i])<1e-10));
        relative.push({progress,matrix:rel});
        for(const [x,y]of points){
          const point=face.localToWorld(new THREE.Vector3(x,y,0)),n=new THREE.Vector3(0,0,-1).transformDirection(face.matrixWorld);
          b.group.matrix.copy(a.group.matrixWorld);b.group.matrix.elements[12]+=1000;scene.updateMatrixWorld(true);
          assert.equal(first(point,n)?.object,face,'own source face must be actual whole-scene nearest object');
          const support=new THREE.Raycaster(point.clone().addScaledVector(n,-.001),n.clone().negate(),0,.02).intersectObject(scene,true).find(visible);assert.equal(support?.object,cap);assert.ok(Math.abs(support.distance-.009)<1e-6);
          supports.push({progress,xyMm:[x,y],exactCapSupport:true,gapMm:support.distance});
          b.group.matrix.copy(a.group.matrixWorld);for(let i=0;i<3;i++)b.group.matrix.elements[12+i]+=.2*n.getComponent(i);scene.updateMatrixWorld(true);
          const hit=first(point,n);assert.equal(hit?.object,foreign);assert.notEqual(hit.object,face);assert.equal(hit.object.name,face.name);
          rows.push({progress,xyMm:[x,y],ownWholeSceneFirstExactObject:true,closerForeignFirstExactObject:true,sameNameWouldFalselyAccept:true});
        }
      }
      const material=[];
      for(const preset of ['original','gold','purple-clear']){const before=face.material,map=face.material.map;applyShellAppearance(a.group,{preset});assert.equal(face.material,before);assert.equal(face.material.map,map);material.push({preset,sourceFaceMaterialAndMapPreserved:true});}
      const gp=cap.geometry.getAttribute('position'),ix=cap.geometry.getIndex(),v=i=>new THREE.Vector3(gp.getX(i),gp.getY(i),gp.getZ(i));let volume=0;
      for(let i=0;i<(ix?.count??gp.count);i+=3){const [u,vv,z]=[0,1,2].map(k=>v(ix?ix.getX(i+k):i+k));volume+=u.dot(vv.clone().cross(z))/6;}
      const loop=capSpec.geometry.outlineMm,area=Math.abs(loop.reduce((sum,u,i)=>{const v=loop[(i+1)%loop.length];return sum+u[0]*v[1]-v[0]*u[1];},0))/2,expectedVolume=area*capSpec.geometry.depthMm;assert.ok(volume>0&&Math.abs(volume-expectedVolume)<1e-5);
      const report={schemaVersion:'1',id,modelSha256:sha(bytes),sourceSha256:sha(await readFile(new URL(source.archiveName,base))),geometrySha256:m.artifacts['geometry.bin'],wholeSceneOwnFirstHits:rows.length,closerForeignSameNamedNegatives:rows.length,allPhotoUvVerticesChecked:pos.count,capSupportRays:supports.length,inspectionRelativeTransforms:relative,capSignedVolumeMm3:volume,independentOutlineAreaTimesDepthMm3:expectedVolume,appearance:material,rows,supports,scope:'Actual production loader and complete visible scenes, nested transforms, source-specific projection and physical support of rendering offset. Visual correction only, zero new primary targets, no screw standard/recess geometry or new guest/electrical/GPU/fit claim.'};
      await writeFile(new URL('docs/platform/evidence/'+id+'/head-visible-face-correction/actual-scene-check.json',root),JSON.stringify(report,null,2)+'\n');console.log(id,rows.length+' own/foreign first-hit pairs; full UV/cap/inspection/material checks passed');
    }finally{a.dispose();b.dispose();}
  }
}finally{globalThis.fetch=old.fetch;globalThis.document=old.document;THREE.TextureLoader.prototype.loadAsync=old.load;}
