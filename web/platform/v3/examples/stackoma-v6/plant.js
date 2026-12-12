import {PRODUCT_PLANT_TYPE, PRODUCT_PLANT_VERSION} from '../../system/product-plant-spec.js';
import {jointFrame, normalize, scale, sub} from '../../system/product-plant-math.js';

const site = 'https://stackchan-v6-assembly.zhuzhe1983.chatgpt.site/';
const assembly = new URL('v6-hood/download.html', site).href;
const m5 = 'https://docs.m5stack.com/en/';
const radiusM = 0.05461;
const neutralHipDeg = 35;
const linkLengthMm = 58;
const groundOffsetM = 0.03411;
const X = [1, 0, 0];
const Y = [0, 1, 0];
const axle = [-1, 0, 0];
const radians = value => value * Math.PI / 180;
const point = ([x, y, z]) => [x / 1000, z / 1000 + groundOffsetM, -y / 1000];
const hipEnd = 46.669 + linkLengthMm * Math.cos(radians(neutralHipDeg)) * Math.SQRT1_2;
const hipDrop = linkLengthMm * Math.sin(radians(neutralHipDeg));
const corners = [
  {id:'rf', x:1, front:1, forwardYawDeg:45}, {id:'lf', x:-1, front:1, forwardYawDeg:135},
  {id:'lr', x:-1, front:-1, forwardYawDeg:45}, {id:'rr', x:1, front:-1, forwardYawDeg:135},
];
const arms = [
  {id:'l', channels:[8,12,10], points:[
    [-41,104,118.5], [-41,136.14763157037677,107.43068274845668], [-41,142.30203341233673,157.55426340634344],
  ]},
  {id:'r', channels:[9,13,11], points:[
    [41,104,118.5], [41,131.5065778087482,98.51530142205591], [41,181.97581457321257,100.27772600553222],
  ]},
];
const shapeBox = (sizeM, positionM) => ({shape:'box',sizeM, ...(positionM ? {positionM} : {})});
const source = (reference, note) => ({kind:'estimate',reference,note});
const geometrySource = source(assembly, 'Pivot locations from the current CAD. Mass, inertia and proxy contacts are estimates.');
const servoSource = {
  hip:source('https://www.hiwonder.com/products/ldx-227', 'LDX-227 6 V torque, estimated servo loop, current and fixture limits.'),
  steering:source(new URL('accessory/Servo_Kit_180', m5).href, 'A076-B at 6 V; steering fixture center and stiffness are estimates.'),
  shoulder:source('https://www.feetechrc.com/Data/feetechrc/upload/file/20200612/6372758162968290344365716.pdf',
    'FEETECH FS90 position servo; mounting and loop parameters are estimates.'),
  hand:source('https://www.feetechrc.com/Data/feetechrc/upload/file/20220608/6379029528194935652722624.pdf',
    'FEETECH FS0307 position servo; mounting and loop parameters are estimates.'),
};
const positionProfiles = {
  hip:{maxAngleDeg:13,pulseSpanUs:96,minSupplyVoltageV:6,maxSupplyVoltageV:8.4,
    stallTorqueNm:1.471,noLoadSpeedRadS:5.7,idleCurrentA:.10,stallCurrentA:1.8,stiffnessNmPerRad:18,dampingNmsPerRad:.16},
  steering:{maxAngleDeg:45,pulseSpanUs:500,minSupplyVoltageV:4.8,maxSupplyVoltageV:6,
    stallTorqueNm:.177,noLoadSpeedRadS:11.6,idleCurrentA:.06,stallCurrentA:.75,stiffnessNmPerRad:.90,dampingNmsPerRad:.013},
  shoulder:{maxAngleDeg:50,pulseSpanUs:556,minSupplyVoltageV:4.8,maxSupplyVoltageV:6,
    stallTorqueNm:.147,noLoadSpeedRadS:16,idleCurrentA:.08,stallCurrentA:.8,stiffnessNmPerRad:.20,dampingNmsPerRad:.002},
  elbow:{maxAngleDeg:35,pulseSpanUs:350,minSupplyVoltageV:4.8,maxSupplyVoltageV:6,
    stallTorqueNm:.059,noLoadSpeedRadS:12,idleCurrentA:.034,stallCurrentA:.43,stiffnessNmPerRad:.09,dampingNmsPerRad:.00072},
  gripper:{maxAngleDeg:25,pulseSpanUs:250,minSupplyVoltageV:4.8,maxSupplyVoltageV:6,
    stallTorqueNm:.059,noLoadSpeedRadS:12,idleCurrentA:.034,stallCurrentA:.43,stiffnessNmPerRad:.025,dampingNmsPerRad:.00013},
};

