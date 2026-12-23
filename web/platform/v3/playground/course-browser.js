import {roadTitles,roadObjectives} from '../examples/stackoma-v6/road-titles.js';
import {roadScenarioIds} from '../examples/stackoma-v6/road-run-ids.js';
import {courseMap} from './course-map.js';
import {courseScenarioGroups,matchingCourseTests,resolveCourseScenario} from './scenario-catalog.js';

const svg=(doc,tag,attrs={})=>{
  const node=doc.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
};

// Keep the actual projected position visible. Only the numbered buttons can
// move to avoid one covering a neighbour. A short leader joins the two.
export function placeAreaButtons({width,height,zones},pitch=32){
  const cells=[];
  const columns=Math.max(1,Math.floor(width/pitch)),rows=Math.max(1,Math.floor(height/pitch));
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    cells.push({cx:(col+.5)*width/columns,cy:(row+.5)*height/rows});
  }
  return zones.map(({id,x,y})=>{
    let best=0,score=Infinity;
    for(let i=0;i<cells.length;i++){
      const {cx,cy}=cells[i];
      const next=(cx-x)**2+(cy-y)**2;
      if(next<score){best=i;score=next;}
    }
    const {cx,cy}=cells.splice(best,1)[0]??{cx:x,cy:y};
    return {id,x,y,cx,cy};
  });
}

function drawing(doc,map,venue){
  const frame=svg(doc,'svg',{viewBox:'0 0 '+map.width+' '+map.height,'aria-hidden':'true',focusable:'false',
    class:'v3-area-diagram','data-venue':venue});
  for(const {kind,d} of map.features??[])frame.append(svg(doc,'path',{d,'data-feature':kind}));
  for(const {kind,d,active} of map.paths)frame.append(svg(doc,'path',{d,'data-path':kind,'data-local':active}));
  return frame;
}

// A schematic of the authored approach, never a simulated camera frame.
// Projected landmarks provide context in areas without an authored route.
export function localDiagram(doc,preset,item){
  const map=courseMap(preset,{zoneId:item.zoneId,spawn:item.spawn,width:96,height:64,padding:8});
  const frame=drawing(doc,map,preset.id);
  const [cx,cy]=map.project(item.zone.positionM);
  frame.append(svg(doc,'circle',{cx,cy,r:4.5,class:'v3-area-centre'}));
  if(item.spawn){
    const [x,y]=map.project(item.spawn.positionM);
    frame.append(svg(doc,'path',{d:'M0,-6 L5,5 L0,3 L-5,5 Z',class:'v3-area-start',
      transform:'translate('+x+' '+y+') rotate('+(-(item.spawn.headingDeg??0))+')'}));
  }
  return {frame,map};
}

export function areaThumbnail(doc,preset,item){
  const {frame}=localDiagram(doc,preset,item);
  if(item.zone.junction?.signals){
    frame.append(svg(doc,'rect',{x:5,y:5,width:11,height:25,rx:4,fill:'#233934'}));
    ['#fc7468','#f5ca5a','#68e1a4'].forEach((fill,index)=>frame.append(svg(doc,'circle',{cx:10.5,cy:10+index*7.5,r:2.5,fill})));
  }
  return frame;
}

