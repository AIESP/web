import * as THREE from '../../vendor/three.module.min.js';
import {partGeometry} from './part-mesh.js';
import {profileContours} from './sketch-outline.js';
import {shapeError} from './part-shapes.js';

// Validate the actual Float32 triangle soup, after sampling curves. Edge
// pairing and positive volume are useful checks, not a fabrication verdict.
export function inspectTriangles(geometry,expectedVolume,en=true){
  const fail=()=>{throw new RangeError(en?'Mesh check failed. Review small edges and cut spacing.':'网格检查未通过，请检查细小边和孔距。');};
  const vertices=geometry.getAttribute('position'),index=geometry.getIndex();
  if(!vertices||!index||!index.count||index.count%3||index.count>60_000)fail();
  const edges=new Map(),names=new Map(),triangles=[];
  const point=i=>new THREE.Vector3().fromBufferAttribute(vertices,index.getX(i));
  function number(v){
    const key=v.toArray().join();
    if(!names.has(key))names.set(key,names.size);
    return names.get(key);
  }
  let volume=0;
  for(let i=0;i<index.count;i+=3){
    const a=point(i),b=point(i+1),c=point(i+2);
    const normal=new THREE.Triangle(a,b,c).getNormal(new THREE.Vector3());
    if(!(normal.lengthSq()>.999))fail();
    const ids=[number(a),number(b),number(c)];
    for(let k=0;k<3;k++){
      const u=ids[k],v=ids[(k+1)%3],key=Math.min(u,v)*65536+Math.max(u,v),dir=u<v?1:-1;
      if(!edges.has(key))edges.set(key,dir);
      else if(edges.get(key)===-dir)edges.set(key,0);
      else fail();
    }
    volume+=a.dot(b.clone().cross(c))/6;
    triangles.push([normal,a,b,c]);
  }
  if([...edges.values()].some(n=>n!==0)||!Number.isFinite(volume)||volume<=0||
      Math.abs(volume-expectedVolume)>.00001+expectedVolume*.001)fail();
  return {triangles,volume};
}

export function sketchStl(part,en=true){
  if(part?.shape!=='extrusion')throw new RangeError(en?'Choose a saved sketch extrusion.':'请选择已保存的草图拉伸件。');
  const error=shapeError(part,en);if(error)throw new RangeError(error);
  const geometry=partGeometry(part);
  try{
    const {triangles,volume}=inspectTriangles(geometry,profileContours(part).volumeMm3,en);
    const bytes=new Uint8Array(84+50*triangles.length),view=new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode('AIESP - local part coordinates - mm - check fit and print settings'));
    view.setUint32(80,triangles.length,true);
    let offset=84;
    for(const tri of triangles){
      for(const point of tri)for(const n of point.toArray()){
        view.setFloat32(offset,n,true);
        offset+=4;
      }
      offset+=2;
    }
    return {bytes,triangleCount:triangles.length,volumeMm3:volume};
  }finally{geometry.dispose();}
}

export function downloadSketchStl(document,part,en=true){
  const {bytes,triangleCount,volumeMm3}=sketchStl(part,en);
  const filename='aiesp-'+part.id+'-mm.stl';
  const url=URL.createObjectURL(new Blob([bytes],{type:'model/stl'}));
  try{
    const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  }finally{document.defaultView.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return {filename,bytes:bytes.byteLength,triangleCount,volumeMm3,units:'mm',coordinates:'part-local',printabilityVerified:false};
}
