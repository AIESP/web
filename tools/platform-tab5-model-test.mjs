import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../web/platform/vendor/three.module.min.js';
import {createManufacturerModel} from '../web/platform/manufacturer-model.js';
import {verifiedGrove} from '../web/platform/grove-geometry.js';
import {planPortCameraOrientation} from '../web/platform/viewer-camera.js';

const platform = new URL('../web/platform/', import.meta.url);
const products = JSON.parse(await readFile(new URL('catalog/products.json', platform), 'utf8')).items;

const EXPECTED_EXTERNAL_PORTS = [
  ['grove', 'HY2.0-4P', [26.0, -64.0, -3.385], [0, -1, 0]],
  ['usb-a', 'USB-A', [-15.0, -64.0, -2.15], [0, -1, 0]],
  ['usb-c', 'USB-C', [0.0, -63.82, -2.43], [0, -1, 0]],
  ['headset', '3.5mm-TRRS', [13.0, -64.0, -3.1], [0, -1, 0]],
  ['micro-sd', 'microSD', [39.65, -15.25, -1.7], [1, 0, 0]],
  ['ext-port-1', '2.54mm 2x5 female header', [40.0, -38.0, -3.39], [1, 0, 0]],
  ['m5-bus', 'M-BUS', [0.0, 9.0, -5.88], [0, 0, -1]],
  ['rs485', 'RS485', [0.0, 0.6, -5.85], [0, 0, -1]],
  ['usb-ext', 'GH1.25-4P', [-0.02, -51.6, -5.85], [0, 0, -1]],
  ['mmcx-wifi', 'MMCX', [-39.9, -48.0, -1.2], [-1, 0, 0]],
  ['mmcx-ext', 'MMCX', [-39.9, 1.0, -1.2], [-1, 0, 0]],
];

test('Tab5 (m5stack-c145) models all 11 external connectors, closes rear openings, and separates enclosure hardware in exploded view', async () => {
  const nativeFetch = globalThis.fetch;
  const originalLoad = THREE.TextureLoader.prototype.loadAsync;
  try {
    globalThis.fetch = async value => {
      const u = new URL(value);
      u.search = '';
      return new Response(await readFile(u));
    };
    THREE.TextureLoader.prototype.loadAsync = async () => new THREE.Texture();

    const product = products.find(item => item.id === 'm5stack-c145');
    assert.ok(product, 'm5stack-c145 exists in catalog');
    const externalInterfaces = product.interfaces.filter(item => item.external === true);
    assert.equal(externalInterfaces.length, EXPECTED_EXTERNAL_PORTS.length);
    for (const [id, type] of EXPECTED_EXTERNAL_PORTS) {
      const decl = externalInterfaces.find(item => item.id === id);
      assert.ok(decl, `missing external interface ${id} in products.json`);
      assert.equal(decl.type, type, `${id} connector type matches catalog`);
      assert.ok(decl.pins.length > 0, `${id} declares verified pins`);
    }
    const internalStamp = product.interfaces.find(item => item.id === 'stamp-comm');
    assert.ok(internalStamp && internalStamp.external === false, 'internal STAMP pads recorded as external:false');

    const model = createManufacturerModel(product, null);
    try {
      await model.ready;
      assert.equal(model.group.userData.inspectionError, undefined);
      model.group.updateMatrixWorld(true);

      // Verify all 11 external connectors have exact mouth coordinates, outward normals, and valid camera orientations
      for (const [id, type, expectedPos, expectedNormal] of EXPECTED_EXTERNAL_PORTS) {
        const connector = model.connectors[id];
        assert.ok(connector, `missing 3D connector registration for ${id}`);
        assert.equal(connector.type, type, `${id} 3D connector type`);
        assert.equal(connector.anchor.name, `connector:${id}:mouth`);
        const pos = new THREE.Vector3();
        connector.anchor.getWorldPosition(pos);
        assert.ok(pos.distanceTo(new THREE.Vector3(...expectedPos)) < 1e-3, `${id} mouth position ${pos.toArray()} matches CAD cutout ${expectedPos}`);
        const q = new THREE.Quaternion();
        connector.anchor.getWorldQuaternion(q);
        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
        assert.ok(normal.distanceTo(new THREE.Vector3(...expectedNormal)) < 1e-4, `${id} outward normal ${normal.toArray()} matches ${expectedNormal}`);
        const camQ = planPortCameraOrientation(normal);
        assert.ok(normal.clone().applyQuaternion(camQ).dot(new THREE.Vector3(0, 0, 1)) > 0.85, `${id} camera orientation faces port`);
      }

      // Verify PORT.A Grove connector is verified for 3D cable mating with exact bottom-edge pin order
      assert.equal(verifiedGrove(model.connectors.grove), true, 'PORT.A grove socket is verified for 3D cable mating');
      assert.deepEqual(model.connectors.grove.pinOrder, ['signal2', 'signal1', 'vcc', 'gnd']);

      // Verify rear openings hit real connector/switch hardware instead of leaking through to UNKNOWN PCB
      const pcb = model.parts['pcb-main'];
      const isDescendant = (obj, ancestor) => { let cur = obj; while (cur) { if (cur === ancestor) return true; cur = cur.parent; } return false; };
      for (const [label, origin, partName] of [
        ['M-BUS', [0, 9.0, -25], 'm5-bus'],
        ['ExtPort2 RS485', [0, 0.6, -25], 'rs485'],
        ['485-SW', [-11.3, 0.6, -25], 'rs485-term-switch'],
        ['USB Ext.Port', [-0.02, -51.6, -25], 'usb-ext'],
      ]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(0, 0, 1));
        const hits = ray.intersectObject(model.group, true).filter(h => h.object.name !== 'rear-paper-label');
        assert.ok(hits.length > 0, `${label} ray hits geometry`);
        assert.equal(isDescendant(hits[0].object, pcb), false, `${label} rear cutout must not expose UNKNOWN PCB`);
        assert.ok(
          isDescendant(hits[0].object, model.parts[partName]) || hits[0].object.name === 'rs485-term-switch-slider',
          `${label} nearest hit belongs to ${partName} (got ${hits[0].object.name})`,
        );
      }

      // Verify exploded view lifts enclosure + fasteners + camera + tripod by +32mm Z while keeping PCB + connectors + 485-SW fixed
      const inspection = model.group.userData.inspection;
      assert.ok(inspection);
      const snapshot = names => Object.fromEntries(names.map(n => [n, model.parts[n].position.toArray()]));
      const fixedNames = ['pcb-main', 'rs485-term-switch', 'rs485-term-switch-slider', ...EXPECTED_EXTERNAL_PORTS.map(([id]) => id)];
      const movingNames = ['shell', 'cover-glass', 'rear-paper-label', 'tripod-insert', 'rear-m3-insert-1', 'rear-m3-insert-10', 'speaker-backing', 'front-camera-lens'];
      const fixedBefore = snapshot(fixedNames);
      const movingBefore = snapshot(movingNames);

      inspection.setExpanded(true);
      for (const name of fixedNames) {
        assert.deepEqual(model.parts[name].position.toArray(), fixedBefore[name], `${name} stays fixed with PCB in exploded view`);
      }
      for (const name of movingNames) {
        const after = model.parts[name].position.toArray();
        assert.ok(Math.abs((after[2] - movingBefore[name][2]) - 32) < 1e-4, `${name} translates +32mm Z with enclosure`);
      }
      inspection.setExpanded(false);
    } finally {
      model.dispose();
    }
  } finally {
    globalThis.fetch = nativeFetch;
    THREE.TextureLoader.prototype.loadAsync = originalLoad;
  }
});
