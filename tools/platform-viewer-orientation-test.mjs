import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/platform/vendor/three.module.min.js';
import {defaultViewerOrientation} from '../web/platform/viewer-orientation.js';

test('upright datum composes under the existing viewer tilt without changing source axes',()=>{
  const tilt=new T.Quaternion().setFromEuler(new T.Euler(-.13,-.25,.025));
  assert.ok(defaultViewerOrientation().angleTo(tilt)<1e-7);
  const q=defaultViewerOrientation({defaultRotation:[0,0,-Math.PI/2]});
  const untilted=q.clone().premultiply(tilt.clone().invert());
  assert.ok(new T.Vector3(0,1,0).applyQuaternion(untilted).distanceTo(new T.Vector3(1,0,0))<1e-12);
  assert.ok(new T.Vector3(1,0,0).applyQuaternion(untilted).distanceTo(new T.Vector3(0,-1,0))<1e-12);
  for(const value of [null,[0,0],[0,NaN,0],[0,0,7],'portrait'])assert.throws(()=>defaultViewerOrientation({defaultRotation:value}),/Invalid/);
});

test('front view keeps the product upright without adding orbit tilt',()=>{
  assert.deepEqual(defaultViewerOrientation(undefined,{front:true}).toArray(),[0,0,0,1]);
  const rotation=defaultViewerOrientation({defaultRotation:[0,0,-Math.PI/2]},{front:true});
  assert.ok(new T.Vector3(0,0,1).applyQuaternion(rotation).distanceTo(new T.Vector3(0,0,1))<1e-12);
  assert.ok(new T.Vector3(0,1,0).applyQuaternion(rotation).distanceTo(new T.Vector3(1,0,0))<1e-12);
});
