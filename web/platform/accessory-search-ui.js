import {accessoryIndex,accessoryInterface,accessoryBrand,manufacturerLabel} from './catalog-selection.js';
import {accessoryRole,actuatorQuery} from './accessory-search.js';

const roles = {
  'servo-driver':['舵机驱动器','Servo driver'],
  'servo-io':['舵机 I/O 扩展','Servo I/O'],
  'servo-motor-driver':['舵机和电机驱动','Servo & motor driver'],
  'servo-assembly':['内含舵机','Includes servo'],
  'stepper-driver':['步进电机驱动器','Stepper driver'],
  'motor-driver':['电机驱动器','Motor driver'],
  'dc-driver':['直流电机驱动器','DC motor driver'],
  'bldc-driver':['无刷电机驱动器','BLDC driver'],
  'motor-assembly':['内含电机','Includes motor'],
};

const translate = (zh,en) => /^en/i.test(document.documentElement.lang) ? en : zh;
function describeWiring(item, preview, tr) {
  const {state,draft,free,portId,routable}=preview||{};
  const status=item.model?.status;
  const scope=status==='visual-only'||routable==='none' ? tr('仅展示','Visual only')
    : routable==='some' ? tr('有可仿真线路','Simulation route available')
    : routable==='review' ? tr('请核对草稿','Check draft')
    : status==='unavailable' ? tr('仅资料','Metadata only') : '';
  const notes={
    unknown:tr('接线资料待核对','Wiring unverified'),
    review:tr('请检查草稿冲突','Check draft for conflicts'),
    full:tr('接线草稿已满','Draft full'),
    occupied:tr('匹配端口已占用','Matching ports in use'),
    unmatched:tr('暂无匹配端口','No matching port'),
    choose:tr(`需选端口（${free} 个空闲）`,`Choose a port (${free} free)`),
    logical:tr('逻辑 UART1 输入，无需接线','Logical UART1 input, no cable needed'),
    physical:tr(`${portId} · 应用接线后可参与仿真`,`${portId} · Simulated after applying wiring`),
    visual:scope ? tr('示意接线','Illustrative wiring') : tr('当前接线仅展示','Visual on this route'),
  };
  return [scope, notes[state] || notes.unknown, draft ? tr('接口待核','Check pinout') : ''].filter(Boolean).join(' · ');
}

export function accessorySelectionNote(item,preview) {
  const role=accessoryRole(item);
  return [item.sku,role&&translate(...roles[role]),describeWiring(item,preview,translate)].filter(Boolean).join(' · ');
}

function describeDrive(preset,tr) {
  if(preset.kind==='dual-pwm-dc')return tr('驱动车轮 · 连续转动关节 · PCA9685 双路 PWM + 虚拟 H 桥','Drive wheels · Continuous joint · 2 PCA9685 PWM channels + virtual H-bridge');
  const joint=preset.kind==='pwm-position'?tr('控制摆臂角度 · 限位转动关节','Set arm angle · Angle-limited joint'):tr('控制方向和转速 · 连续转动关节','Control speed and direction · Continuous joint');
  return joint+tr(' · PCA9685 单通道',' · 1 PCA9685 channel');
}

