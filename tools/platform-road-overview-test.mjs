import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Vector3} from '../web/platform/vendor/three.module.min.js';
import {roadRoute,roadScenarioIds} from '../web/platform/v3/examples/stackoma-v6/road-run.js';
import {placeCourseMarkers} from '../web/platform/v3/playground/course-markers.js';
import {roadOverview,groundObserverHome,venueObserverHome,venueOrbitLimit,groundFogFactor} from '../web/platform/v3/playground/road-overview.js';
import {setPlaygroundCamera} from '../web/platform/v3/playground/scene.js';
import {playgroundPreset} from '../web/platform/v3/playground/presets.js';

const layer={preset:playgroundPreset('ground'),group:new Group()};
const root=new Group();
root.rotation.y=.7;
root.add(layer.group);
for(const id of roadScenarioIds){
  test('Road overview fits the real path and ordered gates without moving them: '+id,()=>{
    const route=roadRoute(id);
    const {pathM,gates}=route;
    const saved=structuredClone({pathM,gates});
    for(const fov of [15,46,76,110]){
      const view=roadOverview(route,fov);
      assert.deepEqual(view.markers,[{id:'start',positionM:pathM[0]},...gates.map(g=>({
        id:g.id,positionM:route.at(g.stationM),
      }))]);
      const initial=structuredClone(view);
      for(const aspect of [.42,.85,1.5,2.8,4]){
        const camera=new PerspectiveCamera(fov,aspect);
        setPlaygroundCamera(camera,layer,'overview',null,{view});
        assert.equal(camera.fov,fov);
        const project=p=>root.localToWorld(new Vector3(...p).multiplyScalar(1000)).project(camera);
        for(const p of [...pathM,...view.markers.map(m=>m.positionM)]){
          const {x,y,z}=project(p);
          assert.ok(Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<1,
            JSON.stringify({fov,aspect,p,x,y,z}));
        }
        assert.ok(project(pathM[0]).x<project(pathM.at(-1)).x);
      }
      assert.deepEqual(view,initial);
      for(const marker of view.markers)marker.positionM[0]+=50;
    }
    assert.deepEqual({pathM,gates},saved);
  });
  test('Overview marker layout keeps the start and every checkpoint visible: '+id,()=>{
    for(const [w,h] of [[363,157],[308,241],[1060,500],[980,240],[420,142],[600,121],[308,118],[660,430]]){
      for(const fov of [15,46,76,110]){
        const view=roadOverview(roadRoute(id),fov);
        const camera=new PerspectiveCamera(fov,w/h);
        setPlaygroundCamera(camera,layer,'overview',null,{view});
        const points=view.markers.map(({positionM})=>{
          const v=root.localToWorld(new Vector3(...positionM).multiplyScalar(1000)).project(camera);
          return [(1+v.x)*w*.5,(1-v.y)*h*.5,v.z];
        });
        const boxes=placeCourseMarkers(points,w,h);
        for(let i=0;i<points.length;i++){
          const r=boxes[i];
          assert.ok(r&&r.left>=0&&r.right<=w&&r.top>=0&&r.bottom<=h,JSON.stringify({i,w,h,fov}));
          assert.ok(!points.some(([x,y])=>r.left<x&&x<r.right&&r.top<y&&y<r.bottom));
          for(const s of boxes.slice(0,i))assert.ok(s.left>=r.right||s.right<=r.left||s.top>=r.bottom||s.bottom<=r.top);
        }
      }
    }
  });
}

test('A collapsed pane and out-of-frame or depth-clipped pins do not leak badges',()=>{
  assert.equal(placeCourseMarkers([[1,1,.5]],2,2).filter(Boolean).length,0);
  assert.equal(placeCourseMarkers([[-15,30,.5],[100,120,1.1],[80,90,-1.1]],300,200).filter(Boolean).length,0);
});

for(const id of ['ground','air','water'])test(id+' overview fits the site without changing the saved camera',()=>{
  const site={preset:playgroundPreset(id),group:layer.group};
  const {bounds,camera:authored}=site.preset,original=structuredClone({bounds,authored});
  for(const aspect of [.42,.55,.8,.975,1,390/350,4/3,1.6,16/9,2,1070/516,2.4,4.5]){
    for(const fov of [46,49]){
      const view=venueObserverHome(bounds,aspect,fov);
      if(id==='ground'&&aspect===.42)assert.ok(view.fovDeg>fov&&view.fovDeg<=110);
      else assert.equal(view.fovDeg,fov);
      const camera=new PerspectiveCamera(view.fovDeg,aspect);
      assert.ok(view.eyeM.every(n=>Number.isFinite(n)&&Math.abs(n)<5000));
      assert.ok(Math.hypot(...view.eyeM.map((x,i)=>x-view.targetM[i]))<=venueOrbitLimit(bounds,aspect)+1e-6);
      setPlaygroundCamera(camera,site,'overview',null,{view});
      for(let mask=0;mask<8;mask++){
        const corner=bounds.minM.map((n,i)=>mask&(1<<i)?bounds.maxM[i]:n);
        const v=root.localToWorld(new Vector3(...corner).multiplyScalar(1000)).project(camera);
        assert.ok(Math.abs(v.x)<.901&&Math.abs(v.y)<.901&&Math.abs(v.z)<1,
          JSON.stringify({corner,aspect,fov,v}));
      }
    }
  }
  assert.deepEqual({bounds,authored},original);
  const tiny=venueObserverHome(bounds,.01);
  assert.ok(tiny.eyeM.every(n=>Math.abs(n)<5000));
  assert.ok(tiny.fovDeg<=110);
  if(id==='ground')assert.deepEqual(groundObserverHome(bounds,1),venueObserverHome(bounds,1));
});

test('ground haze changes only for clear, elevated observer views',()=>{
  assert.equal(groundFogFactor('observer',true,300,1200),1);
  assert.equal(groundFogFactor('observer',true,2300,400),1);
  assert.equal(groundFogFactor('observer',false,2300,1200),1);
  assert.equal(groundFogFactor('sensor',true,2300,1200),1);
  const mid=groundFogFactor('observer',true,900,1200);
  const overview=groundFogFactor('observer',true,2300,1200);
  assert.ok(overview>0&&overview<mid&&mid<1);
});
