import * as THREE from './vendor/three.module.min.js';
export {normalizeAssemblyRotations} from './assembly-transform.js';

export function normalizeAssemblyPoses(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length>33)throw Error('Assembly poses require at most 33 node positions');
  return Object.fromEntries(Object.entries(value).map(([id,p])=>{if(!id||id.length>160||!Array.isArray(p)||p.length!==3||p.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))throw Error('Invalid assembly position in millimetres');return [id,[...p]];}));
}
export function scenePointerIntent({flat=false,altKey=false,shiftKey=false,hit=false,role='orbit'}={}){
  if(flat)return 'input';if(altKey)return 'orbit';if(shiftKey)return 'pan';return hit&&role==='orbit'?'object':'input';
}

// A captured intent never changes when modifier keys are released mid-drag.
// Six CSS pixels distinguish a grip from a stationary click. Pointer cancel,
// loss of capture and blur all finish through the same cancellation path.
export function createSceneEditGestures({onBegin=()=>{},onMove=()=>{},onEnd=()=>{},threshold=6}={}){
  let current=null;
  return {
    down(value){if(current||!['object','orbit','pan'].includes(value.kind))return false;current={...value,startX:value.x,startY:value.y,lastX:value.x,lastY:value.y,started:false};return true;},
    move({pointerId,x,y}){if(!current||current.pointerId!==pointerId)return null;const g=current;if(!g.started&&Math.hypot(x-g.startX,y-g.startY)<=threshold)return g.kind;if(!g.started){g.started=true;onBegin(g);}const dx=x-g.lastX,dy=y-g.lastY;g.lastX=x;g.lastY=y;onMove(g,{x,y,dx,dy});return g.kind;},
    up(pointerId,cancelled=false){if(!current||current.pointerId!==pointerId)return false;const g=current;current=null;if(g.started)onEnd(g,cancelled);return true;},
    release(){if(current)this.up(current.pointerId,true);},
    kind:id=>current?.pointerId===id?current.kind:null,
    get current(){return current;},
  };
}

export function dragOnCameraPlane(camera,rect,point,screenX,screenY){
  if(!camera?.isPerspectiveCamera||!point?.isVector3||!rect||rect.width<=0||rect.height<=0)return null;
  camera.updateMatrixWorld();const origin=camera.getWorldPosition(new THREE.Vector3()),ndc=new THREE.Vector3((screenX-rect.left)/rect.width*2-1,-(screenY-rect.top)/rect.height*2+1,.5),ray=new THREE.Ray(origin,ndc.unproject(camera).sub(origin).normalize()),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),point);
  return ray.intersectPlane(plane,new THREE.Vector3());
}
