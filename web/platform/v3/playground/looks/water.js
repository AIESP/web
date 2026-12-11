import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {waterBedHeight} from '../water-course.js';
import {waterPresentationStyle} from '../water-presentation.js';
import {createMarineLife,seagrassGeometry} from './water-life.js';

const asset = file => new URL('../assets/water/'+file,import.meta.url);

const sediment = {
  albedo:asset('reef-sediment-color.webp'),normal:asset('reef-sediment-normal.webp'),
  arm:asset('reef-sediment-arm.webp'),tileM:1.07,color:'#d6d2bc',roughness:.86,normalStrength:.64,
};
const timber = {
  albedo:asset('weathered-pier-color.webp'),normal:asset('weathered-pier-normal.webp'),
  arm:asset('weathered-pier-arm.webp'),tileM:.46,color:'#c0b19c',roughness:.86,normalStrength:.56,
};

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
    lagoonObserver:{value:0},lagoonExtinction:{value:1},
    lagoonSun:{value:new THREE.Vector3(-.46,.79,-.40).normalize()},lagoonSunPower:{value:1},lagoonSkyPower:{value:1},
    lagoonWind:{value:new THREE.Vector2(.28,-.96)},lagoonRipples:{value:.75},
  };
  const applied = new Set();
  function visit(node) {
    node.traverse(object=>{
      if (!object.isMesh) return;
      for (const material of [object.material].flat()) {
        if (!material?.isMeshStandardMaterial || applied.has(material)) continue;
        applied.add(material);
        const previous = material.onBeforeCompile;
        material.onBeforeCompile = function (shader,renderer) {
          previous.call(this,shader,renderer);
          Object.assign(shader.uniforms,uniforms);
          shader.uniforms.lagoonGrowth={value:material.userData.marineGrowth??0};
          shader.vertexShader = shader.vertexShader.replace(
            '#include <common>',
            '#include <common>\nuniform mat4 lagoonSpace;\nvarying vec3 lagoonPosition;',
          ).replace(
            '#include <project_vertex>',
            '#include <project_vertex>\nvec4 lagoonLocal = vec4(transformed,1.0);\n#ifdef USE_INSTANCING\nlagoonLocal = instanceMatrix * lagoonLocal;\n#endif\nlagoonPosition = (lagoonSpace * modelMatrix * lagoonLocal).xyz;',
          );
          shader.fragmentShader = shader.fragmentShader.replace('#include <common>',seaFragments).replace(
            '#include <opaque_fragment>',
            'outgoingLight = lagoonLighting(mix(outgoingLight, max(outgoingLight, diffuseColor.rgb*.22), lagoonObserver));\n#include <opaque_fragment>',
          );
        };
        material.customProgramCacheKey = ()=>'aiesp-lagoon-medium-v3';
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
uniform float lagoonObserver;
uniform float lagoonExtinction;
uniform float lagoonGrowth;
uniform float lagoonTime;
uniform vec2 lagoonWind;
varying vec3 lagoonPosition;

vec3 lagoonLighting(vec3 source) {
  float depth = max(lagoonLevel-lagoonPosition.y, 0.0);
  float eyeDepth = max(lagoonLevel-lagoonEye.y, 0.0);
  if (max(depth,eyeDepth) < .001) return source;
  float growthPattern = sin(lagoonPosition.x*1.91+sin(lagoonPosition.z*.43)*2.1)
    * sin(lagoonPosition.z*1.37+lagoonPosition.y*.63);
  float deposit = smoothstep(-.10,.65,growthPattern)*lagoonGrowth;
  source *= mix(vec3(1.0),vec3(.69,.79,.51),deposit*.60);
  vec3 displacement = lagoonPosition-lagoonEye;
  float crossing = depth > 0.0 && eyeDepth > 0.0 ? 1.0
    : max(depth,eyeDepth)/max(abs(displacement.y), .001);
  float distanceM = length(displacement)*crossing;
  float extinction = lagoonExtinction;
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
  surface.y += .018*lagoonRipples*sin(dot(p,lagoonWind)*6.2-lagoonTime*2.55);
  surface.y += .07*lagoonRipples*sin(dot(p,lagoonWind)*.36-lagoonTime*1.05);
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
uniform float lagoonObserver;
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
  float channelDepth = smoothstep(25.0,260.0,-p.y);
  vec3 reflected = reflect(-eye,n);
  reflected.y = max(.012,reflected.y);
  float sparkle = pow(max(dot(normalize(reflected),lagoonSun),0.0),126.0);
  vec3 waterColor = mix(vec3(.047,.185,.159),vec3(.015,.091,.101),channelDepth);
  float haze = .30+.45*channelDepth;
  vec3 upper = mix(waterColor,sky(normalize(reflected)) * .80,fresnel);
  upper += vec3(.93,.77,.50)*sparkle*.42*lagoonSunPower;
  upper *= .44*lagoonSkyPower+.56*min(lagoonSunPower,1.6);
  float alpha = max(.16,fresnel+(1.0-fresnel)*haze);
  float shoreBand = smoothstep(49.0,66.0,p.y);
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
  alpha = mix(alpha,clamp(alpha*.18+fresnel*.20,.04,.46),lagoonObserver);
  float horizon = 1.0-smoothstep(430.0,590.0,length(p));
  gl_FragColor = vec4(upper,clamp(alpha+foam*.40,.0,.99)*horizon);
  #include <colorspace_fragment>
}
`;

export function waterSurfaceGeometry(THREE,bounds={minM:[-170,-70,-350],maxM:[170,2,70]}) {
  const x=Array.from({length:85},(_,i)=>bounds.minM[0]-55+(bounds.maxM[0]-bounds.minM[0]+110)*i/84);
  const z=Array.from({length:109},(_,i)=>bounds.minM[2]-55+(bounds.maxM[2]-bounds.minM[2]+110)*i/108);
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

function lagoonSurface(THREE,root,sky,uniforms,bounds) {
  const geometry = waterSurfaceGeometry(THREE,bounds);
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

function closedRockCore(THREE,size,material,seed) {
  // A photographic cliff scan may be an open face. Give each authored solid
  // rock its own closed core, contained in that same contact volume. These
  // cores meet at the arch joints; nothing is placed in the empty cave bore.
  const geometry=new THREE.BoxGeometry(...size,5,4,6),p=geometry.attributes.position;
  const half=size.map(value=>value/2),round=Math.min(...size)*.10;
  for(let index=0;index<p.count;index++) {
    const at=[p.getX(index),p.getY(index),p.getZ(index)];
    const inside=at.map((value,axis)=>Math.max(-half[axis]+round,Math.min(half[axis]-round,value)));
    const delta=at.map((value,axis)=>value-inside[axis]),length=Math.hypot(...delta)||1;
    const erosion=.015+.035*(.5+.5*Math.sin(at[0]*3.1+at[1]*2.2+seed)*Math.cos(at[2]*2.3-seed));
    p.setXYZ(index,...inside.map((value,axis)=>(value+delta[axis]/length*round)*(1-erosion)));
  }
  geometry.computeVertexNormals();metricUV(THREE,geometry,1.6);
  const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=mesh.receiveShadow=true;return mesh;
}

function metricUV(THREE,geometry,tileM) {
  const p=geometry.attributes.position,n=geometry.attributes.normal,uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++) {
    const [x,y,z]=[p.getX(i),p.getY(i),p.getZ(i)],a=[Math.abs(n.getX(i)),Math.abs(n.getY(i)),Math.abs(n.getZ(i))];
    const top=a[1]>=a[0]&&a[1]>=a[2];
    uv[i*2]=(top?x:a[0]>=a[2]?-z:x)/tileM;
    uv[i*2+1]=(top?-z:y)/tileM;
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
}

async function surfaceMaterial(THREE,texture,spec) {
  const [map,normalMap,channels]=await Promise.all([texture(spec.albedo),texture(spec.normal,{srgb:false}),texture(spec.arm,{srgb:false})]);
  return new THREE.MeshStandardMaterial({color:spec.color,roughness:spec.roughness,map,normalMap,roughnessMap:channels,
    aoMap:channels,metalnessMap:channels,normalScale:new THREE.Vector2(spec.normalStrength,spec.normalStrength)});
}

function continuousBed(THREE,preset) {
  const vertices=[],uv=[],indices=[],columns=34,rows=84;
  const {minM,maxM}=preset.waterBounds;
  for(let row=0;row<=rows;row++)for(let column=0;column<=columns;column++) {
    const x=minM[0]+(maxM[0]-minM[0])*column/columns,z=minM[2]+(maxM[2]-minM[2])*row/rows;
    vertices.push(x,waterBedHeight(z)-.003,z);uv.push(x/3,-z/3);
  }
  for(let row=0;row<rows;row++)for(let column=0;column<columns;column++) {
    const a=row*(columns+1)+column,b=a+columns+1;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

function dressBuoy(THREE,mesh,item,materials) {
  const r=item.radiusM,h=item.heightM;
  const profile=[[0,-.5],[.55,-.47],[.93,-.31],[1,-.05],[.83,.18],[.37,.30],[.28,.5],[0,.5]]
    .map(([x,y])=>new THREE.Vector2(x*r,y*h));
  mesh.geometry.dispose();mesh.geometry=new THREE.LatheGeometry(profile,24);
  mesh.material.roughness=.46;
  const bumper=new THREE.Mesh(new THREE.TorusGeometry(r*.95,r*.08,7,24),materials.rubber);
  bumper.rotation.x=Math.PI/2;bumper.position.y=-h*.15;mesh.add(bumper);
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(r*.18,r*.24,h*.08,12),materials.metal);
  cap.position.y=h*.48;mesh.add(cap);
}

function dressVessel(THREE,mesh,item,materials) {
  const [width,height,length]=item.vessel.sizeM,centreY=item.vessel.centreY;
  const outline=new THREE.Shape();
  outline.moveTo(0,-length/2);
  outline.quadraticCurveTo(-width*.5,-length*.39,-width*.5,-length*.18);
  outline.lineTo(-width*.5,length*.40);
  outline.quadraticCurveTo(-width*.48,length*.5,-width*.28,length*.5);
  outline.lineTo(width*.28,length*.5);
  outline.quadraticCurveTo(width*.48,length*.5,width*.5,length*.4);
  outline.lineTo(width*.5,-length*.18);
  outline.quadraticCurveTo(width*.5,-length*.39,0,-length*.5);
  const hull=new THREE.ExtrudeGeometry(outline,{depth:height*.9,bevelEnabled:true,bevelSegments:2,
    steps:1,curveSegments:14,bevelSize:width*.035,bevelThickness:height*.045});
  hull.scale(.91,.97,1);hull.rotateX(Math.PI/2);hull.translate(0,height*.45-centreY,0);
  mesh.geometry.dispose();mesh.geometry=hull;
  const part=(name,size,position,material)=>{
    const detail=new THREE.Mesh(new THREE.BoxGeometry(...size),material);
    detail.name=item.id+'-'+name;detail.position.set(position[0],position[1]-centreY,position[2]);
    detail.castShadow=true;mesh.add(detail);return detail;
  };
  part('deck',[width*.9,.12,length*.81],[0,height*.54,length*.035],materials.deck);
  part('cabin',[width*.63,height*1.35,length*.34],[0,height*1.02,length*.1],materials.cabin);
  part('windshield',[width*.57,height*.45,.035],[0,height*1.15,-length*.074],materials.window);
  for(const side of [-1,1])for(let i=0;i<3;i++) {
    part('side-window-'+side+'-'+i,[.03,height*.39,length*.075],
      [side*width*.319,height*1.17,length*(-.015+i*.105)],materials.window);
    part('guardrail-'+side+'-'+i,[.065,height*.43,.065],
      [side*width*.44,height*.82,length*(-.32+i*.30)],materials.metal);
  }
  part('mast',[.14,height*1.7,.14],[0,height*2.16,length*.11],materials.metal);
  part('roof',[width*.71,.11,length*.4],[0,height*1.72,length*.1],materials.deck);
  const groups=new Map();
  for(const child of mesh.children) {
    if(!groups.has(child.material))groups.set(child.material,[]);
    groups.get(child.material).push(child);
  }
  for(const [material,children] of groups) {
    if(children.length<2)continue;
    const pieces=children.map(child=>{child.updateMatrix();return child.geometry.clone().applyMatrix4(child.matrix);});
    const geometry=mergeGeometries(pieces,false);pieces.forEach(piece=>piece.dispose());
    if(!geometry)continue;
    const detail=new THREE.Mesh(geometry,material);
    detail.name=item.id+'-detail-batch';detail.castShadow=true;
    for(const child of children){child.removeFromParent();child.geometry.dispose();}
    mesh.add(detail);
  }
}

function leafGeometry(THREE,width,height) {
  const position=[],indices=[];
  for(let row=0;row<=14;row++) {
    const t=row/14,centre=Math.sin(t*Math.PI)*width*.12,w=width*.32*Math.sin(t*Math.PI);
    position.push(centre-w,(t-.5)*height,.025*Math.sin(t*Math.PI*2),centre+w,(t-.5)*height,.025*Math.sin(t*Math.PI*2));
    if(row<14){const a=row*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();metricUV(THREE,geometry,1);
  return geometry;
}

function markerTexture(THREE) {
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const border=x<5||x>=size-5||y<5||y>=size-5;
    const dark=border||((x<32)===(y<32));
    const i=(y*size+x)*4;data.set(dark?[28,39,34,255]:[228,229,200,255],i);
  }
  const texture=new THREE.DataTexture(data,size,size);
  texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;
  return texture;
}

function kelpInstances(THREE,root,leaves,material,grass=false) {
  const geometry=grass?seagrassGeometry(THREE):leafGeometry(THREE,1,1),instances=new THREE.InstancedMesh(geometry,material,leaves.length);
  const matrix=new THREE.Matrix4(),size=new THREE.Vector3();
  instances.name=grass?'moving-seagrass-tufts':'moving-kelp-fronds';instances.castShadow=instances.receiveShadow=true;
  instances.frustumCulled=false;root.add(instances);
  for(let i=0;i<leaves.length;i++)instances.setColorAt(i,new THREE.Color('#ffffff').multiplyScalar(.72+(i%7)*.045));
  const update=()=>{
    for(const [i,{object,mesh}] of leaves.entries()) {
      size.set(object.sizeM[0],object.sizeM[1],grass?object.sizeM[2]:1);
      matrix.compose(mesh.position,mesh.quaternion,size);instances.setMatrixAt(i,matrix);
    }
    instances.instanceMatrix.needsUpdate=true;
  };
  update();return update;
}

function pebbles(THREE,root,preset) {
  const random=seededRandom(52117),geometry=new THREE.IcosahedronGeometry(1,0);
  const material=new THREE.MeshStandardMaterial({color:'#829684',roughness:1});
  const stones=new THREE.InstancedMesh(geometry,material,3200),matrix=new THREE.Matrix4(),position=new THREE.Vector3();
  const quaternion=new THREE.Quaternion(),size=new THREE.Vector3();
  for(let i=0;i<stones.count;i++) {
    const x=-165+random()*330,z=-345+random()*410,scale=.035+random()*.095;
    position.set(x,waterBedHeight(z)+scale*.22,z);size.set(scale*1.4,scale*.45,scale);
    quaternion.setFromEuler(new THREE.Euler(random(),random()*Math.PI*2,random()));
    matrix.compose(position,quaternion,size);stones.setMatrixAt(i,matrix);
  }
  stones.name='harbor-sediment-stones';stones.userData.noShadow=true;
  stones.receiveShadow=true;stones.instanceMatrix.needsUpdate=true;root.add(stones);
}

function marineSnow(THREE,root) {
  const random=seededRandom(96093),positions=[],currents=[];
  for(let i=0;i<620;i++) {
    positions.push((random()-.5)*40,(random()-.5)*28,(random()-.5)*40);
    currents.push(random()*.72+.12);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('drift',new THREE.Float32BufferAttribute(currents,1));
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{time:{value:0},flow:{value:.12},waterline:{value:.35},opacity:{value:1}},
    vertexShader:`
      uniform float time;
      uniform float flow;
      uniform float waterline;
      uniform float opacity;
      attribute float drift;
      varying float a;
      void main() {
        vec3 p=position;
        p.x += sin(time*.24+p.z*.5)*.15*drift;
        p.z = mod(p.z+20.0-time*flow*drift,40.0)-20.0;
        p.y += cos(time*.37+p.x*.7)*.13*drift;
        vec4 mv=modelViewMatrix*vec4(p,1.0);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(1.15+290.0*drift/max(1.0,-mv.z),1.2,3.1);
        a=step(p.y,waterline)*drift*exp(-max(0.0,-mv.z)*.00015)*.21*opacity;
      }`,
    fragmentShader:`
      varying float a;
      void main() {
        float profile=1.0-smoothstep(.05,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.70,.83,.78,a*profile);
      }`});
  const particles=new THREE.Points(geometry,material);
  particles.name='harbor-suspended-matter';particles.renderOrder=3;particles.visible=false;
  particles.frustumCulled=false;root.add(particles);return particles;
}

function batchStatic(THREE,root,preset) {
  const moving=new Set(preset.objects.filter(item=>item.motion||item.floating).map(item=>item.id)),groups=new Map();
  root.updateWorldMatrix(true,true);
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.visible||!mesh.material?.isMaterial||
      !mesh.material.visible||mesh.material.transparent) return;
    for(let node=mesh;node&&node!==root;node=node.parent) {
      if(moving.has(node.name)||node.userData.playgroundMoving||node.userData.dynamicScene) return;
    }
    const key=[mesh.material.uuid,Object.keys(mesh.geometry.attributes).sort().join(','),mesh.castShadow,mesh.receiveShadow].join(':');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(mesh);
  });
  for(const meshes of groups.values()) {
    if(meshes.length<3)continue;
    const pieces=meshes.map(mesh=>{
      const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
      return geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld));
    });
    const geometry=mergeGeometries(pieces,false);
    pieces.forEach(piece=>piece.dispose());
    if(!geometry)continue;
    const first=meshes[0],batch=new THREE.Mesh(geometry,first.material);
    batch.name='Harbor-static-batch:'+first.name;batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;
    batch.userData={framingIgnore:true,pickIgnore:true,noShadow:!first.castShadow};geometry.computeBoundingSphere();
    meshes.forEach(mesh=>{mesh.visible=false;});root.add(batch);
  }
}

export async function decorate({THREE,root,meshes,preset,texture,model,signal,parameters}) {
  const concrete={...sediment,color:'#a4afa0',tileM:2.7,
    albedo:new URL('../assets/ground/concrete-albedo.webp',import.meta.url),
    normal:new URL('../assets/ground/concrete-normal.webp',import.meta.url),
    arm:new URL('../assets/ground/concrete-arm.webp',import.meta.url)};
  const [boulder,ledge,sky,light,bedMaterial,timberMaterial,concreteMaterial,rockMaterial]=await Promise.all([
    model(asset('reef-boulder.glb')),model(asset('reef-ledge.glb')),
    texture(asset('harbor-environment.webp')),texture(asset('harbor-light.hdr'),{srgb:false}),
    surfaceMaterial(THREE,texture,{...sediment,tileM:3}),surfaceMaterial(THREE,texture,timber),
    surfaceMaterial(THREE,texture,concrete),
    surfaceMaterial(THREE,texture,{...sediment,color:'#a4aa91',tileM:1.6,roughness:.91,normalStrength:.95,
      albedo:new URL('../assets/ground/gravel-albedo.webp',import.meta.url),
      normal:new URL('../assets/ground/gravel-normal.webp',import.meta.url),
      arm:new URL('../assets/ground/gravel-arm.webp',import.meta.url)}),
  ]);
  signal?.throwIfAborted();
  const medium=coating(THREE),paints=new Map(),leaves=[];
  const invisible=new THREE.MeshBasicMaterial({visible:false});
  const paint=(color,extra={})=>{
    const key=color+JSON.stringify(extra);
    if(!paints.has(key))paints.set(key,new THREE.MeshStandardMaterial({color,roughness:.7,...extra}));
    return paints.get(key);
  };
  const materials={rubber:paint('#2d3c37',{roughness:.96}),metal:paint('#71867d',{roughness:.42,metalness:.66}),
    cabin:paint('#cbd3c6'),window:paint('#294c51',{roughness:.14,metalness:.35}),deck:paint('#8c9b8e',{roughness:.8})};
  bedMaterial.userData.marineGrowth=.50;concreteMaterial.userData.marineGrowth=.88;
  const encrustedMetal=paint('#717965',{roughness:.79,metalness:.28});encrustedMetal.userData.marineGrowth=.88;
  rockMaterial.userData.marineGrowth=.88;
  const targetTexture=markerTexture(THREE),targetMaterial=new THREE.MeshStandardMaterial({map:targetTexture,roughness:.8});
  for(const object of preset.objects) {
    const existing=meshes.get(object.id);if(!existing)continue;
    if(object.role==='seabed'){existing.visible=false;continue;}
    if(object.fish){existing.material.dispose();existing.material=invisible;continue;}
    if(object.vegetation==='eelgrass'&&object.role==='kelp-stem'){existing.material.dispose();existing.material=invisible;continue;}
    if(object.rock) {
      const wide=object.habitat!=='reef-cavern'&&(object.role==='reef-cliff'||object.sizeM[2]>object.sizeM[0]*1.6);
      const scan=fitRock(THREE,wide?ledge:boulder,object.sizeM,object.positionM[2]*.17);
      scan.traverse(node=>{for(const material of [].concat(node.material??[]))material.userData.marineGrowth=.62;});
      scan.name=object.id+'-scan';scan.position.copy(existing.position);scan.rotation.copy(existing.rotation);
      if(object.habitat==='reef-cavern') {
        const core=closedRockCore(THREE,object.sizeM,rockMaterial,object.positionM[2]*.37);
        core.name=object.id+'-closed-core';core.position.copy(existing.position);core.rotation.copy(existing.rotation);root.add(core);
      }
      existing.visible=false;root.add(scan);continue;
    }
    let material;
    if(object.optical)continue;
    if(['timber-deck','timber-pile','driftwood'].includes(object.role))material=timberMaterial;
    else if(['reef-shelf','calibration-floor','reef-cave-floor'].includes(object.role))material=bedMaterial;
    else if(object.role==='inspection-target')material=targetMaterial;
    else if(['quay','breakwater','channel-wall','bridge-deck','bridge-pile','bridge-pile-cap','tunnel-floor','tunnel-roof','tunnel-wall','tunnel-rib','current-channel-wall','pipeline-cradle','tower-concrete'].includes(object.role))material=concreteMaterial;
    else if(['tower-steel','tower-pipe'].includes(object.role))material=encrustedMetal;
    else material=paint(object.color??'#7f9789',object.role==='kelp-frond'?{side:THREE.DoubleSide,roughness:.76}:{});
    if(existing.material!==material){existing.material.dispose();existing.material=material;}
    if(object.role!=='inspection-target')metricUV(THREE,existing.geometry,['timber-deck','timber-pile','driftwood'].includes(object.role)?1.2:2.7);
    if(object.role==='navigation-buoy')dressBuoy(THREE,existing,object,materials);
    if(object.vessel)dressVessel(THREE,existing,object,materials);
    if(object.role==='kelp-frond') {
      existing.material=invisible;leaves.push({object,mesh:existing});
    }
    existing.receiveShadow=true;
  }
  if(preset.seabed) {
    const bed=new THREE.Mesh(continuousBed(THREE,preset),bedMaterial);
    bed.name='continuous-harbor-seabed';bed.receiveShadow=true;bed.userData.noShadow=true;root.add(bed);
    pebbles(THREE,root,preset);
  }
  const updateKelp=kelpInstances(THREE,root,leaves.filter(({object})=>object.vegetation!=='eelgrass'),paint('#4e7353',{side:THREE.DoubleSide,roughness:.76}));
  const updateGrass=kelpInstances(THREE,root,leaves.filter(({object})=>object.vegetation==='eelgrass'),paint('#6d844c',{side:THREE.DoubleSide,roughness:.86}),true);
  const life=createMarineLife({THREE,root,entries:preset.objects.map(object=>({object,mesh:meshes.get(object.id)}))});
  const baseline=root.getObjectByName('water-surface');if(baseline)baseline.visible=false;
  const bounds=preset.waterBounds??{minM:[-170,-70,-350],maxM:[170,2,70]};
  const waves=lagoonSurface(THREE,root,sky,medium.uniforms,bounds),particles=marineSnow(THREE,root);
  const horizon=new THREE.Mesh(new THREE.SphereGeometry(430,32,16),new THREE.MeshBasicMaterial({
    color:'#22646a',side:THREE.BackSide,depthWrite:false,fog:false}));
  horizon.name='harbor-underwater-horizon';horizon.renderOrder=-1;horizon.visible=false;horizon.frustumCulled=false;
  horizon.userData.unlit=horizon.userData.noShadow=true;root.add(horizon);
  batchStatic(THREE,root,preset);
  medium.visit(root);
  const waterHorizon=new THREE.Color('#22646a');
  function update({parameters:current=parameters,timeS=0,cameraM,sunDirection,sunStrength=sunDirection===null?0:1,cameraRole='sensor',observerClarity=true}={}) {
    const {lagoonSpace,lagoonEye,lagoonLevel,lagoonClarity,lagoonTime,lagoonWind,lagoonRipples,lagoonSun,lagoonSunPower,lagoonSkyPower}=medium.uniforms;
    root.updateWorldMatrix(true,false);lagoonSpace.value.copy(root.matrixWorld).invert();
    updateKelp();
    updateGrass();life.update(timeS);
    const height=current.waterLevelM,wind=(current.windDirectionDeg||0)*Math.PI/180;
    lagoonWind.value.set(Math.sin(wind),-Math.cos(wind));
    lagoonRipples.value=.66+Math.min(2.1,(current.windSpeedMps||0)*.19);
    lagoonTime.value=timeS;lagoonLevel.value=height;lagoonClarity.value=current.visibilityM;
    const presentation=waterPresentationStyle({cameraRole,observerClarity,...current});
    medium.uniforms.lagoonObserver.value=presentation.enhanced?1:0;
    medium.uniforms.lagoonExtinction.value=presentation.mediumExtinction;
    lagoonSunPower.value=sunStrength;lagoonSkyPower.value=Math.min(2,Math.sqrt((current.lightingLux??6500)/6500));
    if(Array.isArray(sunDirection))lagoonSun.value.fromArray(sunDirection).normalize();
    else if(sunDirection?.isVector3)lagoonSun.value.copy(sunDirection).normalize();
    if(Array.isArray(cameraM))lagoonEye.value.fromArray(cameraM);
    else if(cameraM?.isVector3)lagoonEye.value.copy(cameraM);
    const {x,y,z}=lagoonEye.value;
    const submerged=y<height&&x>=bounds.minM[0]&&x<=bounds.maxM[0]&&z>=bounds.minM[2]&&z<=bounds.maxM[2];
    waves.position.y=height;horizon.visible=particles.visible=submerged;
    horizon.material.color.set(presentation.enhanced?presentation.background:waterHorizon)
      .multiplyScalar(presentation.enhanced?1:.55*lagoonSkyPower.value+.45*sunStrength);
    horizon.position.copy(lagoonEye.value);particles.position.copy(lagoonEye.value);
    particles.material.uniforms.time.value=timeS;particles.material.uniforms.flow.value=current.currentMps;
    particles.material.uniforms.waterline.value=height-y;
    particles.material.uniforms.opacity.value=presentation.particleOpacity;
  }
  update();
  return {update,environment:{equirectangular:light},dispose(){targetTexture.dispose();life.dispose();}};
}
