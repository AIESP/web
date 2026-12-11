import {
  IMPORTED_MESH_KIND, MODEL_MESH_RESOURCE_TYPE, meshError, validateImportedMeshModel, validateModelProductBindings,
} from './models/imported-mesh-schema.js';
import {STACKOMA_PRODUCT_BINDINGS, STACKOMA_V6_ASSEMBLY_SHA} from './examples/stackoma-v6/products.js';

function fail(code,message) { throw meshError(code,message); }

function modelBindings(project,model) {
  if (model.productBindings !== undefined) return validateModelProductBindings(model.productBindings,model.nodes);
  // This compatibility path is identified by the released bytes, never by a
  // project title, filename or user-authored part names. An explicit [] opts out.
  const resource = project.resources?.find(entry => entry.id === model.assetId);
  if (resource?.type !== MODEL_MESH_RESOURCE_TYPE || resource.sha256 !== STACKOMA_V6_ASSEMBLY_SHA) return [];
  return validateModelProductBindings(STACKOMA_PRODUCT_BINDINGS.map(({modelId:_,...binding}) => binding),model.nodes);
}

/** Generic bindings consumed by both the live renderer and mechanical model UI. */
export function projectModelProductBindings(project) {
  return (project.models ?? []).filter(model => model.kind === IMPORTED_MESH_KIND).flatMap(input => {
    const model = validateImportedMeshModel(input);
    return modelBindings(project,model).map(binding => ({modelId:model.id,...binding}));
  });
}

function productTargets(project) {
  const values = project.controllers?.targets ?? [{id:'primary'}];
  return new Map(values.map(target => [target.id,(target.id === 'primary' ? project.scene : target.scene)?.productId ?? null]));
}

/**
 * Project validation checks explicit data only. Old default projects with
 * drifted controller settings must remain readable so their repair UI can run.
 * This module does not import project.js, avoiding a validation import cycle.
 */
export function validateModelProductBindingReferences(project) {
  const targets = productTargets(project), controllers = new Set();
  for (const model of project.models ?? []) {
    if (model.kind !== IMPORTED_MESH_KIND || model.productBindings === undefined) continue;
    for (const binding of validateModelProductBindings(model.productBindings,model.nodes)) {
      if (!targets.has(binding.controllerId)) fail('MODEL_BINDING_CONTROLLER_MISSING','A model product binding references a controller that is not in the project. Detach its model binding before removing the controller.');
      if (targets.get(binding.controllerId) !== binding.productId) fail('MODEL_BINDING_PRODUCT_MISMATCH','A model product binding must use its controller’s configured product. Detach or update the binding before replacing the controller.');
      if (controllers.has(binding.controllerId)) fail('MODEL_BINDING_CONFLICT','A controller cannot be mounted in more than one imported model. Detach its current binding first.');
      controllers.add(binding.controllerId);
    }
  }
  return project;
}

function operations(models,changed) {
  return changed ? [{type:'set',field:'models',value:models}] : [];
}

/** Remove only one controller's visual bindings; mechanical assets remain intact. */
export function detachModelProductBindings(project,controllerId,{hideSource = false} = {}) {
  if (typeof controllerId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u.test(controllerId)) {
    fail('INVALID_IMPORTED_MESH','Choose a stable project controller ID to detach.');
  }
  if (typeof hideSource !== 'boolean') fail('INVALID_IMPORTED_MESH','Use an explicit source visibility decision.');
  const detached = [], models = (project.models ?? []).map(input => {
    if (input.kind !== IMPORTED_MESH_KIND) return input;
    const model = validateImportedMeshModel(input), bindings = modelBindings(project,model);
    const removed = bindings.filter(binding => binding.controllerId === controllerId);
    if (!removed.length) return input;
    detached.push(...removed.map(binding => ({modelId:model.id,...binding})));
    model.productBindings = bindings.filter(binding => binding.controllerId !== controllerId);
    if (hideSource) {
      const hidden = new Set(removed.flatMap(binding => [binding.nodeId,...binding.replaceNodes]));
      const placements = new Map(model.placements.map(placement => [placement.nodeId,placement]));
      for (const nodeId of hidden) placements.set(nodeId,{...placements.get(nodeId),nodeId,visible:false});
      model.placements = [...placements.values()];
    }
    return validateImportedMeshModel(model);
  });
  return {models,operations:operations(models,detached.length > 0),detached};
}

/**
 * Set/remove one controller binding using the same validated project operation
 * as a human editor. A legacy fallback is materialized before the first edit.
 */
export function upsertModelProductBinding(project,{modelId,binding,controllerId} = {}) {
  const source = (project.models ?? []).find(model => model.kind === IMPORTED_MESH_KIND && model.id === modelId);
  if (!source) fail('MODEL_MESH_NOT_FOUND','Select an imported mechanical model before editing its product bindings.');
  const model = validateImportedMeshModel(source), current = modelBindings(project,model);
  if (binding === null) {
    if (typeof controllerId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u.test(controllerId)) fail('INVALID_IMPORTED_MESH','Choose the controller binding to remove.');
    model.productBindings = current.filter(entry => entry.controllerId !== controllerId);
  } else {
    const [next] = validateModelProductBindings([binding],model.nodes);
    if (controllerId !== undefined && controllerId !== next.controllerId) fail('INVALID_IMPORTED_MESH','The binding controller ID does not match the requested controller.');
    const occupied = projectModelProductBindings(project).find(entry => entry.controllerId === next.controllerId && entry.modelId !== modelId);
    if (occupied) fail('MODEL_BINDING_CONFLICT','This controller is already mounted in another model. Detach that binding before assigning a new one.');
    const index = current.findIndex(entry => entry.controllerId === next.controllerId);
    model.productBindings = [...current];
    if (index < 0) model.productBindings.push(next);
    else model.productBindings[index] = next;
  }
  const normalized = validateImportedMeshModel(model), models = (project.models ?? []).map(entry => entry.id === normalized.id ? normalized : entry);
  validateModelProductBindingReferences({...project,models});
  return {model:normalized,models,bindings:normalized.productBindings,operations:operations(models,true)};
}
