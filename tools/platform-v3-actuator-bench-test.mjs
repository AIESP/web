import {test} from 'node:test';
import assert from 'node:assert/strict';
import {listActuatorPresets} from '../web/platform/v3/system/actuator-presets.js';
import {actuatorControlExample,actuatorControlRoute} from '../web/platform/v3/system/actuator-firmware.js';
import {createBenchSystemSpec,validateSystemSpec} from '../web/platform/v3/system/system-spec.js';
import {normalizeSerialCommands} from '../web/platform/v3/serial-commands.js';

for (const [board,port,address,bus,sda,scl] of [
  ['stopwatch','grove',0x40,1,10,11], ['core2-v11','mbus',0x42,0,21,22],
]) {
  test(`${board} examples only use their own I²C routes`,()=>{
    for (const mechanics of [true,false]) {
      const spec=createBenchSystemSpec({board,mechanics});
      assert.equal(spec.electronics.port,port);
      assert.equal(spec.electronics.devices[0].address,address);
      assert.equal(!!validateSystemSpec(spec,board).plant,mechanics);
      assert.throws(()=>validateSystemSpec(spec,board==='stopwatch'?'core2-v11':'stopwatch'),/routes/);
      assert.equal(actuatorControlRoute(spec),null);
    }
  });
  for (const {id,kind,physical} of listActuatorPresets()) {
    test(`${board} · ${id} has one complete editable circuit and matching control source`,()=>{
      const example=createBenchSystemSpec({board,actuatorPreset:id});
      const drive=example.plant.actuators[0];
      drive.pwm.channel=7;
      drive.direction=-1;
      if(drive.reversePwm)drive.reversePwm.channel=15;
      const system=validateSystemSpec(example,board),{plant,electronics}=system;
      assert.deepEqual(plant.bodies.map(body => body.id),kind==='pwm-position'
        ? ['ground','stand','lever'] : ['ground','sled','wheel','pad-left','stop-left','pad-right','stop-right']);
      assert.equal(plant.joints.length,1);
      assert.equal(plant.actuators.length,1);
      assert.equal(plant.actuators[0].kind,kind);
      assert.equal(plant.joints[0].id,kind==='pwm-position'?'tilt':'axle');
      assert.equal(plant.sensors[0].jointId,plant.joints[0].id);
      const [joint]=plant.joints;
      const support=plant.bodies.find(body=>body.id===joint.parentId);
      const moving=plant.bodies.find(body=>body.id===joint.childId);
      const front=support.positionM[2]+support.collision.sizeM[2]/2;
      const depth=moving.collision.heightM??moving.collision.sizeM[2];
      assert.ok(moving.positionM[2]-depth/2 > front,'Moving solid intersects its support');
      assert.ok(Math.abs(joint.parentAnchorM[1])<=support.collision.sizeM[1]/2,'Hinge outside support');
      for(const [i,offset] of joint.parentAnchorM.entries()) {
        assert.ok(Math.abs(support.positionM[i]+offset-moving.positionM[i])<1e-6);
      }
      assert.equal(plant.battery.nominalVoltageV,physical.referenceVoltageV);
      assert.equal(electronics.devices[0].servoVoltageV,physical.referenceVoltageV);
      assert.ok(plant.battery.openCircuitVoltageCurve.every(([,v])=>v<=physical.maxSupplyVoltageV));
      const {route,commands,source}=actuatorControlExample(system);
      assert.deepEqual(normalizeSerialCommands(commands).map(item=>item.data),['L','C','R']);
      assert.deepEqual([route.bus,route.sda,route.scl,route.encoder],[bus,sda,scl,0x36]);
      assert.ok(source.includes('I2C_NUM_'+bus));
      assert.ok(source.includes('PWM_ADDR  0x'+address.toString(16)));
      assert.ok(source.includes('CHANNEL   7'));
      assert.ok(source.includes('DIRECTION (-1)'));
      assert.ok(source.includes('signed_angle'));
      assert.equal(source.includes('#define REVERSE_CHANNEL 15'),kind==='dual-pwm-dc');
      assert.equal(source.includes('CENTER_US'),kind!=='dual-pwm-dc');
      assert.equal(createBenchSystemSpec({board,actuatorPreset:id}).plant.actuators[0].pwm.channel,0);
    });
  }
}

test('unimplemented or incompatible control routes never silently fall back to a different controller',()=>{
  assert.throws(()=>createBenchSystemSpec({board:'other'}),/controller/);
  assert.throws(()=>createBenchSystemSpec({board:'__proto__'}),/controller/);
  assert.throws(()=>createBenchSystemSpec({actuatorPreset:'unknown'}),/preset/);
  assert.throws(()=>createBenchSystemSpec({mechanics:false,actuatorPreset:'continuous-servo'}),/mechanics/);
  const spec=createBenchSystemSpec({board:'core2-v11',actuatorPreset:'continuous-servo'});
  spec.plant.sensors=[];
  assert.ok(!actuatorControlExample(spec).source.includes('read_angle'));
  spec.plant.actuators[0].pwm.frequencyRangeHz=[90,110];
  assert.equal(actuatorControlRoute(spec),null);
  assert.throws(()=>actuatorControlExample(spec),/50 Hz/);
});
