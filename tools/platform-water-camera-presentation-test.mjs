import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlaygroundCameras} from '../web/platform/v3/playground/cameras.js';
import {waterPresentationStyle} from '../web/platform/v3/playground/water-presentation.js';

test('observer clarity does not change the visibility of mounted cameras or guest camera input',async t=>{
  const priorImageData=globalThis.ImageData;
  globalThis.ImageData=class {constructor(data,width,height){Object.assign(this,{data,width,height});}};
  t.after(()=>{if(priorImageData===undefined)delete globalThis.ImageData;else globalThis.ImageData=priorImageData;});
  let observerClarity=true,picture;
  const renders=[];
  const state={key:'water-project',simTimeS:4,layer:{ready:Promise.resolve()},
    config:{id:'water',vehicleScale:1,parameters:{visibilityM:2,lightingLux:6500},
      sensors:[{id:'bow',type:'camera',name:'Bow',mount:{type:'vehicle',controllerId:'primary'},
        positionM:[0,0,-.2],rotationDeg:[0,0,0],fovDeg:60}]}};
  const document={defaultView:{},createElement(){let pixels;return {
    getContext:()=>({putImageData(value){pixels=value.data;}}),
    toBlob(callback){callback(new Blob([pixels],{type:'image/jpeg'}));},
    toDataURL:()=> 'data:image/jpeg;base64,AA==',
  };}};
  const sceneView={getPlaygroundPresentation:()=>({observerClarity}),
    getPlaygroundViewPose:()=>({positionM:[0,-10,1],rotationDeg:[0,0,0]}),
    capturePlayground(value){
      const style=waterPresentationStyle({...state.config.parameters,cameraRole:value.cameraRole,observerClarity});
      renders.push({...value,enhanced:style.enhanced});
      return new Uint8ClampedArray(value.width*value.height*4).fill(style.enhanced?220:24);
    }};
  const runtime={capabilities:async()=>({camera:{hostPicture:true}}),setCameraPicture:async value=>{picture=value.bytes;return {accepted:true};}};
  const service=createPlaygroundCameras({document,sceneView,state,
    vehiclePose:()=>({positionM:[0,-10,0],rotation:[0,0,0,1]}),runtimes:{get:()=>runtime},onError:error=>{throw error;}});
  t.after(()=>service.dispose());
  const capture=id=>service.capture({cameraId:id,width:32,height:32});
  const [observer,onboard,mounted]=await Promise.all([capture('free'),capture('vehicle'),capture('bow')]);
  assert.equal(observer.cameraRole,'observer');assert.equal(observer.observerClarity,true);
  assert.equal(onboard.cameraRole,'sensor');assert.equal(mounted.cameraRole,'sensor');
  assert.equal(onboard.observerClarity,false);assert.equal(mounted.observerClarity,false);
  assert.notDeepEqual(await observer.blob.arrayBuffer(),await mounted.blob.arrayBuffer());
  observerClarity=false;
  const physical=await capture('bow');
  assert.deepEqual(await mounted.blob.arrayBuffer(),await physical.blob.arrayBuffer());
  observerClarity=true;
  await service.injectCamera({controllerId:'primary',cameraId:'free'});
  assert.equal(renders.at(-1).cameraRole,'sensor');assert.equal(renders.at(-1).enhanced,false);
  assert.equal(picture.at(-1),24,'firmware receives the physical image even when a free observer is requested');
  assert.equal(state.config.parameters.visibilityM,2);
});
