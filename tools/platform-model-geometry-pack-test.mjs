import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {packModelGeometry} from './model-geometry-pack.mjs';
import {readModelBinary} from '../web/platform/model-binary.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';

// Frozen L6 outputs from the pre-optimization encoder; inputs are synthetic bit fixtures.
const baselines=[
  {
    "name": "triangle",
    "bytes": 72,
    "mode": "gzip",
    "baselineGzipBase64": "H4sIAAAAAAAAE2NgaNjPwMBwgAEFNNgzMDg4YBcH0w7o4gCE14M3SAAAAA=="
  },
  {
    "name": "xor",
    "bytes": 24048,
    "mode": "gzip-xor-shuffle-24",
    "baselineGzipBase64": "H4sIAAAAAAAAE+3ZMUiUUQDA8SfdcoIORzio0OB32OAYEoZZg8THQeEotwUJgZ/gkOvdauMb2moooikEobvZQcShqaGObxOa0sHFKe7syEbhT3xYH/5/y4Pjz7v3vXccj7vl5dCNjV63vj77s76ex27sx08bF0Oap/1Grzsc6vUQ7ezsytrNzIQsiZ0szdNBmneSLBkkWX4xxE4cxE42HNI0JHZ2dmXt9h6G5uGvF2vztVZt/qQ6VV2qTm39Hs4qY5VblbF7w2G31k7t7OzK2rVCe28k/NEKl3lwPwQ7O7vydkyPhtB0wd0r2L2EXRN2j2D3ueD33Yfdk4LnewO797A7gt0O7J7Cjq6vD7t3sFuD3UfY0f37ALsQtnHJHBTcPYPdW9jRb44V2O3C7ivsNmH3BXaPYfcNds9hdxd2P2C3CrvbsBsUPB9dH31eun/0PEJ4Dbs27Ogn9RR2RZ/wd9jdhN0c7F7Ajt517sDuGHZV2E3Cbhx2C7CbgN0o7C6/D//dfHR99Hnp/tHzCGERdjfwjP+3EdBIkiRJklQ0+guaJEmSJEmSJEmSJEnXif+nS5IkSWXh7V26Dpb+9QIkXYFzTplJhfBdAAA="
  },
  {
    "name": "below",
    "bytes": 98280,
    "mode": "gzip-xor-shuffle-24",
    "baselineGzipBase64": "H4sIAAAAAAAAE+3cPWgTcQDG4SsGJEIdijhYwcEEHRyliOLXIBIKiqN0ExSERlDQtV11vMFNB0WcRBBsZ0ERBwdx0JJNcFIHFydptViX8ldebCQmPs9yy6/Xy+X6dkl74kS1WE8vLbZn93xtz/bqxXq5fnxp7dDpdZanlxZXD+12Vet0Op1Op9PpdDqdTqcbym737qrbqhe6nV5npdNbaHVbK61ub+1QL9Qr9UJ39dDpVC2dTqfT6XQ6nU6n0+l0Q9k9OV7NvPheTExNzE1MfWpONo82J6/9OHxpjDd2NcYPrR4eTcx3dDqdTqfT6XQ6nU6n0w1lN1fNPxmrfpqrfuXYkarS6XQ6nU6n0+l0Op1ON1rdOktpGNrZ5+5m2N0Iu5mwOxl2L/v8fZ+F3ek+n+922N0Lu3dh9zDszoVden3LYXc37C6E3YOwS+/f/bBL71/6XL0Kuyth9zHs7FWZvSqzV2X2qsxeldmrjZ3PXpXZqzJ7VWavytLnap3rf/Zlv/S8z935sLsTdunjcybsHoXdm7C7HHavw+5U2L0Nu4thdyDsPoTd2bDbG3YrfT5fen3p603vX/p+7Am79NfE/rBLZ/1p2NmrMntVZq/K7FWZvSqzV2X2qsxeldmrjXX2qizdq3Vuhd182KWX+zns+j1L78NuW9jtC7urYZf+OKfzkM5NM+x2hN3WsDsYdtvDbkvYpR+PSc+XXl/6etP7l74fX8KuEXbjYbc57NLXa6/K7FWZvSqzV2X2qsxeldmrMntVZq/K7FVZv/dqncNht+nPTv/PGQsaGDXxXwMNyLGws1cw+uzVcLJX/I/s1XCyVwAAAAAAAAAAAAAAwCCk/5oBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEbR/KAvAAAAAAAAAAAAAAAA+D0f/gcAAICRd3TQFwAAAAD8bd8At6k3x+h/AQA="
  },
  {
    "name": "at",
    "bytes": 98304,
    "mode": "gzip-split-indexed-12",
    "baselineGzipBase64": "H4sIAAAAAAAAE+3aMWgTUQCA4XckUCJEIYiDFTo0oQ6OUkTR1KHIUVAcpZugIDSCgq7JquMNbjooxUnEislcUMTBQRw0ZBOc1MGlkyQ2JJNQ/K0Hl+T+b3m0/XPvcvf6SEJCKwoviyFEIYTV1dBJ1rqd2sbSr9pGL+kk/eTVzfEQ9+L+WrczHGq1kNjZ2dll3C0uhkY1aTfiXjyIe+1qozqoNnrjIWkng6TdGA5xHKp2dnZ2GXfb58P6u93fVpYrzcryj9J8qV6avzsadorl4kKxfGY4bFVasZ2dnV3GXTO0todvEEeaYS8r50ZvJO3s7Oyy7KAuLpljKXcPYHcfduuwuwC79ynP+wZ2l1I+3iPYbcLuC+yew+4q7Oj59WH3BHbXYfcMdvT6PYUdvX50XX2A3W3YfYddCOEeT5G3KXfXYPcYdnQLvAy7Ldh9gt0t2H2E3UXYfYbdDdidgt032F2B3XHYDVI+Hj0/+nzp9aP3Ywl2dOs4CTv60uQ17EIID2HXgh39l/sJu7SX6lfYHYbdCdjdgR29xXTJ0CVYgt1R2B2E3WnYHYHdAdjt/RZlf8ej50efL71+9H7swK4IuzLs5mBHn28I4SzsCvyQEy0CjTRr6BadlZWsT0CSJEmSlDn6cbkkTY7dnatVD1EhmosK0aHxuPDHz/W//L35n48fOL/zO7/z88e/mLLzdX7nd/78zu9+5fzO7/zTMr/7VY7mz/pDiKzl/QLMylcn9yvv959+a3eC0C8uz6S8r1f3q3xzv5oueV+v7lf55n41XfK+XiVJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJkiRJ0r/7DUyWLLp8uAAA"
  },
  {
    "name": "above",
    "bytes": 98328,
    "mode": "gzip-split-indexed-12",
    "baselineGzipBase64": "H4sIAAAAAAAAE+3aMWgTUQCA4Xc0UCJEIYiIFTo0oQ6OUkTR1KHIUVAcpZugIDSCgq7JquMNbjpYxEnEislcUMTBQRw0ZBOc1MGlkyQ2JJNQ/IkHl+T+b3m0/Xvvcvf6aMIdbUbhVSGEKISwthbayXqnXd1c/l3d7CbtpJe8vjUa4m7cW++0B0O1GhI7Ozu7jLulpVCvJK163I37cbdVqVf6lXp3NCStpJ+06oMhjkPFzs7OLuNu50LYeL/33fJKuVFe+VlcKNaKC/eGw26hVFgslM4Ohu1yM7azs7PLuGuE5s7gDeJQI+xn9fzwjaSdnZ1dlh3UwSVzPOXuIewewG4Ddhdh9yHled/C7nLKx3sMu6ew+wq7F7C7Bjt6fj3YbcHuBuyew45ev2ewo9ePrquPsLsDux+wCyHc5ynyLuXuOuyewI5ugVdgtw27z7C7DbtPsLsEuy+wuwm707D7DrursDsBu37Kx6PnR18vvX70fizDjm4dp2BH/zV5A7sQwiPYNWFH/+R+wS7tpfoNdodhdxJ2d2FHbzFdMnQJFmF3DHYHYXcGdkdgdwB2+79FGe949Pzo66XXj96PXdgVYFeC3Tzs6OsNIZyD3Rw/5ESLQCPNGrpFZ2U16xOQJEmSJGWOflwuSZNjb+dq1kI0F81Hc9Gh0bj419e1f/y88Z+/33d+53d+5+e//3LKztf5nd/58zu/+5XzO7/zT8v87ld5mj/rTyGylvdn7mbl2clx5f3+08d2Jwh9cnkm5X29ul/lm/vVdMn7enW/yjf3q+mS9/UqSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZLG9gcjBHh5hLgAAA=="
  },
  {
    "name": "split",
    "bytes": 144000,
    "mode": "gzip-split-indexed-12",
    "baselineGzipBase64": "H4sIAAAAAAAAE+3bMWgTURyA8RcTKBGiEMTBCh2aUAcnkSKKpg5FjoLiKN0EBaERFHRNVh1vcNNBEScRKyZzQREHB3HQkE1wUgeXTpLYkExC8aMeXC73/Zaj7df7Xy6vjyaQ9ol94VUphEIIYXU1dOO1Xre+sfS7vtGPu/Egfn1zcoj60WCt1x0d6vUQ29nZ2aXcLS6GZi3uNKN+NIz6nVqzNqw1+5ND3ImHcac5OkRRqNnZ2dml3G2dD+vvd75bXa62qss/y/PlRnn+7viwXaqUFkqVM6PDZrUd2dnZ2aXctUJ7a/QCcawVdrNybvxC0s7Ozi7NDurhkjmacPcAdvdhtw67C7D7kPDct7C7lPD5HsHuKey+wu4F7K7Cjl7fAHZPYHcdds9hR+/fM9jR+0fX1UfY3YbdD9iFEO7xFHmXcHcNdo9hR7fAy7DbhN1n2N2C3SfYXYTdF9jdgN0p2H2H3RXYHYPdMOHz0eujj5feP/p8LMGObh0nYUf/NXkDuxDCQ9i1YUf/5H7BLuml+g12h2B3HHZ3YEefYrpk6BIsw+4I7A7A7jTsDsNuP+x2f4myt/PR66OPl94/+nxsw64Euwrs5mBHH28I4SzsivyUU60AGmnW0C06LStpX4AkSZIkKXX07XJJmh47O1e7EQrFwlyhWDg4OS789XXjHz9v/efvD53vfOc7n//+y4xdr/Od7/z8zne/cr7znZ+V+e5Xzne+87My3/3K+c53fibmp/2mf9ryfgNm5aMKe5X3559+SmaK0A8KzaS8r1f3q3xzv8qWvK9X96t8c7/KlryvV/erfHO/ypa8r1f3q3zL4H4lSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkSZIkaUr8AZXSLWr88wAA"
  }
];
const triangle=Buffer.from(new Float32Array([-1,-2,0,0,0,1,3,-2,0,0,0,1,0,4,0,0,0,1]).buffer);
function mesh(rows,special=true){
 const values=new Float32Array(rows*6);
 for(let i=0;i<rows;i++){values[i*6]=(i%40)/7;values[i*6+1]=(Math.floor(i/40)%30)/13;values[i*6+2]=-0;values[i*6+4]=-0;values[i*6+5]=1;}
 if(special){const bits=new Uint32Array(values.buffer);bits[0]=0x7fc12345;bits[6]=0x7f800000;bits[12]=0xff800000;}
 return Buffer.from(values.buffer);
}
const source=fixture=>fixture.name==='triangle'?triangle:mesh(fixture.bytes/24);

