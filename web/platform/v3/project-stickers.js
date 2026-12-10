import * as THREE from '../vendor/three.module.min.js';
import {createStickerDecal} from '../sticker-view.js';
import {STICKER_LIMITS} from '../sticker-store.js';
import {assertProjectContext, projectError} from './project.js';
import {rasterizeSvgSticker, SVG_STICKER_LIMITS} from './project-svg-sticker.js';

const RESOURCE_TYPE='svg-sticker';
const MIME='image/svg+xml';
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
const FACE_PROBE_LIMIT=8;
const DEFAULT_SURFACE_LIMIT=4;
const MAX_SURFACE_LIMIT=12;
const axisNames=['x','y','z'];
const faces=Object.freeze(axisNames.flatMap((axis, index) =>
  [1,-1].map(sign => {
    const [u,v]=[0,1,2].filter(candidate=>candidate!==index);
    return {face:`${sign===1?'+':'-'}${axis}`,index,sign,u,v};
  }),
));
const fail=(code,message)=>{throw projectError(code,message);};
const active=signal=>{if(signal?.aborted)fail('STICKER_CANCELLED','Sticker task was cancelled.');};
const bound=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const hash=/^[a-f0-9]{64}$/u;

function placement(input) {
  const {part,face,u=.5,v=.5,size=.22,rotation=0}=input||{};
  if (typeof part!=='string'||!part||part.length>240||!faces.some(item=>item.face===face)||
    !bound(u,0,1)||!bound(v,0,1)||!bound(size,.02,1)||!bound(rotation,-180,180)) {
    fail('INVALID_STICKER_PLACEMENT','Choose a listed shell part, face, position and size.');
  }
  return {part,face,u,v,size,rotation};
}

function shellParts(model) {
  const parts=new Map(),duplicates=new Set();
  for (const mesh of model.meshes) {
    if (!mesh.geometry?.getAttribute('position')||!mesh.name||mesh.name.length>240) continue;
    if (parts.has(mesh.name)) { duplicates.add(mesh.name); continue; }
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box=mesh.geometry.boundingBox;
    if (!box||box.isEmpty()||![...box.min,...box.max].every(Number.isFinite)) continue;
    parts.set(mesh.name,{mesh,box});
  }
  for (const part of duplicates) parts.delete(part);
  return parts;
}

// Coordinates are measured in the selected mesh's own space. An actual ray
// intersection provides the decal anchor, including CAD holes and curved faces.
function surfaceAnchor(model, options) {
  const value=shellParts(model).get(options.part);
  if (!value) fail('STICKER_SURFACE_UNAVAILABLE','The selected shell part is not available on this model.');
  const result=findSurfaceAnchor(value,options);
  if (!result) fail('STICKER_SURFACE_MISS','This position has no shell surface. Choose a nearby point or another face.');
  return result;
}

function findSurfaceAnchor(value, options) {
  const {mesh,box}=value;
  const face=faces.find(item=>item.face===options.face);
  const extent=box.getSize(new THREE.Vector3());
  const margin=Math.max(extent.x,extent.y,extent.z,.001);
  const origin=box.getCenter(new THREE.Vector3());
  const normal=new THREE.Vector3().setComponent(face.index,face.sign);
  origin.setComponent(face.index,(face.sign>0?box.max:box.min).getComponent(face.index)+face.sign*margin);
  origin.setComponent(face.u,box.min.getComponent(face.u)+extent.getComponent(face.u)*options.u);
  origin.setComponent(face.v,box.min.getComponent(face.v)+extent.getComponent(face.v)*options.v);
  mesh.updateWorldMatrix(true,false);
  const direction=normal.clone().negate().transformDirection(mesh.matrixWorld);
  const ray=new THREE.Raycaster(mesh.localToWorld(origin),direction);
  const hit=ray.intersectObject(mesh,false).find(result=>result.face?.normal.dot(normal)>.15);
  return hit ? {mesh,anchor:{part:mesh.name,point:mesh.worldToLocal(hit.point.clone()).toArray(),
    normal:hit.face.normal.clone().normalize().toArray()}} : null;
}

function visibleShell(mesh) {
  for (let node=mesh;node;node=node.parent) if (!node.visible) return false;
  return [].concat(mesh.material||[]).some(material=>material.visible!==false && material.opacity!==0);
}

function suggestPlacement(page) {
  const visible=page.filter(([,value])=>visibleShell(value.mesh)).slice(0,2);
  const primaryBudget=visible.length===2 ? FACE_PROBE_LIMIT-2 : FACE_PROBE_LIMIT;
  for (const [index,[part,value]] of visible.entries()) {
    const budget=index===0 ? primaryBudget : FACE_PROBE_LIMIT-primaryBudget;
    const dimensions=value.box.getSize(new THREE.Vector3()).toArray();
    const [broad,side]=[0,1,2].sort((a,b)=>dimensions[a]-dimensions[b]).map(index=>axisNames[index]);
    const samples=[
      [`-${broad}`,.5,.18],[`+${broad}`,.5,.18],
      [`-${broad}`,.5,.5],[`+${broad}`,.5,.5],
      [`+${side}`,.5,.5],[`-${side}`,.5,.5],
      [`-${broad}`,.24,.5],[`+${broad}`,.76,.5],
    ];
    for (const [face,u,v] of samples.slice(0,budget)) {
      const sample={part,face,u,v,size:.18,rotation:0};
      const result=findSurfaceAnchor(value,sample);
      if (result) return sample;
    }
  }
  return null;
}

