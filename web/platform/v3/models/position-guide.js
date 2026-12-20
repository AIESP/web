import * as THREE from '../../vendor/three.module.min.js';
import {positionInFrame,changePartParent} from './part-placement.js';

// Readouts describe the editable pivot, not an axis-aligned mesh centre.
// Camera projection is presentation-only. Never use view axes to save a pose.
export function createPositionGuide({el,tr,button,translation,rotation,scale}){
  const region=el('div','','v3-position-guide'),switcher=el('div','','v3-position-space');
  const local=button('相对父级','Parent'),absolute=button('整机坐标','Assembly');
  switcher.append(local,absolute);
  const readout=el('div','','v3-position-readout'),caption=el('div'),coords=el('div','','v3-position-coords');
  const compass=el('div','','v3-position-compass');
  compass.setAttribute('aria-label',tr('当前输入坐标系的正轴方向','Positive axes of the input frame'));
  compass.setAttribute('role','img');
  const text=el('div');text.append(caption,coords);readout.append(compass,text);
  const hint=el('p','','helper v3-position-hint');
  region.append(switcher,readout,hint);
  const axes=['X','Y','Z'].map((axis,i)=>{
    const line=el('i'),label=el('b',axis),value=el('span');
    line.dataset.axis=label.dataset.axis=value.dataset.axis=axis;
    compass.append(line,label);coords.append(value);
    for(const vector of [translation,rotation,scale])vector.inputs[i].closest('label').dataset.axis=axis;
    return {line,label,value,axis};
  });
  let matrix,global=false,localLabel='',useAssembly=false,lastProjection='';
  const valid=()=>translation.inputs.every(input=>Number.isFinite(input.valueAsNumber));
  const inLocal=()=>global&&matrix?positionInFrame(translation.read(),matrix,true):translation.read();
  function read(){
    return {positionM:inLocal().map(value=>value/1000),rotationRad:rotation.read().map(value=>value*Math.PI/180),scale:scale.read()};
  }
  function fill(pose){
    const values=pose.positionM.map(value=>value*1000);
    translation.set(global&&matrix?positionInFrame(values,matrix):values);
    rotation.set(pose.rotationRad.map(value=>value*180/Math.PI));
    scale.set(pose.scale);update();
  }
  function update(){
    local.setAttribute('aria-pressed',String(!global));absolute.setAttribute('aria-pressed',String(global));
    translation.group.querySelector('legend').textContent=global?tr('整机位置 · mm','Assembly position · mm'):localLabel;
    if(!matrix)return;
    const values=valid()?(global?inLocal():positionInFrame(translation.read(),matrix)):null;
    caption.textContent=global?tr('相对位置 · mm','Relative position · mm'):tr('整机位置 · mm','Assembly position · mm');
    for(const [i,{axis,value}] of axes.entries()){
      value.textContent=axis+' '+(values?Number(values[i].toFixed(3)):'—');
    }
    hint.textContent=global?tr('仅位置用整机坐标。转角仍相对父级。','Only position uses assembly axes. Rotation stays local.')
      :tr('正轴随视角显示。⊙ 朝向你，⊗ 背向你。','Positive axes follow the view. ⊙ towards you, ⊗ away.');
  }
  function switchTo(next){
    if(!matrix||!useAssembly||next===global)return;
    if(!valid()){translation.inputs.find(input=>!Number.isFinite(input.valueAsNumber))?.reportValidity();return;}
    const values=positionInFrame(translation.read(),matrix,global);
    global=next;translation.set(values);update();lastProjection='';
    if(lastCamera)project(lastCamera);
  }
  local.addEventListener('click',()=>switchTo(false));
  absolute.addEventListener('click',()=>switchTo(true));
  for(const input of translation.inputs)input.addEventListener('input',update);
  let lastCamera;
  function project(cameraFromAssembly){
    if(region.hidden||!matrix)return;
    lastCamera=cameraFromAssembly;
    const camera=global?cameraFromAssembly:cameraFromAssembly.clone().multiply(matrix);
    const vectors=axes.map((_,i)=>new THREE.Vector3().setFromMatrixColumn(camera,i).normalize());
    const key=vectors.map(v=>v.toArray().map(n=>n.toFixed(3))).join();
    if(key===lastProjection)return;
    lastProjection=key;
    for(const [i,{line,label,axis}] of axes.entries()){
      const {x,y,z}=vectors[i],size=Math.hypot(x,y),edge=size<.22;
      line.hidden=edge;
      line.style.transform='rotate('+Math.atan2(-y,x)+'rad) scaleX('+size+')';
      label.textContent=axis+(edge?(z>0?'⊙':'⊗'):'');
      label.style.left=(edge?50:50+37*x/Math.sqrt(size))+'%';
      label.style.top=(edge?64:50-37*y/Math.sqrt(size))+'%';
    }
  }
  return {region,read,fill,project,
    configure({frame,reset,enabled,label}){
      matrix=frame;localLabel=label;useAssembly=!!frame&&enabled;
      if(reset||!useAssembly)global=false;
      switcher.hidden=!useAssembly;
      region.hidden=!frame;
      update();lastProjection='';
      if(lastCamera)project(lastCamera);
    },
    reparent(next){
      if(!matrix||!next||!valid()||!rotation.read().every(Number.isFinite))return false;
      const pose=changePartParent(read(),matrix,next);
      matrix=next;fill(pose);update();return true;
    },
  };
}
