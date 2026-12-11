import {createNaturalReefCave,naturalReefCaveSurface} from '../natural-reef-cave.js';

const reefProjection=`
varying vec3 reefPosition;
varying vec3 reefSurfaceNormal;
vec3 reefBlend() {
  vec3 weight=pow(abs(normalize(reefSurfaceNormal)),vec3(4.0));
  return weight/max(dot(weight,vec3(1.0)),.00001);
}
vec4 reefSample(sampler2D imageMap) {
  vec3 weight=reefBlend(),p=reefPosition*.46;
  return texture2D(imageMap,p.zy)*weight.x+texture2D(imageMap,p.xz)*weight.y+texture2D(imageMap,p.xy)*weight.z;
}
`;

/** Metre-based triplanar PBR avoids a UV restart at every former rock box. */
export function naturalReefCaveMaterial(THREE,source) {
  const material=source.clone();material.name='continuous-weathered-reef-rock';
  material.normalMapType=THREE.ObjectSpaceNormalMap;
  material.userData.marineGrowth=.82;
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 reefPosition;\nvarying vec3 reefSurfaceNormal;')
      .replace('#include <project_vertex>',
        '#include <project_vertex>\nreefPosition=position;\nreefSurfaceNormal=normal;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+reefProjection)
      .replace('#include <map_fragment>','#ifdef USE_MAP\ndiffuseColor*=reefSample(map);\n#endif')
      .replace('#include <roughnessmap_fragment>',
        'float roughnessFactor=roughness;\n#ifdef USE_ROUGHNESSMAP\nroughnessFactor=max(.80,roughness*reefSample(roughnessMap).g);\n#endif')
      .replace('#include <metalnessmap_fragment>',
        'float metalnessFactor=0.0;')
      .replace('#include <normal_fragment_maps>',`
        #ifdef USE_NORMALMAP_OBJECTSPACE
          vec3 p=reefPosition*.46,w=reefBlend();
          vec3 a=texture2D(normalMap,p.zy).xyz*2.0-1.0;
          vec3 b=texture2D(normalMap,p.xz).xyz*2.0-1.0;
          vec3 c=texture2D(normalMap,p.xy).xyz*2.0-1.0;
          vec3 detail=vec3(0.0,a.y,a.x)*w.x+vec3(b.x,0.0,b.y)*w.y+vec3(c.x,c.y,0.0)*w.z;
          normal=normalize(normalMatrix*normalize(reefSurfaceNormal+detail*.43));
          #ifdef FLIP_SIDED
            normal=-normal;
          #endif
        #endif
      `);
  };
  material.customProgramCacheKey=()=> 'aiesp-natural-reef-triplanar-v1';
  return material;
}

export function createNaturalReefCaveView({THREE,root,bedHeight,material}) {
  const data=naturalReefCaveSurface(createNaturalReefCave(bedHeight)),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data.positions,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(data.normals,3));
  // Other standard-map uniforms still expect an ordinary UV attribute. The
  // visible albedo, normal and roughness use the continuous projection above.
  const uv=new Float32Array(data.positions.length/3*2);
  for(let i=0;i<uv.length/2;i++){uv[i*2]=data.positions[i*3]*.46;uv[i*2+1]=data.positions[i*3+2]*.46;}
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setIndex(new THREE.BufferAttribute(data.indices,1));
  geometry.computeBoundingSphere();
  const mesh=new THREE.Mesh(geometry,naturalReefCaveMaterial(THREE,material));
  mesh.name='natural-reef-cavern-continuous-skin';mesh.castShadow=mesh.receiveShadow=true;
  // Keep the continuous mesh as one surface instead of flattening it into a
  // generic static batch, so its semantic name and contact provenance survive.
  mesh.userData.dynamicScene=true;mesh.userData.naturalGeology=true;root.add(mesh);return mesh;
}
