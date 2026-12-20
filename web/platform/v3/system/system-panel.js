import {tracePeripheral,relatedJoint,jointPeripheral,peripheralRoute} from './peripheral-context.js';
import {openActuatorBindingDialog} from './actuator-catalog-ui.js';
import {isOriginalWheelBench} from './product-plant-example.js';
import {listActuatorPresets} from './actuator-presets.js';
import {MAX_EXTERNAL_JOINT_TORQUE_NM} from './product-plant-spec.js';
import {mountProjectConnectionDiagram} from './project-diagram.js';
import {createMotionMarkers,motionTarget} from './motion-selection.js';

const LOGIC_VOLTAGE_LIMIT_V = 5.5;
const SERVO_VOLTAGE_LIMIT_V = 12;
const ROLLER_VOLTAGE_LIMIT_V = 16;

const messages = {
  zh: {
    title: '产品系统', unsupported: '逻辑 VCC 与执行器 V+ 分开设置；可用接口以当前主控和系统配置为准。',
    configured: '系统已应用', noSystem: '未应用系统', editing: '草稿有改动', checking: '正在处理…',
    mechanical: '机电示例', electronic: '电子示例', check: '检查配置', apply: '应用系统', remove: '解除系统',
    applyHelp: '应用或解除系统会停止当前运行，请重新载入固件。草稿中的参数和模型来自估计时，应在校验和实测后再用于设备。',
    sampleReady: '示例已载入草稿。', checked: '配置检查通过。', applied: '系统已应用。请载入固件。', removed: '系统已解除。',
    changedElsewhere: '已应用配置发生变化，草稿仍保留。',
    sampleMissing: '示例未返回有效的产品系统描述。',
    invalidJson: '草稿需要有效的 JSON 系统描述。', invalidNumber: '请输入有效且在范围内的数值。',
    topology: '系统连接', draftTopology: '草稿连接', noTopology: '载入示例或编辑系统描述以查看连接。',
    supplyRail: '执行器 V+', logicRail: '逻辑 VCC', i2cRoute: 'I²C · SDA 10 / SCL 11 · 共地',
    noBattery: '独立供电', battery: '电池模型', voltage: '负载电压', current: '负载电流', charge: '剩余电量', time: '客体时间',
    joint: '关节', noJoint: '无可选关节', encoder: '角度传感器样本', target: '目标', measured: '实际', speed: '角速度', torque: '驱动力矩',
    runtime: '运行与故障', waiting: '载入固件后显示运行数据，可在运行或暂停时调整环境。',
    powerControls: '电池与电源', jointControls: '关节与负载', driverControls: '驱动与故障', precise: '精调',
    running: '运行观测', electronicsOnly: '此系统只启用电子外设，可查看固件产生的 PWM。',
    off: '断开', on: '接通', liveState: 'V+ 当前状态', noReading: '—',
    powerOn: '接通电池', powerOff: '切断电池', switched: '已更新电池开关。',
    undervoltage: '欠压锁断，请检查供电后重启。', depleted: '电量耗尽，请重启以恢复初始电量。',
    load: '外部负载', loadNow: '当前负载', clearLoad: '清除负载', loadSet: '已更新关节负载。',
    routedDevice: '外设实例', noDevice: '无可选外设', disconnect: '模拟断线', connect: '恢复连接', stateChanged: '已更新外设状态。',
    turnOffOutput: '关闭 PWM 输出', turnOnOutput: '启用 PWM 输出', setVcc: '设置 VCC', setVPlus: '设置 V+',
    managedSupply: 'V+ 由电池或电源轨供电，可在供电区调整。', enable: '驱动有效', signalOnly: '有信号 · 无负载供电',
    staticHigh: '持续高电平', dcStates: {
      forward: '正向输入', reverse: '反向输入', coast: '滑行', 'invalid-frequency': '频率超出范围',
      'conflicting-direction': '双向输入冲突',
    },
    draft: '配置表单与 JSON', resetDraft: '重载已应用配置', json: '系统描述 JSON', parameter: '参数对象',
    noParameters: '草稿没有可编辑的参数对象。', applyFields: '写入草稿', draftChanged: '参数已写入草稿，请检查后应用。',
    address: 'I²C 地址（十六进制）', capacity: '容量（Ah）', resistance: '内阻（Ω）', cutoff: '欠压阈值（V）',
    soc: '初始电量（%）', friction: '摩擦力矩（N·m）', damping: '阻尼（N·m·s/rad）',
    view: '展开 3D 场景', orbit: '斜视', top: '俯视', resetView: '重新居中', liveView: '当前仿真位置',
    preview: '初始配置预览', noView: '配置机械模型后可查看场景。', noWebgl: '3D 视图不可用，仍可读取系统数据。',
    mounts: '机电安装件', mountHelp: '主控和配件使用参数化外形，随所属刚体移动。',
    mountController: '主控', mountAccessory: '配件', mountCollision: '参与碰撞', mountVisual: '外形预览',
    actuatorPlant: '请先载入机电示例，或在草稿中添加机械结构、转动关节和 PCA9685。',
    actuatorPreset: '找不到这个执行器型号。',
    actuatorMoved: '项目或系统草稿已更新。请关闭对话框后重新选择型号。',
    actuatorDraft: '执行器已校验并写入草稿。点击「应用系统」后生效。',
  },
  en: {
    title: 'Product system', unsupported: 'Logic VCC and actuator V+ are separate. Available interfaces follow the selected controller and system configuration.',
    configured: 'System applied', noSystem: 'No system applied', editing: 'Draft edited', checking: 'Working…',
    mechanical: 'Mechanical example', electronic: 'Electronics example', check: 'Check configuration', apply: 'Apply system', remove: 'Remove system',
    applyHelp: 'Applying or removing a system stops execution. Reload firmware to run again. Verify estimated parameters against hardware before relying on them.',
    sampleReady: 'Example loaded into the draft.', checked: 'Configuration passed validation.', applied: 'System applied. Load firmware next.', removed: 'System removed.',
    changedElsewhere: 'The applied system changed. Your draft is preserved.',
    sampleMissing: 'The example did not return a valid system description.',
    invalidJson: 'Enter a valid JSON system description.', invalidNumber: 'Enter a finite number within the allowed range.',
    topology: 'System connections', draftTopology: 'Draft connections', noTopology: 'Load an example or edit the description to see its connections.',
    supplyRail: 'Actuator V+', logicRail: 'Logic VCC', i2cRoute: 'I²C · SDA 10 / SCL 11 · common ground',
    noBattery: 'Separate supply', battery: 'Battery model', voltage: 'Loaded voltage', current: 'Load current', charge: 'Remaining charge', time: 'Guest time',
    joint: 'Joint', noJoint: 'No available joints', encoder: 'Angle sensor sample', target: 'Target', measured: 'Actual', speed: 'Angular speed', torque: 'Drive torque',
    runtime: 'Runtime and faults', waiting: 'Load firmware to see readings. Adjust the environment while running or paused.',
    powerControls: 'Battery and supply', jointControls: 'Joint and load', driverControls: 'Driver and faults', precise: 'Fine adjustment',
    running: 'Runtime readings', electronicsOnly: 'Electronics only. Firmware PWM is available.',
    off: 'Disconnected', on: 'Connected', liveState: 'Actuator supply state', noReading: '—',
    powerOn: 'Connect battery', powerOff: 'Cut battery', switched: 'Battery switch updated.',
    undervoltage: 'Undervoltage cutoff latched. Check power and restart.', depleted: 'Capacity depleted. Restart to restore initial charge.',
    load: 'External load', loadNow: 'Current load', clearLoad: 'Clear load', loadSet: 'Joint load updated.',
    routedDevice: 'Device instance', noDevice: 'No available devices', disconnect: 'Disconnect device', connect: 'Reconnect device', stateChanged: 'Device state updated.',
    turnOffOutput: 'Disable PWM output', turnOnOutput: 'Enable PWM output', setVcc: 'Set VCC', setVPlus: 'Set V+',
    managedSupply: 'Adjust this battery or rail supply in the power section.', enable: 'Drive enabled', signalOnly: 'Signal present · load supply disconnected',
    staticHigh: 'Constant high', dcStates: {
      forward: 'Forward input', reverse: 'Reverse input', coast: 'Coasting', 'invalid-frequency': 'PWM frequency out of range',
      'conflicting-direction': 'Conflicting direction inputs',
    },
    draft: 'Parameters and JSON', resetDraft: 'Reload applied configuration', json: 'System JSON', parameter: 'Parameter object',
    noParameters: 'The draft has no editable parameter objects.', applyFields: 'Write to draft', draftChanged: 'Parameters saved to the draft. Validate before applying.',
    address: 'I²C address (hex)', capacity: 'Capacity (Ah)', resistance: 'Resistance (Ω)', cutoff: 'Undervoltage cutoff (V)',
    soc: 'Initial charge (%)', friction: 'Friction torque (N·m)', damping: 'Damping (N·m·s/rad)',
    view: 'Expand 3D scene', orbit: 'Oblique', top: 'Top', resetView: 'Recenter', liveView: 'Simulated pose',
    preview: 'Initial configuration preview', noView: 'Configure mechanics to see its scene.', noWebgl: '3D view is unavailable. System readings remain available.',
    mounts: 'Mechanical mounts', mountHelp: 'Parametric controller and accessory shapes follow their parent bodies.',
    mountController: 'Controller', mountAccessory: 'Accessory', mountCollision: 'Collision enabled', mountVisual: 'Visual geometry',
    actuatorPlant: 'Load the mechanical example or add structure, a revolute joint and a PCA9685 to the draft first.',
    actuatorPreset: 'This actuator preset is unavailable.',
    actuatorMoved: 'The project or system draft changed. Close this dialog and select the model again.',
    actuatorDraft: 'The validated actuator is in the draft. Select Apply system to use it.',
  },
};

