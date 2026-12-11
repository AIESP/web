import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';

const asset = file => new URL('../assets/air/'+file,import.meta.url);
const materialMaps = (name,tileM)=>({
  albedo:asset(name+'-albedo.webp'),
  normal:asset(name+'-normal.webp'),
  arm:asset(name+'-arm.webp'),
  tileM,
});

function randomSequence(seed) {
  return ()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

function fixture(THREE,root,name,geometry,material,position,rotation) {
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=name;
  mesh.position.fromArray(position);
  if (rotation) mesh.rotation.fromArray(rotation);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  mesh.userData.airFixture=true;
  root.add(mesh);
  return mesh;
}

function facadeDetails({THREE,root,meshes,surface}) {
  const jobs=[];
  const steel=new THREE.MeshStandardMaterial({color:'#414843',roughness:.67,metalness:.48});
  const galvanized=new THREE.MeshStandardMaterial({color:'#6b7069',roughness:.61,metalness:.55});
  const sill=new THREE.MeshStandardMaterial({color:'#69645a',roughness:.92});
  const dark=new THREE.MeshStandardMaterial({color:'#1d201c',roughness:.88});
  const add=(id,size,material,position,rotation)=>
    fixture(THREE,root,id,new THREE.BoxGeometry(...size),material,position,rotation);
  for (let i=0;i<2;i++) {
    const wall=meshes.get('factory-wing-'+i), roof=meshes.get('factory-roof-'+i);
    const [x,,z]=wall.position.toArray(),side=i?-1:1;
    const aisleX=x+side*.607;
    jobs.push(surface(wall,{...materialMaps('brick',1.8),color:'#eddfce',roughness:.92,normalStrength:1}));
    jobs.push(surface(roof,{...materialMaps('roof',2),color:'#d8d8cd',roughness:.85,metalness:.39,normalStrength:.77}));
    add('foundation-'+i,[1.206,.13,3.922],sill,[x,.067,z]);
    add('roof-gutter-'+i,[.048,.053,4.03],steel,[x+side*.65,1.70,z]);
    for (let j=0;j<13;j++) {
      add('roof-standing-seam-'+i+'-'+j,[.009,.015,3.98],galvanized,[x-.584+.096*j,1.782,z]);
    }
    const shutter=add('service-shutter-'+i,[.89,1.11,.018],steel,[x,.615,z+1.958]);
    jobs.push(surface(shutter,{...materialMaps('roof',1.1),color:i?'#a5b0a9':'#aeb2a1',
      roughness:.89,metalness:.29,normalStrength:.82}));
    for (const sign of [-1,1]) {
      add('shutter-guide-'+i+'-'+sign,[.037,1.19,.038],steel,[x+sign*.464,.62,z+1.962]);
    }
    add('shutter-header-'+i,[.984,.055,.048],sill,[x,1.219,z+1.970]);
    for (let j=0;j<12;j++) {
      const rail=add('shutter-joint-'+i+'-'+j,[.883,.012,.011],galvanized,[x,.095+j*.091,z+1.970]);
      rail.castShadow=false;
    }
    for (let j=0;j<4;j++) {
      const inset=meshes.get('factory-window-'+i+'-'+j);
      const old=inset.material;
      inset.material=new THREE.MeshPhysicalMaterial({
        color:j===2?'#272b28':'#455658',roughness:.19+j*.045,metalness:.27,clearcoat:.82,
        clearcoatRoughness:.3,envMapIntensity:.85,
      });
      old.dispose();
      const [,y,wz]=inset.position.toArray();
      for (const sign of [-1,1]) {
        add('window-side-'+i+'-'+j+'-'+sign,[.043,.53,.029],steel,[aisleX,y,wz+sign*.216]);
        add('window-rail-'+i+'-'+j+'-'+sign,[.043,.027,.438],steel,[aisleX,y+sign*.256,wz]);
      }
      add('window-center-mullion-'+i+'-'+j,[.029,.50,.009],galvanized,[aisleX+side*.006,y,wz+.02]);
      add('window-transom-'+i+'-'+j,[.029,.011,.412],steel,[aisleX+side*.006,y+.053,wz]);
      add('drip-sill-'+i+'-'+j,[.071,.025,.468],sill,[aisleX+side*.014,y-.273,wz]);
    }
    add('expansion-mark-'+i,[.015,1.49,.012],dark,[aisleX,.86,z+1.75]);

    const chimney=meshes.get('brick-chimney-'+i),cap=meshes.get('chimney-cap-'+i);
    const [,capY,chimneyZ]=cap.position.toArray();
    jobs.push(surface(chimney,{...materialMaps('brick',1.36),color:'#bd9b7e',roughness:.99,normalStrength:1.1}));
    jobs.push(surface(cap,{...materialMaps('concrete',.76),color:'#b6ada1',roughness:.88,normalStrength:.72}));
    fixture(THREE,root,'steel-flue-rim-'+i,new THREE.TorusGeometry(.174,.015,7,36),steel,
      [x,capY+.061,chimneyZ],[Math.PI/2,0,0]);
    fixture(THREE,root,'flue-interior-'+i,new THREE.CircleGeometry(.17,32),dark,
      [x,capY+.056,chimneyZ],[-Math.PI/2,0,0]);
  }
  return jobs;
}

function gateDetails({THREE,root,meshes}) {
  const steel=new THREE.MeshStandardMaterial({color:'#333433',roughness:.72,metalness:.48});
  const clamp=new THREE.MeshStandardMaterial({color:'#9f9b8a',roughness:.62,metalness:.53});
  const stripe=new THREE.MeshStandardMaterial({color:'#262a28',roughness:.7});
  for (const [id,mesh] of meshes) {
    if (id.startsWith('race-gate-')) {
      mesh.material.roughness=.72;
      mesh.material.metalness=.09;
      const [x,y,z]=mesh.position.toArray();
      const beam=id.includes('-beam-');
      const dims=beam?[.036,.0554,.0655]:[.0605,.027,.0655];
      for (const end of [-1,1]) {
        const center=beam?[x+end*.326,y,z]:[x,y+end*.273,z];
        fixture(THREE,root,id+'-weathered-webbing-'+end,new THREE.BoxGeometry(...dims),stripe,center);
      }
      if (!beam) {
        for (const end of [-1,1]) {
          fixture(THREE,root,id+'-fastener-'+end,new THREE.CylinderGeometry(.004,.004,.002,8),
            clamp,[x,y+end*.293,z+.0334],[Math.PI/2,0,0]);
        }
      }
    }
    if (!id.startsWith('optical-panel-')) continue;
    const old=mesh.material;
    const mirror=Number(id.at(-1))%2===1;
    mesh.material=mirror
      ? new THREE.MeshStandardMaterial({color:'#d1d7d7',metalness:1,roughness:.11,envMapIntensity:1.05})
      : new THREE.MeshPhysicalMaterial({color:'#edfaf7',metalness:0,roughness:.07,transmission:.91,
        thickness:.018,ior:1.49,attenuationDistance:.7,attenuationColor:'#bbd9ce',envMapIntensity:1.0});
    old.dispose();
    mesh.castShadow=mirror;
    for (const sign of [-1,1]) {
      const [x,y,z]=mesh.position.toArray();
      fixture(THREE,root,id+'-edge-'+sign,new THREE.BoxGeometry(.49,.025,.036),
        steel,[x,y+sign*.431,z]);
    }
  }
}

function yardDetails({THREE,root,meshes,surface}) {
  const random=randomSequence(64018);
  const yard=meshes.get('factory-yard');
  const concrete=surface(yard,{...materialMaps('concrete',2),color:'#e7e5db',roughness:.93,normalStrength:1});
  const terrain=new THREE.PlaneGeometry(46,44,36,34);
  terrain.rotateX(-Math.PI/2);
  terrain.translate(0,0,-4);
  const positions=terrain.getAttribute('position');
  for (let i=0;i<positions.count;i++) {
    const x=positions.getX(i),z=positions.getZ(i);
    const edge=Math.max(Math.abs(x)-4,Math.abs(z+3.7)-5.5);
    const rises=Math.min(1,Math.max(0,edge)*.26);
    const height=.11*Math.sin(.51*x+.12*z)+.075*Math.sin(.92*z)+random()*.045;
    positions.setY(i,-.13+height*rises);
  }
  terrain.computeVertexNormals();
  const shore=fixture(THREE,root,'uneven-factory-surrounds',terrain,new THREE.MeshStandardMaterial({
    color:'#5b5b43',roughness:1,
  }),[0,0,0]);
  shore.castShadow=false;
  const earth=surface(shore,{...materialMaps('yard',2),color:'#aeae96',roughness:1,normalStrength:.61});
  const seal=new THREE.MeshStandardMaterial({color:'#34322c',roughness:1,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  for (const z of [-8.02,-5.98,-3.46,-1.61,.83]) {
    const line=fixture(THREE,root,'sealed-yard-joint',new THREE.PlaneGeometry(7.96,.005+random()*.004),
      seal,[0,.0013,z],[-Math.PI/2,0,0]);
    line.castShadow=false;
  }

  const gravel=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.039,0),
    new THREE.MeshStandardMaterial({color:'#a09b88',roughness:1,flatShading:true}),210);
  gravel.name='spalled-concrete-and-gravel-at-yard-edge';
  const pebble=new THREE.Object3D();
  const tone=new THREE.Color();
  for (let i=0;i<gravel.count;i++) {
    const side=i%2===0?1:-1;
    const spread=random();
    const z=-9+random()*12.2;
    pebble.position.set(side*(3.94+spread*.48),spread>.20?-.111:.006,z);
    pebble.rotation.set(random()*3,random()*3,random());
    pebble.scale.setScalar(.14+random()*.64);
    pebble.scale.y*=.63;
    pebble.updateMatrix();
    gravel.setMatrixAt(i,pebble.matrix);
    const gray=.51+random()*.31;
    gravel.setColorAt(i,tone.setRGB(gray,gray*.97,gray*.91));
  }
  gravel.receiveShadow=true;
  root.add(gravel);
  return [concrete,earth];
}

function addReeds({THREE,root,meshes,preset}) {
  const leaves=new THREE.BufferGeometry();
  const green=[.29,.30,.14],yellow=[.47,.40,.20];
  const positions=[], tint=[],indices=[];
  const entries=preset.objects.filter(item=>item.id.startsWith('reed-'));
  const random=randomSequence(89);
  const crowns=new THREE.InstancedMesh(new THREE.CapsuleGeometry(.0045,.035,3,5),
    new THREE.MeshStandardMaterial({color:'#b29263',roughness:.99}),entries.length);
  const stemCluster=new THREE.Group();
  stemCluster.name='bent-reeds-and-seed-heads';
  const nearAnchor=new THREE.Vector3(-1.35,0,-.69);
  stemCluster.position.copy(nearAnchor);
  const transform=new THREE.Object3D();
  for (const [i,item] of entries.entries()) {
    const raw=meshes.get(item.id);
    if (raw) raw.visible=false;
    const [x,,z]=item.positionM,h=item.heightM;
    const px=x-nearAnchor.x,pz=z-nearAnchor.z;
    const leaning=.016+random()*.036;
    transform.position.set(px+leaning,h*.95,pz);
    transform.rotation.z=-.08-random()*.17;
    transform.scale.setScalar(.69+random()*.47);
    transform.updateMatrix();
    crowns.setMatrixAt(i,transform.matrix);
    for (let blade=0;blade<4;blade++) {
      const at=positions.length/3, az=i*.438+blade*1.78;
      const along=blade===0?leaning:.03+random()*.09;
      const high=blade===0?h*.94:h*(.24+random()*.57);
      const wide=blade===0?.0022:.007+random()*.007;
      const startY=blade===0?0:h*.18;
      for (let step=0;step<=7;step++) {
        const t=step/7,stepX=px+Math.cos(az)*along*t*t,stepZ=pz+Math.sin(az)*along*t*t;
        const stepY=startY+high*t*(1-(blade===0?0:.28)*t);
        const w=wide*(1-.98*t)/2;
        positions.push(stepX-Math.sin(az)*w,stepY,stepZ+Math.cos(az)*w,
          stepX+Math.sin(az)*w,stepY,stepZ-Math.cos(az)*w);
        const color=green.map((value,index)=>value+(yellow[index]-value)*t);
        tint.push(...color.map(v=>v*.75),...color);
        if (step>0) indices.push(at+step*2-2,at+step*2-1,at+step*2,at+step*2-1,at+step*2+1,at+step*2);
      }
    }
  }
  leaves.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  leaves.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  leaves.setIndex(indices);
  leaves.computeVertexNormals();
  const reedMesh=new THREE.Mesh(leaves,new THREE.MeshStandardMaterial({vertexColors:true,
    side:THREE.DoubleSide,roughness:.91}));
  reedMesh.receiveShadow=true;
  crowns.receiveShadow=true;
  stemCluster.add(reedMesh,crowns);
  root.add(stemCluster);
  return stemCluster;
}

function smokeTexture(THREE) {
  const size=96, data=new Uint8Array(size*size*4),random=randomSequence(4401);
  const scales=[5,11,23,42];
  const grids=scales.map(n=>Array.from({length:(n+1)*(n+1)},()=>random()));
  const smooth=t=>t*t*(3-2*t);
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const u=x/(size-1),v=y/(size-1);
      let noise=0;
      scales.forEach((n,index)=>{
        const px=Math.min(n-.0001,u*n),py=Math.min(n-.0001,v*n);
        const xi=Math.floor(px),yi=Math.floor(py),dx=smooth(px-xi),dy=smooth(py-yi);
        const values=grids[index],row=yi*(n+1)+xi;
        const a=values[row]+dx*(values[row+1]-values[row]);
        const b=values[row+n+1]+dx*(values[row+n+2]-values[row+n+1]);
        noise+=(a+(b-a)*dy)*.58**index;
      });
      const distance=Math.hypot((u-.5)*2,(v-.5)*2);
      const envelope=Math.max(0,Math.min(1,(1-distance)*2.8));
      const density=Math.max(0,Math.min(1,noise-.34))*envelope**1.5;
      const index=(y*size+x)*4;
      const gray=Math.round(162+Math.min(1,noise*.56+v*.31)*69);
      data.set([gray+4,gray+4,gray,Math.round(density*255)],index);
    }
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=texture.minFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function chimneyPlumes({THREE,root,meshes}) {
  const previous=root.getObjectByName('chimney-smoke');
  if (previous) {
    const material=previous.children[0]?.material;
    for (const child of previous.children) child.geometry.dispose();
    material?.dispose();
    previous.removeFromParent();
  }
  const map=smokeTexture(THREE),puffs=[];
  const random=randomSequence(1942);
  const sources=[...meshes].filter(([id])=>/^chimney-cap-\d$|^air-industrial-stack-cap-|^air-exhaust-duct-/.test(id));
  for (const [chimney,[id,mesh]] of sources.entries()) {
    const base=mesh.position.clone();
    const scale=id.startsWith('chimney-cap-')?1:id.startsWith('air-exhaust')?4:8;
    if(id.startsWith('air-exhaust'))base.y+=8.5;
    for (let i=0;i<10;i++) {
      const material=new THREE.SpriteMaterial({map,transparent:true,opacity:0,depthWrite:false});
      const puff=new THREE.Sprite(material);
      puff.name='chimney-vapor-'+chimney+'-'+i;
      root.add(puff);
      puffs.push({base,puff,scale,phase:(i+random()*.5)/10,waver:random()*6.28});
    }
  }
  return {map,puffs};
}

function installPipework(source,root) {
  const fittings=[
    ['pipe02',[-3.56,.37,-4.53],[Math.PI/2,0,0],.64],
    ['pipe03',[3.31,.43,-4.97],[0,0,Math.PI/2],.57],
    ['pipe01',[2.28,.44,-2.24],[0,0,0],.71],
    ['pipe07',[-2.62,.31,-2.235],[0,Math.PI/2,0],.61],
  ];
  for (const [id,position,rotation,scale] of fittings) {
    const part=source.getObjectByName('modular_industrial_pipes_01_'+id)?.clone(true);
    if (!part) continue;
    part.position.fromArray(position);
    part.rotation.fromArray(rotation);
    part.scale.setScalar(scale);
    part.castShadow=part.receiveShadow=true;
    root.add(part);
  }
}

function metricUV(THREE,geometry,tileM) {
  const position=geometry.attributes.position,normal=geometry.attributes.normal,prior=geometry.attributes.uv;
  if(!position || !normal || !prior)return;
  const uv=new Float32Array(position.count*2);
  if(geometry.type==='CylinderGeometry') {
    for(let i=0;i<position.count;i++)uv.set([prior.getX(i)*2*Math.PI*geometry.parameters.radiusTop/tileM,
      prior.getY(i)*geometry.parameters.height/tileM],i*2);
  } else for(let i=0;i<position.count;i++) {
    const x=Math.abs(normal.getX(i)),y=Math.abs(normal.getY(i)),z=Math.abs(normal.getZ(i));
    uv.set(y>=x&&y>=z?[position.getX(i)/tileM,-position.getZ(i)/tileM]:
      x>=z?[-position.getZ(i)/tileM,position.getY(i)/tileM]:[position.getX(i)/tileM,position.getY(i)/tileM],i*2);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}

async function campusSurfaces({THREE,texture,preset,meshes}) {
  const specifications={brick:materialMaps('brick',1.8),roof:materialMaps('roof',3),
    concrete:materialMaps('concrete',3),yard:materialMaps('yard',5)};
  const materials=Object.fromEntries(await Promise.all(Object.entries(specifications).map(async([name,specification])=>{
    const [map,normalMap,arm]=await Promise.all([texture(specification.albedo),texture(specification.normal,{srgb:false}),
      texture(specification.arm,{srgb:false})]);
    return[name,new THREE.MeshStandardMaterial({color:'#deded2',roughness:.92,map,normalMap,
      aoMap:arm,roughnessMap:arm,metalnessMap:arm,normalScale:new THREE.Vector2(.8,.8)})];
  })));
  const plain=new Map();
  for(const item of preset.objects) {
    if(!item.id.startsWith('air-'))continue;
    const mesh=meshes.get(item.id);
    if(!mesh)continue;
    if(item.motion || item.floating)mesh.userData.playgroundMoving=true;
    if(item.role==='inspection-target')continue;
    let kind;
    if(item.role==='brick-wall'||item.role==='brick-stack')kind='brick';
    else if(item.role==='roof')kind='roof';
    else if(item.role==='yard-surface')kind='yard';
    else if(['concrete','bridge-deck','building','wall'].includes(item.role))kind='concrete';
    mesh.material.dispose();
    if(kind) {
      metricUV(THREE,mesh.geometry,specifications[kind].tileM);mesh.material=materials[kind];
    } else {
      const key=(item.optical??item.role??'plain')+':'+item.color;
      if(!plain.has(key))plain.set(key,item.optical==='glass'
        ? new THREE.MeshPhysicalMaterial({color:'#d1e3df',roughness:.09,metalness:.04,transparent:true,
          opacity:.23,clearcoat:1,depthWrite:false,side:THREE.DoubleSide})
        : new THREE.MeshStandardMaterial({color:item.color,roughness:item.optical==='mirror'?.075:.63,
          metalness:item.optical==='mirror'?1:['steel-member','cable','mesh-wire','ventilation'].includes(item.role)?.64:0}));
      mesh.material=plain.get(key);
    }
    mesh.receiveShadow=true;
    if(item.role==='yard-surface') {mesh.castShadow=false;mesh.userData.noShadow=true;}
  }
}

function inspectionLabels({THREE,preset,meshes}) {
  if(!globalThis.document)return;
  for(const item of preset.objects.filter(item=>item.role==='inspection-target')) {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
    const context=canvas.getContext('2d');
    if(!context)continue;
    context.fillStyle='#e7e7d7';context.fillRect(0,0,512,512);
    context.fillStyle='#17281d';context.fillRect(18,18,476,476);
    context.fillStyle='#e7e7d7';context.fillRect(32,32,448,448);
    context.strokeStyle='#17281d';context.lineWidth=12;
    for(const radius of [45,89,132]) {context.beginPath();context.arc(256,220,radius,0,Math.PI*2);context.stroke();}
    context.lineWidth=6;context.beginPath();context.moveTo(75,220);context.lineTo(437,220);
    context.moveTo(256,40);context.lineTo(256,375);context.stroke();
    context.font='bold 27px sans-serif';context.textAlign='center';context.fillStyle='#17281d';
    const label=item.inspectionLabel??'INSPECT';
    context.fillText(label,256,433,420);
    context.font='18px sans-serif';context.fillText('POSITION / HEADING / DETAIL',256,462);
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
    const mesh=meshes.get(item.id);mesh.material.dispose();
    mesh.material=new THREE.MeshStandardMaterial({map,roughness:.9,side:THREE.DoubleSide});
  }
}

function instanceAuthoredModel(THREE,root,source,objects,meshes,name,castShadow=false) {
  if(!objects.length)return;
  source.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const pose=new THREE.Object3D(),scaled=new THREE.Vector3(),offset=new THREE.Vector3();
  source.traverse(part=>{
    if(!part.isMesh)return;
    const batch=new THREE.InstancedMesh(part.geometry,part.material,objects.length);
    batch.name=name+':'+part.name;batch.castShadow=castShadow;batch.receiveShadow=true;batch.userData.noShadow=!castShadow;
    for(const [index,item] of objects.entries()) {
      scaled.set(...item.sizeM).divide(size);
      pose.rotation.fromArray(item.rotationRad??[0,0,0]);pose.scale.copy(scaled);
      offset.copy(center).multiply(scaled).applyEuler(pose.rotation);
      pose.position.fromArray(item.positionM).sub(offset);pose.updateMatrix();
      batch.setMatrixAt(index,pose.matrix.clone().multiply(part.matrixWorld));
    }
    batch.computeBoundingSphere();root.add(batch);
  });
  for(const item of objects) {const mesh=meshes.get(item.id);if(mesh)mesh.visible=false;}
}

function campusDetails({THREE,root,preset}) {
  const steel=new THREE.MeshStandardMaterial({color:'#6b7773',roughness:.71,metalness:.51});
  const dark=new THREE.MeshStandardMaterial({color:'#293c3a',roughness:.42,metalness:.18});
  const add=(id,size,material,position)=>fixture(THREE,root,id,new THREE.BoxGeometry(...size),material,position);
  if(!preset.objects.some(item=>item.id==='air-warehouse-floor'))return;
  for(const side of [-1,1])for(let i=0;i<8;i++) {
    const x=-57+side*24.29,z=-45-i*5.7;
    add('campus-warehouse-window-'+side+'-'+i,[.055,3.2,3.6],dark,[x,14,z]);
    for(const edge of [-1,1]) {
      add('campus-window-sill-'+side+'-'+i+'-'+edge,[.09,.10,3.85],steel,[x+side*.02,14+edge*1.65,z]);
      add('campus-window-mullion-'+side+'-'+i+'-'+edge,[.09,3.4,.10],steel,[x+side*.02,14,z+edge*1.85]);
    }
  }
  for(let i=0;i<5;i++) {
    const x=122+(i%2)*29,z=-26-i*18,h=10+i*7;
    for(let floor=3;floor<h-1;floor+=3.3)for(let col=0;col<5;col++) {
      for(const side of [-1,1])add('campus-building-window-'+i+'-'+floor+'-'+col+'-'+side,[2.5,1.8,.045],
        dark,[x-7.5+col*3.75,floor,z+side*8.03]);
    }
    for(const side of [-1,1])add('campus-rooftop-drain-'+i+'-'+side,[.12,h,.14],steel,[x+side*9.9,h/2,z+8.12]);
  }
}

function installCampusPipework(source,root) {
  const fittings=[['pipe02',[-80,4,-66],[Math.PI/2,0,0],9],
    ['pipe03',[-33,4,-79],[0,0,Math.PI/2],7],['pipe01',[80,2,-46],[0,0,0],7],
    ['pipe07',[-132,3,-30],[0,Math.PI/2,0],10]];
  for(const [id,position,rotation,scale] of fittings) {
    const mesh=source.getObjectByName('modular_industrial_pipes_01_'+id)?.clone(true);
    if(!mesh)continue;
    mesh.name='Campus-scanned-pipework:'+id;mesh.position.fromArray(position);mesh.rotation.fromArray(rotation);
    mesh.scale.setScalar(scale);mesh.castShadow=mesh.receiveShadow=true;root.add(mesh);
  }
}

function batchCampusGeometry(THREE,root) {
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert(),groups=new Map();
  root.traverse(mesh=>{
    if(!mesh.isMesh || mesh.isInstancedMesh || !mesh.visible || !mesh.material?.isMaterial || mesh.material.transparent)return;
    for(let node=mesh;node&&node!==root;node=node.parent)
      if(node.userData.playgroundMoving || node.userData.dynamicScene)return;
    const key=[mesh.material.uuid,mesh.castShadow,mesh.receiveShadow,!!mesh.userData.noShadow].join(':');
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(mesh);
  });
  for(const meshes of groups.values()) {
    if(meshes.length<3)continue;
    const pieces=meshes.map(mesh=>mesh.geometry.clone().applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld)));
    const geometry=mergeGeometries(pieces,false);pieces.forEach(piece=>piece.dispose());
    if(!geometry)continue;
    const first=meshes[0],batch=new THREE.Mesh(geometry,first.material);
    batch.name='Air-campus-static-batch:'+first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
    batch.userData.noShadow=!!first.userData.noShadow;geometry.computeBoundingSphere();
    for(const mesh of meshes)mesh.visible=false;
    root.add(batch);
  }
}

