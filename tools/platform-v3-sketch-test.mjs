import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {validateParametricModel} from '../web/platform/v3/models/parametric-model.js';
import {partGeometry,createPartPreview} from '../web/platform/v3/models/part-mesh.js';
import {copyParts} from '../web/platform/v3/models/part-placement.js';
import {mergePart,scaledPart,localDimensions} from '../web/platform/v3/models/part-shapes.js';
import {deviceSettings,withMode,withReference} from '../web/platform/v3/models/sketch-draft.js';
import {sketchPose,placeSketch} from '../web/platform/v3/models/sketch-placement.js';
import {sectionBands} from '../web/platform/v3/models/sketch-drawing.js';
import {profileContours,outsideCorners} from '../web/platform/v3/models/sketch-outline.js';
import {extrusionSettings,extrusionPart} from '../web/platform/v3/models/sketch-profile.js';
import {inspectTriangles,sketchStl} from '../web/platform/v3/models/sketch-stl.js';
import {convertStlMesh} from '../web/platform/v3/models/mesh-stl.js';
import {createProject} from '../web/platform/v3/project.js';
import {createProjectStore} from '../web/platform/v3/project-storage.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {buildProjectShare,readProjectShare} from '../web/platform/v3/project-sharing.js';

const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,a+' does not match '+b);
const base={outline:'rectangle',mode:'solid',widthMm:90,heightMm:40,depthMm:12};
const cut={diameterMm:3.2,xMm:23,yMm:6,mirrorX:true,mirrorY:true};
const tray={...base,mode:'tray',cornerMm:2,wallMm:2,floorMm:1.5,holes:[cut]};
const polygon={outline:'polygon',mode:'solid',pointsMm:[[0,0],[50,0],[50,20],[32,20],[32,30],[0,30]],depthMm:2};
const shape=settings=>({id:'base',...extrusionPart(settings)});
const make=(...parts)=>validateParametricModel({id:'new',name:'Sketch',parts});
const valid=p=>make(p).parts[0];
const invalid={code:'INVALID_PARAMETRIC_MODEL'};
const size=geometry=>{geometry.computeBoundingBox();return geometry.boundingBox.getSize(new THREE.Vector3()).toArray();};
function hit(geometry,x,y){
  const mesh=new THREE.Mesh(geometry);
  try{return new THREE.Raycaster(new THREE.Vector3(x,y,100),new THREE.Vector3(0,0,-1)).intersectObject(mesh)[0]?.point.z??null;}
  finally{mesh.material.dispose();}
}

test('body driven depth, outside width, gap and wall recompute without changing the measured body',()=>{
  const first={...tray,clearanceMm:.5};
  const part=valid(shape(first));
  assert.deepEqual(part.sizeM,[.095,.045,.0135]);
  assert.deepEqual(extrusionSettings(part),first);
  const next=shape({...extrusionSettings(part),wallMm:3,floorMm:2});
  assert.deepEqual(next.sizeM,[.097,.047,.014]);
  assert.deepEqual(size(partGeometry(next)),[97,47,14]);
  assert.match(localDimensions(next,(zh,en)=>en),/Inside 91 × 41 × 12 mm.*Clearance 0.5 mm.*4 × Ø3.2 mm/);
  assert.equal(part.profile.wallMm,2);
});

test('rim, inside floor and holes use one closed skin including aligned bridges and limiting radii',()=>{
  for(const outline of ['rectangle','capsule','ellipse']){
    for(const mode of ['solid','tray','frame']){
      for(const cornerMm of outline==='rectangle'?[0,2,3.1,20]:[0]){
        for(const group of [cut,{...cut,lengthMm:10},{...cut,lengthMm:10,vertical:true}]){
          const p=shape({...base,mode,outline,...(outline==='rectangle'?{cornerMm}:{}),
            ...(mode==='tray'?{floorMm:1.5}:{}),...(mode==='solid'?{}:{wallMm:2}),
            ...(mode==='frame'?{}:{holes:[group]})});
          const g=partGeometry(p),{volumeMm3}=profileContours(p);
          const {volume,triangles}=inspectTriangles(g,volumeMm3);
          assert.ok(triangles.length<1400);
          near(volume,volumeMm3,.01);
          assert.ok(volume>0);
          assert.deepEqual(size(g),[90,40,12]);
          for(const x of [-23,23])for(const y of [-6,6])assert.equal(hit(g,x,y),null);
          assert.equal(hit(g,.1,0),mode==='frame'?null:mode==='tray'?-4.5:6);
          near(hit(g,44,.1),6);
          g.dispose();
        }
      }
    }
  }
});

test('feature playback builds a real solid, an empty pocket, then a drilled floor',()=>{
  const part=shape({...tray,holes:[{diameterMm:4,xMm:0,yMm:0,lengthMm:18}]});
  const before=structuredClone(part);
  for(const step of [1,2,3]){
    const g=partGeometry(part,step);
    if(step===3)assert.equal(hit(g,7,0),null);
    else near(hit(g,7,0),step===1?6:-4.5);
    near(hit(g,0,5),step===1?6:-4.5);
    near(hit(g,0,19),6);
    g.dispose();
  }
  assert.deepEqual(part,before);
});