function body(id, positionM, massKg, shape, color, contactEnabled = false) {
  const {friction, restitution, ...appearance} = shape;
  return {id,kind:'dynamic',positionM,massKg,collision:shape,appearance:{...appearance,color},
    contactEnabled,source:geometrySource};
}

function linkShape(start, end, size) {
  const delta = sub(end, start);
  return {...shapeBox([Math.hypot(...delta),size,size],scale(delta,.5)),rotation:jointFrame(normalize(delta))};
}

function hinge(id, parent, child, pivot, axis, options = {}) {
  return {id,kind:'revolute',parentId:parent.id,childId:child.id,
    parentAnchorM:sub(pivot,parent.positionM),childAnchorM:sub(pivot,child.positionM),axis,...options};
}

function positionDrive(id, channel, railId, profileName, instanceId) {
  const {maxAngleDeg,pulseSpanUs,...motor} = positionProfiles[profileName];
  const limit = radians(maxAngleDeg);
  return {
    id,kind:'pwm-position',controlModel:'constraint',jointId:id,railId,referenceVoltageV:6,...motor,
    pwm:{instanceId,channel,frequencyRangeHz:[45,55],pulseWidthsUs:[1500-pulseSpanUs,1500,1500+pulseSpanUs]},
    angleRangeRad:[-limit,0,limit],source:servoSource[profileName === 'elbow' || profileName === 'gripper' ? 'hand' : profileName],
  };
}

function servoRail(left) {
  return left ? 'servo-left-6v' : 'servo-right-6v';
}