function batchBoxFixtures(THREE,root) {
  const batches=new Map();
  for (const mesh of [...root.children]) {
    if (!mesh.userData.airFixture || mesh.geometry?.type!=='BoxGeometry' || mesh.material.map) continue;
    let draw=batches.get(mesh.material);
    if (!draw) batches.set(mesh.material,draw=new Map());
    const shadows=Number(mesh.castShadow)*2+Number(mesh.receiveShadow);
    if (!draw.has(shadows)) draw.set(shadows,[]);
    draw.get(shadows).push(mesh);
  }
  const matrix=new THREE.Matrix4(),size=new THREE.Vector3();
  for (const [material,draw] of batches) {
    for (const [shadows,meshes] of draw) {
      if (meshes.length<3) continue;
      const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,meshes.length);
      batch.name='air-fixtures-'+meshes[0].name;
      batch.castShadow=!!(shadows&2);
      batch.receiveShadow=!!(shadows&1);
      for (const [i,mesh] of meshes.entries()) {
        const {width,height,depth}=mesh.geometry.parameters;
        matrix.compose(mesh.position,mesh.quaternion,size.set(width,height,depth).multiply(mesh.scale));
        batch.setMatrixAt(i,matrix);
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      root.add(batch);
    }
  }
}

export async function decorate(context) {
  const {root,THREE,texture,model,signal,parameters,invalidate,preset,meshes}=context;
  const materials=[...facadeDetails(context),...yardDetails(context)];
  gateDetails(context);
  const reeds=addReeds(context);
  const {map,puffs}=chimneyPlumes(context);
  const update=({parameters,timeS=0})=>{
    const wind=parameters.windSpeedMps;
    const azimuth=parameters.windDirectionDeg*Math.PI/180;
    const spread=Math.min(.69,wind*.16+.07);
    reeds.rotation.x=spread*Math.cos(azimuth)*(.72+.22*Math.sin(timeS*1.7));
    reeds.rotation.z=-spread*Math.sin(azimuth)*(.74+.18*Math.sin(timeS*2.1));
    for (const {puff,base,phase,waver,scale=1} of puffs) {
      const age=(phase+timeS*.24)%1,drive=age*spread*1.75;
      const size=(.23+age*.84)*scale;
      puff.position.set(base.x+(Math.sin(azimuth)*drive+Math.sin(waver+age*3)*age*.17)*scale,
        base.y+(.08+age*(.98+spread*.55))*scale,
        base.z+(-Math.cos(azimuth)*drive+Math.cos(waver+age*3)*age*.16)*scale);
      puff.scale.set(size*1.32,size,.9);
      puff.material.rotation=waver*.43+age*.95;
      puff.material.opacity=Math.min(1,age*7)*Math.pow(1-age,1.25)*Math.min(.61,12/(parameters.visibilityM??8));
    }
  };
  update({parameters,timeS:0});
  try {
    const [equirectangular,background,pipes,shrub,rock]=await Promise.all([
      texture(asset('yard-sky.webp')),
      texture(new URL('../assets/ground/farm-field.hdr',import.meta.url)),
      model(asset('pipework.glb')),
      model(new URL('../assets/ground/shrub_03/shrub_03_1k.gltf',import.meta.url)),
      model(new URL('../assets/water/reef-ledge.glb',import.meta.url)),
      campusSurfaces(context),
      ...materials,
    ]);
    signal?.throwIfAborted();
    installPipework(pipes,root);
    installCampusPipework(pipes,root);
    campusDetails(context);
    inspectionLabels(context);
    instanceAuthoredModel(THREE,root,shrub,preset.objects.filter(item=>item.vegetation),meshes,'Scanned-air-course-foliage',true);
    instanceAuthoredModel(THREE,root,rock,preset.objects.filter(item=>item.role==='rock-face'),meshes,'Scanned-air-course-rock-faces');
    batchBoxFixtures(THREE,root);
    batchCampusGeometry(THREE,root);
    invalidate?.();
    return {environment:{equirectangular,background,rotationDeg:20},update,dispose:()=>map.dispose()};
  } catch (error) {
    map.dispose();
    throw error;
  }
}
