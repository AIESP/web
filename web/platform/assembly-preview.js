import * as THREE from './vendor/three.module.min.js';
import {createGroveCable} from './accessory-view.js';
import {modelPortViewAnchor} from './model-port-anchors.js';
import {verifiedGrove} from './grove-geometry.js';
import {inferPortViewDirection,portViewSamples} from './viewer-camera.js';
import {t} from './i18n.js';

const HOST='device:host',kinds=new Set(['cable','direct','stack','bridge']);
const list=value=>Array.isArray(value)?value:[];
const endpoint=end=>end&&typeof end.nodeId==='string'&&typeof end.portId==='string'?{nodeId:end.nodeId,portId:end.portId}:null;
const key=end=>end?JSON.stringify([end.nodeId,end.portId]):'';
const finitePoint=point=>Array.isArray(point)&&point.length===3&&point.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7);
const box=value=>value&&finitePoint(value.min)&&finitePoint(value.max)&&value.min.every((v,i)=>v<=value.max[i]);
const colors={cable:0x699586,direct:0x508f9a,stack:0xa18b54,bridge:0x9273a8};

// Only the editable graph and named sockets are projected here. No transport,
// pin mapping, mechanical calibration or guest attachment is inferred.
export function normalizeAssemblyPresentation(value){
  if(!value||!Array.isArray(value.graph?.devices)||value.graph.devices.length>32||!Array.isArray(value.graph?.links)||value.graph.links.length>64||!Array.isArray(value.ports)||value.ports.length>33)return null;
  const nodes=new Map();
  for(const node of value.ports){
    if(typeof node?.id!=='string'||nodes.has(node.id))continue;
    const ports=list(node.ports).slice(0,128).filter(p=>typeof p?.id==='string').map(p=>({id:p.id,name:String(p.name||p.interfaceAudit?.name||p.id).slice(0,100),direction:p.direction,connector:p.connector,...(p.legacyUnmapped===true?{legacyUnmapped:true}:{}),...(p.displayOnly===true?{displayOnly:true}:{})}));
    nodes.set(node.id,{id:node.id,name:String(node.name||node.id).slice(0,100),host:node.host===true||node.id===HOST,ports});
  }
  const links=value.graph.links.filter(link=>typeof link?.id==='string'&&kinds.has(link.kind)).map(link=>({id:link.id,kind:link.kind,a:endpoint(link.a),b:endpoint(link.b)}));
  return {nodes,links,devices:value.graph.devices.map(device=>device?.id).filter(id=>typeof id==='string')};
}

const comparePath=(a,b)=>{for(let i=0;i<Math.max(a.length,b.length);i++){if(a[i]===undefined)return -1;if(b[i]===undefined)return 1;if(a[i]!==b[i])return a[i]-b[i];}return 0;};
function graphTree(presentation){
  const order=new Map(presentation.devices.map((id,i)=>[id,i])),out=new Map();
  for(const link of presentation.links)if(link.a&&link.b&&link.a.nodeId!==link.b.nodeId){const entries=out.get(link.a.nodeId)||[];entries.push(link);out.set(link.a.nodeId,entries);}
  for(const [id,links]of out){const ports=presentation.nodes.get(id)?.ports||[];links.sort((a,b)=>ports.findIndex(p=>p.id===a.a.portId)-ports.findIndex(p=>p.id===b.a.portId)||(order.get(a.b.nodeId)??32)-(order.get(b.b.nodeId)??32)||a.id.localeCompare(b.id));}
  const nodes=new Map([[HOST,{id:HOST,depth:0,path:[],children:[]}]]),queue=[HOST];
  for(let i=0;i<queue.length&&i<33;i++)for(const [slot,link]of(out.get(queue[i])||[]).entries())if(!nodes.has(link.b.nodeId)){
    const parent=nodes.get(queue[i]),entry={id:link.b.nodeId,parent:parent.id,depth:parent.depth+1,path:[...parent.path,slot],children:[]};nodes.set(entry.id,entry);parent.children.push(entry.id);queue.push(entry.id);
  }
  return nodes;
}

/** Separate measured previews ordered by source port and branch. Descendants
 * share their parent's row; wide siblings do not push every depth column out.
 * Only root translations change: no guessed mating transform or CAD rotation. */
