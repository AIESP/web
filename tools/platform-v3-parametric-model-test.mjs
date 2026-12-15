import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {applyServoValues,createServoJoints} from '../web/platform/servo-view.js';
import {createProject,createProjectController} from '../web/platform/v3/project.js';
import {buildProjectShare,readProjectShare} from '../web/platform/v3/project-sharing.js';
import {createProjectZip,readProjectZip} from '../web/platform/v3/project-zip.js';
import {createProjectModelLayer} from '../web/platform/v3/models/model-preview.js';
import {upsertParametricModel,validateParametricModel} from '../web/platform/v3/models/parametric-model.js';

const product={id:'m5stack-k151',dimensions:{unit:'mm',width:54,height:70.5,depth:61.5}};
const scene={schemaVersion:'1',productId:product.id};
const hat={id:'hat',name:'礼帽',productId:product.id,anchor:'top',jointId:'tilt',
  parts:[{id:'brim',shape:'cylinder',sizeM:[.07,.003,.055],positionM:[0,.002,0],color:'#225684'},
    {id:'crown',shape:'cylinder',sizeM:[.05,.025,.04],positionM:[0,.015,0],color:'#225684'}]};

test('models retain identity through atomic updates, share links and project archives',async()=>{
  const controller=createProjectController(createProject({scene}));
  const add=upsertParametricModel(controller.get(),hat);
  controller.apply([{type:'set',field:'models',value:add.models}]);
  const edit=upsertParametricModel(controller.get(),{...hat,name:'蓝礼帽'});
  controller.apply([{type:'set',field:'models',value:edit.models}]);
  assert.equal(controller.get().models.length,1);
  assert.equal(controller.get().revision,2);
  const shareUrl=new URL(buildProjectShare(controller.get(),'https://example.test/web/platform/'));
  const decoded=readProjectShare(new URLSearchParams(shareUrl.hash.slice(1)).get('project'),shareUrl);
  assert.deepEqual(decoded.models,edit.models);
  const zip=await createProjectZip(controller.get(),{getAsset:()=>null});
  const imported=await readProjectZip(zip);
  assert.deepEqual(imported.project.models,edit.models);
  assert.equal(createProject({scene}).models,undefined);
});

test('invalid models do not change the project',()=>{
  const controller=createProjectController(createProject({scene}));
  for (const model of [
    {...hat,parts:[...hat.parts,hat.parts[0]]},
    {...hat,positionM:[100,0,0]},
    {...hat,parts:[{...hat.parts[0],sizeM:[0,.003,.055]}]},
    {...hat,parts:[{...hat.parts[0],rotation:[0,0,0,0]}]},
    {...hat,parts:[{...hat.parts[0],color:'url(https://example.test/)'}]},
  ]) {
    assert.throws(()=>validateParametricModel(model),{code:'INVALID_PARAMETRIC_MODEL'});
    assert.throws(()=>controller.apply([{type:'set',field:'models',value:[model]}]),{code:'INVALID_PARAMETRIC_MODEL'});
  }
  assert.throws(()=>upsertParametricModel(controller.get(),{...hat,productId:'m5stack-stopwatch'}),{code:'INVALID_PARAMETRIC_MODEL'});
  assert.equal(controller.get().revision,0);
});

test('project geometry follows the servo frame, and edits and removal replace the live meshes',()=>{
  const layer=createProjectModelLayer(), root=new THREE.Group();
  const head=new THREE.Mesh(new THREE.BoxGeometry(54,54,44),new THREE.MeshBasicMaterial());
  head.name='head';root.add(head);
  const joints=createServoJoints(root,[{id:'tilt',pivotMm:[0,0,4],axis:[1,0,0],parts:['head']}]);
  try {
    layer.setHost({root,product,status:'ready'});
    layer.setModels([hat]);
    const before=layer.getPresentation().models[0];
    assert.equal(before.mounted,true);
    assert.equal(before.jointId,'tilt');
    assert.ok(Math.abs(before.mountPositionM[1]-.027)<1e-8);
    applyServoValues(joints,[{id:'tilt',positionDegrees:24}]);
    const after=layer.getPresentation().models[0];
    assert.deepEqual(after.mountPositionM,before.mountPositionM);
    assert.ok(Math.abs(after.devicePositionM[2]-before.devicePositionM[2])>.005);
    const first=joints[0].getObjectByName('project-model:hat');
    layer.setModels([{...hat,name:'Edit'}]);
    assert.notEqual(joints[0].getObjectByName('project-model:hat'),first);
    layer.setModels([{...hat,jointId:'unknown'}]);
    assert.equal(layer.getPresentation().models[0].mounted,false);
    layer.setModels([]);
    assert.equal(layer.getPresentation().models.length,0);
    assert.equal(joints[0].getObjectByName('project-model:hat'),undefined);
  } finally {
    layer.dispose();
    head.geometry.dispose();
    head.material.dispose();
  }
});

test('parametric materials use the same opacity scale as imported parts, including zero alpha',()=>{
  const standalone={...hat,jointId:undefined,productId:undefined};
  const model=validateParametricModel({...standalone,parts:[
    {...hat.parts[0],color:'#FF8C0080'},
    {...hat.parts[1],opacity:0},
  ]});
  assert.equal(model.parts[0].color,'#ff8c00');
  assert.equal(model.parts[0].opacity,128/255);
  const layer=createProjectModelLayer(),root=new THREE.Group();
  try{
    layer.setHost({root,product,status:'ready'});
    layer.setModels([model]);
    const material=partId=>layer.getObject({modelId:model.id,partId}).material;
    assert.equal(material('brim').opacity,128/255);
    assert.equal(material('crown').opacity,0);
    assert.equal(material('crown').transparent,true);
    assert.equal(material('brim').depthWrite,false);
    layer.setModels([standalone]);
    assert.equal(material('crown').opacity,1);
    assert.equal(material('crown').transparent,false);
    assert.equal(material('brim').depthWrite,true);
  }finally{layer.dispose();}
  for(const options of [{opacity:-0.1},{opacity:1.1},{opacity:'50%'},{color:'#FF8C00AA',opacity:0.5}]){
    assert.throws(()=>validateParametricModel({...hat,parts:[{...hat.parts[0],...options}]}),{code:'INVALID_PARAMETRIC_MODEL'});
  }
});
