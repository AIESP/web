const asset = name=>new URL('../assets/ground/'+name,import.meta.url);
const maps = (name,tileM)=>({
  albedo:asset(name+'-albedo.webp'),
  normal:asset(name+'-normal.webp'),
  arm:asset(name+'-arm.webp'),
  tileM,
});
const asphalt = {...maps('asphalt',2),roughness:.94,normalStrength:.8};
const concrete = {...maps('concrete',1.23),roughness:.88,normalStrength:.85};
const gravel = {...maps('gravel',2),roughness:1,normalStrength:1};
const meadow = {...maps('meadow',15),roughness:1,normalStrength:.7};
const angleRight = Math.PI/2;

function randomGenerator(seed) {
  let state = seed;
  return ()=>{
    state = (Math.imul(1664525,state)+1013904223)>>>0;
    return state/4294967296;
  };
}

function box(THREE,root,name,size,position,material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size),material);
  mesh.name=name;
  mesh.position.set(...position);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  root.add(mesh);
  return mesh;
}

function softenConcreteEdges(THREE,mesh) {
  const {width,height,depth}=mesh.geometry.parameters;
  const bevel=Math.min(.004,height*.09);
  const halfX=width/2-bevel, halfY=height/2-bevel;
  const outline=new THREE.Shape();
  outline.moveTo(-halfX,-halfY);
  outline.lineTo(halfX,-halfY);
  outline.lineTo(halfX,halfY);
  outline.lineTo(-halfX,halfY);
  outline.closePath();
  mesh.geometry.dispose();
  mesh.geometry=new THREE.ExtrudeGeometry(outline,{depth:depth-2*bevel,steps:1,
    bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
  mesh.geometry.translate(0,0,-depth/2+bevel);
}

function gradeTerrain(THREE,root) {
  const geometry = new THREE.PlaneGeometry(126,146,84,94).rotateX(-angleRight);
  geometry.translate(0,0,-35);
  const vertices = geometry.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), z=vertices.getZ(i);
    const distance=Math.max(Math.abs(x)-4.25, Math.abs(z+3.4)-6.2,0);
    const hills=Math.min(1,distance/32);
    const height=hills*(Math.sin(x*.096+z*.043)*1.30+Math.cos(z*.125)*.65);
    const slope=Math.min(1,distance/4)*(.045*Math.sin(x*1.4+z*.8)+.021*Math.cos(z*2+x*.9));
    vertices.setY(i,-.055+height+slope);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#777d59',roughness:1}));
  mesh.name='Undulating field beyond the proving ground';
  mesh.receiveShadow=true;
  root.add(mesh);
  return mesh;
}

// Chips in the paint expose the road beneath the stripe. The layout of the
// existing lane geometry still determines the marks a camera sees.
function wornMarking(THREE,hex,seed) {
  const width=48,height=192,random=randomGenerator(seed);
  const bytes=new Uint8Array(width*height*4);
  const color = Number.parseInt(hex.slice(1),16);
  const rgb = [color>>16,(color>>8)&255,color&255];
  for (let y=0;y<height;y++) {
    const edgeWear=1.3+2*Math.sin(y*.19)+1.4*Math.sin(y*.67);
    for (let x=0;x<width;x++) {
      const index=(x+y*width)*4;
      const light=.72+.23*random()+.045*Math.sin(y*.043);
      const hole=random()<.065 || (x<1+edgeWear || x>=width-1-edgeWear) && random()<.58;
      for (let channel=0;channel<3;channel++) bytes[index+channel]=Math.round(rgb[channel]*light);
      bytes[index+3]=hole?0:255;
    }
  }
  const map=new THREE.DataTexture(bytes,width,height,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return new THREE.MeshStandardMaterial({map,alphaTest:.42,roughness:.9,polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-1});
}

function markWear(THREE,meshes,preset) {
  const markings=new Map();
  for (const item of preset.objects) {
    if (item.solid || /cone/.test(item.id)) continue;
    const mesh=meshes.get(item.id);
    if (!mesh) continue;
    const material=markings.get(item.color) ?? wornMarking(THREE,item.color,parseInt(item.color.slice(1),16));
    markings.set(item.color,material);
    mesh.material.dispose();
    mesh.material=material;
    // Road markings are painted onto the test pad. Their centers and headings
    // come from the existing course definitions.
    mesh.geometry.dispose();
    mesh.geometry=new THREE.PlaneGeometry(item.sizeM[0],item.sizeM[2]).rotateX(-angleRight);
    mesh.position.y=.0013;
    mesh.receiveShadow=true;
    mesh.castShadow=false;
  }
  return markings;
}

function roadHardware(THREE,root) {
  const dark=new THREE.MeshStandardMaterial({color:'#303538',roughness:.92,metalness:.22});
  const steel=new THREE.MeshStandardMaterial({color:'#92978d',metalness:.65,roughness:.43});
  const posts=new THREE.MeshStandardMaterial({color:'#555c57',metalness:.47,roughness:.73});
  const concreteBase=new THREE.MeshStandardMaterial({color:'#969589',roughness:.89});
  const curb=new THREE.Group();
  curb.name='Concrete drainage curb';
  root.add(curb);
  const curbs=[];
  const section=new THREE.Shape();
  const [first,...outline]=[[.018,-.077],[-.015,-.047],[-.014,-.031],[.016,-.012],[.016,.013],
    [-.014,.031],[-.014,.047],[.018,.077],[.024,.077],[-.008,.044],[-.008,.035],
    [.022,.016],[.022,-.016],[-.008,-.035],[-.008,-.044],[.024,-.077]];
  section.moveTo(...first);
  for (const point of outline) section.lineTo(...point);
  section.closePath();
  const railGeometry=new THREE.ExtrudeGeometry(section,{depth:1.186,bevelEnabled:false,steps:1});
  const fastenerGeometry=new THREE.CylinderGeometry(.009,.009,.012,8).rotateZ(-angleRight);
  for (const side of [-1,1]) {
    for (let n=0;n<18;n++) {
      const z=1.80-n*.596;
      const piece=box(THREE,curb,'Curb section '+side+'/'+n,[.10,.105,.587],
        [side*3.558,.028+(n%3)*.001,z],concreteBase);
      curbs.push(piece);
    }
    for (const z of [-.92,-5.73]) {
      box(THREE,root,'Cast iron side drain',[.151,.018,.23],[side*3.632,.006,z],dark);
      for (let i=0;i<8;i++) {
        box(THREE,root,'Side drain bar',[.129,.006,.013],[side*3.632,.017,z-.096+i*.026],steel);
      }
    }
    for (let n=0;n<9;n++) {
      const z=1.11-n*1.20;
      box(THREE,root,'Guardrail support',[.072,.53,.085],[side*4.34,.19,z],posts);
      const rail=new THREE.Mesh(railGeometry,steel);
      rail.name='Corrugated guardrail';
      rail.position.set(side*4.295,.351,z-1.13);
      rail.scale.x=side;
      rail.castShadow=rail.receiveShadow=true;
      root.add(rail);
      const fastener=new THREE.Mesh(fastenerGeometry,posts);
      fastener.name='Guardrail bolt';
      fastener.position.set(side*4.306,.351,z-.024);
      fastener.receiveShadow=true;
      root.add(fastener);
    }
  }
  return curbs;
}

function dryRubber(THREE,root) {
  const random=randomGenerator(34217);
  const canvasWidth=96,canvasHeight=256;
  const bytes=new Uint8Array(canvasWidth*canvasHeight*4);
  for (let y=0;y<canvasHeight;y++) {
    const fade=1-Math.abs(y-canvasHeight*.5)/(canvasHeight*.5);
    for (let x=0;x<canvasWidth;x++) {
      const index=(y*canvasWidth+x)*4;
      const widthFade=Math.sin(Math.PI*x/canvasWidth);
      const val=Math.round(84*fade**.65*widthFade**2.7*random());
      bytes.set([33,31,28,val],index);
    }
  }
  const map=new THREE.DataTexture(bytes,canvasWidth,canvasHeight,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  const material=new THREE.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:1});
  // Faint rubber and grit beside the roller bed and along the approach lane.
  for (const [x,z,width,length] of [[1.69,-3.5,.057,.77],[2.15,-3.53,.049,.83],[-2.56,-.48,.052,1.13],[-2.30,-.57,.058,1.17]]) {
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,length).rotateX(-angleRight),material);
    mesh.name='Tire wear';
    mesh.position.set(x,.0007,z);
    mesh.receiveShadow=true;
    root.add(mesh);
  }
  return map;
}