export function planAssemblySceneLayout(presentation,items,hostBounds,{gapMm=24}={}){
  if(!presentation||!Array.isArray(items)||items.length>32||!Number.isFinite(gapMm)||gapMm<8||gapMm>1000)throw Error('Invalid bounded assembly preview layout');
  const ids=new Set(),valid=items.map(item=>{if(typeof item?.id!=='string'||ids.has(item.id)||!box(item.bounds)||!finitePoint(item.position))throw Error('Preview layout requires unique ids and measured bounds');ids.add(item.id);return item;});
  const host=box(hostBounds)?hostBounds:{min:[-20,-20,-10],max:[20,20,10]},byId=new Map(valid.map(item=>[item.id,item])),tree=graphTree(presentation),heights=new Map(),placements=new Map();
  const dimensions=id=>{const item=byId.get(id);return item?{w:item.bounds.max[0]-item.bounds.min[0],h:item.bounds.max[1]-item.bounds.min[1]}:{w:24,h:24};};
  const height=id=>{if(heights.has(id))return heights.get(id);const entry=tree.get(id),children=entry?.children||[],total=children.reduce((sum,child)=>sum+height(child),0)+Math.max(0,children.length-1)*gapMm,result=Math.max(dimensions(id).h,total);heights.set(id,result);return result;};
  const place=(id,left,centerY)=>{
    const entry=tree.get(id),item=byId.get(id),size=dimensions(id);if(item){const position=[left-item.bounds.min[0],centerY-(item.bounds.min[1]+item.bounds.max[1])/2,item.position[2]];if(!finitePoint(position))throw Error('Assembly preview exceeds coordinate bounds');placements.set(id,{id,position,column:entry.depth,connected:true});}
    const children=entry.children,total=children.reduce((sum,child)=>sum+height(child),0)+Math.max(0,children.length-1)*gapMm;let top=centerY+total/2;
    for(const child of children){const h=height(child);place(child,left+size.w+gapMm,top-h/2);top-=h+gapMm;}
  };
  const connected=tree.get(HOST).children,total=connected.reduce((sum,id)=>sum+height(id),0)+Math.max(0,connected.length-1)*gapMm,center=(host.min[1]+host.max[1])/2;let top=center+total/2;
  for(const id of connected){const h=height(id);place(id,host.max[0]+gapMm,top-h/2);top-=h+gapMm;}
  let looseTop=Math.min(host.min[1],center-total/2)-gapMm;
  for(const item of valid)if(!tree.has(item.id)){const size=dimensions(item.id);placements.set(item.id,{id:item.id,position:[host.max[0]+gapMm-item.bounds.min[0],looseTop-item.bounds.max[1],item.position[2]],column:1,connected:false});looseTop-=size.h+gapMm;}
  return [...valid].sort((a,b)=>Number(!tree.has(a.id))-Number(!tree.has(b.id))||comparePath(tree.get(a.id)?.path||[],tree.get(b.id)?.path||[])).map(item=>placements.get(item.id));
}

const segmentClear=(a,b,obstacles)=>!obstacles.some(box=>{
  if(Math.abs(a[0]-b[0])<1e-7)return a[0]>box.min[0]&&a[0]<box.max[0]&&Math.max(a[1],b[1])>box.min[1]&&Math.min(a[1],b[1])<box.max[1];
  return a[1]>box.min[1]&&a[1]<box.max[1]&&Math.max(a[0],b[0])>box.min[0]&&Math.min(a[0],b[0])<box.max[0];
});
const simplify=points=>points.filter((p,i)=>i===0||i===points.length-1||Math.abs((p[0]-points[i-1][0])*(points[i+1][1]-p[1])-(p[1]-points[i-1][1])*(points[i+1][0]-p[0]))>1e-7);

/** Orthogonal semantic guide through free XY corridors. It is deliberately
 * not a cable/plug shape. A small bounded visibility grid handles manual poses
 * and cross-branch links without drawing through another measured model. */
