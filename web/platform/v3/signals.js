// Signals are display units derived from one runtime observation. No wall-clock
// interpolation and no fallback from a missing readback to the commanded value.
const deg=180/Math.PI,rpm=60/(2*Math.PI);
const finite=value=>Number.isFinite(value)?value:null;
const scaled=(n,factor)=>Number.isFinite(n)?n*factor:null;

export function telemetryValues(state,locale='zh-CN'){
  const en=locale.toLowerCase().startsWith('en'),tr=(zh,english)=>en?english:zh;
  const rows=[],system=state?.productSystem,plant=system?.plant;
  const mcuTime=finite(state?.stats?.time),systemTime=finite(system?.time),plantTime=finite(plant?.simTimeS);
  const physics=tr('物理模型','Physics'),protocol=tr('固件协议回读','Firmware protocol readback');
  const output=tr('固件 PWM 输出','Firmware PWM output'),input=tr('模拟输入','Simulated input');
  const add=(id,name,value,unit,source,group,timeS=mcuTime,instanceId=null)=>{
    if(Number.isFinite(value))rows.push({id,name,value,unit,source,group,timeS,instanceId});
  };
  const pwmTime=mcuTime??finite(state?.motorOutput?.guestTime);
  const body=plant?.bodies?.find(item=>item.id==='chassis')??plant?.bodies?.find(item=>item.kind==='dynamic');
  if(body?.linearVelocityMps?.length===3&&body.linearVelocityMps.every(Number.isFinite)){
    const [x,y,z]=body.linearVelocityMps;
    add('body:'+body.id+':horizontal',body.id+' · '+tr('水平速度','Horizontal speed'),Math.hypot(x,z),'m/s',physics,'motion',plantTime,body.id);
    add('body:'+body.id+':vertical',body.id+' · '+tr('垂直速度','Vertical speed'),y,'m/s',physics,'motion',plantTime,body.id);
  }
  for(const drive of system?.drive??[]){
    const id=drive.instanceId,readback=drive.feedback;
    const label=(zh,en)=>id+' · '+tr(zh,en);
    const key='drive:'+id+':';
    add(key+'rpm',label('反馈转速','Feedback'),scaled(readback?.speedRadS,rpm),'RPM',protocol,'drive',systemTime,id);
    add(key+'target',label('目标转速','Target'),scaled(drive.targetSpeedRadS,rpm),'RPM',tr('驱动指令','Drive command'),'drive',systemTime,id);
    add(key+'amps',label('电流','Current'),readback?.currentA,'A',protocol,'drive',systemTime,id);
    add(key+'volts',label('电压','Voltage'),readback?.voltageV,'V',protocol,'drive',systemTime,id);
    if(typeof drive.enabled==='boolean')add(key+'enabled',label('使能','Enabled'),Number(drive.enabled),'',tr('驱动指令','Drive command'),'drive',systemTime,id);
  }
  for(const servo of state?.servos??[]){
    const name=servo.id==='pan'?tr('水平轴','Pan'):servo.id==='tilt'?tr('俯仰轴','Tilt'):servo.id;
    if(servo.source==='guest-servo-pwm'){
      add('servo:'+servo.id+':pulse',name+' · '+tr('脉宽','Pulse width'),servo.pulseWidthUs,'µs',output,'pwm',pwmTime,servo.id);
      add('servo:'+servo.id+':target',name+' · '+tr('指令角','Command'),servo.targetDegrees,'°',output,'pwm',pwmTime,servo.id);
    }
    add('servo:'+servo.id,name,servo.positionDegrees,'°',protocol,'device',mcuTime,servo.id);
  }
  for(const [key,zh,name,unit] of [['accelG','加速度','Acceleration','g'],['gyroDps','角速度','Angular velocity','°/s']]){
    const vector=state?.imu?.[key];
    if(!Array.isArray(vector))continue;
    const source=state.imu.source==='flight'?tr('环境模型输入','Environment model input'):input;
    vector.slice(0,3).forEach((v,i)=>add((key==='accelG'?'imu:':'gyro:')+i,tr(zh,name)+' '+'XYZ'[i],v,unit,source,'device'));
  }
  for(const motor of state?.motors??[]){
    const signed=Number.isFinite(motor.signedDuty);
    add('motor:'+motor.id,signed?motor.id+' · '+tr('有向占空比','Signed duty'):motor.id,
      scaled(signed?motor.signedDuty:motor.duty,100),'%',output,signed?'pwm':'device',signed?pwmTime:mcuTime,motor.id);
  }
  add('voltage',tr('设备电池电压','Device battery voltage'),Number.isFinite(state?.powerEnvironment?.batteryVoltageUv)?state.powerEnvironment.batteryVoltageUv/1e6:null,'V',input,'device');
  const supply=tr('供电模型','Power model');
  add('battery:volts',tr('整机电池电压','Pack voltage'),plant?.battery?.voltageV,'V',supply,'power',plantTime);
  add('battery:amps',tr('整机电流','Pack current'),plant?.battery?.currentA,'A',supply,'power',plantTime);
  add('battery:soc',tr('剩余电量','State of charge'),scaled(plant?.battery?.soc,100),'%',supply,'power',plantTime);
  for(const rail of plant?.power?.rails??[]){
    add('rail:'+rail.id+':volts',rail.id+' · '+tr('电压','Voltage'),rail.voltageV,'V',supply,'power',plantTime,rail.id);
    add('rail:'+rail.id+':amps',rail.id+' · '+tr('电流','Current'),rail.currentA,'A',supply,'power',plantTime,rail.id);
  }
  for(const sensor of plant?.sensors??[]){
    if(sensor.kind!=='angle'||sensor.valid===false)continue;
    const id=sensor.instanceId;
    add('sensor:'+id+':angle',id+' · '+tr('角度采样','Angle sample'),scaled(sensor.angleRad,deg),
      '°',tr('编码器模型输入','Encoder model input'),'sensor',plantTime,id);
  }
  const joints=new Map((plant?.joints??[]).filter(joint=>joint.kind==='revolute').map(joint=>[joint.id,joint]));
  const actuators=new Map((plant?.actuators??[]).map(actuator=>[actuator.jointId,actuator]));
  for(const id of new Set([...actuators.keys(),...joints.keys()])){
    const a=actuators.get(id)??{},joint=joints.get(id),base='joint:'+id+':';
    // The joint picker opens the first measured channel. A wheel's accumulated
    // angle is still available, but speed is useful for coasting and reversals.
    const rotating=['dual-pwm-dc','pwm-continuous','bus-velocity'].includes(a.kind);
    const angle=()=>add(base+'angle',id+' · '+tr('关节角','Angle'),scaled(joint?.angleRad??a.angleRad,deg),'°',physics,'joint',plantTime,id);
    if(!rotating)angle();
    add(base+'speed',id+' · '+tr('角速度','Angular velocity'),joint?.speedRadS??a.speedRadS,'rad/s',physics,'joint',plantTime,id);
    if(rotating)angle();
    add(base+'target',id+' · '+tr('目标角','Target'),scaled(a.targetAngleRad,deg),'°',tr('执行器指令','Actuator command'),'joint',plantTime,id);
    add(base+'target-speed',id+' · '+tr('目标角速度','Target speed'),a.targetSpeedRadS,'rad/s',tr('执行器指令','Actuator command'),'joint',plantTime,id);
    if(Number.isFinite(a.appliedTorqueNm))add(base+'torque',id+' · '+tr('驱动力矩','Torque'),a.appliedTorqueNm,'N·m',physics,'joint',plantTime,id);
    else add(base+'estimate',id+' · '+tr('估算力矩','Estimated torque'),a.estimatedTorqueNm,'N·m',physics,'joint',plantTime,id);
  }
  for(const pwm of system?.pwm??[]){
    if(!pwm.signalEnabled&&!pwm.enabled)continue;
    const id=pwm.instanceId,channel=pwm.channel;
    add(`pwm:${id}:${channel}`,`${id} · CH${channel}`,pwm.pulseWidthUs,'µs',output,'pwm',systemTime,id);
  }
  return rows;
}

