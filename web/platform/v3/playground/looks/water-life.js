function fishGeometry(THREE) {
  // Head faces local -Z, matching the shared course motion sampler. The whole
  // animal, including its fins, stays inside the conservative contact box.
  const rings=[[-.48,.005],[-.43,.19],[-.29,.40],[-.11,.47],[.10,.39],[.25,.23],[.34,.065]];
  const vertices=[],uv=[],indices=[],sides=16;
  for(let row=0;row<rings.length;row++)for(let side=0;side<=sides;side++) {
    const [z,radius]=rings[row],angle=side/sides*Math.PI*2;
    vertices.push(Math.cos(angle)*radius,Math.sin(angle)*radius*.93,z);
    uv.push((z+.5),side/sides);
    if(row<rings.length-1&&side<sides) {
      const a=row*(sides+1)+side,b=a+sides+1;
      indices.push(a,a+1,b,b,a+1,b+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function fishSkin(THREE,species) {
  const width=256,height=128,pixels=new Uint8Array(width*height*4);
  const silver=species==='pelagic';
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const u=x/width,angle=y/height*Math.PI*2,back=Math.sin(angle)*.5+.5;
    const scales=Math.pow(Math.max(0,Math.cos(u*215+Math.sin(angle*28)*.7)),18)*.07;
    const stripe=silver?0:Math.pow(.5+.5*Math.sin(u*36+Math.sin(angle)*.3),14)*.40;
    const side=Math.pow(Math.abs(Math.cos(angle)),10),gill=Math.exp(-Math.pow((u-.25)*85,2))*.20;
    const palette=silver?[.62,.72,.72]:[.75,.59,.32];
    const shade=.90-back*.48+scales+side*.08-stripe-gill;
    const i=(y*width+x)*4;
    pixels.set(palette.map(value=>Math.round(Math.min(1,value*shade+.10*(1-back))*255)).concat(255),i);
  }
  const skin=new THREE.DataTexture(pixels,width,height);
  skin.colorSpace=THREE.SRGBColorSpace;skin.needsUpdate=true;
  return skin;
}

function finGeometry(THREE,tail=false) {
  const vertices=tail?[
    0,0,.31, 0,.43,.49, 0,.08,.45,
    0,0,.31, 0,.08,.45, 0,-.08,.45,
    0,0,.31, 0,-.08,.45, 0,-.43,.49,
  ]:[
    0,.28,-.13, 0,.48,.05, 0,.30,.23,
    -.20,-.04,-.22, -.46,-.10,.02, -.21,-.08,.07,
    .20,-.04,-.22, .21,-.08,.07, .46,-.10,.02,
    0,-.24,.03, 0,-.42,.17, 0,-.15,.28,
  ];
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.computeVertexNormals();return geometry;
}

function eyesGeometry(THREE) {
  const eye=new THREE.SphereGeometry(1,8,6),left=eye.clone(),right=eye.clone();
  left.scale(.039,.055,.027);right.scale(.039,.055,.027);
  left.translate(-.18,.085,-.365);right.translate(.18,.085,-.365);
  const position=[...left.attributes.position.array,...right.attributes.position.array];
  const normal=[...left.attributes.normal.array,...right.attributes.normal.array];
  const offset=left.attributes.position.count;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  geometry.setIndex([...left.index.array,...Array.from(right.index.array,index=>index+offset)]);
  eye.dispose();left.dispose();right.dispose();return geometry;
}

/** All instances follow the very same moving proxy matrices as contacts and LiDAR. */
export function createMarineLife({THREE,root,entries}) {
  const groups=new Map(),textures=[],fish=entries.filter(entry=>entry.object.fish);
  const body=fishGeometry(THREE),fins=finGeometry(THREE),tail=finGeometry(THREE,true),eyes=eyesGeometry(THREE);
  const size=new THREE.Vector3(),matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),turn=new THREE.Quaternion();
  const up=new THREE.Vector3(0,1,0);
  for(const entry of fish) {
    const species=entry.object.fish.species??'reef';
    if(!groups.has(species))groups.set(species,[]);
    groups.get(species).push(entry);
  }
  const batches=[];
  for(const [species,items] of groups) {
    const skin=fishSkin(THREE,species);textures.push(skin);
    const material=new THREE.MeshStandardMaterial({map:skin,roughness:.38,metalness:.08});
    const finMaterial=new THREE.MeshStandardMaterial({color:species==='pelagic'?'#859a9c':'#aa884b',roughness:.58,side:THREE.DoubleSide});
    const eyeMaterial=new THREE.MeshStandardMaterial({color:'#071514',roughness:.08});
    const meshes=[body,fins,tail,eyes].map((geometry,index)=>{
      const mesh=new THREE.InstancedMesh(geometry,index===0?material:index===3?eyeMaterial:finMaterial,items.length);
      mesh.name=`marine-${species}-${['bodies','fins','tails','eyes'][index]}`;
      mesh.userData.dynamicScene=true;mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);return mesh;
    });
    for(let index=0;index<items.length;index++)meshes[0].setColorAt(index,new THREE.Color('#ffffff').multiplyScalar(.87+(index%7)*.025));
    batches.push({items,meshes});
  }
  function update(timeS=0) {
    for(const {items,meshes} of batches) {
      for(const [index,{object,mesh:proxy}] of items.entries()) {
        size.fromArray(object.sizeM);matrix.compose(proxy.position,proxy.quaternion,size);
        for(const at of [0,1,3])meshes[at].setMatrixAt(index,matrix);
        const phase=object.fish.phase??index*.41;
        turn.setFromAxisAngle(up,Math.sin(timeS*(object.fish.species==='pelagic'?5:7)+phase)*.14);
        rotation.copy(proxy.quaternion).multiply(turn);matrix.compose(proxy.position,rotation,size);meshes[2].setMatrixAt(index,matrix);
      }
      for(const mesh of meshes)mesh.instanceMatrix.needsUpdate=true;
    }
  }
  update();
  return {update,dispose(){for(const texture of textures)texture.dispose();}};
}

export function seagrassGeometry(THREE) {
  const vertices=[],indices=[];
  // Ten narrow, curved leaves make a rooted tuft rather than a square banner.
  for(let leaf=0;leaf<10;leaf++) {
    const angle=leaf*2.39996,height=.60+(leaf%4)*.12,bend=.30+(leaf%3)*.07,start=vertices.length/3;
    for(let row=0;row<=8;row++) {
      const t=row/8,width=.039*(1-t)+.002,spread=bend*t*t;
      for(const side of [-1,1])vertices.push(Math.cos(angle)*spread-Math.sin(angle)*side*width,
        -.5+t*height,Math.sin(angle)*spread+Math.cos(angle)*side*width);
      if(row<8){const a=start+row*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
