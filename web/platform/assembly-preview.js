import * as THREE from './vendor/three.module.min.js';
import {createGroveCable,connectorFrame} from './accessory-view.js';
import {verifiedGrove} from './grove-geometry.js';

const HOST='device:host',kinds=new Set(['cable','direct','stack','bridge']);
const list=value=>Array.isArray(value)?value:[];
const endpoint=end=>end&&typeof end.nodeId==='string'&&typeof end.portId==='string'?{nodeId:end.nodeId,portId:end.portId}:null;
const key=end=>end?JSON.stringify([end.nodeId,end.portId]):'';
const finitePoint=point=>Array.isArray(point)&&point.length===3&&point.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7);
const box=value=>value&&finitePoint(value.min)&&finitePoint(value.max)&&value.min.every((v,i)=>v<=value.max[i]);
const labels={cable:'连线示意',direct:'直插示意',stack:'堆叠示意',bridge:'Chain 桥接示意'};
const colors={cable:0x699586,direct:0x508f9a,stack:0xa18b54,bridge:0x9273a8};

// Only the editable graph and named sockets are projected here. No transport,
// pin mapping, mechanical calibration or guest attachment is inferred.
export function normalizeAssemblyPresentation(value){
  if(!value||!Array.isArray(value.graph?.devices)||value.graph.devices.length>32||!Array.isArray(value.graph?.links)||value.graph.links.length>64||!Array.isArray(value.ports)||value.ports.length>33)return null;
  const nodes=new Map();
  for(const node of value.ports){
    if(typeof node?.id!=='string'||nodes.has(node.id))continue;
    const ports=list(node.ports).slice(0,128).filter(p=>typeof p?.id==='string').map(p=>({id:p.id,name:String(p.name||p.id).slice(0,100),direction:p.direction,connector:p.connector}));
    nodes.set(node.id,{id:node.id,name:String(node.name||node.id).slice(0,100),host:node.host===true||node.id===HOST,ports});
  }
  const links=value.graph.links.filter(link=>typeof link?.id==='string'&&kinds.has(link.kind)).map(link=>({id:link.id,kind:link.kind,a:endpoint(link.a),b:endpoint(link.b)}));
  return {nodes,links,devices:value.graph.devices.map(device=>device?.id).filter(id=>typeof id==='string')};
}

/** Measured shelf by graph depth. These are separate model previews, not a
 * source-certified mating transform. Preserve CAD rotation/scale/origins. */
export function planAssemblySceneLayout(presentation,items,hostBounds,{gapMm=24}={}){
  if(!presentation||!Array.isArray(items)||items.length>32||!Number.isFinite(gapMm)||gapMm<8||gapMm>1000)throw Error('Invalid bounded assembly preview layout');
  const ids=new Set(),valid=items.map(item=>{
    if(typeof item?.id!=='string'||ids.has(item.id)||!box(item.bounds)||!finitePoint(item.position))throw Error('Preview layout requires unique ids and measured bounds');
    ids.add(item.id);return item;
  });
  const depth=new Map([[HOST,0]]);
  for(let round=0;round<33;round++){
    let changed=false;
    for(const link of presentation.links)if(link.a&&link.b&&depth.has(link.a.nodeId)&&!depth.has(link.b.nodeId)){depth.set(link.b.nodeId,Math.min(32,depth.get(link.a.nodeId)+1));changed=true;}
    if(!changed)break;
  }
  const host=box(hostBounds)?hostBounds:{min:[-20,-20,-10],max:[20,20,10]},widths=new Map();
  for(const item of valid){const column=depth.get(item.id)||1;widths.set(column,Math.max(widths.get(column)||0,item.bounds.max[0]-item.bounds.min[0]));}
  const lefts=new Map();let left=host.max[0]+gapMm;
  for(let column=1;column<=Math.max(1,...widths.keys());column++){lefts.set(column,left);left+=(widths.get(column)||24)+gapMm;}
  const rows=new Map(),ordered=[...valid].sort((a,b)=>Number(!depth.has(a.id))-Number(!depth.has(b.id)));
  return ordered.map(item=>{
    const column=depth.get(item.id)||1,top=rows.get(column)??host.max[1],height=item.bounds.max[1]-item.bounds.min[1];rows.set(column,top-height-gapMm);
    const position=[lefts.get(column)-item.bounds.min[0],top-item.bounds.max[1],item.position[2]];
    if(!finitePoint(position))throw Error('Assembly preview exceeds coordinate bounds');
    return {id:item.id,position,column,connected:depth.has(item.id)};
  });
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
  context.fillStyle='#426a5b';context.font='32px sans-serif';context.textBaseline='middle';context.fillText(String(text).slice(0,27),9,28,canvas.width-18);
  const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthWrite:false,depthTest:false,transparent:true,sizeAttenuation:false}));
  texture.colorSpace=THREE.SRGBColorSpace;sprite.scale.set(38,5.5,1);sprite.userData.pickIgnore=true;sprite.userData.framingIgnore=true;
  return sprite;
}
function line(points,color,dashed=true){
  const material=dashed?new THREE.LineDashedMaterial({color,dashSize:2,gapSize:1,transparent:true,opacity:.85,depthTest:false}):new THREE.LineBasicMaterial({color,transparent:true,opacity:.8,depthTest:false});
  const object=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),material);object.computeLineDistances();object.userData.pickIgnore=true;object.userData.framingIgnore=true;return object;
}
function marker(point,selected,sourceAnchor){
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(selected?1.7:1.1,12,8),new THREE.MeshBasicMaterial({color:selected?0xe5a347:sourceAnchor?0x4c9d83:0x8b9a93,wireframe:!sourceAnchor,depthTest:false}));
  mesh.position.copy(point);mesh.userData.pickIgnore=true;mesh.userData.framingIgnore=true;return mesh;
}

