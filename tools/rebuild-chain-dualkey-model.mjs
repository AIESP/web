// Rebuild the C147 preview from the M5Stack orthographic drawing and photos.
// Pass a scratch directory to compare the deployed model without overwriting it.
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {Box3, BoxGeometry, ExtrudeGeometry, Path, Shape, Vector3} from '../web/platform/vendor/three.module.min.js';

const out = resolve(process.argv[2] ?? 'web/platform/assets/m5stack-c147');
execFileSync(process.env.PYTHON ?? 'python3', [fileURLToPath(new URL('./rebuild-chain-dualkey-textures.py',import.meta.url)),out]);
const sources = JSON.parse(await readFile(new URL('../docs/platform/evidence/chain-dualkey/sources.json', import.meta.url)));
const geometryParts = [];
const parts = [];
const bounds = new Box3();
let byteOffset = 0;

function exportPart(name, role, color, geometry, extra = {}) {
  const {position, normal} = geometry.attributes;
  const bytes = Buffer.alloc(position.count * 24);
  for (let i = 0; i < position.count; i++) {
    const point = new Vector3().fromBufferAttribute(position, i);
    bounds.expandByPoint(point);
    for (const [index, number] of [...point.toArray(), normal.getX(i), normal.getY(i), normal.getZ(i)].entries()) {
      bytes.writeFloatLE(number === 0 ? 0 : number, (i * 6 + index) * 4);
    }
  }
  geometryParts.push(bytes);
  parts.push({name, role, color, byteOffset, vertexCount: position.count, ...extra});
  byteOffset += bytes.length;
}

function roundedOutline(width, height, radius) {
  const x = width / 2, y = height / 2, r = radius;
  const outline = new Shape();
  outline.moveTo(x, -y + r);
  outline.absarc(x - r, y - r, r, 0, Math.PI / 2);
  outline.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI);
  outline.absarc(-x + r, -y + r, r, Math.PI, 3 * Math.PI / 2);
  outline.absarc(x - r, -y + r, r, 3 * Math.PI / 2, 2 * Math.PI);
  outline.closePath();
  return outline;
}

function slab(outline, low, high, x = 0, y = 0) {
  return new ExtrudeGeometry(outline, {depth: high - low, bevelEnabled: false, curveSegments: 8}).translate(x, y, low);
}

function plate(name, role, color, width, height, radius, low, high, x = 0, y = 0, extra) {
  exportPart(name, role, color, slab(roundedOutline(width, height, radius), low, high, x, y), extra);
}

function circleHole(shape, x, y, radius) {
  const hole = new Path();
  hole.absarc(x, y, radius, 0, 2 * Math.PI, true);
  shape.holes.push(hole);
}

function roundedHole(shape, x, y, width, height, radius) {
  const points=roundedOutline(width,height,radius).getPoints(8).map(p=>p.add({x,y}));
  shape.holes.push(new Path(points));
}

// A linear taper in the physical thickness axis, not a scale of the whole model.
function tapered(outline, low, high, lowerWidth, upperWidth, x=0) {
  const geometry=slab(outline,low,high),position=geometry.attributes.position;
  for(let i=0;i<position.count;i++){
    const t=(position.getZ(i)-low)/(high-low),scale=1+t*(upperWidth/lowerWidth-1);
    position.setXY(i,position.getX(i)*scale+x,position.getY(i)*scale);
  }
  geometry.computeVertexNormals();return geometry;
}

// Model axes: X from KEY2 to KEY1 as viewed from the slide-switch edge (-Y);
// Z from the base to the key tops. The drawing sets overall 47.9 x 23.9 x 34.35.
const bottom = roundedOutline(47.9, 23.9, .75);
for (const x of [-20, 20]) for (const y of [-8, 8]) circleHole(bottom, x, y, 1.25);
for (const y of [-8, 8]) circleHole(bottom, 11.95, y, 2.425);
for (const x of [-1, 1]) {
  const recess = new Path();
  const inner = x * 16.9;
  const outer = x * 23.8;
  recess.moveTo(inner, -5.6);
  recess.lineTo(inner, 5.6);
  recess.lineTo(outer, 5.6);
  recess.lineTo(outer, -5.6);
  recess.closePath();
  bottom.holes.push(recess);
}
exportPart('shell-bottom', 'shell', '#d6d4d1', slab(bottom, -17.175, -15.775));