function installCones(THREE,root,meshes,preset) {
  const orange=new THREE.MeshStandardMaterial({color:'#bc4c1f',roughness:.69,metalness:.03});
  const base=new THREE.MeshStandardMaterial({color:'#46413e',roughness:.94});
  const reflective=new THREE.MeshStandardMaterial({color:'#d8d4bf',roughness:.51,metalness:.1});
  for (const item of preset.objects.filter(item=>item.cone)) {
    const old=meshes.get(item.id);
    if (!old) continue;
    const {radiusM:r,heightM:h}=item;
    old.material.dispose();
    old.geometry.dispose();
    old.geometry=new THREE.CylinderGeometry(r*.13,r*.87,h*.86,22);
    old.material=orange;
    old.castShadow=old.receiveShadow=true;
    const x=item.positionM[0], y=item.positionM[1], z=item.positionM[2];
    box(THREE,root,item.id+' weighted base',[r*1.66,h*.078,r*1.66],[x,y-h*.446,z],base);
    const stripe=new THREE.Mesh(new THREE.CylinderGeometry(r*.37,r*.49,h*.14,22,1,true),reflective);
    stripe.name=item.id+' reflective sleeve';
    stripe.position.set(x,y+h*.095,z);
    stripe.receiveShadow=true;
    root.add(stripe);
  }
}