export function planAssemblyGuidePath(from,to,modelBounds,{laneFraction=.5,clearanceMm=2}={}){
  if(!Number.isFinite(laneFraction)||!Number.isFinite(clearanceMm)||clearanceMm<0||clearanceMm>20||!finitePoint(from)||!finitePoint(to)||!Array.isArray(modelBounds)||modelBounds.length>33||modelBounds.some(b=>!box(b)))throw Error('Invalid schematic guide bounds');
  const obstacles=modelBounds.map(b=>({min:[b.min[0]-clearanceMm,b.min[1]-clearanceMm],max:[b.max[0]+clearanceMm,b.max[1]+clearanceMm]})),a=from.slice(0,2),b=to.slice(0,2),trunk=a[0]+(b[0]-a[0])*Math.max(.1,Math.min(.9,laneFraction));
  let path=[a,[trunk,a[1]],[trunk,b[1]],b];
  if(!path.slice(1).every((p,i)=>segmentClear(path[i],p,obstacles))){
    const xs=[...new Set([a[0],b[0],trunk,...obstacles.flatMap(o=>[o.min[0],o.max[0]])])].sort((a,b)=>a-b),ys=[...new Set([a[1],b[1],...obstacles.flatMap(o=>[o.min[1],o.max[1]])])].sort((a,b)=>a-b),width=xs.length,start=ys.indexOf(a[1])*width+xs.indexOf(a[0]),finish=ys.indexOf(b[1])*width+xs.indexOf(b[0]),open=[{id:start,cost:0,score:Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])}],costs=new Map([[start,0]]),previous=new Map();
    const point=id=>[xs[id%width],ys[Math.floor(id/width)]];let found=false;
    for(let step=0;open.length&&step<12000;step++){
      open.sort((a,b)=>a.score-b.score||a.id-b.id);const current=open.shift();if(current.cost!==costs.get(current.id))continue;if(current.id===finish){found=true;break;}
      const x=current.id%width,y=Math.floor(current.id/width),p=point(current.id);
      for(const [nx,ny]of[[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
        if(nx<0||ny<0||nx>=width||ny>=ys.length)continue;const id=ny*width+nx,q=point(id);if(!segmentClear(p,q,obstacles))continue;
        const prior=previous.has(current.id)?point(previous.get(current.id)):null,bend=prior&&Math.abs((p[0]-prior[0])*(q[1]-p[1])-(p[1]-prior[1])*(q[0]-p[0]))>1e-7?3:0,cost=current.cost+Math.abs(p[0]-q[0])+Math.abs(p[1]-q[1])+bend;
        if(cost<(costs.get(id)??Infinity)){costs.set(id,cost);previous.set(id,current.id);open.push({id,cost,score:cost+Math.abs(q[0]-b[0])+Math.abs(q[1]-b[1])});}
      }
    }
    if(found){path=[];for(let id=finish;;id=previous.get(id)){path.unshift(point(id));if(id===start)break;}}
    else{const top=Math.max(a[1],b[1],...obstacles.map(o=>o.max[1]))+4;path=[a,[a[0],top],[b[0],top],b];} // Overlapping hand-placed models can enclose a port. Depth
    // testing still hides occluded portions; this never upgrades to a cable.
  }
  path=simplify(path);const lengths=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])),total=lengths.reduce((a,b)=>a+b,0);let distance=0;
  return path.map((p,i)=>{if(i)distance+=lengths[i-1];return [p[0],p[1],from[2]+(to[2]-from[2])*(total?distance/total:0)];});
}

const removeOwned=root=>{
  root?.traverse(object=>{object.geometry?.dispose();for(const material of [].concat(object.material||[])){material.map?.dispose();material.dispose();}});
  root?.removeFromParent();
};
function label(text){
  if(!globalThis.document?.createElement)return null;
  const canvas=document.createElement('canvas'),context=canvas.getContext?.('2d');if(!context)return null;
  canvas.width=384;canvas.height=56;
  context.fillStyle='rgba(247,250,247,.95)';context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#426a5b';context.font='32px sans-serif';context.textBaseline='middle';context.fillText(t(String(text)),9,28,canvas.width-18);
  const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthWrite:false,depthTest:false,transparent:true,sizeAttenuation:false}));
  texture.colorSpace=THREE.SRGBColorSpace;sprite.scale.set(38,5.5,1);sprite.userData.pickIgnore=true;sprite.userData.framingIgnore=true;
  return sprite;
}
function line(points,color,dashed=true,opacity=.5){
  const material=dashed?new THREE.LineDashedMaterial({color,dashSize:2,gapSize:1,transparent:true,opacity,depthTest:true,depthWrite:false}):new THREE.LineBasicMaterial({color,transparent:true,opacity,depthTest:true,depthWrite:false});
  const object=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),material);object.computeLineDistances();object.userData.pickIgnore=true;object.userData.framingIgnore=true;return object;
}
function marker(point,selected,sourceAnchor){
  const geometry=sourceAnchor?new THREE.SphereGeometry(selected?1.5:.9,12,8):new THREE.RingGeometry(selected?.8:.65,selected?1.5:1.1,16),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:selected?0xd79b38:sourceAnchor?0x4c9d83:0x84988e,side:THREE.DoubleSide,depthTest:true,depthWrite:false,transparent:true,opacity:selected?1:.8}));
  mesh.position.copy(point);mesh.userData.pickIgnore=true;mesh.userData.framingIgnore=true;return mesh;
}

