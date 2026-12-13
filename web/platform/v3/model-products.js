import * as THREE from '../vendor/three.module.min.js';
import {createSceneProductModel} from '../scene-model-factory.js';
import {createXiaoMotionPreview} from './examples/seeed-xiao-robot-kit/motion.js';
import {XIAO_PLUS} from '../xiao-robot-pwm.js';
import {applyServoValues} from '../servo-view.js';

export function mountModelProducts({models,runtimes,getBindings,getProduct,redraw,subscribe,onError}) {
  const mounted = new Map();

  function show(entry) {
    const visible = entry.ready && entry.matches;
    entry.model.group.visible = visible;
    for (const [mesh,original] of entry.originals) mesh.visible = !visible && original;
    redraw();
  }

  function paint(entry,frame) {
    const {width,height,pixels,frameNumber} = frame;
    if (!entry.matches || !entry.texture || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        width < 1 || height < 1 || width * height > 4_000_000 || pixels?.length !== width * height * 4 ||
        (entry.frame && frameNumber < entry.frame.frameNumber)) return;
    const image = entry.texture.image;
    if (image.width !== width || image.height !== height) {
      entry.texture.dispose();
      entry.texture.image = {data:new Uint8Array(pixels.length),width,height};
    }
    entry.texture.image.data.set(pixels);
    entry.texture.needsUpdate = true;
    entry.frame = {width,height,frameNumber};
    redraw();
  }

  function clear(entry) {
    entry.epoch++;
    entry.frame = null;
    if (!entry.texture) return;
    entry.texture.image.data.fill(0);
    entry.texture.needsUpdate = true;
  }

  function connect(binding,node,runtime,product) {
    node.userData.projectController={controllerId:binding.controllerId,productId:binding.productId};
    let texture = null;
    if (product.display) {
      const {width,height} = product.display;
      texture = new THREE.DataTexture(new Uint8Array(width*height*4),width,height,THREE.RGBAFormat);
      texture.flipY = true;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
    }
    let model;
    try { model = createSceneProductModel(product,texture); }
    catch (error) { texture?.dispose(); throw error; }
    const originals = new Map();
    for (const nodeId of [binding.nodeId,...binding.replaceNodes]) {
      const authored = models.getMeshNode({modelId:binding.modelId,nodeId});
      for (const mesh of authored?.children ?? []) {
        if (mesh.isMesh && mesh.userData.projectModel) originals.set(mesh,mesh.visible);
      }
    }
    model.group.position.fromArray(binding.positionM);
    model.group.rotation.fromArray(binding.rotationRad);
    model.group.scale.setScalar(.001);
    model.group.visible = false;
    model.group.userData.projectController={controllerId:binding.controllerId,productId:binding.productId};
    node.add(model.group);
    const entry = {binding,node,runtime,model,texture,originals,
      ready:false,matches:false,disposed:false,epoch:0,servos:[],frame:null,off:null};
    if (product.id===XIAO_PLUS) entry.motion = createXiaoMotionPreview({binding,models});
    const pose = () => applyServoValues(model.group.userData.servoJoints ?? [],entry.servos);
    const readState = state => {
      const matches = state.scene?.productId === binding.productId;
      if (!matches || ['configured','loading','disposed','error'].includes(state.status)) clear(entry);
      entry.matches = matches;
      if (matches && !['configured','loading','disposed','error'].includes(state.status)) {
        entry.motion?.connect(state.scene);
        entry.motion?.update(state);
      } else entry.motion?.clear();
      entry.servos = matches ? (state.servos ?? []) : [];
      pose();
      show(entry);
    };
    entry.off = runtime.subscribe(event => {
      if (event.type === 'state') readState(event.state);
      else if (event.type === 'frame') paint(entry,event);
      else if (event.type === 'servos' && entry.matches) {
        entry.servos = event.servos;
        entry.motion?.update(event);
        pose();
        redraw();
      } else if (event.type==='motors' && entry.matches && entry.motion) {
        entry.motion.update(event);
        redraw();
      }
    });
    const initialEpoch = entry.epoch;
    void runtime.observe().then(async state => {
      if (entry.disposed || entry.epoch !== initialEpoch) return;
      readState(state);
      if (!entry.matches || !texture || !state.frame) return;
      const epoch = entry.epoch;
      const frame = await runtime.capture({format:'rgba'});
      if (!entry.disposed && entry.epoch === epoch) paint(entry,frame);
    }).catch(()=>{});
    void model.ready.then(() => {
      if (entry.disposed) return;
      entry.ready = true;
      pose();
      show(entry);
    }).catch(error => {
      if (!entry.disposed) onError(error);
    });
    return entry;
  }

  function remove(entry) {
    entry.disposed = true;
    entry.off();
    entry.model.dispose();
    entry.model.group.removeFromParent();
    entry.model.group.traverse(object => {
      object.geometry?.dispose();
      for (const material of [].concat(object.material ?? [])) material.dispose();
    });
    entry.texture?.dispose();
    entry.motion?.clear();
    for (const [mesh,visible] of entry.originals) mesh.visible = visible;
  }

  function sync() {
    const bindings = getBindings();
    for (const [id,entry] of mounted) {
      if (bindings.includes(entry.binding) &&
          entry.node === models.getMeshNode({modelId:entry.binding.modelId,nodeId:entry.binding.nodeId}) &&
          entry.runtime === runtimeFor(id)) continue;
      remove(entry);
      mounted.delete(id);
    }
    for (const binding of bindings) {
      const {controllerId,productId,modelId,nodeId} = binding;
      if (mounted.has(controllerId)) continue;
      const node = models.getMeshNode({modelId,nodeId});
      const runtime = runtimeFor(controllerId);
      const product = getProduct(productId);
      if (!node || !runtime || !product) continue;
      try { mounted.set(controllerId,connect(binding,node,runtime,product)); }
      catch (error) { onError(error); }
    }
    redraw();
  }

  function runtimeFor(id) {
    try { return runtimes.get(id); }
    catch { return null; }
  }

  const offModels = models.subscribeMeshNodes(sync);
  const offControllers = subscribe(event => {
    if (event.type === 'controllers-changed' || event.type === 'project-open') sync();
  });
  return {
    observe:()=>[...mounted].map(([controllerId,entry])=>({
      controllerId,productId:entry.binding.productId,attached:entry.model.group.visible,frame:entry.frame,
    })),
    dispose() {
      offModels();
      offControllers();
      for (const entry of mounted.values()) remove(entry);
      mounted.clear();
    },
  };
}