const pageSize=5;
export function openCourseBrowser({doc,preset,selectedId,activeId,tr,create,button,onPreview}){
  const win=doc.defaultView;
  const titleId='v3-course-browser-title';
  const dialog=create('dialog',null,'v3-course-browser');
  dialog.setAttribute('aria-labelledby',titleId);
  dialog.setAttribute('data-i18n-skip','');
  const head=create('header'),heading=create('div');
  const title=create('h2',tr('地图与测试项目','Course map and tests'));title.id=titleId;
  heading.append(title,create('p',tr(...preset.name)));
  const close=button('×',()=>dismiss(),'v3-button v3-course-close');
  close.setAttribute('aria-label',tr('关闭地图','Close map'));
  head.append(heading,close);
  const content=create('div',null,'v3-course-browser-content');
  const filters=create('div',null,'v3-course-filters');
  const query=create('input');query.type='search';query.maxLength=120;query.autocomplete='off';
  query.placeholder=tr('搜索测试名称、区域或目标','Search tests, areas or goals');
  query.setAttribute('aria-label',tr('搜索测试项目','Search tests'));
  const category=create('select');category.setAttribute('aria-label',tr('按项目类别筛选','Filter tests by category'));
  const option=(value,label)=>{const node=create('option',label);node.value=value;return node;};
  category.append(option('',tr('全部类别','All categories')));
  if(preset.id==='ground')category.append(option('road-series',tr('道路联测','Road tests')+' · '+roadScenarioIds.length));
  category.append(...courseScenarioGroups(preset).map(group=>option(group.id,tr(...group.name))));
  const scope=create('select');
  scope.setAttribute('aria-label',tr('按地图区域筛选','Filter by map area'));
  const numbers=new Map(preset.zones.map(({id},i)=>[id,String(i+1).padStart(2,'0')]));
  const labels=new Map(preset.zones.map(zone=>[zone.id,tr(...zone.name)]));
  const label=id=>numbers.get(id)+' · '+labels.get(id);
  scope.append(option('',tr('全部区域','All areas')),...preset.zones.map(zone=>option(zone.id,label(zone.id))));
  filters.append(query,category,scope);
  const results=create('section',null,'v3-course-results');
  const bar=create('div',null,'v3-course-results-header');
  const count=create('span');count.setAttribute('role','status');
  const reset=button(tr('清除筛选','Clear filters'),()=>{
    query.value=category.value=scope.value='';filter();query.focus();
  },'v3-course-clear');
  bar.append(count,reset);
  const cards=create('div',null,'v3-course-cards');
  const paging=create('div',null,'v3-course-pages'),number=create('span');
  const prev=button(tr('上一页','Previous'),()=>pageBy(-1),'v3-button v3-quiet');
  const next=button(tr('下一页','Next'),()=>pageBy(1),'v3-button v3-quiet');
  paging.append(prev,number,next);
  results.append(bar,cards,paging);
  const overview=create('section',null,'v3-course-overview');
  const mapHead=create('div',null,'v3-course-map-head');
  const locator=create('strong'),axis=create('small',tr('俯视 · 上方 −Z','Plan · −Z up'));
  mapHead.append(locator,axis);
  const mapBox=create('div',null,'v3-course-map-box');
  mapBox.setAttribute('role','group');mapBox.setAttribute('aria-label',tr('按地图编号选择区域','Select a numbered area'));
  const legend=create('div',null,'v3-course-map-legend');
  const selectedKey=create('span',tr('所选区域','Selection'),'v3-key-selected');
  const appliedKey=create('span',tr('已设起点所在区','Applied area'),'v3-key-applied');appliedKey.hidden=!activeId;
  legend.append(selectedKey,appliedKey,create('span',tr('点击编号筛选项目','Select a number to filter tests')));
  const info=create('div',null,'v3-course-browser-info');
  const mapNote=create('small',tr('示意图 · 箭头标起点，圆点标区域中心。','Diagram · arrow marks the start, dot marks the area centre.'));
  if(preset.id!=='ground')mapNote.textContent+=tr('色块是地物投影，不表示净空或水深。',' Shading marks objects in plan, not clearance or depth.');
  overview.append(mapHead,mapBox,legend,info,mapNote);
  content.append(filters,results,overview);
  const footer=create('footer');
  const chosen=create('div'),selection=create('strong');
  chosen.append(selection,create('small',tr('仅移动旁观相机，保留载具和环境。','Move the observer only. Keep the vehicle and environment.')));
  const preview=button(tr('在场景中预览','Preview in 3D'),()=>{
    if(!item?.view||!dialog.open)return;
    const id=item.id;dismiss();return onPreview(id);
  },'v3-button v3-primary v3-preview-area');
  footer.append(chosen,preview);
  dialog.append(head,content,footer);
  const active=activeId?resolveCourseScenario(activeId,preset):null;
  let page=0,found=[],item=null,resizeFrame=0;
  const pins=new Map();
  let mapWidth=0,mapHeight=0;

  function markPins(){
    for(const [id,pin] of pins){
      pin.setAttribute('aria-pressed',String(id===item?.zoneId));
      pin.classList.toggle('is-applied',id===active?.zoneId);
    }
  }

  const inSeries=entry=>category.value==='road-series'&&entry.guidedRun?.series;
  const titleOf=entry=>tr(...(inSeries(entry)?roadTitles[entry.id]:entry.name));
  function choose(next){
    item=next;
    for(const card of cards.children)if(card.dataset.scenarioId)card.setAttribute('aria-pressed',String(card.dataset.scenarioId===item?.id));
    markPins();
    locator.textContent=item?label(item.zoneId):tr('选择一个区域','Choose an area');
    selection.textContent=item?titleOf(item):tr('未选择测试项目','No test selected');
    preview.disabled=!item?.view;
    info.replaceChildren();
    if(!item)return;
    info.append(create('strong',titleOf(item)),create('p',tr(...(inSeries(item)?roadObjectives[item.id]:item.goal))));
    if(item.spawn){
      const point=item.spawn.positionM.map(v=>Number(v.toFixed(2))).join(', ');
      info.append(create('small',tr('起点','Start')+' · X, Y, Z  ('+point+') m'));
    }
  }

  function fill(preferredId){
    const total=Math.ceil(found.length/pageSize);
    const shown=found.slice(page*pageSize,(page+1)*pageSize).map(entry=>resolveCourseScenario(entry.id,preset));
    count.textContent=tr(found.length+' 项测试',found.length+' tests');
    number.textContent=(total?page+1:0)+' / '+total;
    prev.disabled=page<1;next.disabled=page>=total-1;
    paging.hidden=total<2;
    reset.disabled=!(query.value||scope.value||category.value);
    cards.replaceChildren();
    for(const candidate of shown){
      const card=button('',()=>choose(candidate),'v3-course-card');
      card.dataset.scenarioId=candidate.id;
      const text=create('span'),name=create('strong',titleOf(candidate));
      text.append(name,create('small',label(candidate.zoneId)));
      if(candidate.guidedRun?.series){
        const n=roadScenarioIds.indexOf(candidate.id)+1;
        text.append(create('em',tr('道路联测','Road tests')+' '+n+'/'+roadScenarioIds.length+' · '+candidate.guidedRun.vehicleScale+'× '));
      }
      if(candidate.id===activeId){
        text.append(create('em',tr('已设起点','Start set')));
      }
      if(candidate.zone)card.append(areaThumbnail(doc,preset,candidate));
      card.append(text);cards.append(card);
    }
    if(!shown.length)cards.append(create('p',tr('没有匹配的项目。可清除筛选，或直接点地图编号。','No matches. Clear filters or pick an area on the map.')));
    choose(shown.find(entry=>entry.id===preferredId)??shown[0]??null);
  }

  function pageBy(delta){
    page=Math.max(0,Math.min(Math.ceil(found.length/pageSize)-1,page+delta));
    fill();
  }

  function filter(preferredId){
    const series=category.value==='road-series';
    found=matchingCourseTests(preset,{category:series?'':category.value,zoneId:scope.value,query:query.value});
    if(series)found=roadScenarioIds.map(id=>found.find(item=>item.id===id)).filter(Boolean);
    const index=found.findIndex(entry=>entry.id===preferredId);
    page=Math.floor(Math.max(0,index)/pageSize);
    fill(preferredId);
  }

  function drawMap(){
    if(!dialog.open)return;
    const width=Math.max(224,mapBox.clientWidth),height=Math.max(224,mapBox.clientHeight);
    if(width===mapWidth&&height===mapHeight)return;
    mapWidth=width;mapHeight=height;
    const map=courseMap(preset,{width,height,padding:21});
    const image=drawing(doc,map,preset.id);
    const priorFocus=doc.activeElement?.dataset.zoneId;
    pins.clear();
    for(const {id,x,y,cx,cy} of placeAreaButtons(map)){
      image.append(svg(doc,'line',{x1:x,y1:y,x2:cx,y2:cy,class:'v3-area-leader'}),
        svg(doc,'circle',{cx:x,cy:y,r:2.5,class:'v3-area-centre'}));
      const pin=button(numbers.get(id),()=>{
        category.value=query.value='';scope.value=id;filter(item?.id);
      },'v3-course-pin');
      pin.title=label(id);
      pin.setAttribute('aria-label',label(id));
      pin.style.left=cx/width*100+'%';pin.style.top=cy/height*100+'%';
      pin.dataset.zoneId=id;
      pins.set(id,pin);
    }
    mapBox.replaceChildren(image,...pins.values());
    markPins();
    if(priorFocus)pins.get(priorFocus)?.focus({preventScroll:true});
  }
  const resize=()=>{
    win.cancelAnimationFrame(resizeFrame);
    resizeFrame=win.requestAnimationFrame(drawMap);
  };
  // Filtering can change the available height even without a window
  // resize. Children are absolutely positioned, so drawing cannot size it.
  const observer=new win.ResizeObserver(resize);
  function dismiss(){
    observer.disconnect();
    win.cancelAnimationFrame(resizeFrame);
    if(dialog.open)dialog.close();
    dialog.remove();
  }
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss();});
  dialog.addEventListener('close',dismiss,{once:true});
  query.addEventListener('input',()=>filter());
  category.addEventListener('change',()=>filter());
  scope.addEventListener('change',()=>filter());
  filter(selectedId);
  doc.body.append(dialog);
  dialog.showModal();
  drawMap();
  observer.observe(mapBox);
  if(!win.matchMedia('(pointer:coarse)').matches)query.focus({preventScroll:true});
  return {close:dismiss};
}
