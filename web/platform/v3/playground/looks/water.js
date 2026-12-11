const asset = file => new URL('../assets/water/'+file,import.meta.url);

const sediment = {
  albedo:asset('reef-sediment-color.webp'),normal:asset('reef-sediment-normal.webp'),
  arm:asset('reef-sediment-arm.webp'),tileM:1.07,color:'#d6d2bc',roughness:.86,normalStrength:.64,
};
const timber = {
  albedo:asset('weathered-pier-color.webp'),normal:asset('weathered-pier-normal.webp'),
  arm:asset('weathered-pier-arm.webp'),tileM:.46,color:'#c0b19c',roughness:.86,normalStrength:.56,
};

const maxWaterX = 3.5;
const nearWaterZ = 1.7;
const farWaterZ = -8.5;

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

function coating(THREE) {
  const uniforms = {
    lagoonSpace:{value:new THREE.Matrix4()},lagoonEye:{value:new THREE.Vector3()},
    lagoonLevel:{value:.35},lagoonClarity:{value:4},lagoonTime:{value:0},
    lagoonSun:{value:new THREE.Vector3(-.46,.79,-.40).normalize()},lagoonSunPower:{value:1},lagoonSkyPower:{value:1},
    lagoonWind:{value:new THREE.Vector2(.28,-.96)},lagoonRipples:{value:.75},
  };
  const applied = new Set();
  function visit(node) {
    node.traverse(object=>{
      if (!object.isMesh || object.isInstancedMesh) return;
      for (const material of [object.material].flat()) {
        if (!material?.isMeshStandardMaterial || applied.has(material)) continue;
        applied.add(material);
        const previous = material.onBeforeCompile;
        material.onBeforeCompile = function (shader,renderer) {
          previous.call(this,shader,renderer);
          Object.assign(shader.uniforms,uniforms);
          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            '#include <common>\nuniform mat4 lagoonSpace;\nvarying vec3 lagoonPosition;',
          ).replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nlagoonPosition = (lagoonSpace * modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>',seaFragments).replace(
            '#include <opaque_fragment>',
            'outgoingLight = lagoonLighting(outgoingLight);\n#include <opaque_fragment>',
          );
        };
        material.customProgramCacheKey = ()=>'aiesp-lagoon-medium-v2';
        material.needsUpdate = true;
      }
    });
  }
  return {uniforms,visit};
}

const seaFragments = `
#include <common>
uniform vec3 lagoonEye;
uniform vec3 lagoonSun;
uniform float lagoonSunPower;
uniform float lagoonSkyPower;
uniform float lagoonLevel;
uniform float lagoonClarity;
uniform float lagoonTime;
uniform vec2 lagoonWind;
varying vec3 lagoonPosition;

vec3 lagoonLighting(vec3 source) {
  float depth = max(lagoonLevel-lagoonPosition.y, 0.0);
  float eyeDepth = max(lagoonLevel-lagoonEye.y, 0.0);
  if (max(depth,eyeDepth) < .001) return source;
  vec3 displacement = lagoonPosition-lagoonEye;
  float crossing = depth > 0.0 && eyeDepth > 0.0 ? 1.0
    : max(depth,eyeDepth)/max(abs(displacement.y), .001);
  float distanceM = length(displacement)*crossing;
  float extinction = clamp(4.0/lagoonClarity,.08,7.0);
  vec3 pathLight = exp(-vec3(.73,.24,.15)*distanceM*extinction);
  vec3 sunLight = exp(-vec3(.52,.13,.075)*depth*extinction);
  vec2 p = lagoonPosition.xz - lagoonSun.xz*depth*.43 + lagoonWind*lagoonTime*.06;
  float ray0 = sin(p.x*24.0+p.y*16.0+sin(p.y*10.0+lagoonTime)*1.7);
  float ray1 = sin(p.x*11.0-p.y*27.0+sin(p.x*17.0-lagoonTime*.8)*1.45);
  float ray2 = sin(p.y*39.0-p.x*15.0+sin(p.x*8.0+p.y*9.0+lagoonTime*.55)*1.2);
  float web = pow(clamp(1.0-abs(ray0*ray1+ray2*.52),0.0,1.0),6.0);
  float caustic = web*.65*exp(-1.4*depth*sqrt(extinction))*lagoonSunPower;
  float wetLine = smoothstep(-.13,0.0,lagoonLevel-lagoonPosition.y);
  vec3 lit = source * sunLight * (1.0 - wetLine*.12 + caustic);
  float exposure = .39*lagoonSkyPower+.61*min(lagoonSunPower,1.5);
  vec3 scattered = vec3(.025,.146,.148) * exposure;
  return lit*pathLight + scattered*(1.0-pathLight);
}
`;