test('gzip optimization preserves each legacy mode, encoded stream and every geometry bit at the 96 KiB boundary',async()=>{
 for(const fixture of baselines){
  const raw=source(fixture),before=Buffer.from(fixture.baselineGzipBase64,'base64'),snapshot=Buffer.from(raw),packed=packModelGeometry(raw);
  assert.equal(packed.compression,fixture.mode,fixture.name);assert.ok(packed.data.length<=before.length,fixture.name);
  assert.deepEqual(gunzipSync(packed.data),gunzipSync(before),fixture.name+' encoded stream');
  assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed.data),packed.compression)),raw,fixture.name+' final geometry');
  assert.deepEqual(raw,snapshot,'Input bytes stay immutable');
  assert.deepEqual(packModelGeometry(raw),packed,'Repeated encoding is deterministic');
  if(packed.data.length<before.length)assert.deepEqual([...packed.data.subarray(0,10)],[31,139,8,0,0,0,0,0,2,255]);
 }
});

test('empty, unaligned and subarray inputs keep exact bytes and never exceed their L6 fallback',async()=>{
 for(const raw of [Buffer.alloc(0),Buffer.from([255]),Buffer.from(Array.from({length:25},(_,i)=>i))]){
  const before=gzipSync(raw,{level:6}),packed=packModelGeometry(raw);assert.equal(packed.compression,'gzip');assert.ok(packed.data.length<=before.length);assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed.data),packed.compression)),raw);
  if(packed.data.length===before.length)assert.deepEqual(packed.data,before,'Ties retain the exact original');
 }
 const raw=mesh(1002),parent=Buffer.alloc(raw.length+113,0xa5);raw.copy(parent,37);const sub=parent.subarray(37,37+raw.length),packed=packModelGeometry(sub);
 assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed.data),packed.compression)),raw);assert.equal(parent[36],0xa5);assert.equal(parent[37+raw.length],0xa5);
});