/** A disposable presentation layer. All coordinates are relative to the scene's
 * assembly root. A dotted external marker never claims to be a physical socket. */
export function createAssemblyPreview(){
  let root=null,state={links:[],ports:[],selected:null};
  const clear=()=>{removeOwned(root);root=null;state={links:[],ports:[],selected:null};};
  function update({parent,relativeTo,presentation,models,selected=null}){
    clear();if(!presentation||!parent||!relativeTo)return state;
    root=new THREE.Group();root.name='assembly-connection-preview';root.userData={kind:'assembly-preview',schematic:true,description:'连接预览；虚线端口标记不代表已核准插接或客体接通。'};parent.add(root);
    relativeTo.updateWorldMatrix(true,true);const inverse=relativeTo.matrixWorld.clone().invert(),frames=new Map(),used=new Map(),bounds=new THREE.Box3();
    const include=(point,pad=2)=>bounds.expandByPoint(point.clone().addScalar(pad)).expandByPoint(point.clone().addScalar(-pad));
    const connector=(end,model,port)=>model?.connectors?.[end.portId]||(end.portId==='in'&&model?.connector?.type===(typeof port.connector==='string'?port.connector:port.connector?.type)?model.connector:null);
    const resolve=end=>{
      if(!end)return null;const id=key(end);if(frames.has(id))return frames.get(id);
      const node=presentation.nodes.get(end.nodeId),model=models.get(end.nodeId),port=node?.ports.find(port=>port.id===end.portId);
      if(!node||!model?.ready||!port||!model.bounds||model.bounds.isEmpty())return null;
      const socket=connector(end,model,port);let point=null,sourceAnchor=false;
      if(socket?.anchor&&socket.normal?.isVector3&&Array.isArray(socket.sourceIds)&&socket.sourceIds.length){point=connectorFrame(socket,relativeTo).position;sourceAnchor=true;}
      else{
        // Exact id only. Never alias arbitrary numeric Grove ports to A/B/C.
        const anchor=model.root.getObjectByName(`connector:${end.portId}:mouth`);
        if(anchor?.userData.kind==='connector-anchor'&&anchor.parent?.userData.sourceIds?.length){anchor.updateWorldMatrix(true,false);point=anchor.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);sourceAnchor=true;}
      }
      const left=port.direction==='in',index=node.ports.filter(p=>(p.direction==='in')===left).findIndex(p=>p.id===port.id);
      if(!point){const b=model.bounds;point=new THREE.Vector3(left?b.min.x-7:b.max.x+7,b.max.y-5-Math.max(0,index)*7,b.max.z+3);}
      const frame={end:{...end},point,port,node,model,socket,sourceAnchor,left};frames.set(id,frame);return frame;
    };
    const showPort=frame=>{
      const id=key(frame.end);if(used.has(id))return;
      const active=key(selected)===id,m=marker(frame.point,active,frame.sourceAnchor);m.name=`assembly-port-marker:${frame.end.nodeId}:${frame.end.portId}`;m.userData.assemblyPort={...frame.end};root.add(m);include(frame.point,3);
      const text=`${frame.port.name}${frame.sourceAnchor?'':' · 位置示意'}`,tag=label(text);
      if(tag){tag.name=`assembly-port-label:${frame.end.nodeId}:${frame.end.portId}`;tag.position.copy(frame.point).add(new THREE.Vector3(frame.left?-21:21,0,3));root.add(tag);include(tag.position,20);}
      used.set(id,{...frame.end,selected:active,position:frame.point.toArray(),positionStatus:frame.sourceAnchor?'source-anchor':'schematic-position'});
    };
    for(const link of presentation.links){
      const a=resolve(link.a),b=resolve(link.b),record={id:link.id,kind:link.kind,rendering:'pending-model'};state.links.push(record);
      if(link.a&&!a||link.b&&!b)continue;
      if(!a&&!b)continue;
      if(a)showPort(a);if(b)showPort(b);
      if(a&&b&&link.kind==='cable'&&verifiedGrove(a.socket)&&verifiedGrove(b.socket)){
        const cable=createGroveCable(a.socket,b.socket,relativeTo);
        if(cable){cable.group.userData.assemblyLinkId=link.id;cable.group.userData.assemblyRendering='verified-grove';root.add(cable.group);record.rendering='verified-grove';continue;}
      }
      const start=a?.point||b.point.clone().add(new THREE.Vector3(-18,-10,8)),finish=b?.point||a.point.clone().add(new THREE.Vector3(18,-10,8)),color=colors[link.kind];
      let points;
      if(link.kind==='cable'){
        const span=Math.min(30,Math.max(12,start.distanceTo(finish)*.25));
        points=new THREE.CubicBezierCurve3(start,start.clone().add(new THREE.Vector3(span,0,8)),finish.clone().add(new THREE.Vector3(-span,0,8)),finish).getPoints(40);
      }else{
        const middle=(start.x+finish.x)/2;points=[start,new THREE.Vector3(middle,start.y,start.z+8),new THREE.Vector3(middle,finish.y,finish.z+8),finish];
      }
      const guide=line(points,color);guide.name=`assembly-preview-link:${link.id}`;guide.userData={pickIgnore:true,framingIgnore:true,assemblyLinkId:link.id,kind:link.kind,schematic:true};root.add(guide);for(const point of points)include(point);
      if(!a||!b){root.add(marker(a?finish:start,false,false));record.rendering='loose-schematic';}
      else record.rendering='schematic';
      const middle=points[Math.floor(points.length/2)],tag=label(a&&b?`${labels[link.kind]} · 未标定插合`:'悬空端示意');
      if(tag){tag.name=`assembly-link-label:${link.id}`;tag.position.copy(middle).add(new THREE.Vector3(0,4,3));root.add(tag);include(tag.position,20);}
      if(a&&b&&link.kind!=='cable'){
        // A small bracket/arrow glyph distinguishes rigid mates and Chain from
        // a flexible cable without changing either model's source transform.
        const p=finish.clone().lerp(start,.12),glyph=line([p.clone().add(new THREE.Vector3(-3,3,0)),p,p.clone().add(new THREE.Vector3(-3,-3,0))],color,false);glyph.name=`assembly-mate-glyph:${link.kind}`;root.add(glyph);
      }
    }
    if(selected){const frame=resolve(selected);if(frame)showPort(frame);}
    if(!bounds.isEmpty()){
      const size=bounds.getSize(new THREE.Vector3()).max(new THREE.Vector3(.1,.1,.1)),proxy=new THREE.Mesh(new THREE.BoxGeometry(...size.toArray()),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
      proxy.name='assembly-preview-framing';proxy.position.copy(bounds.getCenter(new THREE.Vector3()));proxy.userData.assemblyFramingProxy=true;root.add(proxy);
    }
    state.ports=[...used.values()];state.selected=selected?{...selected}:null;root.userData.previewState=structuredClone(state);return structuredClone(state);
  }
  function updateScreenLabels(camera,height){
    if(!root||!camera?.isPerspectiveCamera||!Number.isFinite(height)||height<1)return;
    const factor=2/(height*camera.projectionMatrix.elements[5]);
    root.traverse(object=>{if(object.isSprite)object.scale.set(138*factor,21*factor,1);});
  }
  return {update,clear,updateScreenLabels,dispose:clear,get group(){return root;},getState:()=>structuredClone(state)};
}