const waterVertex = `
uniform float lagoonTime;
uniform float lagoonRipples;
uniform vec2 lagoonWind;
varying vec3 waterWorld;
varying vec2 waterPosition;
varying vec3 waterAxisX;
varying vec3 waterAxisY;
varying vec3 waterAxisZ;

void main() {
  vec3 surface = position;
  vec2 p = surface.xz;
  float nearBasin = 1.0-smoothstep(3.7,6.4,max(abs(p.x),abs(p.y+3.4)*.69));
  surface.y += .012*lagoonRipples*sin(dot(p,lagoonWind)*6.2-lagoonTime*2.55)*nearBasin;
  vec4 world = modelMatrix * vec4(surface,1.0);
  waterWorld = world.xyz;
  waterPosition = p;
  waterAxisX = normalize(modelMatrix[0].xyz);
  waterAxisY = normalize(modelMatrix[1].xyz);
  waterAxisZ = normalize(modelMatrix[2].xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const waterFragment = `
uniform sampler2D harborSky;
uniform float lagoonTime;
uniform float lagoonRipples;
uniform float lagoonSunPower;
uniform float lagoonSkyPower;
uniform float lagoonClarity;
uniform vec3 lagoonSun;
uniform vec2 lagoonWind;
varying vec3 waterWorld;
varying vec2 waterPosition;
varying vec3 waterAxisX;
varying vec3 waterAxisY;
varying vec3 waterAxisZ;

vec3 sky(vec3 ray) {
  vec2 uv = vec2(atan(ray.z,ray.x)*.15915494+.5,asin(clamp(ray.y,-1.0,1.0))*.31830989+.5);
  return texture2D(harborSky,uv).rgb;
}

vec2 chop(vec2 p,vec2 heading,float scale,float phase,float variance) {
  vec2 side = vec2(-heading.y,heading.x);
  float ripple = dot(p,heading)*scale+phase+sin(dot(p,side)*scale*.16+phase*.23)*variance;
  float lowPass = 1.0-smoothstep(1.05,3.10,fwidth(ripple));
  return heading*cos(ripple)*lowPass;
}

