// Complete visible assemblies, exact port Object3D identity, including a closer
// duplicate instance. These source-window checks do not identify physical pin1.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
const cases = [
  ['m5stack-unit-8servos2-i2c-u222', ['grove-host', 'grove-pass-through']],
  ['m5stack-unit-scales-u108', ['grove-host']],
  ['m5stack-atomic-dtu-lorawan-eu868-a152', ['grove-port-a']],
  ['m5stack-atomic-dtu-nbiot2-v11-a106-v21', ['grove-port-a']],
];
const original = {fetch: globalThis.fetch, document: globalThis.document, load: THREE.TextureLoader.prototype.loadAsync};
const results = [];
const firstVisible = (ray, objects) => ray.intersectObjects(objects, true).find(hit => {
  for (let object = hit.object; object; object = object.parent) if (!object.visible) return false;
  return true;
});
try {
  globalThis.fetch = async url => new Response(await readFile(new URL(url)));
  globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => ({fillRect() {}, fillText() {}, measureText: () => ({width: 10})})})};
  THREE.TextureLoader.prototype.loadAsync = async () => new THREE.Texture();
  for (const [id, names] of cases) {
    const definition = {id, model: {url: `./assets/${id}/model.json`}};
    const model = createManufacturerModel(definition), other = createManufacturerModel(definition);
    try {
      await Promise.all([model.ready, other.ready]);
      model.group.updateMatrixWorld(true);
      const checks = [];
      for (const name of names) {
        const port = model.group.getObjectByName(name), otherPort = other.group.getObjectByName(name);
        const normal = new THREE.Vector3(0, 0, 1).transformDirection(port.matrixWorld);
        for (let pin = 0; pin < 4; pin++) {
          const expected = port.getObjectByName(`socket-pin-${pin}`), duplicate = otherPort.getObjectByName(`socket-pin-${pin}`);
          const centre = new THREE.Box3().setFromObject(expected).getCenter(new THREE.Vector3());
          const start = centre.clone().addScaledVector(normal, 20);
          const ray = new THREE.Raycaster(start, normal.clone().negate(), .0001, 40);
          other.group.position.set(10000, 10000, 10000); other.group.updateMatrixWorld(true);
          const positive = firstVisible(ray, [model.group, other.group]);
          assert.equal(positive?.object, expected, `${id}/${name}/${pin}: complete assembly first hit`);
          other.group.position.copy(normal).multiplyScalar(.8); other.group.updateMatrixWorld(true);
          const negative = firstVisible(ray, [model.group, other.group]);
          assert.equal(negative?.object, duplicate, 'Closer other instance must remain visible to the ray');
          assert.notEqual(negative.object, expected, 'Target identity rejects another instance with the same pin name');
          assert.equal(negative.object.name, expected.name, 'Name-only matching would incorrectly pass this negative');
          checks.push({port: name, pin, pointMm: positive.point.toArray(), exactExpectedObjectIdentity: true, sameNameCloserOtherInstanceRejected: true});
        }
      }
      const bytes = await readFile(new URL(`../web/platform/assets/${id}/model.json`, import.meta.url));
      results.push({id, modelSha256: createHash('sha256').update(bytes).digest('hex'), checks});
    } finally {model.dispose(); other.dispose();}
  }
  console.log(JSON.stringify({method: 'Full assembly visible first hit; no target mesh filter. Image decoding double; source alpha/support tested separately. Exact port Object3D versus .8mm closer same-name duplicate.', positiveRays: 20, rejectedWrongInstanceNegatives: 20, physicalPin1OrFitOrGuestOrGpuClaim: false, results}, null, 2));
} finally {
  globalThis.fetch = original.fetch; globalThis.document = original.document; THREE.TextureLoader.prototype.loadAsync = original.load;
}