function largerLevel9Fixture(){
 let x=10;const rand=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0;},patterns=Array.from({length:24},()=>Buffer.from(Array.from({length:8+rand()%120},()=>rand()%12+65))),raw=Buffer.alloc(8193);
 for(let i=0;i<raw.length;){const p=patterns[rand()%patterns.length],n=Math.min(p.length,raw.length-i);p.copy(raw,i,0,n);if(rand()%5===0)raw[i+rand()%n]=rand()&255;i+=n;}
 return raw;
}
test('a real level9-larger counterexample retains the original level6 stream',async()=>{
 const raw=largerLevel9Fixture(),before=gzipSync(raw,{level:6}),level9=gzipSync(raw,{level:9});
 assert.ok(level9.length>before.length,'Fixed counterexample must continue exercising the size fallback');
 const packed=packModelGeometry(raw);assert.equal(packed.compression,'gzip');assert.deepEqual(packed.data,before);assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed.data),packed.compression)),raw);
});

test('generated headers are fixed without changing a supplied gzip baseline',async()=>{
 const raw=Buffer.from(Array.from({length:25},(_,i)=>i)),plain=gzipSync(raw,{level:6}),header=Buffer.from(plain.subarray(0,10));header[3]=8;header.writeUInt32LE(123,4);header[9]=3;
 const baseline=Buffer.concat([header,Buffer.from('source-geometry.bin\0'),plain.subarray(10)]),snapshot=Buffer.from(baseline),packed=packModelGeometry(raw,baseline),other=Buffer.from(baseline);other.writeUInt32LE(456,4);other[9]=0;
 assert.ok(packed.data.length<baseline.length);assert.deepEqual([...packed.data.subarray(0,10)],[31,139,8,0,0,0,0,0,2,255]);assert.deepEqual(packModelGeometry(raw,other),packed);assert.deepEqual(baseline,snapshot);assert.deepEqual(Buffer.from(await readModelBinary(new Response(packed.data),packed.compression)),raw);
});