test('closed free outlines support a concave notch, a scaled sketch and exact mirroring',()=>{
  const part=valid(shape({...polygon,holes:[{diameterMm:3,xMm:-16,yMm:10}]}));
  assert.deepEqual(part.sizeM,[.05,.03,.002]);
  const g=partGeometry(part);
  assert.equal(hit(g,15,11),null);assert.equal(hit(g,-15,8),1);
  assert.equal(hit(g,-16,10),null);
  inspectTriangles(g,profileContours(part).volumeMm3);g.dispose();
  const [mirror]=copyParts(make(part),'base',{mode:'mirror'});
  const g2=partGeometry(mirror);
  assert.equal(hit(g2,-15,11),null);assert.equal(hit(g2,15,8),1);
  assert.equal(hit(g2,16,10),null);g2.dispose();
  assert.equal(part.profile.holes[0].xMm,-16);
  const scaled=valid(scaledPart(part,[2,1.5,2]));
  assert.deepEqual(scaled.sizeM,[.1,.045,.004]);
  assert.deepEqual(scaled.profile.holes[0],{xMm:-32,yMm:15,diameterMm:4.5});
  const changed=extrusionPart({...extrusionSettings(part),widthMm:75});
  assert.deepEqual(changed.sizeM,[.075,.03,.002]);
  assert.equal(hit(partGeometry(changed),18,12),null);
});

test('reject open, self-intersecting or degenerate inputs, impossible walls and cuts at an edge or another hole',()=>{
  for(const settings of [
    {...tray,wallMm:20},{...tray,wallMm:0},{...tray,floorMm:11.95},{...tray,floorMm:null},
    {...tray,cornerMm:20.1},{...tray,clearanceMm:-1},{...tray,clearanceMm:1,widthMm:997},
    {...tray,outline:'ellipse'},{...base,clearanceMm:.4},{...base,widthMm:null},
    {...base,heightMm:0},{...base,wallMm:.5},{...base,mode:'frame',wallMm:2,holes:[cut]},
    {...base,mode:'frame',wallMm:1,floorMm:2},{...base,outline:'polygon'},{...base,operation:'add'},
    {...polygon,pointsMm:[[0,0],[1,1],[1,0],[0,1]]},{...polygon,pointsMm:[[0,0],[1,0],[2,0],[1,1]]},
    {...polygon,pointsMm:[[0,0],[1,1]]},{...polygon,pointsMm:[[0,0],[1,1],[1,Infinity]]},
    {...polygon,holes:[{diameterMm:2,xMm:6,yMm:5,lengthMm:15}]},
    {...tray,holes:[{...cut,xMm:0}]},{...tray,holes:[{...cut,xMm:42.5,lengthMm:8}]},
    {...tray,holes:[{...cut,lengthMm:2}]},{...tray,holes:[{...cut,diameterMm:.1}]},
    {...tray,holes:[{...cut,mirrorY:'yes'}]},{...tray,holes:[{...cut,zMm:3}]},
    {...tray,holes:[cut,{...cut,xMm:-23}]},{...tray,holes:[cut,cut,cut,cut,cut]},
    {...tray,holes:[{...cut,xMm:41.4}]},{...tray,holes:null},{...tray,holes:Array(3)},
  ])assert.throws(()=>shape(settings),invalid,JSON.stringify(settings));
  const p=shape(base);
  assert.throws(()=>valid({...p,profile:{...p.profile,unexpected:true}}),invalid);
  assert.throws(()=>valid({...p,profile:{...p.profile,get holes(){throw Error('getter called');}}}),invalid);
  assert.throws(()=>valid({...p,shape:'box'}),invalid);
  assert.throws(()=>valid({...p,wallM:.005}),invalid);
  assert.doesNotThrow(()=>valid(shape({...tray,holes:[{...cut,xMm:41.39}]})));
});

test('binary STL round-trips through the local loader and fails closed on invalid triangle edges',()=>{
  for(const settings of [tray,polygon,{...base,mode:'frame',outline:'ellipse',wallMm:2}]){
    const p=shape(settings);
    const {bytes,triangleCount,volumeMm3}=sketchStl(p);
    near(profileContours(p).volumeMm3,volumeMm3,.01);
    assert.equal(bytes.byteLength,84+50*triangleCount);
    const glb=convertStlMesh(bytes,{unit:'mm',upAxis:'y-up'});
    assert.equal(new TextDecoder().decode(glb.slice(0,4)),'glTF');
    const g=partGeometry(p);g.index.setX(1,g.index.getX(0));
    assert.throws(()=>inspectTriangles(g,volumeMm3),/Mesh check/);
    g.dispose();
  }
  assert.throws(()=>sketchStl({shape:'box'}),/sketch extrusion/);
});