function addLeg(plant, chassis, corner, channel, servoInstanceId) {
  const {id,x,front} = corner;
  const hipAxis = [-front * Math.SQRT1_2,0,-x * Math.SQRT1_2];
  const upperStart = point([x*46.669,front*46.669,134]);
  const lowerStart = point([x*46.669,front*46.669,116]);
  const upperEnd = point([x*hipEnd,front*hipEnd,134-hipDrop]);
  const lowerEnd = point([x*hipEnd,front*hipEnd,116-hipDrop]);
  const hub = point([x*101.477,front*101.477,20.5]);
  const upper = body(`hip-upper-${id}`,upperStart,.018,linkShape(upperStart,upperEnd,.012),'#518769');
  const lower = body(`hip-lower-${id}`,lowerStart,.018,linkShape(lowerStart,lowerEnd,.012),'#518769');
  const carrier = body(`carrier-${id}`,hub,.065,linkShape(hub,upperEnd,.019),'#4f5558');
  const steering = body(`steering-${id}`,hub,.125,shapeBox([.062,.066,.034],[0,.018,0]),'#888e8b');
  const tire = {shape:'cylinder',radiusM,heightM:.05334,rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2]};
  const wheel = body(`wheel-${id}`,hub,.155,{...tire,friction:.85},'#27292b',true);
  // Approximate the loaded crown with a 12 mm rolling contact band. The CAD
  // and wheel appearance retain their full 53.34 mm width. A flat, rigid
  // full-width cylinder scrubs across both rim edges and locks the steering.
  wheel.collision.heightM=.012;
  const hipId = `hip-${id}`;
  const steeringId = `steer-${id}`;
  const axleId = `axle-${id}`;
  const hip = positionDrive(hipId,channel,servoRail(x < 0),'hip',servoInstanceId);
  const steer = positionDrive(steeringId,channel + 4,servoRail(x < 0),'steering',servoInstanceId);
  plant.bodies.push(upper,lower,carrier,steering,wheel);
  plant.joints.push(
    hinge(hipId,chassis,upper,upperStart,hipAxis,{limitsRad:[hip.angleRangeRad[0],hip.angleRangeRad[2]]}),
    hinge(`hip-follower-${id}`,chassis,lower,lowerStart,hipAxis),
    hinge(`hip-carrier-${id}`,upper,carrier,upperEnd,hipAxis),
    hinge(`hip-loop-${id}`,lower,carrier,lowerEnd,hipAxis,{closure:true}),
    hinge(steeringId,carrier,steering,hub,Y,{limitsRad:[steer.angleRangeRad[0],steer.angleRangeRad[2]]}),
    hinge(axleId,steering,wheel,hub,axle,{frictionNm:.008,frictionModel:'constraint',dampingNmsPerRad:.004}),
  );
  plant.actuators.push(hip,steer,{
    id:`roller-${id}`,kind:'bus-velocity',jointId:axleId,drive:{instanceId:`wheel-${id}`,feedbackWindowS:.10},
    railId:`roller-${id}-12v`,referenceVoltageV:12,minSupplyVoltageV:6,maxSupplyVoltageV:16,
    maxCommandSpeedRadS:40,noLoadSpeedRadS:251,stallTorqueNm:.049,speedGainNmsPerRad:.035,
    idleCurrentA:.038,stallCurrentA:.73,
    source:source(new URL('unit/Unit_Roller485-Lite', m5).href,
      'Twelve-volt estimates from vendor motor KV and 16 V torque point; current-limited speed loop.'),
  });
  plant.mounts.push({
    id:`roller-drive-${id}`,bodyId:steering.id,target:{kind:'accessory',id:`wheel-${id}`},
    appearance:{...shapeBox([.04,.04,.04]),color:'#728085'},source:geometrySource,
  });
}

function addArm(plant, chassis, arm, servoInstanceId) {
  const [shoulder,elbow,grip] = arm.points.map(point);
  const {id,channels} = arm;
  const upper = body(`arm-upper-${id}`,shoulder,.043,linkShape(shoulder,elbow,.023),'#c6cbc8');
  const forearm = body(`arm-forearm-${id}`,elbow,.039,linkShape(elbow,grip,.019),'#bcc3c0');
  const finger = body(`arm-gripper-${id}`,grip,.013,shapeBox([.018,.017,.029],[0,0,-.007]),'#e0e1d9');
  plant.bodies.push(upper,forearm,finger);
  const sides = [[chassis,upper,shoulder,'shoulder'], [upper,forearm,elbow,'elbow'], [forearm,finger,grip,'gripper']];
  sides.forEach(([parent,child,pivot,profile], i) => {
    const jointId = `${profile}-${id}`;
    const drive = positionDrive(jointId,channels[i],servoRail(id === 'l'),profile,servoInstanceId);
    plant.joints.push(hinge(jointId,parent,child,pivot,X,{limitsRad:[drive.angleRangeRad[0],drive.angleRangeRad[2]],
      dampingNmsPerRad:.00005}));
    plant.actuators.push(drive);
  });
}