void main() {
  vec3 incident = cameraPosition-waterWorld;
  vec3 eye = normalize(vec3(dot(incident,waterAxisX),dot(incident,waterAxisY),dot(incident,waterAxisZ)));
  vec2 p = waterPosition;
  vec2 across = vec2(-lagoonWind.y,lagoonWind.x);
  vec2 r0 = chop(p,lagoonWind,8.4,-lagoonTime*2.55,1.4);
  vec2 r1 = chop(p,normalize(lagoonWind*.82+across*.57),15.1,-lagoonTime*3.33,2.1);
  vec2 r2 = chop(p,normalize(lagoonWind*.51-across*.87),25.6,-lagoonTime*4.13,1.5);
  vec2 r3 = chop(p,normalize(lagoonWind*.31+across*.95),43.6,-lagoonTime*5.57,1.1);
  vec2 slope = (.046*r0+.062*r1+.041*r2+.028*r3)*lagoonRipples;
  vec3 n = normalize(vec3(-slope.x,1.0,-slope.y));
  float fine = (r3.x+r3.y)*.67;
  float facing = clamp(abs(dot(eye,n)),0.0,1.0);
  float fresnel = .0204+.9796*pow(1.0-facing,5.0);
  float channelDepth = max(smoothstep(.90,2.75,-p.y),smoothstep(3.55,6.4,abs(p.x)));
  vec3 reflected = reflect(-eye,n);
  reflected.y = max(.012,reflected.y);
  float sparkle = pow(max(dot(normalize(reflected),lagoonSun),0.0),126.0);
  vec3 waterColor = mix(vec3(.047,.185,.159),vec3(.015,.091,.101),channelDepth);
  float haze = .30+.45*channelDepth;
  vec3 upper = mix(waterColor,sky(normalize(reflected)) * .80,fresnel);
  upper += vec3(.93,.77,.50)*sparkle*.42*lagoonSunPower;
  upper *= .44*lagoonSkyPower+.56*min(lagoonSunPower,1.6);
  float alpha = max(.16,fresnel+(1.0-fresnel)*haze);
  float shoreBand = smoothstep(1.42,1.68,p.y)*clamp(1.0-abs(p.x)*.18,0.0,1.0);
  float foam = shoreBand*smoothstep(.90,1.0,sin(p.x*32.0+p.y*35.0+lagoonTime*.9)*.72+fine*.28)*.42*lagoonRipples;
  upper = mix(upper,vec3(.72,.77,.70),clamp(foam,0.0,.35));
  if (eye.y < 0.0) {
    vec3 transmitted = refract(-eye,-n,1.333);
    bool totalReflection = dot(transmitted,transmitted)<.01;
    float veil = .63+.23*sin(p.x*13.0+p.y*11.0+lagoonTime*1.67)*fine;
    vec3 windowColor = totalReflection ? waterColor*veil : sky(normalize(transmitted))*.71;
    upper = mix(waterColor*.79,windowColor,totalReflection?.72:.80)*lagoonSkyPower+sparkle*.16*lagoonSunPower;
    float travelM = length(incident)*.001;
    vec3 horizonColor = vec3(.016,.127,.145)*(.55*lagoonSkyPower+.45*lagoonSunPower);
    upper = mix(upper,horizonColor,1.0-exp(-travelM*1.22/lagoonClarity));
    alpha = totalReflection ? .97 : .73;
  }
  float horizon = 1.0-smoothstep(27.0,47.0,length(p));
  gl_FragColor = vec4(upper,clamp(alpha+foam*.40,.0,.99)*horizon);
  #include <colorspace_fragment>
}
`;

function waveGrid(THREE) {
  const x = [-52,-34,-22,-16,-12,-9,-7,-5.7,-4.7,-4.0];
  const z = [-54,-36,-24,-17,-13,-11,-9.9,-9.0];
  const east = x.slice().reverse().map(value=>-value);
  for(let i=0;i<=84;i++)x.push(-maxWaterX+maxWaterX*2*i/84);
  for(let i=0;i<=128;i++)z.push(farWaterZ+(nearWaterZ-farWaterZ)*i/128);
  x.push(...east);
  z.push(2.2,3.4,4.6,6.2,8.8,13,20,33,52);
  const points=[],indices=[];
  for(const depth of z) for(const across of x) points.push(across,0,depth);
  for(let row=0;row<z.length-1;row++){
    for(let col=0;col<x.length-1;col++){
      const here=row*x.length+col, foot=here+x.length;
      indices.push(here,foot,here+1,here+1,foot,foot+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  return geometry;
}

function lagoonSurface(THREE,root,sky,uniforms) {
  const geometry = waveGrid(THREE);
  const material = new THREE.ShaderMaterial({
    uniforms:{...uniforms,harborSky:{value:sky}},vertexShader:waterVertex,fragmentShader:waterFragment,
    side:THREE.DoubleSide,transparent:true,depthWrite:false,
  });
  const surface = new THREE.Mesh(geometry,material);
  surface.name = 'lagoon-wave-surface';
  surface.renderOrder = 1;
  root.add(surface);
  return surface;
}

function fitRock(THREE,source,size,turn) {
  const shell = new THREE.Group(), orientation = new THREE.Group();
  orientation.add(source.clone(true));
  orientation.rotation.y = turn;
  const bounds = new THREE.Box3().setFromObject(orientation);
  const dimensions = bounds.getSize(new THREE.Vector3());
  orientation.position.sub(bounds.getCenter(new THREE.Vector3()));
  shell.scale.set(size[0]/dimensions.x,size[1]/dimensions.y,size[2]/dimensions.z);
  shell.add(orientation);
  shell.traverse(object=>{
    if (object.isMesh) {object.castShadow=true;object.receiveShadow=true;}
  });
  return shell;
}

function shapeSeafloor(THREE,mesh,item) {
  const {sizeM:[width,depth,length],positionM:[x,,z]} = item;
  const geometry = new THREE.BoxGeometry(width,depth,length,40,1,42);
  const positions = geometry.attributes.position;
  for (let i=0;i<positions.count;i++){
    const at = positions.getY(i);
    if (at < depth*.49) continue;
    const px = positions.getX(i) + x, pz = positions.getZ(i) + z;
    const ripple = Math.sin(px*9.45+pz*5.2+.85*Math.cos(pz*2.7))*.5+.5;
    const hill = Math.sin(px*3.17-pz*2.72)*.5+.5;
    positions.setY(i,at-.011*ripple-.008*hill);
  }
  geometry.computeVertexNormals();
  mesh.geometry.dispose();
  mesh.geometry = geometry;
  mesh.receiveShadow = true;
}

function makeTerrain(THREE,tag,grid,point) {
  const [columns,rows]=grid,vertices=[],indices=[];
  for(let row=0;row<=rows;row++){
    for(let col=0;col<=columns;col++)vertices.push(...point(col/columns,row/rows));
  }
  for(let row=0;row<rows;row++){
    for(let col=0;col<columns;col++){
      const here=row*(columns+1)+col,foot=here+columns+1;
      indices.push(here,foot,here+1,here+1,foot,foot+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(vertices.length/3*2),2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#acb8a3',roughness:.87}));
  mesh.name=tag;
  mesh.receiveShadow=true;
  mesh.userData.noShadow=true;
  return mesh;
}

function shoreTerrain(THREE) {
  const embankments=[];
  for(const side of [-1,1]) {
    embankments.push(makeTerrain(THREE,'sloping-shore '+side,[36,104],(fraction,row)=>{
      const across=side===1?fraction:1-fraction;
      const z=-9.1+11.1*row;
      const width=.99+.39*Math.sin(z*.91)+.13*Math.sin(z*2.7);
      const x=side*(maxWaterX+across*width),low=z>-1.51?-.236:-2.07;
      const rise=1-Math.pow(1-across,3);
      const summit=.23+Math.sin(z*1.31)*.17+Math.cos(z*2.49)*.097;
      const texture=Math.sin(x*9.7+z*5.2)*.054*Math.sin(across*Math.PI);
      return [x,low+(summit-low)*rise+texture,z];
    }));
  }
  embankments.push(makeTerrain(THREE,'shingle-approach',[60,54],(col,row)=>{
    const x=-5.3+10.6*col,z=1.73+5*row;
    const swell=.28+Math.sin(x*.86+z*.49)*.14+Math.sin(x*3.17+z*2.89)*.055;
    return [x,.29+swell*Math.sin(row*Math.PI/2),z];
  }));
  embankments.push(makeTerrain(THREE,'open-lagoon-sediment',[97,85],(col,row)=>{
    const x=-19+38*col,z=-27+28*row;
    const distance=Math.max(Math.abs(x)-3.5,-8.5-z,0);
    const y=-2.22-.055*distance + Math.min(1,distance)*.15*Math.sin(x*.92+z*.48);
    return [x,y,z];
  }));
  return embankments;
}

function makePierDetails(THREE,root,mesh,posts) {
  const dark = new THREE.MeshStandardMaterial({color:'#353c3b',roughness:.76});
  const zinc = new THREE.MeshStandardMaterial({color:'#646763',roughness:.48,metalness:.8});
  const deckHeight = mesh.position.y+.095;
  const centerX = mesh.position.x, centerZ = mesh.position.z;
  for (let i=0;i<13;i++) {
    const slit = new THREE.Mesh(new THREE.BoxGeometry(.377,.0012,.0022),dark);
    slit.position.set(centerX,deckHeight+.0004,centerZ-.835+(i+.5)*.129);
    root.add(slit);
  }
  const pegGeometry = new THREE.CylinderGeometry(.0038,.0038,.0019,9);
  const eyeGeometry = new THREE.TorusGeometry(.028,.0044,7,16);
  for (const post of posts) {
    for (const side of [-1,1]){
      const hardware = new THREE.Mesh(pegGeometry,zinc);
      hardware.position.set(centerX+side*.114,deckHeight+.0015,post.position.z);
      root.add(hardware);
    }
    const eye = new THREE.Mesh(eyeGeometry,zinc);
    eye.rotation.y = Math.PI/2;
    eye.position.set(centerX-.19,deckHeight-.056,post.position.z);
    root.add(eye);
  }
}

function dressBuoy(THREE,mesh,index) {
  const profile = [[0,-.079],[.028,-.074],[.062,-.055],[.075,-.021],[.077,.006],[.069,.038],
    [.051,.055],[.033,.062],[.030,.077],[.019,.083],[0,.086]].map(([r,y])=>new THREE.Vector2(r,y));
  mesh.geometry.dispose();
  mesh.geometry = new THREE.LatheGeometry(profile,28);
  mesh.material.roughness = .43;
  if (index%2) mesh.material.color.setHex(0xe4a229);
  else mesh.material.color.setHex(0xd66b46);
  mesh.castShadow = true;
  const bumper = new THREE.Mesh(new THREE.TorusGeometry(.071,.0055,6,24),
    new THREE.MeshStandardMaterial({color:'#343734',roughness:.89}));
  bumper.position.y = -.025;
  bumper.rotation.x = Math.PI/2;
  mesh.add(bumper);
  const brass = new THREE.MeshStandardMaterial({color:'#817964',roughness:.49,metalness:.72});
  const eye = new THREE.Mesh(new THREE.TorusGeometry(.012,.0028,6,13),brass);
  eye.position.y = .084;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(.010,.013,.011,12),brass);
  cap.position.y = .075;
  mesh.add(eye,cap);
}

function makeGrass(THREE,object,index) {
  const random = seededRandom(3000+index*383);
  const position = [], colors = [];
  const low = new THREE.Color('#1c4231'), high = new THREE.Color('#79934d');
  const mid = new THREE.Color();
  for (let blade=0;blade<21;blade++){
    const theta = random()*Math.PI*2,sine = Math.sin(theta), cosine = Math.cos(theta);
    const length = .13+.22*random(), width = .002+.0037*random(), offset = random()*.057;
    let before;
    for (let segment=0;segment<=12;segment++){
      const t = segment/12, spread = offset+t*t*length*.74;
      const lane = width*(1.0-.95*Math.pow(t,2));
      const twist = t*Math.PI*1.24+theta;
      const curve = .15*length*t*Math.sin(3.7*t+blade);
      const center = [cosine*spread+sine*curve,length*Math.sin(t*1.46),sine*spread-cosine*curve];
      const ends = [[center[0]-Math.sin(twist)*lane,center[1],center[2]+Math.cos(twist)*lane],
        [center[0]+Math.sin(twist)*lane,center[1],center[2]-Math.cos(twist)*lane]];
      if (before) {
        const top = mid.copy(low).lerp(high,t);
        for (const [edge,point] of [before[0],before[1],ends[0],before[1],ends[1],ends[0]].entries()) {
          const gradient=edge%2===0?.78:1.14;
          position.push(...point);colors.push(top.r*gradient,top.g*gradient,top.b*gradient);
        }
      }
      before = ends;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:.66,
  }));
  mesh.name = object.id+'-blades';
  mesh.position.fromArray(object.positionM);
  mesh.position.y = -.22;
  return mesh;
}

function marineSnow(THREE,root) {
  const random = seededRandom(96093);
  const positions = [], currents = [];
  for(let i=0;i<360;i++){
    positions.push((random()-.5)*6.65,-1.94+random()*2.34,-8.15+random()*9.65);
    currents.push(random()*.72+.12);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('drift',new THREE.Float32BufferAttribute(currents,1));
  const material = new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time:{value:0},flow:{value:.12},waterline:{value:.35}},
    vertexShader:`
      uniform float time;
      uniform float flow;
      uniform float waterline;
      attribute float drift;
      varying float a;
      void main() {
        vec3 p=position;
        p.x += sin(time*.24+p.z*3.5)*.055*drift;
        p.z = mod(p.z+8.4-time*flow*drift,9.9)-8.4;
        p.y += cos(time*.37+p.x*3.0)*.046*drift;
        vec4 mv = modelViewMatrix*vec4(p,1);
        gl_Position = projectionMatrix*mv;
        gl_PointSize = clamp(1.15+290.0*drift/max(1.0,-mv.z),1.2,3.4);
        a = step(p.y,waterline)*drift*exp(-max(0.0,-mv.z)*.00023)*.27;
      }`,
    fragmentShader:`
      varying float a;
      void main() {
        float profile = 1.0-smoothstep(.05,.5,length(gl_PointCoord-.5));
        gl_FragColor = vec4(.70,.83,.78,a*profile);
      }`,
  });
  const particles = new THREE.Points(geometry,material);
  particles.name = 'lagoon-suspended-matter';
  particles.visible = false;
  particles.renderOrder = 3;
  root.add(particles);
  return particles;
}

function shoreline(THREE,root,boulder,ledge) {
  const random = seededRandom(52351);
  for (const side of [-1,1]) {
    for(let i=0;i<7;i++){
      const breadth = .61+.61*random(), length = .80+.64*random(), height = .46+.42*random();
      const shoreRock = fitRock(THREE,i%3===1?ledge:boulder,[breadth,height,length],random()*Math.PI*2);
      shoreRock.position.set(side*(3.5 + breadth*.24+random()*.14),-.13+random()*.18,-8.06+i*1.34);
      root.add(shoreRock);
    }
  }
  const embankment = fitRock(THREE,ledge,[8,.79,1.29],.40);
  embankment.position.set(0,.04,2.3);
  root.add(embankment);
}

export async function decorate({THREE,root,meshes,preset,surface,texture,model,signal,parameters}) {
  const [boulder,ledge,sky,light] = await Promise.all([
    model(asset('reef-boulder.glb')),model(asset('reef-ledge.glb')),
    texture(asset('harbor-environment.webp')),texture(asset('harbor-light.hdr'),{srgb:false}),
  ]);
  signal?.throwIfAborted();
  const medium = coating(THREE);
  const surfaces = [];
  const grass = [], buoys = [];
  for (const object of preset.objects){
    const existing = meshes.get(object.id);
    if (!existing) continue;
    existing.receiveShadow = true;
    if (object.rock) {
      const wide = object.id==='trench-wall'||object.id==='basin-rock';
      const scan = fitRock(THREE,wide?ledge:boulder,object.sizeM,wide?.24:object.positionM[2]*1.8);
      scan.name = object.id+'-scan';
      scan.position.copy(existing.position);
      scan.rotation.copy(existing.rotation);
      existing.visible = false;
      root.add(scan);
    } else if (object.floating) {
      dressBuoy(THREE,existing,buoys.length);
      buoys.push(existing);
    } else if (object.id.startsWith('sea-grass-')) {
      const blades = makeGrass(THREE,object,grass.length);
      existing.visible = false;
      root.add(blades);
      grass.push(blades);
    } else if (object.id.startsWith('pier')) {
      surfaces.push(surface(existing,timber));
      existing.castShadow = true;
    } else {
      if (object.id.endsWith('-floor')||object.id==='reef-shelf') shapeSeafloor(THREE,existing,object);
      surfaces.push(surface(existing,sediment));
    }
  }
  const dock = meshes.get('pier');
  if(dock)makePierDetails(THREE,root,dock,['pier-support-1','pier-support-2'].map(id=>meshes.get(id)).filter(Boolean));
  shoreline(THREE,root,boulder,ledge);
  for (const shore of shoreTerrain(THREE)){
    root.add(shore);
    surfaces.push(surface(shore,sediment));
  }
  const baseline = root.getObjectByName('water-surface');
  if (baseline) baseline.visible = false;
  const waves = lagoonSurface(THREE,root,sky,medium.uniforms);
  const particles = marineSnow(THREE,root);
  const horizon = new THREE.Mesh(new THREE.SphereGeometry(23,32,16),new THREE.MeshBasicMaterial({
    color:'#22646a',side:THREE.BackSide,depthWrite:false,fog:false,
  }));
  horizon.name = 'lagoon-underwater-horizon';
  horizon.renderOrder = -1;
  horizon.visible = false;
  root.add(horizon);
  await Promise.all(surfaces);
  signal?.throwIfAborted();
  medium.visit(root);

  const waterHorizon = new THREE.Color('#22646a');
  function update({parameters:current=parameters,timeS=0,cameraM,sunDirection,sunStrength=sunDirection===null?0:1}={}){
    const {lagoonSpace,lagoonEye,lagoonLevel,lagoonClarity,lagoonTime,lagoonWind,lagoonRipples,
      lagoonSun,lagoonSunPower,lagoonSkyPower} = medium.uniforms;
    root.updateWorldMatrix(true,false);
    lagoonSpace.value.copy(root.matrixWorld).invert();
    const height = current.waterLevelM;
    const wind = (current.windDirectionDeg||0)*Math.PI/180;
    const ripples = .66+Math.min(2.1,(current.windSpeedMps||0)*.19);
    lagoonWind.value.set(Math.sin(wind),-Math.cos(wind));
    lagoonRipples.value = ripples;
    lagoonTime.value = timeS;
    lagoonLevel.value = height;
    lagoonClarity.value = current.visibilityM;
    lagoonSunPower.value = sunStrength;
    lagoonSkyPower.value = Math.min(2,Math.sqrt((current.lightingLux??6500)/6500));
    if (Array.isArray(sunDirection)) lagoonSun.value.fromArray(sunDirection).normalize();
    else if (sunDirection?.isVector3) lagoonSun.value.copy(sunDirection).normalize();
    if (Array.isArray(cameraM)) lagoonEye.value.fromArray(cameraM);
    else if (cameraM?.isVector3) lagoonEye.value.copy(cameraM);
    const {x,y,z} = lagoonEye.value;
    const submerged = y<height && Math.abs(x)<maxWaterX && z>farWaterZ && z<nearWaterZ;
    waves.position.y = height;
    horizon.visible = submerged;
    horizon.material.color.copy(waterHorizon).multiplyScalar(.55*lagoonSkyPower.value+.45*sunStrength);
    horizon.position.copy(lagoonEye.value);
    particles.visible = submerged;
    particles.material.uniforms.time.value = timeS;
    particles.material.uniforms.flow.value = current.currentMps;
    particles.material.uniforms.waterline.value = height;
    for (const [i,buoy] of buoys.entries()){
      buoy.position.y = height+.022+Math.sin(timeS*2.64+i*2.09)*.0072*ripples;
      buoy.rotation.z = Math.sin(timeS*2.27+i*1.11)*.052*ripples;
    }
    for (const [i,blade] of grass.entries()) {
      blade.rotation.x = Math.sin(timeS*1.74+i*.88)*(.054+current.currentMps*.11);
      blade.rotation.z = -.095+Math.sin(timeS*1.2+i*1.37)*.057;
    }
  }
  update();
  return {update,environment:{equirectangular:light}};
}
