import {
  DEFAULT_PLANT_STEP_S, PRODUCT_PLANT_TYPE, PRODUCT_PLANT_VERSION, validateProductPlantSpec,
} from '../system/product-plant-spec.js';
import {add, inverseRotation, rotate, sub} from '../system/product-plant-math.js';

const clone = value => structuredClone(value);
const BODY_FIELDS = ['kind','positionM','rotation','collision','appearance','massKg','centerOfMassM',
  'inertiaKgM2','translationAxes','rotationAxes','linearDamping','angularDamping','contactEnabled','source'];
const OPERATION_FIELDS = {
  'body.upsert':['type','body'], 'body.patch':['type','id','patch'], 'body.remove':['type','id'],
  'joint.upsert':['type','joint','worldAnchorM'], 'joint.remove':['type','id'],
};

function fail(code, message, detail) {
  const error = new TypeError(message);
  error.code = code;
  if (detail) error.detail = detail;
  throw error;
}

function object(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![null,Object.prototype].includes(Object.getPrototypeOf(value))) {
    fail('INVALID_MECHANICAL_EDIT',`${label} must be an object.`);
  }
  const unknown = Object.keys(value).find(key => !keys.includes(key));
  if (unknown) fail('INVALID_MECHANICAL_EDIT',`${label}.${unknown} is not supported.`);
  return value;
}

function vector(value, label) {
  if (!Array.isArray(value) || value.length !== 3 || value.some(item => !Number.isFinite(item))) {
    fail('INVALID_MECHANICAL_EDIT',`${label} must contain three finite metre values.`);
  }
  return value;
}

function existing(input) {
  const system = input?.type === 'aiesp-system';
  if (system) {
    object(input,['type','version','electronics','plant'],'system');
    if (input.version !== 1 || !input.electronics) fail('INVALID_MECHANICAL_EDIT','Use an existing version 1 system.');
  }
  const plant = system ? input.plant : input;
  if (!plant) fail('MECHANICAL_PLANT_REQUIRED','Select a system with mechanics, or create a plant with an explicit supply first.');
  return {system,plant:validateProductPlantSpec(plant)};
}

function bindingList(modelBindings) {
  if (!Array.isArray(modelBindings) || modelBindings.length > 4096) {
    fail('INVALID_MECHANICAL_EDIT','modelBindings must be a bounded list of model/body references.');
  }
  return modelBindings.map(binding => {
    object(binding,['modelId','nodeId','partId','bodyId'],'modelBinding');
    if (typeof binding.modelId !== 'string' || !binding.modelId || binding.modelId.length > 64 ||
        typeof binding.bodyId !== 'string' || !binding.bodyId || binding.bodyId.length > 64 ||
        ['nodeId','partId'].some(key => binding[key] !== undefined &&
          (typeof binding[key] !== 'string' || !binding[key] || binding[key].length > 64))) {
      fail('INVALID_MECHANICAL_EDIT','Every model binding needs modelId and bodyId.');
    }
    return clone(binding);
  });
}

function dependencies(plant, id, modelBindings) {
  return {
    joints:plant.joints.filter(joint => joint.parentId === id || joint.childId === id).map(joint => joint.id),
    mounts:plant.mounts.filter(mount => mount.bodyId === id).map(mount => mount.id),
    models:modelBindings.filter(binding => binding.bodyId === id),
  };
}

function blocked(label, refs) {
  if (Object.values(refs).some(value => value.length)) {
    fail('MECHANICAL_DEPENDENCY',`Disconnect the referenced ${Object.keys(refs).filter(key => refs[key].length).join(', ')} before removing ${label}.`,refs);
  }
}

function geometryPatch(base, patch, label) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    fail('INVALID_MECHANICAL_EDIT',`${label} must be a geometry object.`);
  }
  // A shape change replaces dimensions, while preserving the body-local frame
  // and material/contact properties. Keeping old radius/size fields would make
  // the normal plant validator reject the result as an ambiguous shape.
  const old = patch.shape && patch.shape !== base.shape
    ? Object.fromEntries(Object.entries(base).filter(([key]) => !['shape','sizeM','radiusM','heightM'].includes(key)))
    : base;
  return {...clone(old),...clone(patch)};
}

