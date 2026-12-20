import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {mountHardwareDiagnostics} from '../web/platform/hardware-diagnostics.js';
import {setLocale} from '../web/platform/i18n.js';
import {mountAccessoryPanels} from '../web/platform/v3/accessory-panels.js';
import {readProjectZip} from '../web/platform/v3/project-zip.js';

// Only the rendering surface. Actual CSS and native controls are exercised
// by fixtures/v3-device-tools-browser-check.js in a browser with real firmware.
class Element extends EventTarget {
  constructor(tag,className='',value=''){
    super();this.tagName=tag;this.className=className;this.textContent=value;this.children=[];
    this.ownerDocument={createElement:text};this.classList={add(){},remove(){},toggle(){}};
  }
  setAttribute(name,value){this[name]=value;}
  append(...items){for(const item of items){item.remove();item.parentElement=this;this.children.push(item);}}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);}
  replaceChildren(...items){this.children=[];this.append(...items);}
  querySelector(selector){assert.equal(selector,':scope > .empty-list');return this.children.find(child=>child.className==='empty-list');}
  get visible(){return this.hidden?[]:[this,...this.children.flatMap(child=>child.visible)];}
  get copy(){return this.visible.map(node=>node.textContent).join(' ');}
  click(label){
    const action=this.visible.find(node=>node.tagName==='button'&&node.textContent===label);
    assert.ok(action,'Missing button '+label);
    action.dispatchEvent(new Event('click'));
  }
}
const text=(...args)=>new Element(...args);
const fixturePath=path=>new URL('../'+path,import.meta.url);
const {project}=await readProjectZip(new Uint8Array(await readFile(fixturePath('web/platform/v3/examples/servo-bench/servo-bench.aiesp.zip'))));
const products=JSON.parse(await readFile(fixturePath('web/platform/catalog/products.json'),'utf8')).items;
const bench={id:project.projectId,scene:project.scene,product:products.find(product=>product.id===project.scene.productId),
  targets:[{id:'primary',system:project.system}]};

function panels(language='zh-CN'){
  const properties=text('div'),environment=text('section'),list=text('div'),calls=[];
  list.append(text('p','empty-list','连接 GPS、传感器，或设计自己的配件。'));environment.append(list);
  const panel=mountAccessoryPanels({list,properties,text,button:label=>text('button','',label),tr:(zh,en)=>language==='en'?en:zh,
    openProperties:()=>calls.push('properties'),openWiring:()=>calls.push('wiring'),openAccessories:()=>calls.push('accessories'),
    inspect:selection=>calls.push(selection)});
  panel.update(bench);
  return {panel,properties,environment,list,calls};
}

test('servo bench distinguishes I²C system attachments from empty primary port controls',()=>{
  const {panel,properties,environment,list,calls}=panels();
  assert.equal(list.parentElement,properties);
  assert.doesNotMatch(properties.copy,/GPS/);
  assert.match(environment.copy,/StopWatch.*暂不支持调节虚拟电源.*端口配件/);
  environment.click('打开对象属性');
  properties.click('浏览配件');
  panel.select('primary','angle');
  assert.match(properties.copy,/系统外设.*as5600.*angle.*I²C.*0x36.*机械结构.*查看信号/);
  properties.click('查看机械结构');
  assert.deepEqual(calls,['properties','accessories',{controllerId:'primary',instanceId:'angle'}]);
  panel.select('primary','pwm');
  assert.match(properties.copy,/pca9685.*pwm.*0x40/);
  assert.doesNotMatch(properties.copy,/as5600/);
});

test('a selected peripheral belongs to one project and controller, even with duplicate instance IDs',()=>{
  const {panel,properties}=panels();
  const next={...bench,targets:[...bench.targets,{id:'second',system:bench.targets[0].system}]};
  panel.update(next);
  panel.select('second','angle');
  panel.update(next);
  assert.deepEqual(panel.selected,{controllerId:'second',instanceId:'angle'});
  panel.update(bench);
  assert.equal(panel.selected,null);
  assert.doesNotMatch(properties.copy,/as5600/);
  panel.select('primary','angle');
  panel.update({...bench,id:'separate-copy'});
  assert.equal(panel.selected,null);
  assert.doesNotMatch(properties.copy,/as5600/);
});