const isSystem = value => value?.type === 'aiesp-system' && value.version === 1;
const systemFrom = value => [value, value?.spec, value?.value, value?.value?.spec].find(isSystem) ?? null;
const serialize = value => value ? JSON.stringify(value, null, 2) : '';
const list = value => Array.isArray(value) ? value.filter(item => item && typeof item === 'object') : [];
const hexAddress = value => Number.isInteger(value) ? `0x${value.toString(16).padStart(2, '0')}` : '—';
const degrees = radians => Number.isFinite(radians) ? radians * 180 / Math.PI : null;
const numeric = (value, digits, unit = '') => Number.isFinite(value) ? `${value.toFixed(digits)}${unit}` : '—';

function makeViewer({THREE, createProductSceneBinding, viewport, labels, onPick, onOrbit, onOffscreen, describe}) {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffffb, 0x83978c, 2.15));
  const key = new THREE.DirectionalLight(0xfff8e9, 2);
  key.position.set(2, 4, 3);
  scene.add(key);
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'low-power'});
  renderer.setClearColor('#edf3ef');
  const canvas=renderer.domElement;
  canvas.style.touchAction='none';
  const ground=new THREE.GridHelper(2,80,0x94aaa2,0xc4d3ce);
  ground.position.y=.0005;
  scene.add(ground);
  const markers=createMotionMarkers(THREE),{pivot,outline}=markers;
  const picker=new THREE.Raycaster();
  renderer.setPixelRatio(Math.min(viewport.ownerDocument.defaultView.devicePixelRatio || 1, 2));
  renderer.domElement.setAttribute('aria-label', labels.view);
  viewport.prepend(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
  const center = new THREE.Vector3();
  const bounds = new THREE.Box3();
  const corner = new THREE.Vector3();
  let cameraDistance = 0.5;
  let canvasWidth = 0;
  let canvasHeight = 0;
  let side='orbit',azimuth=.58,elevation=.37,zoom=1,drag=null,focused=null,focusedBody=null;
  const pan=new THREE.Vector3(),lastPivot=new THREE.Vector3(),shift=new THREE.Vector3();
  let follow=false;
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  let binding;
  let configuration;
  let sourceText;
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  let targets = [], outside = null;
  function checkVisibility() {
    if (!targets.length && !outside) return;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Following one joint intentionally leaves the rest of the bench behind.
    const missing = targets.find(({joint, mesh}) => (!follow || joint.id === focused) && !frustum.intersectsObject(mesh));
    const next = missing?.joint ?? null;
    if (next !== outside) { outside = next; onOffscreen(next); }
  }

  function render() {
    const {clientWidth: width, clientHeight: height} = viewport;
    if (!binding || !width || !height) return;
    const aspect = width / height;
    let span = 0.06;
    for (const x of [bounds.min.x, bounds.max.x]) {
      for (const y of [bounds.min.y, bounds.max.y]) {
        for (const z of [bounds.min.z, bounds.max.z]) {
          corner.set(x, y, z).add(pan).applyMatrix4(camera.matrixWorldInverse);
          span = Math.max(span, Math.abs(corner.x) / aspect, Math.abs(corner.y));
        }
      }
    }
    span *= 1.23/zoom;
    camera.left = -span * aspect;
    camera.right = span * aspect;
    camera.top = span;
    camera.bottom = -span;
    camera.updateProjectionMatrix();
    if (width !== canvasWidth || height !== canvasHeight) {
      renderer.setSize(width, height, false);
      canvasWidth = width;
      canvasHeight = height;
    }
    renderer.render(scene, camera);
    checkVisibility();
  }

  function positionCamera() {
    camera.up.set(0, side === 'top' ? 0 : 1, side === 'top' ? -1 : 0);
    const eye=side==='top'?[0,1,0]:[Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation)];
    const target=center.clone().add(pan);
    camera.position.set(...eye).multiplyScalar(cameraDistance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    render();
  }

  function recenter() {
    if (!binding) return;
    bounds.makeEmpty();
    binding.group.updateMatrixWorld(true);
    const tracked=follow && pivot.parent && configuration.joints.find(joint=>joint.id===focused);
    const joints=tracked?[tracked]:configuration.joints;
    // Include supports connected to moving parts, but not a large, unrelated floor.
    const connected=new Set(joints.flatMap(joint=>[joint.parentId,joint.childId]));
    for (const body of configuration.bodies) {
      if (connected.has(body.id) || (!tracked && body.kind==='dynamic')) bounds.expandByObject(binding.group.getObjectByName(body.id));
    }
    if (tracked) pivot.getWorldPosition(lastPivot);
    // Allow a servo arm to sweep through its range without a moving zoom level.
    const joint=joints.length===1 && joints[0];
    if (joint?.limitsRad && joint.kind==='revolute') {
      const child=binding.group.getObjectByName(joint.childId);
      const axis=new THREE.Vector3(...joint.axis).applyQuaternion(binding.group.getObjectByName(joint.parentId).quaternion).normalize();
      const anchor=child.localToWorld(new THREE.Vector3(...(joint.childAnchorM??[0,0,0])));
      const box=new THREE.Box3().setFromObject(child,true);
      const extent=new THREE.Vector3(...axis.toArray().map(v=>Math.sqrt(Math.max(0,1-v*v))));
      for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
        const point=corner.set(x,y,z);
        const pole=anchor.clone().addScaledVector(axis,point.clone().sub(anchor).dot(axis));
        const radius=pole.distanceTo(point);
        bounds.expandByPoint(pole.clone().addScaledVector(extent,radius));
        bounds.expandByPoint(pole.addScaledVector(extent,-radius));
      }
    }
    if (bounds.isEmpty()) bounds.setFromObject(binding.group);
    frameBounds();
  }

  function frameBounds(){
    zoom=1;pan.set(0,0,0);
    bounds.getCenter(center);
    cameraDistance=Math.max(.5,bounds.getBoundingSphere(new THREE.Sphere()).radius*2.8);
    camera.far=Math.max(120,cameraDistance*4);
    ground.position.x=center.x;ground.position.z=center.z;
    positionCamera();
  }

  function selectObject(id,bodyId,locate){
    if(!binding||focused===id&&focusedBody===bodyId&&!locate)return;
    focused=id;focusedBody=bodyId;
    markers.select(binding.group,configuration.joints.find(item=>item.id===id),bodyId);
    if(follow){recenter();return;}
    const part=outline.parent??pivot.parent?.children[0];
    if(part){
      // Keep the current framing unless a new target is off screen or the
      // user explicitly asks to locate it. Exclude the markers themselves.
      if(!part.geometry.boundingBox)part.geometry.computeBoundingBox();
      const box=part.geometry.boundingBox.clone().applyMatrix4(part.matrixWorld);
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if(locate||!frustum.intersectsBox(box)){bounds.copy(box);frameBounds();return;}
    }
    render();
  }
  function pick(event){
    const r=canvas.getBoundingClientRect();
    picker.setFromCamera({x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height},camera);
    let body=picker.intersectObject(binding.group,true)[0]?.object;
    while(body?.parent&&body.parent!==binding.group)body=body.parent;
    return body?{kind:'body',id:body.name}:null;
  }
  function resizeZoom(ratio){
    zoom=clamp(zoom*ratio,.25,14);render();
  }
  canvas.addEventListener('wheel',event=>{
    event.preventDefault();resizeZoom(Math.exp(-clamp(event.deltaY,-180,180)*.002));
  },{passive:false});
  canvas.addEventListener('pointerdown',event=>{
    if(event.button!==0||!binding)return;
    canvas.style.cursor='';canvas.title='';
    canvas.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,pan:event.shiftKey,moved:false};
  });
  canvas.addEventListener('pointermove',event=>{
    if(!drag&&binding&&event.pointerType!=='touch'){
      const item=pick(event);
      canvas.title=item?describe(motionTarget(configuration,item,focused)):'';
      canvas.style.cursor=item?'pointer':'';
      return;
    }
    if(!drag||event.pointerId!==drag.id)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<3)return;
    drag.x=event.clientX;drag.y=event.clientY;drag.moved=true;
    if(drag.pan){
      const metres=(camera.top-camera.bottom)/Math.max(1,canvas.clientHeight);
      pan.add(new THREE.Vector3(-dx*metres,dy*metres,0).applyQuaternion(camera.quaternion));
    }else{
      if(side==='top'){elevation=Math.PI/2-.02;azimuth=0;}
      if(side!=='orbit')onOrbit?.();
      side='orbit';azimuth-=dx*.008;elevation=clamp(elevation+dy*.008,-1.54,1.54);
    }
    positionCamera();
  });
  canvas.addEventListener('pointerup',event=>{
    if(event.pointerId!==drag?.id)return;
    const click=!drag.moved;drag=null;
    if(!click||!binding)return;
    const item=pick(event);
    if(item)onPick?.(item);
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  canvas.addEventListener('dblclick',recenter);
  const observer = new ResizeObserver(render);
  observer.observe(viewport);
  return {
    update(spec, text, snapshot) {
      if (text !== sourceText) {
        markers.clear();focused=focusedBody=null;
        binding?.dispose();
        binding = null;
        sourceText = null;
        binding = createProductSceneBinding(THREE, spec);
        configuration = spec;
        targets = spec.joints.filter(joint => joint.kind === 'revolute')
          .map(joint => ({joint, mesh:binding.group.getObjectByName(joint.childId)?.children[0]}))
          .filter(({mesh}) => mesh?.isMesh);
        sourceText = text;
        scene.add(binding.group);
        if (snapshot) binding.update(snapshot);
        recenter();
        return;
      }
      if (snapshot) binding.update(snapshot);
      if (snapshot && follow && pivot.parent) {
        pivot.getWorldPosition(shift).sub(lastPivot);
        if (shift.lengthSq()>1e-16) {
          center.add(shift);bounds.translate(shift);lastPivot.add(shift);
          positionCamera();
          return;
        }
      }
      render();
    },
    setView(next) {
      side=next;pan.set(0,0,0);
      azimuth=next==='front'?0:.58;elevation=next==='front'?0:.37;
      positionCamera();
    },
    followJoint(enabled){if(follow!==enabled){follow=enabled;recenter();}},
    zoom:resizeZoom,selectObject,
    recenter,
    dispose() {
      observer.disconnect();
      markers.dispose();
      ground.geometry.dispose();ground.material.dispose();
      binding?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

export function mountProductSystemPanel({container, api, project, execute, controllerId, draftStore, motion, showPanel, onJointSignal, onJointPick, onMotionPick, attachCommands, onCopyBench, partsForBody, locatePart, onPeripheral=()=>{}, onTest, onSignal, getCatalog=()=>({}), onError = () => {}, locale = 'zh-CN'}) {
  if (!container || typeof api?.subscribe !== 'function' || typeof project?.get !== 'function' || typeof execute !== 'function') {
    throw new TypeError('The product system panel needs a project, runtime and command dispatcher.');
  }
  const doc = container.ownerDocument;
  const win = doc.defaultView;
  const t = locale?.startsWith('en') ? messages.en : messages.zh;
  const tr=(zh,en)=>t===messages.zh?zh:en;
  const labelPrefix = `ps-${win.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
  let labelSequence = 0;
  const element = (name, cls, content) => {
    const el = doc.createElement(name);
    if (cls) el.className = cls;
    if (content !== undefined) el.textContent = content;
    return el;
  };
  const line = (text, cls = 'ps-hint') => element('p', cls, text);
  const row = (...children) => {
    const el = element('div', 'ps-actions');
    el.append(...children);
    return el;
  };
  const button = (text, handler, primary = false) => {
    const el = element('button', primary ? 'ps-button ps-primary' : 'ps-button', text);
    el.type = 'button';
    el.addEventListener('click', handler);
    return el;
  };
  const details = title => {
    const el = element('details', 'ps-details');
    el.append(element('summary', '', title));
    return el;
  };
  const label = (text, control) => {
    const el = element('label', 'ps-field');
    const caption = element('span', '', text);
    caption.id = `${labelPrefix}-${++labelSequence}`;
    control.setAttribute('aria-labelledby', caption.id);
    el.append(caption, control);
    return el;
  };
  const numberInput = (min, max, step) => {
    const el = element('input');
    Object.assign(el, {type: 'number', min, max, step, inputMode: 'decimal'});
    return el;
  };
  const target = data => controllerId === undefined ? data : {...data, controllerId};
  const range = (title, unit, min, max, step, digits, submit) => {
    const input = element('input');
    Object.assign(input, {type:'range', min, max, step, disabled:true});
    const precise = numberInput(min, max, step);
    precise.required = true;
    precise.disabled = true;
    precise.className = 'ps-range-number';
    precise.setAttribute('aria-label', `${title} · ${t.precise} (${unit})`);
    const field = element('div', 'ps-field ps-range');
    const caption = element('span', '', title);
    caption.id = `${labelPrefix}-${++labelSequence}`;
    input.setAttribute('aria-labelledby', caption.id);
    field.append(caption, input);
    const output = element('output', 'ps-range-value');
    output.setAttribute('aria-hidden', 'true');
    const heading = element('span', 'ps-range-heading');
    heading.append(field.firstChild, output);
    field.prepend(heading);
    const track = element('span', 'ps-range-track');
    input.replaceWith(track);
    track.append(input, precise);
    const bounds = element('span', 'ps-range-bounds');
    bounds.setAttribute('aria-hidden', 'true');
    const upper = element('span');
    bounds.append(element('span', '', String(min)), upper);
    field.append(bounds);
    let key = null;
    let version = 0;
    let editing = false;
    const paint = value => {
      const text = numeric(value, digits, ' '+unit);
      if (output.value !== text) output.value = text;
      if (input.getAttribute('aria-valuetext') !== text) input.setAttribute('aria-valuetext', text);
    };
    input.addEventListener('input', () => {
      editing = true;
      version++;
      precise.value = input.value;
      paint(input.valueAsNumber);
    });
    input.addEventListener('pointercancel', () => {
      editing = false;
      drawRuntime();
    });
    const commit = () => {
      if (!editing || input.disabled || !key) return;
      const submitted = version;
      submit(key, input.valueAsNumber, () => {
        if (version === submitted) editing = false;
        drawRuntime();
      });
    };
    input.addEventListener('change', commit);
    precise.addEventListener('input', () => {
      editing = true;
      version++;
      if (precise.validity.valid && Number.isFinite(precise.valueAsNumber)) {
        input.value = precise.value;
        paint(input.valueAsNumber);
      }
    });
    precise.addEventListener('change', () => {
      if (precise.disabled || !precise.reportValidity() || !Number.isFinite(precise.valueAsNumber)) return;
      input.value = precise.value;
      commit();
    });
    precise.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      editing = false;
      version++;
      drawRuntime();
    });
    const set = (nextKey, value, limit = max) => {
      if (key !== nextKey) {
        key = nextKey;
        version++;
        editing = false;
      }
      if (input.max !== String(limit)) input.max = limit;
      if (precise.max !== String(limit)) precise.max = limit;
      if (upper.textContent !== String(limit)) upper.textContent = limit;
      input.disabled = !key;
      precise.disabled = !key;
      if (!editing) {
        if (Number.isFinite(value) && input.valueAsNumber !== value) input.value = value;
        precise.value = Number.isFinite(value) ? Number(value.toFixed(digits)).toString() : '';
        paint(value);
      }
    };
    return {field, set, reset() { version++; editing = false; }};
  };
  const select = () => element('select');
  const styleUrl = new URL('./system-panel.css', import.meta.url).href;
  let stylesheet=[...doc.head.querySelectorAll('link[rel="stylesheet"]')].find(link=>link.href===styleUrl);
  if (!stylesheet && ![...doc.styleSheets].some(sheet => sheet.href === styleUrl)) {
    stylesheet = element('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = styleUrl;
    doc.head.append(stylesheet);
  }

  const shell = element('section', 'product-system-panel');
  shell.setAttribute('aria-label', t.title);
  const header = element('header', 'ps-heading');
  const badge = element('span', 'ps-badge', t.noSystem);
  header.append(element('h3', '', t.title), badge);
  const status = line('', 'ps-status');
  status.setAttribute('role', 'status');
  const configuration = details(t.draft);
  const parameter = select();
  const parameterFields = element('div', 'ps-field-grid');
  const parameterBox = element('div', 'ps-parameters');
  const editor = element('textarea', 'ps-json');
  editor.rows = 9;
  editor.spellcheck = false;
  editor.maxLength = 180_000;
  editor.wrap = 'off';
  editor.dataset.systemJson = '';
  const connections = details(t.topology);
  connections.classList.add('ps-connections');
  const connectionMount = element('div', 'ps-project-connections');
  let connectionDiagram;
  const connectionTitle = connections.querySelector('summary');
  connections.append(connectionMount);

  const metrics = element('dl', 'ps-meter-grid');
  const meter = title => {
    const item = element('div');
    const value = element('dd', '', t.noReading);
    item.append(element('dt', '', title), value);
    metrics.append(item);
    return value;
  };
  const batteryVoltage = meter(t.voltage), batteryCurrent = meter(t.current), batteryCharge = meter(t.charge), time = meter(t.time);
  const runtime = details(t.runtime);
  runtime.open = true;
  const runtimeNote = line(t.waiting);
  const liveBody = element('div', 'ps-runtime');
  const batteryControl = element('div', 'ps-control ps-power-control');
  const supplyState = line('');
  const joints = select();
  const load = range(t.load, 'N·m', -MAX_EXTERNAL_JOINT_TORQUE_NM, MAX_EXTERNAL_JOINT_TORQUE_NM, .001, 3, changeLoad);
  const jointState = element('div', 'ps-joint-state');
  const jointBox = element('div', 'ps-control');
  const jointReadings = line('');
  const sensorReadings = line('');
  const feedbackLoad = line('');
  jointState.append(jointReadings, sensorReadings, feedbackLoad);
  const faultBox = element('div', 'ps-control');
  const devices = select();
  const liveDevice = line('');
  const vcc = range(t.setVcc, 'V', 0, LOGIC_VOLTAGE_LIMIT_V, .05, 2,
    (id, value, settled) => queueDeviceVoltage(id, 'logicVoltageV', value, settled));
  const vplus = range(t.setVPlus, 'V', 0, SERVO_VOLTAGE_LIMIT_V, .1, 2, (id, value, settled) => {
    const device = runtimeDevices().find(item => item.instanceId === id);
    if (device) queueDeviceVoltage(id, device.kind === 'roller485-lite' ? 'supplyVoltageV' : 'servoVoltageV', value, settled);
    else settled();
  });
  const managedSupply = line(t.managedSupply);
  const pwms = element('ul', 'ps-pwm-list');
  const view = details(t.view);
  const viewport = element('div', 'ps-viewport');
  const viewState = element('p', 'ps-view-state', t.noView);
  viewport.append(viewState);
  const mountLegend = element('section', 'ps-mount-legend');
  const mountList = element('ul', 'ps-pwm-list');
  mountLegend.setAttribute('aria-label', t.mounts);
  mountLegend.append(line(t.mountHelp), mountList);
  mountLegend.hidden = true;

  let disposed = false;
  let scope = 0;
  let eventSerial = 0;
  let busy = false;
  let projectId;
  let originalBench = false, singleController = true;
  let appliedSpec;
  let appliedText;
  let draftSpec = null;
  let dirty = false;
  let system = null;
  let frame = 0;
  let cameraMode = 'orbit';
  let viewEpoch = 0;
  let viewImport;
  let viewer;
  let viewFailed = false;
  let displayedMountSpec;
  let choices = [];
  let pendingFields = [];
  let lastPwmText = '';
  let actuatorDialog;
  const drafts = draftStore??new Map();
  const draftKey=()=>JSON.stringify([projectId,controllerId]);
  let inspectedId=null,requestedJoint=null;
  let motionSelection=null,locateSelection=false;
  const visiblePlant=()=>system?.plant&&appliedSpec?.plant?appliedSpec.plant:(draftSpec??appliedSpec)?.plant;
  function clearMotionSelection(){motionSelection=null;locateSelection=false;}
  const routeSummary=element('div','ps-route-summary');
  routeSummary.tabIndex=-1;
  routeSummary.setAttribute('role','group');
  routeSummary.setAttribute('aria-label',tr('驱动与供电','Drive and power'));
  const routeLabel=element('strong','ps-route-title');
  const linkedParts=element('div','ps-route-links'),modelParts=element('div','ps-route-links');
  const powerPath=line('');
  const noRuntime=line('');
  const testRoute=button(tr('测试此外设','Test peripheral'),()=>onTest?.(devices.value));
  const signalRoute=button(tr('查看信号','View signals'),()=>onSignal?.(devices.value));
  const routeActions=element('div','ps-actions');routeActions.append(signalRoute,testRoute);
  routeSummary.append(routeLabel,routeActions,powerPath,modelParts,linkedParts,noRuntime);
  let traceKey='',currentTrace;
  function rememberDraft(){
    if(projectId===undefined||!dirty)return;
    if(drafts.size>=16)drafts.delete(drafts.keys().next().value);
    drafts.set(draftKey(),{text:editor.value,spec:draftSpec,baseline:appliedText});
  }
  const rangeCommands = new Map();

  function announce(text, error = false) {
    status.textContent = text;
    status.classList.toggle('ps-error', error);
  }

  function setOptions(control, entries, empty) {
    const keys = JSON.stringify(entries);
    if (control.dataset.options === keys) return;
    const before = control.value;
    control.dataset.options = keys;
    const options = entries.length ? entries : [['', empty]];
    control.replaceChildren(...options.map(([key, label]) => {
      const option = element('option', '', label);
      option.value = key;
      return option;
    }));
    if (options.some(([key]) => key === before)) control.value = before;
  }

  function parseDraft() {
    try {
      const parsed = JSON.parse(editor.value);
      if (!isSystem(parsed)) throw new Error(t.invalidJson);
      editor.removeAttribute('aria-invalid');
      return parsed;
    } catch (error) {
      editor.setAttribute('aria-invalid', 'true');
      throw new Error(error instanceof SyntaxError ? `${t.invalidJson} ${error.message}` : t.invalidJson);
    }
  }

  function replaceDraft(spec, nextDirty = serialize(spec) !== appliedText) {
    clearMotionSelection();
    editor.value = serialize(spec);
    editor.removeAttribute('aria-invalid');
    draftSpec = spec;
    dirty = nextDirty;
    drawConnections();
    drawParameterChoices();
    drawRuntime();
  }

  function loadProject(next) {
    const identity = next?.projectId;
    const spec = systemFrom(next?.system);
    const text = serialize(spec);
    singleController = !(next?.controllers?.targets?.length > 1);
    if (onCopyBench && (identity !== projectId || appliedText !== text)) {
      originalBench = isOriginalWheelBench(spec?.plant);
    }
    if (identity !== projectId) {
      actuatorDialog?.close();
      rememberDraft();
      inspectedId=requestedJoint=null;
      suggestedJoint=false;
      scope++;
      eventSerial++;
      busy = false;
      system = null;
      rangeCommands.clear();
      projectId = identity;
      appliedSpec = spec;
      appliedText = text;
      const saved = drafts.get(draftKey());
      drafts.delete(draftKey());
      replaceDraft(saved ? saved.spec : spec, !!saved);
      if (saved){editor.value=saved.text;syncControls();}
      announce(saved&&saved.baseline!==text?t.changedElsewhere:'');
      return;
    }
    if (appliedText === text) { syncLegacyNotice(); return; }
    appliedSpec = spec;
    appliedText = text;
    if (dirty) {
      if (!busy) announce(t.changedElsewhere);
      drawRuntime();
    } else replaceDraft(spec, false);
  }

  async function perform(name, args, after, message, settled) {
    if (busy || disposed) return;
    const owner = scope;
    try {
      busy = true;
      announce(t.checking);
      syncControls();
      const data = typeof args === 'function' ? args() : args;
      const result = await execute(name, target(data));
      if (disposed || scope !== owner) return;
      after?.(result, data);
      announce(message);
    } catch (error) {
      if (disposed || scope !== owner) return;
      announce(error?.message ?? String(error), true);
      onError(error);
    } finally {
      if (!disposed && scope === owner) {
        busy = false;
        settled?.();
        syncControls();
        runNextRangeCommand();
      }
    }
  }

  async function configureActuator(presetId) {
    if (disposed || busy) return false;
    if (actuatorDialog) return true;
    const source = editor.value;
    const baseline = appliedText;
    const owner = scope;
    try {
      const preset = listActuatorPresets({locale}).find(item => item.id === presetId);
      if (!preset) throw new Error(t.actuatorPreset);
      const requireCurrentDraft = () => {
        if (disposed || scope !== owner || editor.value !== source || appliedText !== baseline) throw new Error(t.actuatorMoved);
      };
      let spec = source.trim() ? parseDraft() : null;
      const starter = !spec && !appliedSpec && !dirty;
      if (starter) {
        const example = await execute('system_example', target({mechanics:true,actuatorPreset:presetId}));
        if (disposed || scope !== owner || actuatorDialog) return false;
        requireCurrentDraft();
        spec = systemFrom(example);
        // Only the proposal is unbound. Cancel leaves both the draft and the project untouched.
        if (spec?.plant) spec = {...spec,plant:{...spec.plant,actuators:[]}};
      }
      if (!spec?.plant) throw new Error(t.actuatorPlant);
      let saved = false;
      actuatorDialog = openActuatorBindingDialog({
        doc, locale, spec, preset, starter,
        onClose() {
          actuatorDialog = undefined;
          if (saved && !disposed) apply.focus();
        },
        async validate(next, signal) {
          requireCurrentDraft();
          const context = project.getContext?.();
          const result = await execute('system_validate', target({spec: next}), {context, signal});
          signal.throwIfAborted();
          requireCurrentDraft();
          replaceDraft(systemFrom(result) ?? next);
          announce(t.actuatorDraft);
          saved = true;
        },
      });
      return true;
    } catch (error) {
      if (!disposed && scope === owner) announce(error.message, true);
      return false;
    }
  }

  function sample(mechanics) {
    return perform('system_example', {mechanics}, value => {
      const spec = systemFrom(value);
      if (!spec) throw new Error(t.sampleMissing);
      replaceDraft(spec);
    }, t.sampleReady);
  }

  const mechanicalSample = button(t.mechanical, () => sample(true));
  const electronicSample = button(t.electronic, () => sample(false));
  const validate = button(t.check, () => perform('system_validate', () => ({spec: parseDraft()}),
    (value, args) => replaceDraft(systemFrom(value) ?? args.spec), t.checked));
  const apply = button(t.apply, () => perform('system_apply', () => ({spec: parseDraft()}),
    (value, args) => replaceDraft(systemFrom(project.get().system) ?? systemFrom(value) ?? args.spec, false), t.applied), true);
  const remove = button(t.remove, () => perform('system_apply', {spec: null}, () => replaceDraft(null, false), t.removed));
  const resetDraft = button(t.resetDraft, () => { replaceDraft(appliedSpec, false); announce(''); });
  const writeFields = button(t.applyFields, writeParameters);

  const togglePower = button(t.powerOff, () => perform('system_environment', () => {
    if (!system?.plant) throw new Error(t.waiting);
    return {powerEnabled: !system.plant.environment.powerEnabled};
  }, readResult, t.switched));
  const english=locale?.startsWith('en');
  const powerChannels=element('select');
  const channelState=element('output','ps-hint');
  const powerControl=details(english?'Battery packs and rails':'分组电池与电源轨');
  const switchChannel=button(t.powerOff,()=>perform('system_environment',()=>{
    const item=powerItems().find(entry=>entry.key===powerChannels.value);
    if (!item) throw new Error(t.waiting);
    return {[item.field]:{[item.id]:!item.closed}};
  },readResult,t.switched));
  powerControl.append(label(english?'Power circuit':'电源回路',powerChannels),channelState,row(switchChannel));
  powerChannels.addEventListener('change',()=>updatePowerControl());
  function powerItems() {
    const plant=system?.plant;
    const packs=list(plant?.power?.packs).map(pack=>({...pack,key:`pack:${pack.id}`,field:'packEnabled',closed:pack.connected}));
    const rails=list(plant?.power?.rails).map(rail=>({...rail,key:`rail:${rail.id}`,field:'railEnabled',
      closed:plant.environment.railEnabled[rail.id]!==false}));
    return [...packs,...rails];
  }
  function updatePowerControl() {
    const items=powerItems();
    powerControl.hidden=!items.length;
    setOptions(powerChannels,items.map(item=>[item.key,item.id]),t.waiting);
    const item=items.find(entry=>entry.key===powerChannels.value);
    channelState.textContent=item ? `${item.enabled?t.on:t.off} · ${numeric(item.voltageV,2,' V')} · ${numeric(item.currentA,3,' A')}` : '';
    switchChannel.disabled=busy || !item;
    switchChannel.textContent=item?.closed ? t.powerOff : t.powerOn;
  }
  const clearLoad = button(t.clearLoad, () => {
    load.reset();
    changeLoad(joints.value, 0);
  });
  const toggleConnection = button(t.disconnect, () => deviceChange({connected: !selectedDevice()?.connected}));
  const toggleOutput = button(t.turnOffOutput, () => deviceChange({outputEnabled: !selectedDevice()?.outputEnabled}));
  const oblique = button(t.orbit, () => setView('orbit'));
  const bird = button(t.top, () => setView('top'));
  const recenter = button(t.resetView, () => viewer?.recenter());
  const front=button(tr('正面','Front'),()=>setView('front'));
  const enlarge=button('+',()=>viewer?.zoom(1.3)),shrink=button('−',()=>viewer?.zoom(1/1.3));
  enlarge.setAttribute('aria-label',tr('放大机构','Zoom in on mechanism'));
  shrink.setAttribute('aria-label',tr('缩小机构','Zoom out from mechanism'));
  const track=button(tr('跟随关节','Follow joint'),()=>{
    const enabled=track.getAttribute('aria-pressed')!=='true';
    track.setAttribute('aria-pressed',String(enabled));
    viewer?.followJoint(enabled);
  });
  track.setAttribute('aria-pressed','false');
  const isWheel = joint => joint.id === 'axle' && joint.childId === 'wheel';
  const jointLabel = joint => isWheel(joint) ? tr('车轮 · axle','Wheel · axle') :
    joint.id === 'tilt' && joint.childId === 'lever' ? tr('舵臂 · tilt','Servo arm · tilt') : joint.id;
  const locate = button('', () => {
    const id = locate.dataset.jointId;
    if (!id || !viewer) return;
    selectMotionJoint(id);
    track.setAttribute('aria-pressed','true');
    viewer.followJoint(true);
    viewer.recenter();
    track.focus({preventScroll:true});
  }, true);
  locate.classList.add('ps-locate-joint');
  locate.hidden = true;
  viewport.append(locate);
  function showOffscreen(joint) {
    locate.hidden = !joint;
    locate.dataset.jointId = joint?.id ?? '';
    if (!joint) return;
    const name = isWheel(joint) ? tr('车轮','wheel') : jointLabel(joint);
    locate.textContent = tr('找回并跟随','Find and follow ') + name;
    locate.title = tr('部件已离开画面。点击后居中并跟随，再按“跟随关节”退出。',
      'Part outside view. Center and follow it, then toggle Follow joint to exit.');
  }
  const viewControls=row(front,oblique,bird,shrink,enlarge,track,recenter);
  const motionBox=element('div','product-system-panel ps-motion');
  const motionJoint=select(),relation=element('strong'),motionValues=element('output');
  const motionHint=element('div','ps-motion-hint',tr('点选部件 · 拖动旋转 · Shift 平移 · 滚轮缩放','Pick a part · Drag to orbit · Shift to pan · Scroll to zoom'));
  motionJoint.setAttribute('aria-label',tr('运动关节','Moving joint'));
  const openMechanics=button(tr('驱动与供电','Drive and power'),()=>showPanel?.('mechanics'));
  const showCurve=button(tr('关节曲线','Joint graph'),()=>onJointSignal?.(motionJoint.value));
  const motionInfo=element('div','ps-motion-info');
  const commandBar=attachCommands?.(motionBox);
  motionInfo.append(motionJoint,relation,openMechanics,showCurve);
  const legacyNotice=element('div','ps-legacy-notice');
  const copyBench=button(tr('创建限位副本','Create guarded copy'),()=>onCopyBench?.(projectId));
  legacyNotice.append(element('span','',tr('旧版台面没有挡块，持续转轮可能滑落。副本沿用源码和固件，原项目及设备存储不变。',
    'This track has no end stops. A copy keeps your code and firmware and leaves the original project and storage intact.')),copyBench);
  legacyNotice.hidden=true;
  const motionReadings=element('div','ps-motion-readings');
  motionReadings.append(motionValues,motionHint);
  let detached=false,suggestedJoint=false;
  function describe({bodyId,jointId}){
    return [bodyId&&tr('刚体 ','Body ')+bodyId,jointId&&tr('关节 ','Joint ')+jointId].filter(Boolean).join(' · ');
  }
  function selectMotionObject(item,{locate=false,notify=true}={}){
    const plant=visiblePlant(),draft=dirty&&!system?.plant&&plant===draftSpec?.plant;
    if(disposed||item.source&&item.source!==(draft?'draft':'saved'))return false;
    const selection=motionTarget(plant,item,motionJoint.value);
    if(!selection)return false;
    const {jointId}=selection;
    motionSelection={...selection,plant};locateSelection=locate;
    motionJoint.value=jointId??'';
    if(draft){
      drawView();
    }else{
      requestedJoint=jointId;
      inspectedId=jointPeripheral(appliedSpec,jointId,devices.value);
      if(!inspectedId)devices.selectedIndex=-1;
      drawRuntime();
      onPeripheral(inspectedId);
      if(jointId)onJointPick?.(jointId);
    }
    if(notify){
      if(!draft)onMotionPick?.(item);
      if(connections.open&&draft===dirty)connectionDiagram?.focus({controllerId:controllerId??'primary',...item});
    }
    return true;
  }
  const selectMotionJoint=id=>selectMotionObject({kind:'joint',id});
  motionJoint.addEventListener('change',()=>selectMotionJoint(motionJoint.value));
  function layoutView(){
    const visible=!!(motion&&motion.clientWidth&&motion.clientHeight);
    if(disposed||detached===visible)return;
    detached=visible;view.hidden=visible;
    if(visible){
      motionBox.replaceChildren(motionInfo,legacyNotice,viewControls,viewport,motionReadings);
      if(commandBar)motionBox.append(commandBar.element);
      motion.replaceChildren(motionBox);
      viewFailed=false;drawView();
    }else{
      view.insertBefore(viewControls,mountLegend);view.insertBefore(viewport,mountLegend);
      if(!view.open)releaseView();
    }
  }
  const motionObserver=motion&&new win.ResizeObserver(layoutView);
  if(motionObserver)motionObserver.observe(motion);
  function updateMotion(spec,live){
    const movable=list(spec?.joints).filter(joint=>joint.kind==='revolute');
    setOptions(motionJoint,movable.map(joint=>[joint.id,jointLabel(joint)]),tr('无转动关节','No revolute joint'));
    const chosen=motionSelection?motionSelection.jointId:requestedJoint??selectedJoint()?.id;
    if(motionSelection&&!chosen)motionJoint.selectedIndex=-1;
    else if(chosen&&movable.some(joint=>joint.id===chosen))motionJoint.value=chosen;
    const joint=movable.find(item=>item.id===motionJoint.value);
    showCurve.disabled=!onJointSignal||!joint||!appliedSpec?.plant?.joints.some(item=>item.id===joint.id);
    if(!suggestedJoint&&!showCurve.disabled){
      suggestedJoint=true;
      onJointPick?.(joint.id,{initial:true});
    }
    showCurve.title=live?'':tr('启动固件后开始采样','Sampling starts when firmware runs');
    motionJoint.disabled=!movable.length;
    relation.textContent=joint?joint.parentId+' → '+joint.childId:motionSelection?.bodyId?
      describe(motionSelection):tr('请先配置机械结构','Configure a mechanism first');
    const actual=live?.joints.find(item=>item.id===joint?.id);
    const actuator=live?.actuators.find(item=>item.jointId===joint?.id);
    const encoder=live?.sensors.find(item=>item.jointId===joint?.id&&item.valid);
    const readings=actual?[
      t.measured+' '+numeric(degrees(actual.angleRad),1,'°'),
      Number.isFinite(actuator?.targetAngleRad)?t.target+' '+numeric(degrees(actuator.targetAngleRad),1,'°'):null,
      t.speed+' '+numeric(actual.speedRadS,2,' rad/s'),
      Number.isFinite(actuator?.targetSpeedRadS)?tr('目标角速度','Target speed')+' '+numeric(actuator.targetSpeedRadS,2,' rad/s'):null,
      encoder?encoder.instanceId+' '+numeric(degrees(encoder.angleRad),1,'°'):null,
    ]:[motionSelection&&!joint?tr('未选中转动关节。','No revolute joint selected.'):
      spec?tr('启动固件后可查看实时角度和速度。','Run the firmware for live angles and speeds.'):t.noView];
    motionValues.textContent=readings.filter(Boolean).join('   ·   ');
    motionValues.dataset.jointId=joint?.id??'';
    return joint?.id;
  }
  oblique.setAttribute('aria-pressed', 'true');
  bird.setAttribute('aria-pressed', 'false');

  parameterBox.append(label(t.parameter, parameter), parameterFields, row(writeFields));
  configuration.append(parameterBox, label(t.json, editor), row(resetDraft));
  batteryControl.append(element('h4', 'ps-control-title', t.powerControls), supplyState, row(togglePower), powerControl);
  jointBox.append(element('h4', 'ps-control-title', t.jointControls), label(t.joint, joints), jointState, load.field, row(clearLoad));
  const voltageFields = element('div', 'ps-voltage-grid');
  voltageFields.append(vcc.field, vplus.field);
  faultBox.append(element('h4', 'ps-control-title', t.driverControls), label(t.routedDevice, devices), liveDevice, row(toggleConnection, toggleOutput), voltageFields, managedSupply, pwms);
  liveBody.append(jointBox, faultBox, batteryControl);
  runtime.append(runtimeNote, routeSummary, liveBody);
  view.append(viewControls, viewport, mountLegend);
  shell.append(header, line(t.unsupported), row(mechanicalSample, electronicSample, validate, apply, remove),
    status, line(t.applyHelp), metrics, runtime, connections, view, configuration);
  container.replaceChildren(shell);

  function readNumber(control) {
    const value = control.valueAsNumber;
    if (!Number.isFinite(value) || value < Number(control.min) || value > Number(control.max)) throw new Error(t.invalidNumber);
    return value;
  }

  function showDraftParameters(spec) {
    const result = [];
    for (const device of list(spec?.electronics?.devices)) {
      result.push({key: `device:${device.instanceId}`, label: `${device.kind} · ${device.instanceId}`, value: device,
        fields: [
          ...(device.kind === 'pca9685' ? [['address', t.address, 'hex']] : []),
          ['logicVoltageV', t.logicRail, 0, LOGIC_VOLTAGE_LIMIT_V, 0.1, 3.3],
          ...(device.kind === 'pca9685' ? [['servoVoltageV', t.supplyRail, 0, SERVO_VOLTAGE_LIMIT_V, 0.1, 5]] : []),
        ]});
    }
    if (spec?.plant?.battery) {
      result.push({key: 'battery', label: t.battery, value: spec.plant.battery,
        fields: [['capacityAh', t.capacity, 0.0001, 50, 'any'], ['internalResistanceOhm', t.resistance, 0, 10, 'any'],
          ['cutoffVoltageV', t.cutoff, 0.1, 24, 'any'], ['initialSoc', t.soc, 0, 100, 'any', 1, 100]]});
    }
    for (const joint of list(spec?.plant?.joints).filter(joint => joint.kind === 'revolute')) {
      result.push({key: `joint:${joint.id}`, label: `${t.joint} · ${joint.id}`, value: joint,
        fields: [['frictionNm', t.friction, 0, 1, 'any', 0], ['dampingNmsPerRad', t.damping, 0, 1, 'any', .001]]});
    }
    return result;
  }

  function drawParameterChoices() {
    choices = showDraftParameters(draftSpec);
    setOptions(parameter, choices.map(({key, label}) => [key, label]), t.noParameters);
    drawFields();
  }

  function drawFields() {
    const choice = choices.find(choice => choice.key === parameter.value);
    parameterFields.replaceChildren();
    pendingFields = [];
    for (const [key, title, min, max, step, defaultValue, scale = 1] of choice?.fields ?? []) {
      const isHex = min === 'hex';
      const input = isHex ? element('input') : numberInput(min, max, step);
      const value = choice.value[key] ?? defaultValue;
      input.value = isHex ? hexAddress(value ?? 0x40) : Number.isFinite(value) ? String(value * scale) : '';
      pendingFields.push({input, key, isHex, scale});
      parameterFields.append(label(title, input));
    }
    writeFields.hidden = !pendingFields.length;
  }

  function writeParameters() {
    try {
      const spec = parseDraft();
      const target = showDraftParameters(spec).find(item => item.key === parameter.value);
      if (!target) throw new Error(t.noParameters);
      for (const {input, key, isHex, scale} of pendingFields) {
        if (isHex && !/^0x[\da-f]{1,2}$/i.test(input.value.trim())) throw new Error(t.invalidNumber);
        target.value[key] = isHex ? Number(input.value.trim()) : readNumber(input) / scale;
      }
      replaceDraft(spec);
      announce(t.draftChanged);
    } catch (error) {
      announce(error.message, true);
    }
  }

  function drawConnections() {
    connectionTitle.textContent = dirty && draftSpec ? t.draftTopology : t.topology;
    if(!connectionDiagram)connectionDiagram=mountProjectConnectionDiagram({container:connectionMount,getProject:()=>project.get(),getCatalog,
      scopeControllerId:controllerId??'primary',compact:true,locale,
      getSystemOverride:()=>({system:draftSpec??appliedSpec,source:dirty&&draftSpec?'draft':'saved'}),
      onSelect:selection=>{
        if(['body','joint'].includes(selection.kind))selectMotionObject(selection,{notify:false});
        const choice=selection.kind==='device'?`device:${selection.instanceId}`:selection.kind==='joint'?`joint:${selection.id}`:selection.kind==='power-pack'?'battery':null;
        if(choice&&choices.some(item=>item.key===choice)){
          configuration.open=true;parameter.value=choice;drawFields();parameter.focus();
        }else if(selection.kind==='device'){
          inspectPeripheral(selection.instanceId);
        }
      }});
    else connectionDiagram.refresh();
  }

  const runtimeDevices = () => [...list(system?.devices), ...list(system?.drive)];
  const selectedDevice = () => runtimeDevices().find(device => device.instanceId === devices.value);
  const selectedJoint = () => list(system?.plant?.joints).find(joint => joint.kind === 'revolute' && joint.id === joints.value);
  function supplyIsManaged(device) {
    if (!device || !system?.plant) return false;
    const actuators = list(appliedSpec?.plant?.actuators ?? system.plant.actuators);
    return actuators.some(item => device.kind === 'pca9685' && item.pwm?.instanceId === device.instanceId ||
      device.kind === 'roller485-lite' && !!item.railId && item.drive?.instanceId === device.instanceId);
  }

  let cancelReveal;
  function revealRoute(instanceId){
    cancelReveal?.();
    let frameId,observer;
    function stop(){
      if(frameId)win.cancelAnimationFrame(frameId);
      observer?.disconnect();
      stylesheet?.removeEventListener('load',schedule);
      stylesheet?.removeEventListener('error',stop);
      cancelReveal=null;
    }
    function reveal(){
      frameId=0;
      if(disposed||inspectedId!==instanceId||routeSummary.hidden)return stop();
      // A newly opened dock can still be hidden when its first frame runs.
      if(!shell.clientHeight&&win.ResizeObserver){
        observer??=new win.ResizeObserver(()=>{if(shell.clientHeight)schedule();});
        observer.observe(shell);
        return;
      }
      stop();
      // Only scroll this pane. scrollIntoView can displace the outer dock.
      shell.scrollTop+=routeSummary.getBoundingClientRect().top-shell.getBoundingClientRect().top-6;
      routeSummary.focus({preventScroll:true});
    }
    function schedule(){if(!frameId)frameId=win.requestAnimationFrame(reveal);}
    cancelReveal=stop;
    // Before the lazy stylesheet loads the pane has overflow: visible. A
    // scrollTop write then has no effect, even if the node already has a box.
    if(stylesheet&&!stylesheet.sheet){
      stylesheet.addEventListener('load',schedule,{once:true});
      stylesheet.addEventListener('error',stop,{once:true});
    }else schedule();
  }
  function inspectPeripheral(instanceId,jointId){
    const trace=tracePeripheral(appliedSpec,instanceId);
    if(disposed||!trace||(jointId&&!trace.links.some(link=>link.jointId===jointId)))return false;
    // The runtime dropdown has no entries before the firmware starts.
    // Use the same real link for the preview and the drive inspector.
    requestedJoint=jointId??relatedJoint(trace,joints.value||motionJoint.value);
    if(!requestedJoint||motionSelection?.jointId!==requestedJoint)clearMotionSelection();
    inspectedId=instanceId;runtime.open=true;drawRuntime();
    onPeripheral(instanceId);
    revealRoute(instanceId);
    return true;
  }
  function drawTrace(id){
    if(!id||!appliedSpec){
      routeSummary.hidden=true;
      return;
    }
    if(currentTrace?.spec!==appliedSpec||currentTrace.id!==id){
      currentTrace={spec:appliedSpec,id,value:tracePeripheral(appliedSpec,id)};
      traceKey='';
    }
    const trace=currentTrace.value;
    routeSummary.hidden=!trace;
    if(!trace)return;
    const present=!!selectedDevice();
    noRuntime.textContent=present?'':tr('仅显示已保存的连接。运行时尚未报告此外设，控制已停用。','Saved wiring only. Controls are unavailable until this peripheral reports.');
    testRoute.hidden=!onTest||!present;
    signalRoute.hidden=!onSignal||!present;
    const jointId=relatedJoint(trace,requestedJoint??joints.value);
    const key=JSON.stringify([id,jointId,present,!!joints.value]);
    if(traceKey===key)return;
    traceKey=key;
    const linked=trace.links.find(item=>item.jointId===jointId);
    const channels=linked?.channels.map(c=>'CH'+c).join('/');
    routeLabel.textContent=[trace.kind,id,peripheralRoute(trace),channels].filter(Boolean).join(' · ');
    const rails=linked?.rails??[];
    const power=rails.map(rail=>rail.id+(Number.isFinite(rail.voltageV)?` (${rail.voltageV} V)`:'')).join(' → ');
    const mount=trace.mounts.map(item=>item.bodyId).join(', ');
    const relation=linked?[linked.parentId,linked.jointId,linked.childId].filter(Boolean).join(' → '):'';
    powerPath.textContent=[power?tr('供电 ','Supply ')+power:'',mount?tr('安装于 ','Mounted on ')+mount:'',relation].filter(Boolean).join(' · ');
    modelParts.replaceChildren();
    const bodyId=linked?.childId??trace.mounts[0]?.bodyId;
    if(bodyId&&partsForBody&&locatePart)for(const part of partsForBody(bodyId)){
      const locate=button(tr('定位部件 · ','Locate part · ')+part.label,()=>locatePart(part.selection));
      locate.title=part.selection.modelId+' / '+part.id;
      modelParts.append(locate);
    }
    modelParts.hidden=!modelParts.childElementCount;
    linkedParts.replaceChildren();
    for(const item of trace.links){
      const label=[...item.channels.map(channel=>'CH'+channel),item.jointId].join(' · ');
      const action=button(label,()=>{
        // Selecting a saved connection does not require a running guest.
        clearMotionSelection();
        inspectedId=id;requestedJoint=item.jointId;drawRuntime();
        onMotionPick?.({kind:'joint',id:item.jointId});
      });
      action.setAttribute('aria-pressed',String(item.jointId===jointId));
      action.disabled=!item.jointId;
      action.title=item.id+' · '+item.kind;
      linkedParts.append(action);
    }
  }

  function syncLegacyNotice() {
    legacyNotice.hidden = !originalBench || !singleController || !!system;
    copyBench.disabled = busy || dirty;
  }

  function syncControls() {
    syncLegacyNotice();
    const active = !!system;
    const plant = system?.plant;
    const joint = selectedJoint();
    const device = selectedDevice();
    for (const control of [mechanicalSample, electronicSample]) control.disabled = busy;
    for (const control of [validate, apply]) control.disabled = busy || !editor.value.trim();
    remove.hidden = !appliedSpec;
    remove.disabled = busy;
    resetDraft.disabled = busy || !dirty;
    writeFields.disabled = busy;
    editor.readOnly = busy;
    togglePower.disabled = busy || !plant || !!plant.battery?.cutoff;
    toggleConnection.disabled = busy || !device;
    toggleOutput.hidden = device?.kind !== 'pca9685';
    toggleOutput.disabled = busy;
    batteryControl.hidden = !plant;
    jointBox.hidden = !joint&&!joints.value&&!joints.options[0]?.value;
    clearLoad.disabled = busy || !joint;
    load.field.hidden = !joint;
    jointState.hidden = !joint;
    liveBody.hidden = !active;
    badge.textContent = dirty ? t.editing : appliedSpec ? t.configured : t.noSystem;
    badge.dataset.applied = String(!!appliedSpec && !dirty);
  }

  function drawRuntime() {
    if(motionSelection&&motionSelection.plant!==visiblePlant())clearMotionSelection();
    const plant = system?.plant;
    const supply = plant?.battery;
    batteryVoltage.textContent = numeric(supply?.voltageV, 2, ' V');
    batteryCurrent.textContent = numeric(supply?.currentA, 3, ' A');
    batteryCharge.textContent = numeric(Number.isFinite(supply?.soc) ? supply.soc * 100 : null, 1, '%');
    time.textContent = numeric(system?.time, 3, ' s');
    runtimeNote.textContent = plant?.fault || (system ? plant ? t.running : t.electronicsOnly : t.waiting);
    supplyState.textContent = !supply ? '' : t[supply.cutoff] ?? `${t.liveState} · ${supply.enabled ? t.on : t.off}`;
    togglePower.textContent = plant?.environment?.powerEnabled ? t.powerOff : t.powerOn;
    updatePowerControl();
    setOptions(devices, runtimeDevices().map(device => [device.instanceId, `${device.kind} · ${device.instanceId}`]), t.noDevice);
    setOptions(joints, list(plant?.joints).filter(joint => joint.kind === 'revolute').map(joint => [joint.id, joint.id]), t.noJoint);
    if(motionSelection&&!inspectedId)devices.selectedIndex=-1;
    if(motionSelection&&!motionSelection.jointId)joints.selectedIndex=-1;
    if(inspectedId){
      devices.value=inspectedId;
      const trace=tracePeripheral(appliedSpec,inspectedId);
      const jointId=relatedJoint(trace,requestedJoint??joints.value);
      if(!devices.value||!jointId)joints.selectedIndex=-1;
      else{
        if(joints.value!==jointId)joints.value=jointId;
        if(joints.value===jointId)requestedJoint=null;
      }
    }
    if(!inspectedId&&requestedJoint&&[...joints.options].some(option=>option.value===requestedJoint)){
      joints.value=requestedJoint;requestedJoint=null;
    }
    drawTrace(inspectedId||devices.value);
    const joint = selectedJoint();
    const motor = list(plant?.actuators).find(item => item.jointId === joint?.id);
    const sensor = list(plant?.sensors).find(item => item.jointId === joint?.id && item.valid);
    const value = plant?.environment?.externalJointTorqueNm?.[joints.value] ?? 0;
    load.set(joint?.id ?? null, joint ? value : null);
    const target = Number.isFinite(motor?.targetAngleRad) ? numeric(degrees(motor.targetAngleRad), 1, '°') : numeric(motor?.targetSpeedRadS, 2, ' rad/s');
    const driver = motor?.kind === 'dual-pwm-dc'
      ? ` · ${t.dcStates[motor.driverState] ?? t.noReading} ${numeric(motor.signedDuty * 100, 1, '%')}` : '';
    jointReadings.textContent = `${t.measured} ${numeric(degrees(joint?.angleRad), 1, '°')} · ${t.target} ${target} · ${t.speed} ${numeric(joint?.speedRadS, 2, ' rad/s')} · ${t.torque} ${numeric(motor?.appliedTorqueNm, 3, ' N·m')}${driver}`;
    sensorReadings.textContent = `${t.encoder}${sensor ? ` (${sensor.instanceId})` : ''} ${numeric(degrees(sensor?.angleRad), 1, '°')}`;
    feedbackLoad.textContent = `${t.loadNow} ${numeric(value, 3, ' N·m')}`;
    const device = selectedDevice();
    const roller = device?.kind === 'roller485-lite';
    const vccValue = device?.logicVoltageV;
    const vplusValue = roller ? device.supplyVoltageV : device?.servoVoltageV;
    const hasVcc = Number.isFinite(vccValue);
    const hasVPlus = Number.isFinite(vplusValue);
    const managed = supplyIsManaged(device);
    vcc.field.hidden = !hasVcc;
    vplus.field.hidden = !hasVPlus || managed;
    managedSupply.hidden = !hasVPlus || !managed;
    vcc.set(hasVcc ? device.instanceId : null, vccValue);
    vplus.set(hasVPlus && !managed ? device.instanceId : null, vplusValue, roller ? ROLLER_VOLTAGE_LIMIT_V : SERVO_VOLTAGE_LIMIT_V);
    liveDevice.textContent = !device ? '' : [
      device.connected ? t.on : t.off,
      ...(hasVcc ? [`${t.logicRail} ${numeric(vccValue, 2, ' V')}`] : []),
      ...(hasVPlus ? [`${t.supplyRail} ${numeric(vplusValue, 2, ' V')}`] : []),
    ].join(' · ');
    toggleConnection.textContent = device?.connected ? t.disconnect : t.connect;
    toggleOutput.textContent = device?.outputEnabled ? t.turnOffOutput : t.turnOnOutput;
    const outputs = list(system?.pwm).filter(pwm =>
      pwm.instanceId === device?.instanceId && (pwm.signalEnabled || pwm.enabled || pwm.duty === 1));
    const display = outputs.map(pwm => {
      const constantHigh = !pwm.frequencyHz && pwm.duty === 1;
      const waveform = constantHigh ? t.staticHigh
        : `${numeric(pwm.pulseWidthUs, 1, ' µs')} · ${numeric(pwm.frequencyHz, 2, ' Hz')} · ${numeric(pwm.duty * 100, 1, '%')}`;
      const powered = pwm.enabled || (constantHigh && pwm.servoVoltageV > 0);
      return `CH${pwm.channel} · ${waveform} · ${powered ? t.enable : t.signalOnly}`;
    });
    const key = display.join('\n');
    if (key !== lastPwmText) {
      pwms.replaceChildren(...display.map(value => element('li', '', value)));
      lastPwmText = key;
    }
    syncControls();
    drawView();
  }

  function readResult(value) {
    const snapshot = value?.system ?? value?.productSystem ?? value;
    if (Array.isArray(snapshot?.devices) && Array.isArray(snapshot.pwm) && Object.hasOwn(snapshot, 'plant')) acceptSystem(snapshot);
  }

  function acceptSystem(snapshot) {
    if (snapshot && system && Number.isFinite(snapshot.cycle) && snapshot.cycle < system.cycle) return;
    system = snapshot ?? null;
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; if (!disposed) drawRuntime(); });
  }

  function queueRangeCommand(key, name, args, message, settled) {
    rangeCommands.set(key, {name, args, message, settled});
    runNextRangeCommand();
  }

  function runNextRangeCommand() {
    if (busy || disposed || !rangeCommands.size) return;
    const [key, {name, args, message, settled}] = rangeCommands.entries().next().value;
    rangeCommands.delete(key);
    void perform(name, args, readResult, message, settled);
  }

  function changeLoad(jointId, value, settled) {
    queueRangeCommand(`load:${jointId}`, 'system_environment',
      {jointLoad:{jointId,torqueNm:value}}, t.loadSet, settled ?? drawRuntime);
  }

  function queueDeviceVoltage(instanceId, field, value, settled) {
    queueRangeCommand(`voltage:${instanceId}:${field}`, 'system_device_fault',
      {instanceId, patch:{[field]:value}}, t.stateChanged, settled);
  }

  function deviceChange(patch) {
    return perform('system_device_fault', () => ({instanceId: devices.value, patch: typeof patch === 'function' ? patch() : patch}),
      readResult, t.stateChanged);
  }

  function reflectView(next) {
    cameraMode = next;
    front.setAttribute('aria-pressed',String(next==='front'));
    oblique.setAttribute('aria-pressed', String(next === 'orbit'));
    bird.setAttribute('aria-pressed', String(next === 'top'));
  }
  function setView(next) {
    reflectView(next);
    viewer?.setView(next);
  }

  function releaseView() {
    viewEpoch++;
    viewImport = undefined;
    viewer?.dispose();
    showOffscreen(null);
    viewer = undefined;
  }

  function drawView() {
    if ((!view.open&&!detached) || disposed) return;
    const active = !!system?.plant && !!appliedSpec?.plant;
    const spec = visiblePlant();
    const chosen=detached?updateMotion(spec,active?system.plant:null):motionSelection?motionSelection.jointId:requestedJoint??joints.value;
    if (displayedMountSpec !== spec) {
      displayedMountSpec = spec;
      const mounts = list(spec?.mounts).filter(mount => mount.target?.id && mount.bodyId);
      mountLegend.hidden = !mounts.length;
      mountList.replaceChildren(...mounts.map(mount => {
        const kind = mount.target.kind === 'controller' ? t.mountController : t.mountAccessory;
        const geometry = mount.collision ? t.mountCollision : t.mountVisual;
        const mass = mount.massKg > 0 ? ` · ${numeric(mount.massKg, 3, ' kg')}` : '';
        const label = element('li', '', `${kind} ${mount.target.id} → ${mount.bodyId} · ${geometry}${mass}`);
        const swatch = element('span', 'ps-mount-color');
        swatch.style.backgroundColor = mount.appearance?.color ?? '#73938b';
        swatch.setAttribute('aria-hidden', 'true');
        label.prepend(swatch);
        return label;
      }));
    }
    if (!spec) {
      if (viewer || viewImport) releaseView();
      viewState.textContent = t.noView;
      return;
    }
    if (viewFailed) { viewState.textContent = t.noWebgl; return; }
    if (viewer) {
      try {
        viewer.update(spec, `${projectId}:${active ? 'live' : 'draft'}:${serialize(spec)}`, active ? system.plant : null);
        const bodyId=motionSelection?.bodyId;
        track.disabled=!chosen;
        if(!chosen)track.setAttribute('aria-pressed','false');
        viewer.followJoint(!!chosen && track.getAttribute('aria-pressed')==='true');
        viewer.selectObject(chosen,bodyId,locateSelection);
        locateSelection=false;
        const message=[active?t.liveView:t.preview,
          bodyId&&tr('蓝框 · 刚体 ','Blue box · Body ')+bodyId,
          chosen&&tr('橙圈 · 关节 ','Orange ring · Joint ')+chosen].filter(Boolean).join('   /   ');
        if(viewState.textContent!==message){
          viewState.dataset.bodyId=bodyId??'';
          viewState.dataset.jointId=chosen??'';
          viewState.textContent=message;
        }
      } catch (error) {
        viewState.textContent = error.message;
      }
      return;
    }
    if (viewImport) return;
    const nonce = ++viewEpoch;
    viewState.textContent = t.checking;
    viewImport = Promise.all([import('../../vendor/three.module.min.js'), import('./product-plant-view.js')])
      .then(([THREE, {createProductSceneBinding}]) => {
        if (viewEpoch !== nonce || disposed || !(view.open||detached)) return;
        viewer = makeViewer({THREE, createProductSceneBinding, viewport, labels:t, describe,onPick:selectMotionObject,onOrbit:()=>reflectView('orbit'),onOffscreen:showOffscreen});
        viewer.setView(cameraMode);
        drawView();
      }).catch(() => {
        if (viewEpoch !== nonce || disposed) return;
        viewFailed = true;
        viewState.textContent = t.noWebgl;
      }).finally(() => { if (viewEpoch === nonce) viewImport = undefined; });
  }

  loadProject(project.get());
  drawRuntime();
  const stopProject = project.subscribe?.(change => {
    const next=change?.project??project.get();
    traceKey='';
    loadProject(next);
    drawTrace(inspectedId||devices.value);
  });
  const stopRuntime = api.subscribe(event => {
    if (disposed || event.type !== 'product-system') return;
    eventSerial++;
    acceptSystem(event.system);
  });
  const initialSerial = eventSerial;
  Promise.resolve().then(() => api.observe?.()).then(state => {
    if (!disposed && initialSerial === eventSerial) acceptSystem(state?.productSystem);
  }).catch(error => { if (!disposed) onError(error); });
  editor.addEventListener('input', () => { dirty = editor.value !== appliedText; editor.removeAttribute('aria-invalid'); syncControls(); });
  editor.addEventListener('change', () => {
    clearMotionSelection();
    try { draftSpec = parseDraft(); } catch { draftSpec = null; }
    drawConnections();
    drawParameterChoices();
    drawView();
  });
  parameter.addEventListener('change', drawFields);
  joints.addEventListener('change',()=>{
    clearMotionSelection();
    requestedJoint=null;
    inspectedId=jointPeripheral(appliedSpec,joints.value,devices.value);
    if(inspectedId)onPeripheral(inspectedId);
    else devices.selectedIndex=-1;
    drawRuntime();
    if(joints.value)onMotionPick?.({kind:'joint',id:joints.value});
  });
  devices.addEventListener('change',()=>{
    clearMotionSelection();
    requestedJoint=null;
    inspectedId=devices.value;onPeripheral(inspectedId);drawRuntime();
  });
  view.addEventListener('toggle', () => {
    if (view.open||detached) { viewFailed = false; drawView(); }
    else releaseView();
  });
  return {
    configureActuator,inspectPeripheral,selectMotionObject,
    motionJointId:()=>motionSelection?motionSelection.jointId:requestedJoint || motionJoint.value || selectedJoint()?.id ||
      appliedSpec?.plant?.joints.find(entry=>entry.kind==='revolute')?.id,
    dispose() {
      if (disposed) return;
      disposed = true;
      actuatorDialog?.close();
      cancelReveal?.();
      stopRuntime?.();
      stopProject?.();
      if (frame) win.cancelAnimationFrame(frame);
      motionObserver?.disconnect();
      commandBar?.dispose();motionBox.remove();
      releaseView();
      if(draftStore)rememberDraft();else drafts.clear();
      rangeCommands.clear();
      connectionDiagram?.dispose();
      shell.remove();
    },
  };
}