/** Create a real plant with explicit supply parameters; never chooses a board or hidden floor. */
export function createMechanicalPlant({name,bodies,battery,powerNetwork,gravityMps2,stepSeconds=DEFAULT_PLANT_STEP_S} = {}) {
  if (battery == null && powerNetwork == null) {
    fail('MECHANICAL_SUPPLY_REQUIRED','A new mechanical plant requires an explicit battery or power network.');
  }
  return validateProductPlantSpec({type:PRODUCT_PLANT_TYPE,version:PRODUCT_PLANT_VERSION,name,bodies,
    stepSeconds,...(gravityMps2 === undefined ? {} : {gravityMps2}),
    ...(battery === undefined ? {} : {battery}),...(powerNetwork === undefined ? {} : {powerNetwork})});
}

/**
 * Bound geometry to an estimated primitive collider. Without positionM, bounds
 * are assembly-space AABB values and determine the body centre. With positionM,
 * bounds are body-local. The proxy encloses the bounds; it is not mesh contact.
 */
export function createMechanicalBody({id,kind='dynamic',massKg,bounds,positionM,rotation=[0,0,0,1],
  shape='box',contactEnabled=true,friction=.7,restitution=0,color='#73938b'} = {}) {
  object(bounds,['minM','maxM'],'bounds');
  const min = vector(bounds.minM,'bounds.minM'), max = vector(bounds.maxM,'bounds.maxM');
  if (min.some((value,i) => max[i] < value)) fail('INVALID_MECHANICAL_EDIT','bounds.maxM must not be below bounds.minM.');
  const center = min.map((value,i) => (value + max[i]) / 2);
  const sizeM = min.map((value,i) => Math.max(.002,max[i] - value));
  const suppliedPosition = positionM !== undefined;
  if (suppliedPosition) vector(positionM,'positionM');
  if (!suppliedPosition && rotation.some((value,i) => value !== [0,0,0,1][i])) {
    fail('INVALID_MECHANICAL_EDIT','Rotated bodies require explicit positionM and body-local bounds.');
  }
  let dimensions;
  if (shape === 'box') dimensions = {shape,sizeM};
  else if (shape === 'sphere') dimensions = {shape,radiusM:Math.hypot(...sizeM) / 2};
  else if (shape === 'cylinder') dimensions = {shape,radiusM:Math.hypot(sizeM[0],sizeM[2]) / 2,heightM:sizeM[1]};
  else fail('INVALID_MECHANICAL_EDIT','Choose box, sphere or Y-axis cylinder collision geometry.');
  const frame = {positionM:suppliedPosition ? center : [0,0,0],rotation:[0,0,0,1]};
  const body = {id,kind,positionM:suppliedPosition ? clone(positionM) : center,rotation:clone(rotation),
    collision:{...dimensions,...frame,friction,restitution},appearance:{...dimensions,...frame,color},
    contactEnabled,source:{kind:'estimate',note:'Primitive collision proxy derived from geometry bounds; mass and material parameters are user estimates, not measured mesh contact.'},
    ...(kind === 'dynamic' ? {massKg} : {})};
  // Reuse the authoritative body rules instead of accepting a second, looser
  // schema. A one-body plant needs a supply even without an actuator; this
  // internal validation fixture is never returned or added to the user project.
  return validateProductPlantSpec({type:PRODUCT_PLANT_TYPE,version:PRODUCT_PLANT_VERSION,name:'Body validation',
    bodies:[body],battery:{capacityAh:1,nominalVoltageV:5,internalResistanceOhm:0,
      cutoffVoltageV:1,openCircuitVoltageCurve:[[0,1],[1,5]],source:{kind:'estimate'}}}).bodies[0];
}

/**
 * Pure edits shared by the mechanical UI and project tools. Returns the same
 * input shape (system or plant). Applying the result remains a separate system
 * transaction, which validates electronics/routes and stops that target guest.
 */