test('nested sketch revisions invalidate previews without leaking the draft to reads, copies or old shapes',()=>{
  const part=valid(shape(tray));
  const mesh=new THREE.Mesh(partGeometry(part)),saved=mesh.geometry;
  const preview=createPartPreview(()=>{});
  let replaced;
  for(const xMm of [23,32]){
    const p=shape({...tray,holes:[{...cut,xMm}]});
    preview.set(mesh,p);
    preview.draw(()=>{
      assert.notEqual(mesh.geometry,saved);assert.notEqual(mesh.geometry,replaced);
      assert.equal(hit(mesh.geometry,xMm,6),null);
      replaced=mesh.geometry;
    });
    assert.equal(mesh.geometry,saved);
  }
  const plain=valid(mergePart(part,{shape:'box'}));
  assert.equal(Object.hasOwn(plain,'profile'),false);
  assert.deepEqual(valid(mergePart(part,{color:'#ffc933'})).profile,part.profile);
  preview.clear();saved.dispose();mesh.material.dispose();
});

test('saved named dimensions and parent links round-trip through store, ZIP and share without rewriting a legacy part',async t=>{
  const legacy={id:'parent',shape:'box',sizeM:[.02,.01,.004],positionM:[0,0,0],rotation:[0,0,0,1],color:'#ccff22'};
  const model=make(legacy,{...shape({...tray,clearanceMm:.4}),parentId:'parent',finish:'satin'},{...shape(polygon),id:'bracket'});
  assert.equal(JSON.stringify(model.parts[0]),JSON.stringify(legacy));
  const project=createProject({name:'Generic CAD',scene:{schemaVersion:'1',productId:'m5stack-core2'},models:[model]});
  const store=createProjectStore({name:'sketch-test'});t.after(()=>store.dispose?.());
  await store.save(project);
  const loaded=await store.load(project.projectId);
  const {project:zip}=await readProjectZip(await createProjectZip(loaded));
  const url='https://example.com/platform/';
  const shared=readProjectShare(new URLSearchParams(new URL(buildProjectShare(zip,url)).hash.slice(1)).get('project'),url);
  for(const value of [loaded,zip,shared])assert.deepEqual(value.models,[model]);
});

test('toggle the reference without moving a surface and check the actual corner envelope',()=>{
  const initial=deviceSettings([84,54,19.7]);
  assert.ok(!outsideCorners(shape(initial)).length);
  assert.equal(outsideCorners(shape({...initial,cornerMm:14})).length,4);
  const fixed=withReference(initial,false,true);
  assert.equal(fixed.clearanceMm,undefined);
  assert.deepEqual(shape(initial).sizeM,shape(fixed).sizeM);
  assert.deepEqual(shape(initial),shape(withReference(fixed,true,true)));
  const solid=withMode(initial,'solid');
  assert.equal(solid.depthMm,21.3);assert.equal(solid.widthMm,89);
  for(const k of ['wallMm','floorMm','clearanceMm'])assert.ok(!(k in solid));
});

test('offset section follows sampled holes, suppression persists, reactivating revalidates',()=>{
  const p=shape(tray),loops=profileContours(p);
  const spans=y=>loops.holes.flatMap(h=>sectionBands(h.points,y));
  assert.equal(spans(0).length,0);assert.equal(spans(6).length,2);
  for(const [lo,hi] of spans(6))near(hi-lo,cut.diameterMm);
  const disabled={...cut,suppressed:true};
  const stored=valid(shape({...tray,holes:[disabled]}));
  assert.deepEqual(extrusionSettings(stored).holes,[disabled]);assert.equal(profileContours(stored).holes.length,0);
  const blank=sketchStl(shape({...tray,holes:[]}));
  assert.deepEqual(sketchStl(stored).bytes,blank.bytes);
  const narrow={...tray,widthMm:18,holes:[disabled]};
  assert.doesNotThrow(()=>sketchStl(shape(narrow)));
  assert.throws(()=>shape({...narrow,holes:[cut]}),invalid);
  assert.throws(()=>shape({...tray,holes:[{...cut,suppressed:'false'}]}),invalid);
});

test('plane normals are local to the parent and draft updates preserve the placement',()=>{
  const geometry=extrusionPart(tray),original=make(shape(base));
  const project={models:[original]},target={modelId:'new',partId:'base'};
  for(const [i,plane] of ['YZ','XZ','XY'].entries()){
    const result=placeSketch(project,{target,destination:'child',plane,name:'Tray',geometry,color:'#abcdef'},undefined,true);
    const model=validateParametricModel(result.model),next=model.parts[1];
    assert.equal(next.parentId,'base');
    const normal=new THREE.Vector3(0,0,1).applyQuaternion(new THREE.Quaternion().fromArray(next.rotation));
    near(normal.getComponent(i),1);
    const edit=placeSketch({models:[model]},{target:{...target,partId:next.id},destination:'edit',plane:'XY',
      name:'Updated',geometry:extrusionPart({...tray,wallMm:3}),color:'#112345'});
    assert.deepEqual(edit.model.parts[1].rotation,next.rotation);
    assert.deepEqual(edit.model.parts[1].positionM,next.positionM);
  }
  assert.throws(()=>sketchPose(geometry.sizeM,'ZY'));
  assert.equal(original.parts.length,1);
});
