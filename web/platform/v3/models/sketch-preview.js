import * as THREE from '../../vendor/three.module.min.js';
import {partGeometry,partMaterial} from './part-mesh.js';

// Only the isolated editor uses this scene. Draw on changes, including
// orbit and resize, and release the temporary context when the editor closes.
export function sketchPreview(canvas){
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:false});
  renderer.setPixelRatio(Math.min(2,canvas.ownerDocument.defaultView.devicePixelRatio||1));
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10000);
  const sky=new THREE.HemisphereLight(0xffffff,0xd3e2ea,1.65);
  function light(x,y,z,power){
    const lamp=new THREE.DirectionalLight(0xffffff,power);lamp.position.set(x,y,z);scene.add(lamp);
  }
  scene.add(sky);light(-2,5,6,2.1);light(4,1,1,.65);light(0,-2,-4,.9);
  let mesh,lastKey,yaw,pitch,zoom,anchor=null;
  function disposeMesh(){
    if(!mesh)return;
    mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();
    mesh.children.forEach(edge=>{edge.geometry.dispose();edge.material.dispose();});
    mesh=null;
  }
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    renderer.setSize(w,h,false);
    if(mesh){
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(2400);
      camera.lookAt(0,0,0);camera.updateMatrixWorld();
      const bounds=mesh.geometry.boundingBox.clone().applyMatrix4(camera.matrixWorldInverse);
      const span=bounds.getSize(new THREE.Vector3());
      const half=.61*Math.max(span.x/(w/h),span.y)/zoom;
      camera.top=half;camera.bottom=-half;camera.right=half*w/h;camera.left=-camera.right;camera.updateProjectionMatrix();
    }
    renderer.render(scene,camera);
  }
  function reset(){yaw=.32;pitch=.42;zoom=1;draw();}
  function front(){yaw=0;pitch=0;zoom=1;draw();}
  function turn(dx,dy){yaw-=dx;pitch=THREE.MathUtils.clamp(pitch+dy,-1.54,1.54);draw();}
  function magnify(scale){zoom=THREE.MathUtils.clamp(zoom*scale,.55,4);draw();}
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    anchor={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(!anchor||!canvas.hasPointerCapture(e.pointerId))return;
    turn((e.clientX-anchor.x)*.012,(e.clientY-anchor.y)*.012);anchor={x:e.clientX,y:e.clientY};
  });
  canvas.addEventListener('lostpointercapture',()=>{anchor=null;});
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));},{passive:false});
  canvas.addEventListener('keydown',e=>{
    const delta={ArrowUp:[0,.14],ArrowDown:[0,-.14],ArrowLeft:[-.14,0],ArrowRight:[.14,0]}[e.key];
    if(delta){e.preventDefault();turn(...delta);}
    if(e.key==='Home')reset();
  });
  reset();
  return {reset,front,render(part,step){
    const key=JSON.stringify([part,step]);
    if(key!==lastKey){
      disposeMesh();
      if(part){
        const geometry=partGeometry(part,step);
        geometry.computeBoundingBox();
        mesh=new THREE.Mesh(geometry,partMaterial(part));
        const edges=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,25),
          new THREE.LineBasicMaterial({color:0x173833,transparent:true,opacity:.46}));
        mesh.add(edges);scene.add(mesh);
      }
      lastKey=key;
    }
    draw();
  },dispose(){disposeMesh();renderer.dispose();renderer.forceContextLoss();}};
}
