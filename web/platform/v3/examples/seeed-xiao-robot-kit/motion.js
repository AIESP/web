import * as THREE from '../../../vendor/three.module.min.js';
import {xiaoPwmAxes} from '../../../xiao-robot-pwm.js';

// Render-only. A pose update never feeds an encoder or changes the authored
// mesh transform stored in the project. The wheel estimate uses the nominal
// 170 rpm at 5 V and the 15% dead band from Seeed's example, at guest time.
const radiansPerSecond=170*2*Math.PI/60;
const wheelAngle=(time,duty)=>Math.abs(duty)<.15?0:time*duty*radiansPerSecond;
export function createXiaoMotionPreview({binding,models}) {
  const joints=new Map();
  const neutral=joint=>{
    if(joint.node.quaternion.equals(joint.displayed))joint.node.quaternion.copy(joint.base);
  };
  function clear() {
    for(const joint of joints.values())neutral(joint);
    joints.clear();
  }
  function connect(scene){
    const axes=xiaoPwmAxes(scene),active=new Set();
    for(const item of axes?scene.accessories:[]) {
      const {connector,driven,axis,modelId}=item.parameters??{};
      if(modelId!==binding.modelId||(!axes.motors.includes(connector)&&!axes.servos.includes(connector))||
         !Array.isArray(axis)||axis.length!==3||!axis.every(Number.isFinite)||
         Math.abs(Math.hypot(...axis)-1)>.0001||!driven||driven===binding.nodeId)continue;
      const node=models.getMeshNode({modelId,nodeId:driven});
      if(!node?.matrixAutoUpdate||active.has(node))continue;
      active.add(node);
      const old=joints.get(connector);
      if(old?.node===node)continue;
      if(old)neutral(old);
      joints.set(connector,{node,axis:new THREE.Vector3(...axis).normalize(),
        base:node.quaternion.clone(),displayed:node.quaternion.clone(),angle:0,time:null,duty:0});
    }
    for(const [id,joint] of joints)if(!active.has(joint.node)){neutral(joint);joints.delete(id);}
  }
  function rotate(joint,angle){
    // An intervening edit (including a reparent) becomes the new reference.
    if(!joint.node.quaternion.equals(joint.displayed))joint.base.copy(joint.node.quaternion);
    joint.node.quaternion.copy(joint.base);
    joint.node.rotateOnAxis(joint.axis,angle);
    joint.displayed.copy(joint.node.quaternion);
  }
  function update({motors,servos,motorOutput}){
    if(servos)for(const [id,joint] of joints)if(id.startsWith('SERVO')) {
      const servo=servos.find(entry=>entry.id===id&&entry.source==='guest-servo-pwm');
      rotate(joint,THREE.MathUtils.degToRad(servo?.targetDegrees??0));
    }
    if(motors)for(const [id,joint] of joints)if(id.startsWith('M')){
      const next=motorOutput?.model==='xiao-plus-ledc'?motorOutput.guestTime:null;
      if(next===null||next<joint.time)joint.angle=0;
      else if(joint.time!==null)joint.angle=(joint.angle+wheelAngle(next-joint.time,joint.duty))%(2*Math.PI);
      joint.duty=motors.find(item=>item.id===id)?.signedDuty??0;
      joint.time=next;
      rotate(joint,joint.angle);
    }
  }
  return {connect,clear,update};
}