function addRoadsideScans(THREE,root,barrier,shrub) {
  const barrierBox=new THREE.Box3().setFromObject(barrier);
  const barrierHeight=barrierBox.getSize(new THREE.Vector3()).y;
  for (const [index,z] of [-1.60,-3.25,-4.90,-6.61,-8.30].entries()) {
    const block=barrier.clone(true);
    block.name='Weathered concrete boundary '+index;
    const scale=.77/barrierHeight;
    block.scale.setScalar(scale);
    block.position.set(-4.10,-barrierBox.min.y*scale-.026,z);
    block.rotation.y=angleRight+(index%2?.013:-.019);
    block.traverse(node=>{if (node.isMesh) node.castShadow=node.receiveShadow=true;});
    root.add(block);
  }
  const shrubBox=new THREE.Box3().setFromObject(shrub);
  const shrubHeight=shrubBox.getSize(new THREE.Vector3()).y;
  for (const [index,[x,z,height]] of [[-5.3,1.8,.34],[5.2,-.9,.42],[4.89,-4.1,.44],[5.03,-8.95,.52],
    [-5.1,-7.65,.41],[-6.5,-12,.58],[2.8,-12.5,.53],[7.5,-12.8,.67],[-7.9,-15.2,.62]].entries()) {
    const bush=shrub.clone(true);
    bush.name='Scanned wayside shrub '+index;
    const scale=height/shrubHeight;
    bush.scale.setScalar(scale);
    bush.rotation.y=(index*.674)%Math.PI;
    bush.position.set(x,-.055-shrubBox.min.y*scale,z);
    bush.traverse(node=>{if(node.isMesh) node.receiveShadow=true;});
    root.add(bush);
  }
}

function addLuminaires(THREE,root) {
  const aluminium=new THREE.MeshStandardMaterial({color:'#6d7778',metalness:.79,roughness:.37});
  const housing=new THREE.MeshStandardMaterial({color:'#414a4b',metalness:.37,roughness:.62});
  const lens=new THREE.MeshPhysicalMaterial({color:'#cacbbc',roughness:.27,clearcoat:.34});
  const postGeometry=new THREE.CylinderGeometry(.024,.038,1.63,16);
  for (const [x,z] of [[4.56,-1.10],[-4.63,-5.90],[4.55,-8.13]]) {
    const arm=Math.sign(x);
    const post=new THREE.Mesh(postGeometry,aluminium);
    post.name='Galvanized luminaire pole';
    post.position.set(x,.765,z);
    post.castShadow=post.receiveShadow=true;
    root.add(post);
    box(THREE,root,'Luminaire footing',[.17,.074,.17],[x,-.021,z],housing);
    box(THREE,root,'Luminaire support arm',[.27,.030,.034],[x-arm*.105,1.562,z],aluminium);
    const fixture=box(THREE,root,'Roadside LED housing',[.223,.064,.13],[x-arm*.182,1.607,z],housing);
    softenConcreteEdges(THREE,fixture);
    box(THREE,root,'Diffuser panel',[.184,.011,.101],[x-arm*.182,1.574,z],lens);
  }
}

