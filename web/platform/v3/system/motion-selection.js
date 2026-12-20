// Resolve only relationships in this controller's plant. A body can carry
// several other joints. Its own primary joint takes precedence over those.
export function motionTarget(plant,{kind,id}={},activeJointId){
  if(!id||!Array.isArray(plant?.bodies))return null;
  const joints=Array.isArray(plant.joints)?plant.joints.filter(Boolean):[];
  if(kind==='joint'){
    const joint=joints.find(item=>item.id===id);
    if(!joint)return null;
    return joint.kind==='revolute'?{jointId:id,bodyId:null}:{jointId:null,bodyId:joint.childId};
  }
  if(kind!=='body'||!plant.bodies.some(body=>body?.id===id))return null;
  const related=joints.filter(item=>item.kind==='revolute'&&(item.childId===id||item.parentId===id));
  const joint=related.find(item=>item.childId===id&&!item.closure)??
    related.find(item=>item.id===activeJointId)??(related.length===1?related[0]:null);
  return {jointId:joint?.id??null,bodyId:id};
}

// The box follows the body's actual shape transform. The pivot is a sibling
// attached to the physics frame, which can be offset from the visible shape.
export function createMotionMarkers(THREE){
  const outline=new THREE.Box3Helper(new THREE.Box3(),0x007cb3);
  outline.material.depthTest=false;outline.material.depthWrite=false;outline.renderOrder=3;
  const pivot=new THREE.Group();
  const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.052,8,52),new THREE.MeshBasicMaterial({color:0xd97821,depthTest:false}));
  const spoke=new THREE.Mesh(new THREE.BoxGeometry(.92,.06,.06),ring.material);
  spoke.position.x=.48;
  for(const object of [ring,spoke]){object.renderOrder=4;pivot.add(object);}
  for(const object of [outline,ring,spoke])object.raycast=()=>{};
  function clear(){
    pivot.removeFromParent();outline.removeFromParent();
  }
  function select(group,joint,bodyId){
    clear();
    const mesh=bodyId&&group.getObjectByName(bodyId)?.children[0];
    if(mesh?.geometry){
      if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
      outline.box.copy(mesh.geometry.boundingBox);mesh.add(outline);
    }
    if(!joint?.axis)return;
    const child=group.getObjectByName(joint.childId),parent=group.getObjectByName(joint.parentId);
    if(!child||!parent)return;
    const worldAxis=new THREE.Vector3(...joint.axis).applyQuaternion(parent.quaternion);
    const local=worldAxis.applyQuaternion(child.quaternion.clone().invert()).normalize();
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),local);
    pivot.position.fromArray(joint.childAnchorM??[0,0,0]);
    const size=child.children[0]?.geometry?.parameters;
    const radius=size?.radius??Math.min(size?.width??.035,size?.height??.035)*.78;
    pivot.scale.setScalar(THREE.MathUtils.clamp(radius*.85,.006,.04));
    child.add(pivot);
  }
  return {outline,pivot,select,clear,dispose(){
    clear();outline.dispose();ring.geometry.dispose();spoke.geometry.dispose();ring.material.dispose();
  }};
}