// The lower shell leaves a recess at both Chain sockets. Nearby exposed parts
// are approximations traced from the product's side and underside views.
const sides = [[-23.95,-11.95],[23.95,-11.95],[23.95,-6],[17,-6],[17,6],[23.95,6],
  [23.95,11.95],[-23.95,11.95],[-23.95,6],[-17,6],[-17,-6],[-23.95,-6]];
const lower = new Shape(sides.map(([x,y])=>({x,y})));
lower.holes.push(new Path([[-16.4,-10],[-16.4,10],[16.4,10],[16.4,-10]].map(([x,y])=>({x,y}))));
exportPart('shell-lower', 'shell', '#d8d7d4', slab(lower, -15.775, -5.72));

const upper = new Shape([[-23.95,-11.95],[-4.3,-11.95],[-4.3,-9],[4.3,-9],[4.3,-11.95],
  [23.95,-11.95],[23.95,11.95],[4.6,11.95],[4.6,11.25],[-4.6,11.25],[-4.6,11.95],[-23.95,11.95]]
  .map(([x,y])=>({x,y})));
exportPart('shell-upper', 'shell', '#dedbd8', slab(upper, -5.60, 1.34));
exportPart('switch-slider', 'hardware', '#adaeaa', new BoxGeometry(2.1,2.75,6).toNonIndexed().translate(0,-10,-1.18));

for (const {x, id, ledIndex} of [{x:-11.975,id:'key2',ledIndex:0},{x:11.975,id:'key1',ledIndex:1}]) {
  exportPart(`${id}-switch`,'hardware','#d0d7d9',tapered(roundedOutline(14.8,14.8,.7),1.34,6.92,14.8,10.4,x),
    {material:{opacity:.52,roughness:.42}});
  plate(`${id}-stem`,'hardware','#2b8eaf',4.2,4.2,.35,4.7,8.2,x,0);
  const skirt=roundedOutline(18.6,18.6,2.15);
  roundedHole(skirt,0,0,15.9,15.9,1.55);
  exportPart(`${id}-red-cap`,'keycap','#df4d68',tapered(skirt,6.92,14.20,18.6,17.05,x),{controlId:id});
  // RGB remains guest-driven below the cap. A solid face at the very top would
  // turn the four genuine apertures into painted dots again.
  plate(`${id}-light-window`,'keycap','#cdd7d9',10.8,10.8,.7,7.25,7.45,x,0,{controlId:id,ledIndex});
  const face=roundedOutline(13.7,13.7,.65);
  for(const dx of [-3.15,3.15])for(const dy of [-3.25,3.25])roundedHole(face,dx,dy,2.8,2.75,.65);
  exportPart(`${id}-printed-face`,'keycap','#dc4c65',slab(face,16.25,16.60,x),{
    controlId:id,texture:{file:'key-print.png',projection:'xy',side:'front',mode:'decal',
      boundsMm:[x-3.40,-1.95,x+2.73,2.12],zPlanesMm:[16.60]},
  });
  const clearRim=roundedOutline(17.05,17.05,2.15);
  roundedHole(clearRim,0,0,14.75,14.75,1.25);
  exportPart(`${id}-clear-cap`,'keycap','#f2eceb',tapered(clearRim,14.20,17.175,17.05,16.8,x),
    {controlId:id,material:{opacity:.40,roughness:.25}});
  const clearTop=roundedOutline(16.8,16.8,2.15);
  for(const dx of [-3.15,3.15])for(const dy of [-3.25,3.25])roundedHole(clearTop,dx,dy,2.8,2.75,.65);
  exportPart(`${id}-clear-top`,'keycap','#f2eceb',slab(clearTop,16.65,17.175,x),
    {controlId:id,material:{opacity:.18,roughness:.25}});
}

const ground = Buffer.concat(geometryParts);
const file = 'geometry.f32';
const hash = createHash('sha256').update(ground).digest('hex');
const artifacts={[file]:hash};
for(const name of ['key-print.png','switch-label.png','rear-label.png','texture-recipe.json'])
  artifacts[name]=createHash('sha256').update(await readFile(resolve(out,name))).digest('hex');