export const SIGNAL_TRACE_LIMIT=320;

export function createSignalTrace(limit=SIGNAL_TRACE_LIMIT){
  let id=null,points=[];
  function reset(){id=null;points=[];}
  function push(signal){
    if(!signal||!Number.isFinite(signal.timeS)||!Number.isFinite(signal.value)){reset();return;}
    if(signal.id!==id||signal.timeS<points.at(-1)?.timeS)reset();
    id=signal.id;
    if(points.at(-1)?.timeS===signal.timeS)points.pop();
    points.push({timeS:signal.timeS,value:signal.value});
    if(points.length>limit)points.shift();
  }
  return {reset,push,read:()=>points.map(p=>({...p}))};
}

// Sample the whole observation before filtering it for the panel. Only retain
// channels that are still present, so a removed sensor cannot leave a stale
// trace behind and a missing reading cannot turn into a zero.
export function createSignalHistory(limit=SIGNAL_TRACE_LIMIT){
  let traces=new Map();
  function reset(){traces.clear();}
  function sample(rows){
    const next=new Map();
    for(const row of rows){
      if(!Number.isFinite(row.timeS)||!Number.isFinite(row.value))continue;
      let entry=traces.get(row.id);
      if(!entry||entry.unit!==row.unit||entry.source!==row.source){
        entry={unit:row.unit,source:row.source,trace:createSignalTrace(limit)};
      }
      entry.trace.push(row);
      next.set(row.id,entry);
    }
    traces=next;
  }
  return {reset,sample,read:id=>traces.get(id)?.trace.read()??[]};
}

export function signalCsv(controllerId,history,signal,target){
  const list=history.read(signal.id);
  if(!list.length)return null;
  const targets=new Map(history.read(target?.id).map(p=>[p.timeS,p.value]));
  const column=row=>row.id+' ('+row.unit+')';
  const body=[['timeS',column(signal),...(target?[column(target)]:[])],
    ...list.map(p=>[p.timeS,p.value,...(target?[targets.get(p.timeS)??'']:[])])];
  const csv=body.map(row=>row.map(cell=>'"'+String(cell).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  // Keep the machine-readable CSV columns stable across locales.
  const axis=/^(imu|gyro):([0-2])$/.exec(signal.id);
  const suffix=axis?(axis[1]==='imu'?'-acceleration-'+'XYZ'[axis[2]]+'-g':'-angular-velocity-'+'XYZ'[axis[2]]+'-deg-s'):'';
  const filename=('aiesp-'+controllerId+'-'+signal.id+suffix+'.csv').replace(/[^\w.-]/g,'-');
  return {csv,filename};
}