// An annotation leader may end at the *visible model envelope*, never at an
// invented socket. Cache by unscaled shape/row so root translations are cheap.
const outlineRows=new WeakMap();
function modelOutlineX(frame,inverse){
  const {model,point,left}=frame,center=model.bounds.getCenter(new THREE.Vector3()),size=model.bounds.getSize(new THREE.Vector3()),signature=[...model.root.quaternion.toArray(),...model.root.scale.toArray(),...size.toArray(),point.y-center.y].map(v=>v.toFixed(4)).join(',');
  let cache=outlineRows.get(model.root);if(!cache){cache=new Map();outlineRows.set(model.root,cache);}if(cache.has(signature))return center.x+cache.get(signature)[left?0:1];
  let low=Infinity,high=-Infinity;
  model.root.traverseVisible(object=>{
    if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||![].concat(object.material||[]).some(m=>m.visible&&m.opacity!==0))return;
    const position=object.geometry.getAttribute('position');if(!position)return;const index=object.geometry.getIndex(),matrix=new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld).elements,vertex=i=>{const at=index?index.getX(i):i,x=position.getX(at),y=position.getY(at),z=position.getZ(at);return [matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12],matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13]];},count=index?index.count:position.count;
    for(let i=0;i<count;i+=3){const triangle=[vertex(i),vertex(i+1),vertex(i+2)];for(let k=0;k<3;k++){const a=triangle[k],b=triangle[(k+1)%3];if(point.y<Math.min(a[1],b[1])-1e-7||point.y>Math.max(a[1],b[1])+1e-7)continue;if(Math.abs(a[1]-b[1])<1e-7){low=Math.min(low,a[0],b[0]);high=Math.max(high,a[0],b[0]);}else{const x=a[0]+(b[0]-a[0])*(point.y-a[1])/(b[1]-a[1]);low=Math.min(low,x);high=Math.max(high,x);}}}
  });
  if(!Number.isFinite(low)||!Number.isFinite(high)){low=model.bounds.min.x;high=model.bounds.max.x;}
  if(cache.size>128)cache.clear();cache.set(signature,[low-center.x,high-center.x]);return left?low:high;
}

// Choose a screen rectangle without covering the selected mouth or marker.
// Sprite centres carry the pixel offset; source geometry and camera inputs stay unchanged.
export function planAssemblyPortLabel({anchor,protectedRect,size,viewport,gap=8,padding=8,obstacles=[]}){
  if(!Array.isArray(anchor)||anchor.length!==2||!anchor.every(Number.isFinite)||!Array.isArray(protectedRect)||protectedRect.length!==4||!protectedRect.every(Number.isFinite)||!Array.isArray(size)||size.length!==2||!size.every(n=>Number.isFinite(n)&&n>0)||!Array.isArray(viewport)||viewport.length!==2||!viewport.every(n=>Number.isFinite(n)&&n>0)||!Number.isFinite(gap)||gap<0||!Number.isFinite(padding)||padding<0)return null;
  const [w,h]=size,[width,height]=viewport,[left,top,right,bottom]=protectedRect;if(left>right||top>bottom)return null;
  if(!Array.isArray(obstacles)||obstacles.length>16||obstacles.some(r=>!Array.isArray(r)||r.length!==4||!r.every(Number.isFinite)||r[0]>=r[2]||r[1]>=r[3]))return null;
  const px=Math.min(padding,Math.max(0,(width-w)/2)),py=Math.min(padding,Math.max(0,(height-h)/2)),clamp=(n,low,high)=>Math.max(low,Math.min(high,n)),preferred=[anchor[0]-w/2,anchor[1]-h/2];
  const candidates=[preferred,[preferred[0],top-gap-h],[preferred[0],bottom+gap],[left-gap-w,preferred[1]],[right+gap,preferred[1]],...[[px,py],[width-px-w,py],[px,height-py-h],[width-px-w,height-py-h]]].map(([x,y])=>[clamp(x,px,Math.max(px,width-px-w)),clamp(y,py,Math.max(py,height-py-h))]);
  // HUD edges add screen-space options without disturbing the no-obstacle order.
  if(obstacles.length){
    const rects=[protectedRect,...obstacles],xs=[preferred[0],px,width-px-w,...rects.flatMap(r=>[r[0]-gap-w,r[2]+gap])],ys=[preferred[1],py,height-py-h,...rects.flatMap(r=>[r[1]-gap-h,r[3]+gap])];
    for(const x of xs)for(const y of ys)candidates.push([clamp(x,px,Math.max(px,width-px-w)),clamp(y,py,Math.max(py,height-py-h))]);
  }
  const rank=([x,y])=>{let clearance=Infinity,overlap=0;for(const [l,t,r,b]of[protectedRect,...obstacles]){const dx=Math.max(l-x-w,x-r,0),dy=Math.max(t-y-h,y-b,0);clearance=Math.min(clearance,Math.hypot(dx,dy));overlap+=Math.max(0,Math.min(x+w,r)-Math.max(x,l))*Math.max(0,Math.min(y+h,b)-Math.max(y,t));}return {x,y,clearance,overlap,clear:clearance>=gap-1e-7&&(!obstacles.length||w<=width&&h<=height),score:(x-preferred[0])**2+(y-preferred[1])**2};};
  const ranked=candidates.map(rank).sort((a,b)=>Number(b.clear)-Number(a.clear)||a.overlap-b.overlap||a.score-b.score),best=ranked[0];
  return {rect:[best.x,best.y,best.x+w,best.y+h],clearance:best.clearance,clear:best.clear,inViewport:best.x>=0&&best.y>=0&&best.x+w<=width+1e-7&&best.y+h<=height+1e-7};
}

