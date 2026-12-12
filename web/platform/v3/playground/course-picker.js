import {playgroundPreset} from './presets.js';
import {courseScenarios,resolveCourseScenario} from './scenario-catalog.js';

// Observer captures from town, air-race-loop and underwater-canyon. The
// launcher itself needs neither a WebGL context nor a second copy of a scene.
const venues=[
  ['ground','straight-lane',['地面','Ground'],['路口、并道、盘山公路','Junctions, merges, hairpins']],
  ['air','air-calibration-hover',['空中','Air'],['竞速门、厂房、镜面房','Gates, warehouses, mirrors']],
  ['water','harbor-departure',['水域','Water'],['港口、浅礁、海底峡谷','Harbors, reefs, canyons']],
];

export function courseSuggestion({flight,plant}){
  if(flight?.enabled)return 'air';
  const rotary=new Set(plant?.actuators?.filter(a=>['bus-velocity','pwm-continuous','dual-pwm-dc'].includes(a.kind))
    .map(a=>a.jointId));
  const wheels=new Set(plant?.bodies?.filter(body=>body.kind==='dynamic'&&body.collision?.shape==='cylinder').map(body=>body.id));
  if(plant?.joints?.some(joint=>rotary.has(joint.id)&&wheels.has(joint.childId)))return 'ground';
  return null;
}

export function mountCoursePicker({root,create,tr,activate}){
  if(!root)return null;
  const intro=create('div',null,'v3-course-intro');
  const title=create('h2',tr('选择测试场地','Choose a test environment'));
  const plan=create('p'),list=create('div',null,'v3-course-list');
  const status=create('p',null,'v3-course-choice-status');
  status.setAttribute('role','status');
  intro.append(title,plan);
  root.replaceChildren(intro,list,status);
  let pending=false;
  const cards=venues.map(([id,scenarioId,label,detail])=>{
    const preset=playgroundPreset(id),total=courseScenarios(preset).length;
    const scenario=resolveCourseScenario(scenarioId,preset);
    const action=create('button',null,'v3-course-choice');
    action.type='button';action.dataset.playground=id;
    const image=create('img');image.alt='';image.loading='lazy';
    image.src=new URL(`./previews/${id}.jpg`,import.meta.url).href;
    const content=create('span',null,'v3-course-description'),heading=create('span');
    heading.append(create('strong',tr(...label)),create('span',tr(total+' 项测试',total+' tests')));
    const launch=create('span',null,'v3-course-go');
    content.append(heading,create('span',tr(...detail)),launch);
    action.append(image,content);
    action.addEventListener('click',async()=>{
      if(pending)return;
      pending=true;
      for(const card of cards)card.action.disabled=true;
      status.textContent=tr('正在布置场地…','Preparing the course…');
      try{await activate(id,action.dataset.preview==='true'?undefined:scenarioId);status.textContent='';}
      catch(error){status.textContent=error.message;}
      finally{pending=false;for(const card of cards)card.action.disabled=false;}
    });
    list.append(action);
    return {id,action,launch,scenario};
  });
  return function update({name,flight,plant}){
    const preferred=courseSuggestion({flight,plant});
    for(const {id,action,launch,scenario} of cards){
      const preview=!name || !!preferred && id!==preferred;
      action.classList.toggle('is-suggested',id===preferred);
      action.dataset.preview=String(preview);
      launch.textContent=(preview?tr('浏览场地','Explore') : tr(...scenario.name))+' →';
    }
    plan.textContent=preferred==='ground'
      ? tr(`${name} 已连接驱动轮。建议从地面直道开始，观察位移和制动。`,`${name} drives the wheels. Try a straight run and measure stopping.`)
      :preferred==='air'
        ? tr(`${name} 已启用飞行仿真，建议先检查悬停。`,`Flight is enabled on ${name}. Start with a hover test.`)
        :name
          ? tr(`${name} 有可测量的运动部件，请按实际驱动方式选择场地。`,`Choose a course suited to the mechanism on ${name}.`)
          :tr('当前项目可浏览场地。接入可运动的机构或启用飞行仿真后，就能记录载具测试。',
            'Explore any course. Add a moving mechanism or enable flight to record vehicle trials.');
  };
}