test('power-capable boards, pending wiring and applied port cards keep the same live controls',()=>{
  const {panel,properties,environment,list,calls}=panels('en');
  const product=products.find(product=>product.id==='m5stack-k016-p'),scene={productId:product.id,accessories:[],assembly:{revision:2,appliedRevision:1}};
  const next={product,scene,id:'power',targets:[{id:'primary',system:{}}]};
  const control=text('input');list.append(control);
  panel.update(next);
  assert.match(environment.copy,/StickC-Plus.*Virtual power controls are available.*Wiring changes are pending/);
  assert.doesNotMatch(properties.copy,/Mechanics|Browse accessories|[\u4e00-\u9fff]/);
  properties.click('View wiring');
  panel.update({...next,scene:{...scene,accessories:[{id:'gps'}],assembly:{revision:2,appliedRevision:2}}});
  assert.match(properties.copy,/1 port accessory/);
  assert.doesNotMatch(properties.copy,/View wiring|No port accessories/);
  environment.click('Open properties');
  assert.deepEqual(calls,['wiring','properties']);
  assert.equal(properties.visible.filter(node=>node===control).length,1);
  assert.equal(environment.visible.includes(control),false);
});

test('StopWatch evidence is localized only in the Chinese presentation and preserves exact mismatch frequencies',async t=>{
  t.after(()=>setLocale('zh-CN'));
  // Read the worker's actual message literals so drift is caught when a board
  // observation changes without its corresponding display translation.
  const source=await readFile(fixturePath('esp32s3/src/board/stopwatch/hardware.rs'),'utf8');
  const limits=JSON.parse(source.match(/"limits":(\[.*?\])/)[1]);
  const findings=Array.from(source.matchAll(/finding\(&mut findings,"([^"]+)","([^"]+)",[^\n]+\n\s*"([^"]+)",\s*(?:&format!\()?"([^"]+)"/g),
    ([,code,severity,summary,detail])=>({code,severity,summary,detail:detail.replace('{}','399999').replace('{}','100000'),count:1}));
  assert.equal(limits.length,3);assert.equal(findings.length,7);
  const snapshot={state:{pm1ConfiguredHz:400000,pm1LastBusHz:400000,display:{brightnessControlEnabled:null,brightness:0}},
    findings,limits:[...limits,'Future limit <literal>']};
  const original=structuredClone(snapshot);
  for(const locale of ['zh-CN','en']){
    setLocale(locale);
    const container=text('section');
    const runtime={subscribe:()=>()=>{},observe:async()=>({product:{runtime:{board:'stopwatch'}},hardwareDiagnostics:snapshot})};
    const mounted=mountHardwareDiagnostics({container,runtime});
    await Promise.resolve();
    const evidence=container.visible.filter(item=>item.className==='hardware-check-evidence').map(item=>item.textContent);
    assert.equal(evidence.pop(),'Future limit <literal>');
    if(locale==='zh-CN'){
      assert.ok(evidence.every(value=>/[\u4e00-\u9fff]/.test(value)));
      assert.match(evidence[0],/399999 Hz.*100000 Hz.*NACK/);
      assert.match(evidence.at(-3),/PM1.*唤醒.*休眠.*重试.*电源.*实机/);
      assert.match(evidence.at(-2),/I²C.*GPIO/);
      assert.match(evidence.at(-1),/CO5300.*亮度/);
    }else assert.deepEqual(evidence,[...findings.filter(f=>f.severity==='warning'),...findings.filter(f=>f.severity==='info')].map(f=>f.detail).concat(limits));
    assert.deepEqual(snapshot,original);
    mounted.dispose();
  }
});