// Project only actual fresh source observations, never a graph rail or marker radius.
export function projectSourcePortSamples(points,relativeTo,camera,viewport){
  const unknown=reason=>({status:'point-only',reason,rect:null});
  if(!Array.isArray(points)||points.length<3||points.length>640||!points.every(finitePoint)||!relativeTo?.isObject3D||!camera?.isPerspectiveCamera||!Array.isArray(viewport)||viewport.length!==2||!viewport.every(n=>Number.isFinite(n)&&n>0))return unknown('missing-area-footprint');
  relativeTo.updateWorldMatrix(true,false);camera.updateMatrixWorld();const projected=[];
  for(const point of points){const world=new THREE.Vector3(...point).applyMatrix4(relativeTo.matrixWorld),eye=world.clone().applyMatrix4(camera.matrixWorldInverse),p=world.project(camera);if(!p.toArray().every(Number.isFinite)||-eye.z<camera.near||-eye.z>camera.far)return unknown('unprojectable-source-footprint');projected.push([(p.x+1)*viewport[0]/2,(1-p.y)*viewport[1]/2]);}
  const sorted=projected.toSorted((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),half=list=>{const out=[];for(const p of list){while(out.length>1&&cross(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);}return out;},a=half(sorted),b=half(sorted.toReversed()),hull=[...a.slice(0,-1),...b.slice(0,-1)];let area=0;for(let i=0;i<hull.length;i++){const p=hull[i],q=hull[(i+1)%hull.length];area+=p[0]*q[1]-q[0]*p[1];}if(Math.abs(area)<1e-8)return unknown('degenerate-source-footprint');
  const rect=[Math.min(...projected.map(p=>p[0])),Math.min(...projected.map(p=>p[1])),Math.max(...projected.map(p=>p[0])),Math.max(...projected.map(p=>p[1]))];return {status:'source-port-envelope',rect,pixelRect:[Math.floor(rect[0])-1,Math.floor(rect[1])-1,Math.ceil(rect[2])+1,Math.ceil(rect[3])+1],samples:points.length,inViewport:rect[0]>=0&&rect[1]>=0&&rect[2]<=viewport[0]&&rect[3]<=viewport[1]};
}

// Explicit connector visual only; never use a whole PCB/model as a mouth.
export function projectVisualConnectorBounds(target,camera,viewport){
  if(target?.userData.kind!=='connector-visual')return {status:'point-only',reason:'no-visual-connector-target',rect:null};
  target.updateWorldMatrix(true,true);const inverse=target.matrixWorld.clone().invert(),box=new THREE.Box3();
  target.traverseVisible(mesh=>{if(!mesh.isMesh||!mesh.geometry||mesh.userData.pickIgnore||mesh.userData.framingIgnore||![].concat(mesh.material||[]).some(m=>m.visible&&m.opacity>0))return;if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();if(mesh.geometry.boundingBox)box.union(mesh.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)));});
  if(box.isEmpty())return {status:'point-only',reason:'no-visible-connector-geometry',rect:null};const points=[];for(const x of[box.min.x,box.max.x])for(const y of[box.min.y,box.max.y])for(const z of[box.min.z,box.max.z])points.push([x,y,z]);return {...projectSourcePortSamples(points,target,camera,viewport),coverage:'conservative-visual-connector-envelope'};
}

/** A disposable presentation layer. All coordinates are relative to the scene's
 * assembly root. A dotted external marker never claims to be a physical socket. */