for(const name of ['source-top.webp','source-rear.webp','source-switch.webp','LICENSE-M5Stack.txt'])
{
  const data=await readFile(new URL(`../web/platform/assets/m5stack-c147/${name}`,import.meta.url));
  artifacts[name]=createHash('sha256').update(data).digest('hex');await writeFile(resolve(out,name),data);
}
const origin = ['dimensions','annotated-photo','front-photo','end-photo','top-photo','rear-photo','schematic','m5-hardware-tree'];
const connector = (id, type, centerMm, rotation) => ({
  id, kind:'connector-visual', connectorType:type, allowConnections:false,
  ...(type==='HY2.0-4P'?{housingColor:'#247c8d'}:{}),
  basis:'image-measurement', sourceIds:['dimensions','annotated-photo','rear-photo'],
  geometry:{centerMm,rotation},
});
const metadata = {
  schemaVersion:'1', modelRevision:'2026-11-27', productId:'m5stack-c147',
  unit:'mm', binary:file, strideFloats:6, artifacts, parts,
  derivedParts:[
    connector('chain-uart1','HY2.0-4P',[-23.4,0,-11.5],[0,-Math.PI/2,0]),
    connector('chain-uart2','HY2.0-4P',[23.4,0,-11.5],[0,Math.PI/2,0]),
    connector('usb-c','USB-C',[0,11.77,-3.12],[-Math.PI/2,0,0]),
    {id:'pcb-main',kind:'pcb-placeholder',basis:'unknown',sourceIds:['dimensions','annotated-photo'],
      color:'#859188',geometry:{sizeMm:[32.6,19,1.2],centerMm:[0,0,-9.0]}},
    {id:'switch-mode-label',kind:'label',basis:'image-measurement',sourceIds:['front-photo'],texture:'switch-label.png',
      geometry:{sizeMm:[13.6,7.24],centerMm:[0,-11.96,-9.95],rotation:[Math.PI/2,0,0]}},
    {id:'rear-pin-label',kind:'label',basis:'image-measurement',sourceIds:['rear-photo','dimensions'],texture:'rear-label.png',
      geometry:{sizeMm:[31.8,20.92],centerMm:[0,0,-17.185],rotation:[Math.PI,0,0]}},
  ],
  presentation:{
    inspectionGroups:[
      {id:'top-assembly',parts:['shell-upper','switch-slider',
        'key1-switch','key1-stem','key1-red-cap','key1-light-window','key1-printed-face','key1-clear-cap','key1-clear-top',
        'key2-switch','key2-stem','key2-red-cap','key2-light-window','key2-printed-face','key2-clear-cap','key2-clear-top'],
        offsetMm:[0,0,21],sourceIds:['dimensions','annotated-photo'],
        notes:'The upper shell, visible slider and removable switch assemblies move together along the thickness axis.'},
      {id:'rear-assembly',parts:['shell-lower','shell-bottom','switch-mode-label','rear-pin-label'],
        offsetMm:[0,0,-25],sourceIds:['dimensions','rear-photo','schematic'],
        notes:'The lower housing clears the stationary electronics layer. The USB-C and two lateral Chain port visuals share the assembled transform of the UNKNOWN board proxy.'},
    ],
  },
  provenance:{
    kind:'photo-derived', sources:sources.filter(entry=>origin.includes(entry.id)),
    notes:[
      'Exterior reconstructed from the orthographic drawing and M5Stack photos. No C147 CAD was found in the checked manufacturer tree.',
      'Key centres, taper, four key-face apertures, shell seam, recess depth and connector heights are approximate photo measurements, not manufacturer CAD.',
      'Original manufacturer pixels supply only the M5 key print and two paper labels. Crops, alpha mask and input hashes are recorded in texture-recipe.json; photographs do not replace physical apertures.',
      'The RGB cap regions indicate the guest LED output. Optical scattering through the caps has not been measured.',
      'The PCB is an UNKNOWN placeholder. Ports are visual recesses with no active cable routing.',
    ],
  },
  verification:{
    officialDimensionsMm:[47.9,23.9,34.35],
    surfaceBoundsMm: [bounds.min.toArray(), bounds.max.toArray()].map(values=>values.map(value=>Math.round(value*100000)/100000)),
    sourceDrawing:'dimensions',
    report:'../../../docs/platform/evidence/chain-dualkey/model-review-20261127.json',
  },
};

await mkdir(out,{recursive:true});
await writeFile(resolve(out,file),ground);
await writeFile(resolve(out,'model.json'),JSON.stringify(metadata,null,2)+'\n');
console.log(JSON.stringify({sha256:hash,bytes:ground.length,bounds:metadata.verification.surfaceBoundsMm}));