export function editMechanicalAssembly(input, operation, {modelBindings=[]} = {}) {
  const {system,plant} = existing(input);
  const bindings = bindingList(modelBindings);
  const fields = Object.hasOwn(OPERATION_FIELDS,operation?.type) ? OPERATION_FIELDS[operation.type] : null;
  if (!fields) fail('INVALID_MECHANICAL_EDIT','Choose body.upsert, body.patch, body.remove, joint.upsert or joint.remove.');
  object(operation,fields,'operation');
  const next = clone(plant);
  const find = (collection,id,label) => {
    const entry = collection.find(value => value.id === id);
    if (!entry) fail('MECHANICAL_NOT_FOUND',`${label} ${id} does not exist.`);
    return entry;
  };
  switch (operation.type) {
    case 'body.upsert': {
      object(operation.body,['id',...BODY_FIELDS],'body');
      const index = next.bodies.findIndex(body => body.id === operation.body.id);
      if (index < 0) next.bodies.push(clone(operation.body));
      else next.bodies[index] = clone(operation.body);
      break;
    }
    case 'body.patch': {
      const body = find(next.bodies,operation.id,'Body');
      object(operation.patch,BODY_FIELDS,'patch');
      for (const [key,value] of Object.entries(operation.patch)) {
        body[key] = ['collision','appearance'].includes(key) ? geometryPatch(body[key],value,key) : clone(value);
      }
      break;
    }
    case 'body.remove': {
      find(next.bodies,operation.id,'Body');
      blocked(`body ${operation.id}`,dependencies(next,operation.id,bindings));
      if (next.bodies.length === 1) fail('MECHANICAL_BODY_REQUIRED','A plant must retain at least one body. Remove the whole plant explicitly instead.');
      next.bodies = next.bodies.filter(body => body.id !== operation.id);
      break;
    }
    case 'joint.upsert': {
      object(operation.joint,['id','kind','parentId','childId','parentAnchorM','childAnchorM','axis',
        'limitsRad','frictionNm','frictionModel','dampingNmsPerRad','closure'],'joint');
      const joint = clone(operation.joint);
      if (operation.worldAnchorM !== undefined) {
        const anchor = vector(operation.worldAnchorM,'worldAnchorM');
        if (joint.parentAnchorM !== undefined || joint.childAnchorM !== undefined) {
          fail('INVALID_MECHANICAL_EDIT','Use worldAnchorM or explicit local anchors, not both.');
        }
        const parent = find(next.bodies,joint.parentId,'Parent body'), child = find(next.bodies,joint.childId,'Child body');
        joint.parentAnchorM = rotate(inverseRotation(parent.rotation),sub(anchor,parent.positionM));
        joint.childAnchorM = rotate(inverseRotation(child.rotation),sub(anchor,child.positionM));
      }
      const index = next.joints.findIndex(value => value.id === joint.id);
      if (index < 0) next.joints.push(joint);
      else next.joints[index] = joint;
      break;
    }
    case 'joint.remove': {
      find(next.joints,operation.id,'Joint');
      blocked(`joint ${operation.id}`,{
        actuators:next.actuators.filter(value => value.jointId === operation.id).map(value => value.id),
        sensors:next.sensors.filter(value => value.jointId === operation.id).map(value => value.instanceId),
      });
      next.joints = next.joints.filter(joint => joint.id !== operation.id);
      break;
    }
    default: fail('INVALID_MECHANICAL_EDIT','Choose body.upsert, body.patch, body.remove, joint.upsert or joint.remove.');
  }
  const normalized = validateProductPlantSpec(next);
  return system ? {...clone(input),plant:normalized} : normalized;
}

/** Bounded real geometry/relations for inspectors; visual mesh references do not imply a collider. */
export function inspectMechanicalAssembly(input, {bodyId,modelBindings=[]} = {}) {
  const {plant} = existing(input);
  const bindings = bindingList(modelBindings);
  const bodies = bodyId === undefined ? plant.bodies : plant.bodies.filter(body => body.id === bodyId);
  if (bodyId !== undefined && !bodies.length) fail('MECHANICAL_NOT_FOUND',`Body ${bodyId} does not exist.`);
  return {name:plant.name,stepSeconds:plant.stepSeconds,gravityMps2:clone(plant.gravityMps2),
    limits:{bodies:40,joints:44,mounts:24,collisionShapes:['box','sphere','cylinder']},
    collisionModel:'Primitive rigid-body proxies; imported triangle meshes remain visual until explicitly bound.',
    bodies:bodies.map(body => ({...clone(body),dependencies:dependencies(plant,body.id,bindings)})),
    joints:clone(plant.joints.filter(joint => bodyId === undefined || joint.parentId === bodyId || joint.childId === bodyId)),
    mounts:clone(plant.mounts.filter(mount => bodyId === undefined || mount.bodyId === bodyId)),
  };
}

/** World-space point of a validated joint anchor, useful for displaying assembly connections. */
export function mechanicalJointAnchor(plantInput,jointId) {
  const {plant} = existing(plantInput);
  const joint = plant.joints.find(value => value.id === jointId);
  if (!joint) fail('MECHANICAL_NOT_FOUND',`Joint ${jointId} does not exist.`);
  const parent = plant.bodies.find(value => value.id === joint.parentId);
  return add(parent.positionM,rotate(parent.rotation,joint.parentAnchorM));
}