export function createAssemblyPreview(){
  let root=null,labels=[],selectedSource=null,state={links:[],ports:[],selected:null};
  const clear=()=>{removeOwned(root);root=null;labels=[];selectedSource=null;state={links:[],ports:[],selected:null};};
  function update({parent,relativeTo,presentation,models,selected=null}){
    clear();if(!presentation||!parent||!relativeTo)return state;
    root=new THREE.Group();root.name='assembly-connection-preview';root.userData={kind:'assembly-preview',schematic:true,description:'连接预览；虚线端口标记不代表已核准插接或客体接通。'};parent.add(root);
    relativeTo.updateWorldMatrix(true,true);const inverse=relativeTo.matrixWorld.clone().invert(),frames=new Map(),used=new Map(),bounds=new THREE.Box3(),obstacles=[...models.values()].filter(model=>model.ready&&model.bounds&&!model.bounds.isEmpty()).map(model=>({min:model.bounds.min.toArray(),max:model.bounds.max.toArray()}));
    const include=(point,pad=2)=>bounds.expandByPoint(point.clone().addScalar(pad)).expandByPoint(point.clone().addScalar(-pad));
    const connector=(end,model,port)=>{
      const exact=model?.connectors?.[end.portId];if(exact)return exact;
      // An explicit graph-to-model alias outranks the historical primary-in fallback.
      // Keep it out of the socket registry: visual coordinates cannot authorize a cable.
      const anchor=model?.root.getObjectByName(`connector:${end.portId}:mouth`);
      if(anchor?.userData.kind==='connector-anchor'&&anchor.userData.visualOnly===true&&anchor.userData.sourceIds?.length)return null;
      return end.portId==='in'&&model?.connector?.type===(typeof port.connector==='string'?port.connector:port.connector?.type)?model.connector:null;
    };
    const modelFrames=new Map(),focusFrame=(model,point)=>{
      let frame=modelFrames.get(model);
      if(!frame){
        model.root.updateWorldMatrix(true,true);const local=model.root.matrixWorld.clone().invert(),bounds=new THREE.Box3();
        model.root.traverseVisible(object=>{
          if(!object.isMesh||!object.geometry||object.userData.pickIgnore||object.userData.framingIgnore||![].concat(object.material||[]).some(m=>m.visible))return;
          if(!object.geometry.boundingBox)object.geometry.computeBoundingBox();if(object.geometry.boundingBox&&!object.geometry.boundingBox.isEmpty())bounds.union(object.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(object.matrixWorld)));
        });
        const matrix=inverse.clone().multiply(model.root.matrixWorld);
        frame={bounds,matrix,inverse:matrix.clone().invert(),up:new THREE.Vector3(0,1,0).transformDirection(matrix),front:new THREE.Vector3(0,0,1).transformDirection(matrix)};modelFrames.set(model,frame);
      }
      const offset=point.clone().applyMatrix4(frame.inverse).sub(frame.bounds.getCenter(new THREE.Vector3()));
      const direction=frame.bounds.isEmpty()?null:inferPortViewDirection(offset,frame.bounds.getSize(new THREE.Vector3()));
      return {focusUp:frame.up.toArray(),focusFront:frame.front.toArray(),...(direction?{focusDirection:direction.transformDirection(frame.matrix).toArray()}:{})};
    };
    const resolve=end=>{
      if(!end)return null;const id=key(end);if(frames.has(id))return frames.get(id);
      const node=presentation.nodes.get(end.nodeId),model=models.get(end.nodeId),port=node?.ports.find(port=>port.id===end.portId);
      if(!node||!model?.ready||!port||!model.bounds||model.bounds.isEmpty())return null;
      const unmapped=port.legacyUnmapped===true,socket=unmapped||port.displayOnly?null:connector(end,model,port);let point=null,normal=null,sourceAnchor=false;
      if(!unmapped&&socket?.anchor&&Array.isArray(socket.sourceIds)&&socket.sourceIds.length){
        socket.anchor.updateWorldMatrix(true,false);const matrix=inverse.clone().multiply(socket.anchor.matrixWorld);
        point=new THREE.Vector3().setFromMatrixPosition(matrix);
        if(socket.normal?.isVector3&&[socket.normal.x,socket.normal.y,socket.normal.z].every(Number.isFinite)&&socket.normal.lengthSq()>1e-8)normal=socket.normal.clone().transformDirection(matrix);
        sourceAnchor=true;
      }else if(!unmapped){
        // Exact id only. Never alias arbitrary numeric Grove ports to A/B/C.
        const anchor=modelPortViewAnchor(model.root,end.portId);
        if(anchor?.userData.kind==='connector-anchor'&&(anchor.userData.sourceIds?.length||anchor.parent?.userData.sourceIds?.length||Object.values(model.connectors||{}).some(c=>c?.anchor===anchor))){
          anchor.updateWorldMatrix(true,false);
          const matrix=inverse.clone().multiply(anchor.matrixWorld);
          point=new THREE.Vector3().setFromMatrixPosition(matrix);
          const localNormal=Array.isArray(anchor.userData.normal)&&anchor.userData.normal.length===3&&anchor.userData.normal.every(Number.isFinite)?new THREE.Vector3(...anchor.userData.normal):null;
          if(localNormal&&localNormal.lengthSq()>1e-8)normal=localNormal.transformDirection(matrix);
          sourceAnchor=true;
        }
      }
      const left=port.direction==='in',railPorts=node.ports.filter(p=>left?p.direction==='in':p.direction==='out'||p.id===port.id),index=Math.max(0,railPorts.findIndex(p=>p.id===port.id)),b=model.bounds,center=b.getCenter(new THREE.Vector3()),pitch=Math.min(8,Math.max(0,b.max.y-b.min.y-8)/Math.max(1,railPorts.length-1));
      const semanticPoint=new THREE.Vector3(left?b.min.x-4:b.max.x+4,center.y+((railPorts.length-1)/2-index)*pitch,center.z);
      const frame={end:{...end},point,normal,nodeCenter:center,semanticPoint,port,node,model,socket,sourceAnchor,left,index,railCount:railPorts.length};frames.set(id,frame);return frame;
    };
    const viewFrame=(frame,physical=false)=>frame&&({...frame,point:physical&&frame.sourceAnchor?frame.point:frame.semanticPoint,normal:physical&&frame.sourceAnchor?frame.normal:null,modelAnchorPosition:frame.sourceAnchor?frame.point.toArray():null,modelAnchorNormal:frame.sourceAnchor&&frame.normal?frame.normal.toArray():null,sourceAnchor:physical&&frame.sourceAnchor});
    const showPort=frame=>{
      const id=key(frame.end);if(used.has(id))return;
      const active=key(selected)===id,m=marker(frame.point,active,frame.sourceAnchor);m.name=`assembly-port-marker:${frame.end.nodeId}:${frame.end.portId}`;m.userData.assemblyPort={...frame.end};root.add(m);include(frame.point,3);
      if(!frame.sourceAnchor){const near=frame.point.clone();near.x=modelOutlineX(frame,inverse)+(frame.left?-1:1);const leader=line([near,frame.point],0x8ea498,true,.3);leader.name=`assembly-port-leader:${frame.end.nodeId}:${frame.end.portId}`;leader.userData.envelopeOnly=true;root.add(leader);}
      const text=`${frame.port.name}${frame.sourceAnchor?'':' · 位置示意'}`,tag=active?label(text):null;
      if(tag){
        tag.name=`assembly-port-label:${frame.end.nodeId}:${frame.end.portId}`;
        if(frame.sourceAnchor&&frame.normal)tag.position.copy(frame.point).addScaledVector(frame.normal,7);
        else tag.position.copy(frame.point).add(new THREE.Vector3(frame.left?-21:21,0,3));
        root.add(tag);include(tag.position,frame.sourceAnchor?8:20);
      }
      const focusNormal=frame.normal?.toArray()||frame.modelAnchorNormal||null;
      const focusPosition=frame.sourceAnchor?frame.point.toArray():frame.modelAnchorPosition||frame.point.toArray();
      const focusAnchor=frame.port.legacyUnmapped?null:frame.socket?.anchor||modelPortViewAnchor(frame.model.root,frame.end.portId);
      if(active&&frame.sourceAnchor)selectedSource={anchor:focusAnchor,relativeTo,target:focusAnchor?.parent?.userData.kind==='connector-visual'?focusAnchor.parent:null};
      const focus=active?{focusPosition,focusOffset:focusPosition.map((v,i)=>v-frame.nodeCenter.getComponent(i)),...(frame.sourceAnchor||frame.modelAnchorPosition?focusFrame(frame.model,new THREE.Vector3(...focusPosition)):{}),focusSamples:portViewSamples(focusAnchor,relativeTo),...(focusAnchor?.parent?.userData.kind==='connector-visual'?{focusTargetUuid:focusAnchor.parent.uuid}:{})}:{};
      if(tag)labels.push({tag,marker:m,points:focus.focusSamples||[],relativeTo});
      used.set(id,{...frame.end,selected:active,position:frame.point.toArray(),positionStatus:frame.sourceAnchor?'source-anchor':'schematic-position',...(focusNormal?{normal:focusNormal}:{}),...focus,...(frame.modelAnchorPosition&&!frame.sourceAnchor?{modelAnchorPosition:frame.modelAnchorPosition}: {})});
    };
    // Observe a selected source mouth before schematic link endpoints reserve its marker.
    // Cable guides still use their original frames and permissions below.
    if(selected){const raw=resolve(selected);if(raw?.sourceAnchor)showPort(viewFrame(raw,true));}
    for(const link of presentation.links){
      const rawA=resolve(link.a),rawB=resolve(link.b),record={id:link.id,kind:link.kind,rendering:'pending-model'};state.links.push(record);
      if(link.a&&!rawA||link.b&&!rawB)continue;
      if(!rawA&&!rawB)continue;
      const physical=rawA&&rawB&&rawA.normal&&rawB.normal&&link.kind==='cable'&&verifiedGrove(rawA.socket)&&verifiedGrove(rawB.socket),a=viewFrame(rawA,physical),b=viewFrame(rawB,physical);
      if(a)showPort(a);if(b)showPort(b);
      if(physical){const cable=createGroveCable(a.socket,b.socket,relativeTo);if(cable){cable.group.userData.assemblyLinkId=link.id;cable.group.userData.assemblyRendering='verified-grove';root.add(cable.group);record.rendering='verified-grove';continue;}}
      const start=a?.point||b.point.clone().add(new THREE.Vector3(-14,0,0)),finish=b?.point||a.point.clone().add(new THREE.Vector3(14,0,0)),color=colors[link.kind],count=Math.max(1,a?.railCount||1),fraction=a?(finish.y>=start.y?a.index+1:count-a.index)/(count+1):.5;
      const points=planAssemblyGuidePath(start.toArray(),finish.toArray(),obstacles,{laneFraction:fraction}).map(p=>new THREE.Vector3(...p)),active=key(selected)===key(link.a)||key(selected)===key(link.b),opacity=selected?(active?.85:.18):.48;
      const guide=line(points,color,true,opacity);guide.name=`assembly-preview-link:${link.id}`;guide.userData={pickIgnore:true,framingIgnore:true,assemblyLinkId:link.id,kind:link.kind,schematic:true,routePoints:points.map(p=>p.toArray())};root.add(guide);for(const point of points)include(point);
      if(!a||!b){root.add(marker(a?finish:start,false,false));record.rendering='loose-schematic';}else record.rendering='schematic';
      if(a&&b&&link.kind!=='cable'){
        // Relation glyph only, outside the model envelope; no invented rigid
        // mating pose, plug, or conversion from Chain UART to passive Grove.
        const p=finish.clone().add(new THREE.Vector3(-2,0,0)),glyph=line([p.clone().add(new THREE.Vector3(-2,2,0)),p,p.clone().add(new THREE.Vector3(-2,-2,0))],color,false,opacity);glyph.name=`assembly-mate-glyph:${link.kind}`;root.add(glyph);
      }
    }
    if(selected){const raw=resolve(selected);if(raw)showPort(viewFrame(raw,raw.sourceAnchor));}
    if(!bounds.isEmpty()){
      const size=bounds.getSize(new THREE.Vector3()).max(new THREE.Vector3(.1,.1,.1)),proxy=new THREE.Mesh(new THREE.BoxGeometry(...size.toArray()),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      proxy.name='assembly-preview-framing';proxy.position.copy(bounds.getCenter(new THREE.Vector3()));proxy.userData.assemblyFramingProxy=true;root.add(proxy);
    }
    state.ports=[...used.values()];state.selected=selected?{...selected}:null;root.userData.previewState=structuredClone(state);return structuredClone(state);
  }
  function updateScreenLabels(camera,height,obstacles=[]){
    if(!root||!camera?.isPerspectiveCamera||!Number.isFinite(height)||height<1)return;
    const width=height*camera.aspect,factor=2/(height*camera.projectionMatrix.elements[5]);
    root.traverse(object=>{if(object.isSprite)object.scale.set(138*factor,21*factor,1);});
    root.updateWorldMatrix(true,true);
    const project=point=>{const p=point.clone().project(camera);return [(p.x+1)*width/2,(1-p.y)*height/2];},right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
    for(const {tag,marker,points,relativeTo}of labels){
      const origin=project(tag.getWorldPosition(new THREE.Vector3())),scale=tag.getWorldScale(new THREE.Vector3()),size=[scale.x*camera.projectionMatrix.elements[0]*width/2,scale.y*camera.projectionMatrix.elements[5]*height/2],samples=points.map(p=>project(new THREE.Vector3(...p).applyMatrix4(relativeTo.matrixWorld))),center=marker.getWorldPosition(new THREE.Vector3());
      if(!marker.geometry.boundingSphere)marker.geometry.computeBoundingSphere();
      const radius=marker.geometry.boundingSphere.radius*Math.max(...marker.getWorldScale(new THREE.Vector3()).toArray());
      for(const [x,y]of[[-1,0],[1,0],[0,-1],[0,1]])samples.push(project(center.clone().addScaledVector(right,x*radius).addScaledVector(up,y*radius)));
      const protectedRect=[Math.min(...samples.map(p=>p[0])),Math.min(...samples.map(p=>p[1])),Math.max(...samples.map(p=>p[0])),Math.max(...samples.map(p=>p[1]))],layout=planAssemblyPortLabel({anchor:origin,protectedRect,size,viewport:[width,height],obstacles});
      if(!layout)continue;
      tag.center.set((origin[0]-layout.rect[0])/size[0],1+(layout.rect[1]-origin[1])/size[1]);
      tag.userData.screenLabel={...layout,protectedRect,...(obstacles.length?{obstacles:obstacles.map(r=>r.slice())}:{})};
    }
  }
  function getSelectedSourceBounds(camera,viewport){if(!selectedSource)return {status:'point-only',reason:'no-selected-source-footprint',rect:null};const {anchor,relativeTo,target}=selectedSource;if(target)return projectVisualConnectorBounds(target,camera,viewport);if(!anchor?.userData.mouthViewSamplesMm)return {status:'point-only',reason:'no-declared-source-footprint',rect:null};return {...projectSourcePortSamples(portViewSamples(anchor,relativeTo),relativeTo,camera,viewport),coverage:'source-declared-observation-envelope'};}
  return {update,clear,updateScreenLabels,getSelectedSourceBounds,dispose:clear,get group(){return root;},getState:()=>structuredClone(state)};
}
