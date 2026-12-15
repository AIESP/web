// Roadside broadleaves. The metric cylinders in the course remain the
// collision and range-sensor proxies. Geometry is authored once in a unit
// cylinder and instanced at those same poses, independent of camera distance.
const tau=2*Math.PI,goldenAngle=2.39996;
const seeded=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};

function foliageTexture(THREE,pixels,width,height) {
  const map=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
  map.colorSpace=THREE.SRGBColorSpace;map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.needsUpdate=true;
  return map;
}

// Four sprays with a stem at (0.5, 0). Generate the cutout atlas once
// for the whole course, including offline observer and sensor captures.
function sprayMap(THREE) {
  const tile=256,width=tile*2,pixels=new Uint8Array(width*width*4),random=seeded(37913);
  // Keep the RGB of transparent texels green for distant mip levels.
  for(let i=0;i<pixels.length;i+=4){pixels[i]=54;pixels[i+1]=86;pixels[i+2]=35;}
  for(let variant=0;variant<4;variant++) {
    const ox=(variant%2)*tile,oy=(variant>>1)*tile;
    // Draw one tapered stroke or a pointed blade in its local axes.
    function mark(x,y,dx,dy,radius,light,blade=false) {
      const length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
      const x0=Math.max(1,Math.floor((Math.min(x,x+dx)-radius)*tile));
      const x1=Math.min(tile-2,Math.ceil((Math.max(x,x+dx)+radius)*tile));
      const y0=Math.max(0,Math.floor((Math.min(y,y+dy)-radius)*tile));
      const y1=Math.min(tile-2,Math.ceil((Math.max(y,y+dy)+radius)*tile));
      for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++) {
        const px=(i+.5)/tile-x,py=(j+.5)/tile-y;
        const t=(px*ux+py*uy)/length,s=(px*uy-py*ux)/radius;
        if(t<0||t>1||Math.abs(s)>(blade?4*t*(1-t)*(1.12-.30*t):1-.55*t))continue;
        const l=light*(blade?(Math.abs(s)<.07?1.20:s<0?.93:1.06)*(.85+t*.25):1);
        const p=((oy+j)*width+ox+i)*4;
        pixels[p]=(blade?90:94)*l;pixels[p+1]=Math.min(255,(blade?130:85)*l);pixels[p+2]=(blade?56:49)*l;pixels[p+3]=255;
      }
    }
    const lean=(random()-.5)*.16;
    mark(.5,0,lean,.88,.012,1);
    for(let k=0;k<16;k++) {
      const t=.08+(k+random())*.043,side=k%2?1:-1,sx=.5+lean*t/.88;
      const dx=side*(.25+.13*Math.sin(k*.24))*(.85+random()*.27),dy=.12+random()*.18;
      const endY=Math.min(.86,t+dy);
      mark(sx,t,dx,endY-t,.006,.82);
      const tone=.56+.24*t+.48*random();
      for(let i=0;i<6;i++) {
        const u=(i+.4)/6,x=sx+u*dx,y=t+u*(endY-t);
        const angle=side*(.2+random()*1.8),ex=.077*Math.sin(angle),ey=.077*Math.cos(angle);
        mark(x,y,ex,ey,.003,tone);
        for(let n=0;n<4;n++){
          const a=angle+(random()-.5)*2.7,l=.046+random()*.052;
          mark(x+ex*n/4,y+ey*n/4,Math.sin(a)*l,Math.cos(a)*l,l*(.19+random()*.11),tone*(.68+random()*.57),true);
        }
      }
    }
  }
  const map=foliageTexture(THREE,pixels,width,width);map.anisotropy=4;
  return map;
}

// Streaks run with the grain. One small map serves the trunks and forks.
export function createBarkMaterial(THREE) {
  const random=seeded(773),width=64,height=128,data=new Uint8Array(width*height*4);
  const grain=Array.from({length:width},()=>random()-.5);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    grain[x]=grain[x]*.93+(random()-.5)*.34;
    const shade=Math.max(.2,1+grain[x]+(random()-.5)*.33);
    data.set([88*shade,73*shade,57*shade,255],(y*width+x)*4);
  }
  const map=foliageTexture(THREE,data,width,height);
  return new THREE.MeshStandardMaterial({map,roughness:1});
}

