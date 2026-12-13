// Seeed XIAO Robot Board V1.0: U3 routes in the official KiCad PCB and
// https://wiki.seeedstudio.com/xiao_robot_kit_getting_started/ (examples 3 & 4).
// Expose electrical commands only. A pulse is never measured angle or speed.
export const XIAO_PLUS='seeed-xiao-esp32s3-plus';
const pins={M1:[2,3],M2:[11,12],SERVO1:[42],SERVO2:[8],SERVO3:[1],SERVO4:[7]};
const outputs=new Set(Object.values(pins).flat());

export function xiaoPwmAxes(scene) {
  if(scene?.productId!==XIAO_PLUS)return null;
  const wired=(id,connector)=>scene.accessories?.filter(item=>item.catalogId==='local:xiao-'+id &&
    item.parameters?.connector===connector && item.wiring?.mode==='visual').length===1;
  if(!wired('robot-board','U3'))return null;
  return {
    motors:['M1','M2'].filter(id=>wired('n20',id)),
    servos:['SERVO1','SERVO2','SERVO3','SERVO4'].filter(id=>wired('ft1190m',id)),
  };
}

export function readXiaoPwm(value,scene) {
  const axes=xiaoPwmAxes(scene);
  if(!axes||value?.type!=='xiao-plus-ledc'||value.clockHz!==240000000||
    !Number.isSafeInteger(value.cycle)||value.cycle<0||!Number.isSafeInteger(value.version)||value.version<0||
    !Array.isArray(value.routes)||value.routes.length>outputs.size)return null;
  const samples=new Map();
  for(const route of value.routes) {
    if(!Array.isArray(route)||route.length!==3)return null;
    const [pin,hz,raw]=route;
    if(!outputs.has(pin)||samples.has(pin)||!Number.isFinite(hz)||hz<=0||hz>value.clockHz||
        !Number.isInteger(raw)||raw<0||raw>65535)return null;
    samples.set(pin,{frequencyHz:hz,duty:raw/65535});
  }
  const motors=[],servos=[];
  for(const id of axes.motors) {
    const [a,b]=pins[id].map(pin=>samples.get(pin));
    // Missing input, mismatched clocks or simultaneous drive cannot be
    // interpreted as a valid single-direction command. Zero + zero is coast.
    if(!a||!b||a.frequencyHz!==b.frequencyHz||a.duty&&b.duty)continue;
    const signedDuty=a.duty-b.duty;
    motors.push({id,pins:[...pins[id]],frequencyHz:a.frequencyHz,duty:Math.abs(signedDuty),signedDuty});
  }
  for(const id of axes.servos) {
    const [gpio]=pins[id],signal=samples.get(gpio);
    if(!signal||Math.abs(signal.frequencyHz-50)>1)continue;
    const pulseWidthUs=signal.duty*1e6/signal.frequencyHz;
    if(pulseWidthUs<499||pulseWidthUs>2501)continue;
    const targetDegrees=Math.max(-90,Math.min(90,(pulseWidthUs-1500)*.09));
    servos.push({id,gpio,...signal,pulseWidthUs,targetDegrees,source:'guest-servo-pwm'});
  }
  return {motors,servos,motorOutput:{model:'xiao-plus-ledc',version:value.version,cycle:value.cycle,
    clockHz:value.clockHz,guestTime:value.cycle/value.clockHz,feedback:false}};
}