export function createAccessoryResults({node,dialog,input,count,results,makeRow,getItems,getActuators,getPreview}) {
  const tr=translate;
  input.placeholder=tr('搜舵机、按键、品牌、型号、SKU 或接口','Search servo, button, brand, model, SKU or port');
  input.setAttribute('aria-label',tr('跨品牌搜索配件','Search accessories across brands'));
  const scopes=node('div');
  scopes.className='accessory-search-scopes';
  scopes.setAttribute('role','group');
  scopes.setAttribute('aria-label',tr('搜索范围','Search scope'));
  input.after(scopes);
  let scope='all',findParts,findPresets,actuators,preview;
  const matches=new Map();
  const buttons=['all','presets','catalog'].map(key=>{
    const button=node('button');button.type='button';button.dataset.scope=key;
    button.addEventListener('click',()=>{scope=key;render();});
    scopes.append(button);
    return button;
  });

  // Project only rows near the viewport. Reuse the result across keystrokes,
  // and drop the draft snapshot on close or a context refresh.
  function inspect(row) {
    const item=matches.get(row.dataset.productId);
    if(!item||!results.contains(row))return;
    item.preview??=preview?.inspect(item.definition)??{state:'unknown'};
    const note=row.querySelector('.accessory-search-wiring');
    note.textContent=describeWiring(item.definition,item.preview,tr);
    note.dataset.state=item.preview.state;
  }
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);inspect(entry.target);}
  },{root:results,rootMargin:'100px'}):null;
  function prepare() {
    scope='all';
    matches.clear();
    const definitions=getItems();
    findParts=accessoryIndex(definitions);
    for(const definition of definitions)matches.set(definition.id,{definition});
    actuators=getActuators?.();
    findPresets=actuatorQuery(actuators?.presets || []);
    preview=getPreview?.();
    const initial=preview;
    initial?.pending?.then(()=>{
      if(dialog.open && initial===preview){preview=getPreview?.();for(const entry of matches.values())delete entry.preview;render();}
    });
  }
  function dispose(){
    observer?.disconnect();
    matches.clear();
    findParts=findPresets=actuators=preview=null;
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)dispose();});

  function group(label,hint){
    const heading=node('div');heading.className='accessory-search-heading';
    heading.append(node('strong',label),node('span',hint));
    results.append(heading);
  }
  function title(row,name,badge){
    const line=node('span');line.className='accessory-search-name';
    if(badge)line.append(node('span',badge));
    line.append(node('strong',name));
    row.append(line);
  }
  function render(){
    if(!findParts)return;
    const parts=findParts(input.value),presets=findPresets(input.value);
    const total=parts.length+presets.length;
    scopes.hidden=!actuators;
    count.classList.toggle('accessory-search-live',!!actuators);
    count.textContent=actuators ? tr(`${presets.length} 款通用仿真件，${parts.length} 款目录配件`,`${presets.length} generic simulation parts, ${parts.length} catalog accessories`)
      : tr(`${parts.length} 款配件`,`${parts.length} accessories`);
    const labels=[tr('全部','All'),tr('通用仿真件','Generic'),tr('目录配件','Catalog')];
    buttons.forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(button.dataset.scope===scope));
      button.replaceChildren(labels[i],node('span',String([total,presets.length,parts.length][i])));
    });
    observer?.disconnect();
    results.replaceChildren();
    results.scrollTop=0;
    function showPresets(){
      if(scope==='catalog'||!presets.length)return;
      const target=actuators.target?.();
      group(tr('通用仿真 · ','Simulation · ')+(target?.name||tr('舵机与电机','Servos and motors')),
        tr('点击查看估算参数','Select to inspect estimates'));
      if(target&&!target.bus){
        const message=node('p',tr('此主控暂不支持 PCA9685 仿真。可查看规格，试用时请选择 Core2 v1.1 或 StopWatch。',
          'This controller lacks PCA9685 simulation. Inspect the specs here or select Core2 v1.1 or StopWatch to try a drive.'));
        message.className='accessory-search-hint';
        results.append(message);
      }
      for(const preset of presets){
        const row=makeRow(preset.id,actuators.reveal);
        title(row,preset.name,preset.kind==='dual-pwm-dc'?tr('电机本体','Motor'):tr('舵机本体','Servo'));
        row.append(node('small',describeDrive(preset,tr)));
        results.append(row);
      }
    }
    function showParts(){
      if(scope==='presets'||!parts.length)return;
      const name=preview?.product?.name;
      group(name?tr('接线草稿 · ','Wiring draft · ')+name:tr('目录配件','Catalog accessories'),
        tr('点击只选型号，添加时核对接线','Select only · Review wiring when adding'));
      for(const item of parts){
        const row=makeRow(item.id),role=accessoryRole(item);
        title(row,item.name,role?tr(...roles[role]):'');
        const meta=node('small'),wiring=node('span',tr('核对接线中…','Checking wiring…'));
        wiring.className='accessory-search-wiring';
        const brand=manufacturerLabel(accessoryBrand(item));
        const identity=[!item.name.startsWith(brand+' ')&&brand,item.sku&&!item.name.includes(item.sku)&&item.sku,
          item.connector?.type ? accessoryInterface(item) : tr('接口未标注','Port unspecified')];
        meta.append(identity.filter(Boolean).join(' · ')+' · ',wiring);
        row.append(meta);
        results.append(row);
        if(observer)observer.observe(row);else inspect(row);
      }
    }
    // Retain the familiar unfiltered catalog order, but lead with the actual
    // servos/motors on a matching search, ahead of controllers and add-ons.
    if(input.value.trim()){showPresets();showParts();}else{showParts();showPresets();}
    if(!results.childElementCount){
      const empty=node('div');empty.className='accessory-search-empty';
      empty.append(node('p',total?tr('当前范围没有匹配项。','No matches in this scope.'):tr('没有匹配的型号，试试其他名称或 SKU。','No matching models. Try another name or SKU.')));
      const reset=node('button',total?tr('查看全部匹配项','Show all matches'):tr('清空搜索','Clear search'));
      reset.type='button';reset.className='button secondary';
      reset.addEventListener('click',()=>{scope='all';if(!total)input.value='';render();input.focus();});
      empty.append(reset);results.append(empty);
    }
  }
  return {prepare,render,dispose};
}
