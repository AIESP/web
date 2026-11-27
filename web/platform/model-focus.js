import * as THREE from './vendor/three.module.min.js';

const unsafe = new Set(['__proto__', 'prototype', 'constructor']);
function within(object, root) {
  for (let current = object; current; current = current.parent) if (current === root) return true;
  return false;
}
function renderable(object, root) {
  if (!(object instanceof THREE.Object3D) || !(object.isMesh || object.isGroup) || !within(object, root)) return false;
  for (let current = object; current; current = current.parent) {
    if (!current.visible) return false;
    if (current === root) break;
  }
  let valid = false;
  object.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.userData.pickIgnore || mesh.userData.framingIgnore || ![].concat(mesh.material || []).some(material => material.visible)) return;
    if (!mesh.geometry?.getAttribute('position')?.count) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (box && !box.isEmpty() && box.getSize(new THREE.Vector3()).lengthSq() > 0
        && [...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite)) valid = true;
  });
  return valid;
}
function declaredObject(root, parts, name) {
  // Generated children such as PCB UNKNOWN labels may be nested under a part.
  // Every target needs one actual name even when parts[name] exists: a map can
  // otherwise silently overwrite duplicate binary/derived names. Aliases are
  // not inferred; a named map entry must be the same unique local object.
  const matches = [];
  root.traverse(object => {if (object.name === name && (object.isMesh || object.isGroup)) matches.push(object);});
  if (matches.length !== 1) return null;
  if (Object.hasOwn(parts || {}, name) && parts[name] !== matches[0]) return null;
  return matches[0];
}

export function createModelFocus() {
  let root = null, selectedId = '', targets = new Map();
  return {
    setModel(nextRoot, parts = {}, declarations) {
      root = nextRoot; selectedId = ''; targets = new Map();
      if (!(root instanceof THREE.Object3D) || !Array.isArray(declarations) || declarations.length > 32) return;
      const counts = new Map();
      for (const value of declarations) if (typeof value?.id === 'string') counts.set(value.id, (counts.get(value.id) || 0) + 1);
      for (const value of declarations) {
        if (!value || typeof value.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(value.id) || counts.get(value.id) !== 1) continue;
        if (typeof value.label !== 'string' || !value.label.trim() || value.label.length > 80) continue;
        if (typeof value.partId !== 'string' || !value.partId || value.partId.length > 160 || unsafe.has(value.partId)) continue;
        const object = declaredObject(root, parts, value.partId);
        if (!renderable(object, root)) continue;
        targets.set(value.id, {id: value.id, label: value.label.trim(), object});
      }
    },
    getTargets() {return [...targets.values()].filter(({object}) => renderable(object, root)).map(({id, label}) => ({id, label}));},
    getSelectedId() {return selectedId;},
    validate(id) {
      if (id === '' || id === null) return null;
      if (typeof id !== 'string' || !targets.has(id) || !renderable(targets.get(id).object, root)) throw Error('Unknown or unavailable model focus target');
      return targets.get(id).object;
    },
    select(id) {this.validate(id); selectedId = id || '';},
    reset() {selectedId = '';},
    getObject() {
      const object = targets.get(selectedId)?.object;
      return renderable(object, root) ? object : null;
    },
  };
}