function addGrass(THREE,root,grass) {
  const random=randomGenerator(501009);
  const varieties=[];
  grass.traverse(node=>{if(node.isMesh && /medium|small|dead/.test(node.name))varieties.push(node);});
  const pose=new THREE.Object3D();
  const color=new THREE.Color();
  for (const [index,plant] of varieties.entries()) {
    const count=56;
    const instances=new THREE.InstancedMesh(plant.geometry,plant.material,count);
    instances.name='Scanned Bermuda grass '+index;
    instances.receiveShadow=true;
    for (let i=0;i<count;i++) {
      const side=(i+index)%2?1:-1;
      const edge=side*(3.83+random()**1.6*1.85);
      pose.position.set(edge,-.057,2.24-12.15*random());
      pose.rotation.y=2*Math.PI*random();
      const scale=.73+random()*.91;
      pose.scale.set(scale,scale*(.75+random()*.46),scale);
      pose.updateMatrix();
      instances.setMatrixAt(i,pose.matrix);
      color.setRGB(.76+random()*.19,.76+random()*.22,.67+random()*.24);
      instances.setColorAt(i,color);
    }
    instances.computeBoundingSphere();
    root.add(instances);
  }
}

export async function decorate({THREE,root,meshes,preset,surface,texture,model,signal,invalidate}) {
  const scenery=new THREE.Group();
  scenery.name='Proving ground roadside';
  root.add(scenery);
  const paint=markWear(THREE,meshes,preset);
  const rubber=dryRubber(THREE,scenery);
  const curbs=roadHardware(THREE,scenery);
  const terrain=gradeTerrain(THREE,scenery);
  installCones(THREE,scenery,meshes,preset);
  addLuminaires(THREE,scenery);
  const work=[surface(terrain,meadow)];
  const marginMaterial=new THREE.MeshStandardMaterial({color:'#888577',roughness:1});
  for (const side of [-1,1]) {
    const margin=box(THREE,scenery,'Gravel shoulder '+side,[1.05,.065,11.24],
      [side*4.13,-.064,-3.40],marginMaterial.clone());
    margin.castShadow=false;
    work.push(surface(margin,gravel));
  }
  for (const [z,length] of [[3.01,1.76],[-9.81,1.79]]) {
    const apron=box(THREE,scenery,'Weathered approach apron',[7.35,.087,length],[0,-.046,z],marginMaterial.clone());
    apron.castShadow=false;
    work.push(surface(apron,asphalt));
  }
  marginMaterial.dispose();
  const litSteel=new THREE.MeshStandardMaterial({color:'#8c9291',roughness:.43,metalness:.78});
  for (const [id,mesh] of meshes) {
    if (id==='test-pad') {
      mesh.receiveShadow=true;
      work.push(surface(mesh,asphalt));
    } else if (id.startsWith('grade-') || id==='roller-bed') {
      softenConcreteEdges(THREE,mesh);
      mesh.castShadow=mesh.receiveShadow=true;
      work.push(surface(mesh,concrete));
    } else if (id.startsWith('roller-')) {
      mesh.material.dispose();
      mesh.material=litSteel;
      mesh.castShadow=mesh.receiveShadow=true;
    }
  }
  for (const curb of curbs) {
    work.push(surface(curb,concrete));
  }
  const [environment,barrier,grass,shrub] = await Promise.all([
    texture(asset('farm-field.hdr')),
    model(asset('concrete_road_barrier_02/concrete_road_barrier_02_1k.gltf')),
    model(asset('grass_bermuda_01/grass_bermuda_01_1k.gltf')),
    model(asset('shrub_03/shrub_03_1k.gltf')),
    ...work,
  ]);
  signal?.throwIfAborted();
  addRoadsideScans(THREE,scenery,barrier,shrub);
  addGrass(THREE,scenery,grass);
  scenery.traverse(node=>{
    if (!node.isMesh) return;
    node.userData.framingIgnore=true;
    node.userData.pickIgnore=true;
  });
  invalidate();
  return {
    environment:{equirectangular:environment,rotationDeg:0},
    dispose() {
      for (const material of paint.values()) material.map.dispose();
      rubber.dispose();
    },
  };
}