test('invalid and oversized optional gzip baselines keep the legacy fallback without unbounded inflation',()=>{
 const raw=Buffer.from([1]),invalid=Buffer.from('bad gzip'),oversized=gzipSync(Buffer.alloc(1024*1024));
 for(const baseline of [invalid,oversized]){const packed=packModelGeometry(raw,baseline);assert.equal(packed.compression,'gzip');assert.strictEqual(packed.data,baseline);}
});

test('manufacturer geometry arrays, normals and bounds remain unchanged through all existing modes',async()=>{
 const fetchBefore=globalThis.fetch;
 try{
  for(const [raw,expectedMode]of [[triangle,'gzip'],[mesh(1002,false),'gzip-xor-shuffle-24'],[mesh(6000,false),'gzip-split-indexed-12']]){
   const packed=packModelGeometry(raw);assert.equal(packed.compression,expectedMode);const snapshots=[];
   for(const data of [raw,packed.data]){
    const compressed=data===packed.data,metadata={unit:'mm',strideFloats:6,binary:compressed?'geometry.pages.gz':'geometry.bin',...(compressed?{binaryCompression:packed.compression}:{}),parts:[{name:'body',role:'shell',byteOffset:0,vertexCount:raw.length/24}]};
    globalThis.fetch=async url=>new Response(new URL(url).pathname.endsWith('model.json')?JSON.stringify(metadata):data);
    const model=createManufacturerModel({id:'offline-encoder-fixture',model:{url:'./assets/offline-encoder-fixture/model.json'}},null);
    try{await model.ready;const geometry=model.parts.body.geometry;geometry.computeBoundingBox();const buffer=Buffer.from(geometry.getAttribute('position').data.array.buffer);assert.deepEqual(buffer,raw);snapshots.push({bytes:buffer,bounds:[...geometry.boundingBox.min.toArray(),...geometry.boundingBox.max.toArray()]});}
    finally{model.dispose();}
   }
   assert.deepEqual(snapshots[1],snapshots[0]);
  }
 }finally{globalThis.fetch=fetchBefore;}
});