function powerNetwork() {
  const packs = ['pack-a','pack-b'].map(id => ({id,battery:{
    capacityAh:2,nominalVoltageV:18,internalResistanceOhm:.132,cutoffVoltageV:15.5,
    openCircuitVoltageCurve:[[0,15.5],[.14,16.8],[.52,18.2],[.85,19.7],[1,21]],
    source:source('https://makitatools.com/products/details/BL1820B/',
      'BL1820B rated 18 V and 2.0 Ah. OCV, resistance and cutoff are bench assumptions, not pack measurements.'),
  }}));
  const main = 'wheel-12v';
  const rails = [{id:main,voltageV:12,minimumInputVoltageV:13.4,efficiency:.90,currentLimitA:15,
    source:source('https://www.pololu.com/product/2885', 'U12 nominal 12 V converter, assumed efficiency and headroom.')},
  ...corners.map(({id}) => ({id:`roller-${id}-12v`,inputRailId:main,voltageV:12,idleLoadA:.032,currentLimitA:2,
    source:source(assembly,'DB1 branch fuse and estimated 12 V Roller standby.') })),
  ...[true,false].map(left => ({id:servoRail(left),inputRailId:main,voltageV:6,
    minimumInputVoltageV:7,efficiency:.89,currentLimitA:10,
    source:source('https://www.hobbywing.com/products/ubec-10a-2-6s152','Separate left and right 6 V UBEC rails, estimated efficiency.') })),
  {id:'core2-9v',inputRailId:main,voltageV:9,minimumInputVoltageV:10,efficiency:.90,currentLimitA:2.5,
    source:source(assembly,'U9 and Servo2 J1, downstream logic load approximated.')},
  {id:'logic-5v',inputRailId:'core2-9v',voltageV:5,minimumInputVoltageV:6,efficiency:.89,idleLoadA:.24,currentLimitA:2.5,
    source:source(assembly,'Device load proxy; the guest retains virtual bench logic power during actuator fault tests.')},
  ];
  return {packs,rails};
}

export function createStackomaV6PlantSpec({productId = 'm5stack-k010-v11', servoInstanceId = 'servo2'} = {}) {
  const chassis = body('chassis',point([0,0,0]),4.156,shapeBox([.198,.118,.254],[0,.135,.046]),'#acb6b2',true);
  // The visible body overhangs the tyres; the central proxy leaves out
  // the wheel wells rather than trapping the crown of each tyre.
  chassis.collision = shapeBox([.125,.118,.254],[0,.135,.046]);
  // Low-speed equivalent losses for uncalibrated tread and drive trains.
  chassis.linearDamping = 3;
  chassis.angularDamping = 1;
  chassis.centerOfMassM = [0,.147,.070];
  chassis.inertiaKgM2 = [.046,.048,.029];
  const plant = {
    type:PRODUCT_PLANT_TYPE,version:PRODUCT_PLANT_VERSION,name:'Stackoma V6 forward calibration bench',stepSeconds:.005,
    bodies:[{id:'ground',kind:'fixed',positionM:[0,-.04,0],
      collision:{...shapeBox([12,.08,12]),friction:.94},appearance:{...shapeBox([12,.08,12]),color:'#cad5ce'}},chassis],
    joints:[],actuators:[],sensors:[],mounts:[
      {id:'core2-v11',bodyId:chassis.id,target:{kind:'controller',id:productId},
        positionM:[0,.0435,0],appearance:{...shapeBox([.05403,.0155,.054]),color:'#343d45'},source:geometrySource},
      {id:'servo2-signal',bodyId:chassis.id,target:{kind:'accessory',id:servoInstanceId},
        positionM:[0,.062,0],appearance:{...shapeBox([.054,.015,.054]),color:'#637b81'},source:geometrySource},
    ],
    powerNetwork:powerNetwork(),
  };
  corners.forEach((corner,i) => addLeg(plant,chassis,corner,i,servoInstanceId));
  arms.forEach(arm => addArm(plant,chassis,arm,servoInstanceId));
  return plant;
}

// CAD parts retain published radial orientations. This fixed local
// calibration gives the forward test pose before applying live rigid poses.
export function createStackomaV6ModelMounts() {
  const yaw = new Map(corners.flatMap(({id,forwardYawDeg}) => [
    [`steering-${id}`,forwardYawDeg], [`wheel-${id}`,forwardYawDeg],
  ]));
  return createStackomaV6PlantSpec().bodies.filter(body => body.id !== 'ground').map(({id}) => ({
    nodeId:id,mount:{bodyId:id},pose:{positionM:[0,0,0],rotationRad:[0,radians(yaw.get(id) ?? 0),0],scale:[1,1,1]},
  }));
}