function surfaceInfo([part,{box}]) {
  return {
    part,bounds:{min:box.min.toArray(),max:box.max.toArray()},
    faces:faces.map(({face,u,v})=>({face,uAxis:axisNames[u],vAxis:axisNames[v]})),
  };
}

function prepareDecal(model, resource, raster, order) {
  const options=placement(resource.placement);
  const {mesh,anchor}=surfaceAnchor(model,options);
  const texture=new THREE.CanvasTexture(raster.canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  let decal;
  try {
    decal=createStickerDecal(mesh,{
      id:resource.id,anchor,aspect:raster.aspect,size:options.size,rotation:options.rotation,x:0,y:0,
    },texture,{order,prefix:'project-sticker'});
    if (!decal.geometry.getAttribute('position').count) {
      fail('STICKER_SURFACE_MISS','The decal does not intersect the selected shell.');
    }
  } catch (error) {
    decal?.geometry.dispose();
    decal?.material.dispose();
    texture.dispose();
    throw error;
  }
  return {mesh,decal,texture,anchor};
}

function destroy(value) {
  value.decal.removeFromParent();
  value.decal.geometry.dispose();
  value.decal.material.dispose();
  value.texture.dispose();
}

/**
 * Project decals draw on the current shell without using the legacy sticker
 * database. The normalized SVG is an ordinary content-addressed project asset.
 */
export function createProjectStickerService({sceneView,controller,store,onChange=()=>{},onError=()=>{}}) {
  const surfaces=sceneView.stickers;
  const mounted=new Map(), candidates=new Map(), errors=new Map();
  let scope=null, signature=null, load=new AbortController(), complete=Promise.resolve(), disposed=false;
  const state=()=>{
    const model=surfaces.surfaceContext(),project=controller.get();
    return project.resources.filter(item=>item.type===RESOURCE_TYPE&&item.productId===model.productId)
      .map(({id,name,sha256,placement})=>({
        id,name,sha256,placement,rendered:mounted.has(id),error:errors.get(id)??null,
      }));
  };
  const draw=()=>{sceneView.refreshOverlayLayout();try{onChange(state());}catch{/* Views do not own project data. */}};

  function refresh() {
    if (disposed) return Promise.resolve();
    const model=surfaces.surfaceContext(),project=controller.get();
    const nextScope=JSON.stringify([project.projectId,model.productId,model.generation]);
    const rows=model.productId===project.scene?.productId
      ? project.resources.filter(item=>item.type===RESOURCE_TYPE&&item.productId===model.productId).slice(0,STICKER_LIMITS.count)
      : [];
    const nextSignature=JSON.stringify([nextScope,rows]);
    if (signature===nextSignature) return complete;
    load.abort();
    load=new AbortController();
    const {signal}=load;
    const available=new Map(rows.map(item=>[item.id,JSON.stringify(item)]));
    for (const [id,value] of mounted) {
      if (scope!==nextScope||value.signature!==available.get(id)) {
        destroy(value);
        mounted.delete(id);
      }
    }
    errors.clear();
    scope=nextScope;
    signature=nextSignature;
    const attach=(row,value)=>{
      if (disposed||signal.aborted) { destroy(value); return; }
      value.mesh.add(value.decal);
      mounted.set(row.id,{...value,signature:available.get(row.id)});
    };
    complete=Promise.all(rows.map(async (row,index)=>{
      if (mounted.has(row.id)) return;
      try {
        const ready=candidates.get(row.id);
        if (ready) { candidates.delete(row.id); attach(row,ready); return; }
        if (!model.meshes.length) return;
        if (row.storage!=='local'||!hash.test(row.sha256)||!bound(row.bytes,1,SVG_STICKER_LIMITS.bytes)) {
          fail('INVALID_STICKER_RESOURCE','The stored sticker resource is malformed.');
        }
        const data=await store.getAsset(row.sha256);
        active(signal);
        if (!data||data.byteLength!==row.bytes) fail('MISSING_STICKER_ASSET','The stored sticker image bytes are unavailable.');
        const raster=await rasterizeSvgSticker(decoder.decode(data),{signal});
        active(signal);
        attach(row,prepareDecal(model,row,raster,40+index));
        draw();
      } catch (error) {
        if (signal.aborted||disposed) return;
        errors.set(row.id,error.code||'STICKER_RENDER_FAILED');
        try { onError(error); } catch {/* Rendering remains independent. */}
      }
    })).then(()=>{if(!disposed&&!signal.aborted)draw();});
    draw();
    return complete;
  }
  const stopModel=surfaces.subscribeSurfaceContext(refresh);
  const stopProject=controller.subscribe(refresh);
  void refresh();

  return {
    listStickerSurfaces(options) {
      const model=surfaces.surfaceContext(),project=controller.get();
      const parts=model.productId===project.scene?.productId?shellParts(model):new Map();
      const entries=[...parts];
      const {productId}=model;
      if (options===undefined) return {productId,surfaces:entries.map(surfaceInfo)};
      if (!options || typeof options!=='object' || Array.isArray(options)) {
        fail('INVALID_STICKER_QUERY','Use a shell search string, result limit and offset.');
      }
      const {query='',limit=DEFAULT_SURFACE_LIMIT,offset=0}=options;
      if (typeof query!=='string'||query.length>120||!Number.isSafeInteger(limit)||limit<1||limit>MAX_SURFACE_LIMIT||
          !Number.isSafeInteger(offset)||offset<0) {
        fail('INVALID_STICKER_QUERY','Search text can have 120 characters. Limit must be 1–12 and offset cannot be negative.');
      }
      const needle=query.trim().normalize('NFKC').toLowerCase();
      const matched=needle ? entries.filter(([name])=>name.normalize('NFKC').toLowerCase().includes(needle)) : entries;
      const page=matched.slice(offset,offset+limit);
      return {productId,surfaces:page.map(surfaceInfo),total:matched.length,limit,offset,
        nextOffset:offset+page.length<matched.length ? offset+page.length : null,
        suggested:suggestPlacement(page),
      };
    },
    removeSticker(id,tx={}) {
      active(tx.signal);
      tx.assertCurrent?.();
      if (disposed) fail('STICKER_VIEW_UNAVAILABLE','The project sticker viewer is closed.');
      const expected=controller.getContext();
      const {resources}=controller.get();
      const selected=resources.find(item=>item.id===id&&item.type===RESOURCE_TYPE);
      if (!selected) fail('STICKER_NOT_FOUND','This project does not have a sticker with that ID.');
      const apply=()=>controller.apply([{type:'set',field:'resources',value:resources.filter(item=>item.id!==id)}],{expected});
      if (tx.commit) tx.commit(apply);
      else apply();
      void refresh();
      return {id,productId:selected.productId,removed:true};
    },
    async placeSvgSticker(input,tx={}) {
      const expected=controller.getContext(),project=controller.get(),model=surfaces.surfaceContext();
      const options=placement(input);
      const name=input?.name??'SVG sticker';
      if (typeof name!=='string'||!name.trim()||name.length>120) fail('INVALID_STICKER_NAME','Choose a sticker name of up to 120 characters.');
      if (!model.productId||model.productId!==project.scene?.productId||!model.meshes.length) {
        fail('STICKER_SURFACE_UNAVAILABLE','Wait for the selected product shell to load.');
      }
      const count=project.resources.filter(item=>item.type===RESOURCE_TYPE).length;
      if (count>=STICKER_LIMITS.count) fail('STICKER_LIMIT','This project already contains 32 stickers.');
      const assertCurrent=()=>{
        active(tx.signal);
        tx.assertCurrent?.();
        assertProjectContext(controller.getContext(),expected);
        if (disposed||surfaces.surfaceContext().generation!==model.generation) {
          fail('STICKER_SURFACE_CHANGED','The device model changed during sticker placement.');
        }
      };
      assertCurrent();
      // Reject points with no supporting shell before reading or storing a texture.
      surfaceAnchor(model,options);
      const raster=await rasterizeSvgSticker(input.svg,{signal:tx.signal});
      assertCurrent();
      const resource={
        id:`sticker-${crypto.randomUUID()}`,type:RESOURCE_TYPE,storage:'local',mime:MIME,
        name:name.trim(),productId:model.productId,placement:options,
      };
      const value=prepareDecal(model,resource,raster,40+count);
      let queued=false;
      try {
        const bytes=encoder.encode(raster.svg);
        if (bytes.length>SVG_STICKER_LIMITS.bytes) fail('STICKER_SVG_LIMIT','The normalized sticker SVG exceeds 64 KiB.');
        const saved=await store.putAsset(bytes,{kind:'source',mime:MIME,blobStorage:'metadata'});
        assertCurrent();
        Object.assign(resource,{sha256:saved.sha256,bytes:saved.bytes});
        candidates.set(resource.id,value);
        queued=true;
        const apply=()=>controller.apply([{type:'set',field:'resources',value:[...controller.get().resources,resource]}],{expected});
        if (tx.commit) tx.commit(apply);
        else apply();
        await refresh();
        if (!mounted.has(resource.id)) fail('STICKER_SURFACE_CHANGED','The device changed before its sticker became visible.');
        return {id:resource.id,productId:model.productId,part:options.part,...value.anchor,sha256:saved.sha256,rendered:true};
      } finally {
        if (!queued||candidates.delete(resource.id)) destroy(value);
      }
    },
    state,
    refresh,
    dispose() {
      if (disposed) return;
      disposed=true;
      load.abort();
      stopModel();
      stopProject();
      for (const value of [...mounted.values(),...candidates.values()]) destroy(value);
      mounted.clear();
      candidates.clear();
      sceneView.refreshOverlayLayout();
    },
  };
}