function treeGeometry(THREE,seed) {
  const random=seeded(seed),v=(x,y,z)=>new THREE.Vector3(x,y,z);
  const leaf=[],normals=[],uv=[],tints=[],faces=[],wood=[],woodUv=[],woodFaces=[];
  const radial=(angle,radius,y)=>v(Math.cos(angle)*radius,y,Math.sin(angle)*radius);
  const up=v(0,1,0);
  function limb(from,to,thickness,sides=3) {
    const axis=to.clone().sub(from).normalize();
    const normal=v(0,0,1).cross(axis).normalize(),start=wood.length/3;
    for(let i=0;i<=sides;i++){
      const d=normal.clone().applyAxisAngle(axis,tau*i/sides);
      wood.push(...from.clone().addScaledVector(d,thickness).toArray(),...to.clone().addScaledVector(d,.010).toArray());
      woodUv.push(i/sides*.36,0,i/sides*.36,.5);
      const a=start+2*i;
      if(i<sides)woodFaces.push(a,a+2,a+1,a+1,a+2,a+3);
    }
  }
  function spray(from,to,roll,span) {
    const axis=to.clone().sub(from).normalize();
    // Twist the tip around the stem to avoid a straight paper-thin edge
    // when a spray is seen from the side or directly above.
    const root=axis.clone().cross(up).normalize().applyAxisAngle(axis,roll).multiplyScalar(span/2);
    const tip=root.clone().applyAxisAngle(axis,.7*Math.cos(4*roll)+.21*Math.sin(3*roll));
    const start=leaf.length/3,patch=Math.floor(random()*4);
    const light=(.81+.37*random())*(1+to.y*.27);
    for(const [k,point] of [from,to].entries())for(const sign of [-1,1]) {
      const p=point.clone().addScaledVector(k?tip:root,sign);
      const r=Math.max(1,Math.hypot(p.x,p.z));
      leaf.push(p.x/r,THREE.MathUtils.clamp(p.y,-1,1),p.z/r);
      normals.push(...v(p.x,p.y*.90+.14,p.z).normalize().toArray());
      uv.push((patch%2+(sign+1)/2)*.5,((patch>>1)+k)*.5);
      const l=light*(k ? 1 : .39);tints.push(l,l,l);
    }
    faces.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  // The top of the trunk is at -0.69 in these coordinates. Fork the
  // leader below it so every spray grows from a branch even seen from below.
  const leader=v(0,.38,0);
  limb(v(0,-.77,0),leader,.052,5);
  // Spiral the limbs up the trunk, then fan out four sprays per fork.
  const lean=(random()-.5)*.24;
  for(let i=0;i<10;i++){
    const top=i===9,t=i/9;
    const a=i*goldenAngle+(random()-.5)*.6;
    const h=-.50+.79*t+(random()-.5)*.26;
    const base=v(0,-.76+.70*t+random()*.07,0);
    const joint=top?leader:radial(a,.47-t*.32+(random()-.5)*.16,h);
    if(!top)limb(base,joint,.032-.018*t);
    const radius=.86-.44*t*t+.12*random();
    for(let j=0;j<4;j++){
      const azimuth=top?j*tau/4:a+(j%2-.5)*.88+(random()-.5)*.75;
      const y=top ? .86+.13*random() : h+(j<2 ? -.13 : .34)+random()*.29;
      const tip=radial(azimuth,radius*(j<2 ? 1 : .90),y);tip.x+=lean*t;
      if(i<5&&j<2)tip.lerp(joint,.11);
      const roll=random()*Math.PI+(i<5 ? .7*j : 0);
      spray(joint,tip,roll,.60+random()*.26);
    }
  }
  function geometry(positions,indices) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setIndex(indices);return g;
  }
  const foliage=geometry(leaf,faces);
  foliage.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  foliage.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  foliage.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
  const branches=geometry(wood,woodFaces);branches.computeVertexNormals();
  branches.setAttribute('uv',new THREE.Float32BufferAttribute(woodUv,2));
  return {foliage,branches};
}

export function addGroundTrees(THREE,root,crowns,bark) {
  if(!crowns.length)return;
  const material=new THREE.MeshStandardMaterial({map:sprayMap(THREE),roughness:1,alphaTest:.36,side:THREE.DoubleSide,vertexColors:true});
  // Use the same soft crown normals on both sides of each leafy spray.
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const pose=new THREE.Object3D(),tint=new THREE.Color();
  for(let variant=0;variant<3;variant++) {
    const items=crowns.filter(tree=>tree.plantSeed%3===variant);
    if(!items.length)continue;
    const geometry=treeGeometry(THREE,70451+variant*861);
    const foliage=new THREE.InstancedMesh(geometry.foliage,material,items.length);
    const branches=new THREE.InstancedMesh(geometry.branches,bark,items.length);
    foliage.name='Roadside-leaf-sprays-'+variant;branches.name='Roadside-branches-'+variant;
    for(const [index,tree]of items.entries()) {
      pose.position.fromArray(tree.positionM);pose.rotation.y=tau*tree.plantSeed*.61803399;
      pose.scale.set(tree.radiusM,tree.heightM/2,tree.radiusM);pose.updateMatrix();
      foliage.setMatrixAt(index,pose.matrix);branches.setMatrixAt(index,pose.matrix);
      const hue=Math.sin(tree.plantSeed)*.14,l=.75+.18*Math.cos(tree.plantSeed);
      foliage.setColorAt(index,tint.setRGB(l+hue,l,l-hue));
    }
    // Fine twigs sit below the course shadow map resolution. The trunk
    // and the cutout silhouette cast the shadow, including gaps in the leaves.
    foliage.castShadow=true;branches.userData.noShadow=true;
    for(const mesh of [foliage,branches]) {
      mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);
    }
  }
}
