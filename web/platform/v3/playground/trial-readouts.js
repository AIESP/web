import {localDiagram} from './course-browser.js';
import {resolveCourseScenario} from './scenario-catalog.js';
import {playgroundPreset} from './presets.js';

// The live result and a retained test are distinct. Nothing here advances
// guest time, samples the camera, or fabricates a zero when data is missing.
export function vehicleReadouts(context,sample){
  if(!context?.controllerId||!context?.bodyId||!sample)return null;
  const scale=context.vehicleScale,start=context.courseStartM;
  if(!Number.isFinite(scale)||scale<=0||!Array.isArray(sample.positionM))return null;
  const point=sample.positionM.map(value=>value*scale);
  if(!Number.isFinite(sample.timeS)||point?.length!==3||!point.every(Number.isFinite))return null;
  const distance=start?.length===3&&start.every(Number.isFinite)?Math.hypot(point[0]-start[0],point[2]-start[2]):null;
  const h=sample.headingXZ;
  const headingDeg=h?.length===2&&h.every(Number.isFinite)&&Math.hypot(...h)>1e-6
    ?(Math.atan2(h[0],-h[1])*180/Math.PI+360)%360:null;
  return {timeS:sample.timeS,coursePositionM:point,scale,courseHorizontalOffsetM:distance,headingDeg,
    speedMps:sample.speedMps,voltageV:sample.voltageV,tiltDeg:sample.tiltDeg};
}

// The local diagram always represents the applied test. It is a visual
// reference only. Never clamp a vehicle outside the map to a false position.
function createLocator({create,button,tr,locate}){
  const root=button('',locate,'v3-button v3-vehicle-locator');
  const label=create('span');
  let scenario=null,venue=null,map,marker,arrow;
  const doc=root.ownerDocument;
  function render(info,data){
    root.hidden=!locate||!info?.scenarioId||!data;
    if(root.hidden)return;
    if(venue!==info.id||scenario!==info.scenarioId){
      venue=info.id;scenario=info.scenarioId;
      const preset=playgroundPreset(venue);
      const diagram=localDiagram(doc,preset,resolveCourseScenario(scenario,preset));
      map=diagram.map;
      const make=tag=>doc.createElementNS('http://www.w3.org/2000/svg',tag);
      marker=make('g');marker.setAttribute('class','v3-vehicle-mark');
      const dot=make('circle');dot.setAttribute('r','4.5');
      arrow=make('path');arrow.setAttribute('d','M0,-10 L4,-4 H-4 Z');
      marker.append(dot,arrow);diagram.frame.append(marker);
      root.replaceChildren(diagram.frame,label);
    }
    const [x,y]=map.project(data.coursePositionM);
    const inside=x>=0&&x<=map.width&&y>=0&&y<=map.height;
    const heading=data.headingDeg;
    const caption=inside?tr('定位载具','Locate vehicle'):tr('图外 · 定位','Off map · Locate');
    if(label.textContent!==caption)label.textContent=caption;
    root.title=inside?tr('蓝点标出载具，箭头指向前方。点击让旁观相机对准载具。','Blue marks the vehicle and its heading. Click to frame it.')
      :tr('载具已超出局部图。点击定位。','Vehicle outside this area. Click to locate.');
    marker.style.display=inside?'':'none';
    if(!inside)return;
    arrow.style.display=heading===null?'none':'';
    marker.setAttribute('transform','translate('+x.toFixed(2)+' '+y.toFixed(2)+') rotate('+(heading??0).toFixed(1)+')');
  }
  return {root,render};
}

export function createVehicleReadouts({create,button,tr,context,inspect,locate}){
  const root=create('section',null,'v3-vehicle-readouts');
  const title=tr('仿真读数','Simulation readings');
  root.setAttribute('aria-label',title);
  const source=create('strong',title),time=create('span'),point=create('span',null,'v3-course-point');
  const row=create('div',null,'v3-vehicle-readout-title');
  row.append(source,time,point);
  const tiles=create('div',null,'v3-vehicle-values');
  const entries=[
    ['courseHorizontalOffsetM',tr('距起点 · 场地水平','From start · course XZ'),'m',3],
    ['speedMps',tr('设备速度','Device speed'),'m/s',3],
    ['tiltDeg',tr('倾角','Tilt'),'°',1],
    ['voltageV',tr('整机电压','Pack voltage'),'V',2],
  ].map(([key,name,unit,digits])=>{
    const tile=create('div'),value=create('strong');
    tile.dataset.reading=key;
    tile.append(create('span',name),value);
    tiles.append(tile);
    return {tile,key,value,unit,digits};
  });
  let shown;
  const graph=button('',()=>{
    const now=context();
    if(!shown||now?.controllerId!==shown.controllerId||now.bodyId!==shown.bodyId)return;
    inspect?.(shown.controllerId,shown.bodyId);
  },'v3-button v3-quiet v3-motion-signal');
  const locator=createLocator({create,button,tr,locate:locate&&(()=>{
    const now=context();
    if(shown&&now?.controllerId===shown.controllerId&&now.bodyId===shown.bodyId&&now.id===shown.id&&now.scenarioId===shown.scenarioId)
      return locate();
  })});
  root.append(locator.root,row,tiles,graph);
  const number=(value,digits)=>Number(value.toFixed(digits)).toString();
  const put=(node,label)=>{if(node.textContent!==label)node.textContent=label;};
  function render(info,sample){
    const data=vehicleReadouts(info,sample);
    root.hidden=!data;
    shown=data?info:null;
    locator.render(info,data);
    if(!data)return;
    put(time,number(data.timeS,2)+' s');
    put(point,tr('场地','Course')+' '+data.scale+'× · X, Y, Z  ('+data.coursePositionM.map(v=>number(v,2)).join(', ')+') m');
    for(const {tile,key,value,unit,digits} of entries){
      tile.hidden=!Number.isFinite(data[key]);
      put(value,tile.hidden?'':number(data[key],digits)+' '+unit);
    }
    graph.hidden=!inspect||info.source!=='rigid-body-course'||!Number.isFinite(data.speedMps);
    if(!graph.hidden)put(graph,tr('查看水平速度曲线','Horizontal speed graph'));
  }
  return {root,render};
}
