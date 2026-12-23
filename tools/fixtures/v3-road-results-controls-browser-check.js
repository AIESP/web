// Isolate the launcher and its asynchronous callbacks from the actual driver.
// No guest commands are sent. Use v3-road-results-browser-check.js on real runs.
async page=>page.evaluate(async()=>{
  // Match the running page even if Pages was deployed again during the drive.
  const assets=new URL(document.getElementById('platform-bootstrap')?.src||document.baseURI);
  const demoModule=name=>{
    const url=new URL('./v3/examples/stackoma-v6/'+name+'.js',document.baseURI);
    if(assets.searchParams.has('v'))url.searchParams.set('v',assets.searchParams.get('v'));
    return import(url.href);
  };
  const {roadScenarioIds}=await demoModule('road-run-ids');
  const {mountLapUI}=await demoModule('lap-ui');
  const check=(ok,label)=>{if(!ok)throw Error(label);};
  const create=(tag,label,style)=>{
    const el=document.createElement(tag);
    if(label)el.textContent=label;
    if(style)el.className=style;
    return el;
  };
  const button=(label,action,style='v3-button')=>{
    const el=create('button',label,style);el.type='button';el.onclick=action;return el;
  };
  const scene=create('div'),bar=create('section'),actions=create('div');
  scene.append(create('div',null,'v3-course-intro'));bar.append(actions);
  const root=create('div');root.append(scene,bar);
  root.style.cssText='position:fixed;top:-10000px;left:0';document.body.append(root);
  const find=name=>root.querySelector('.v3-'+name);
  const value={projectId:'first',workspace:{}},project={get:()=>value,getContext:()=>({projectId:value.projectId})};
  const idle={stage:'idle',active:false};
  const lap={status:()=>idle,trace:()=>[]};
  const calls=[];
  let resolve;
  const execute=(name,args)=>{
    calls.push({name,args});
    if(name==='playground_lap_run'||name==='run_radio_link')return new Promise(done=>{resolve=done;});
  };
  const ui=mountLapUI({bar,actions,workbench:{mounts:{sceneEmpty:scene}},create,button,lap,execute,tr:zh=>zh,project});
  try{
    const run=find('road-launch'),select=find('road-chooser'),single=find('road-start');
    check(scene.contains(run)&&run.dataset.route==='road-series'&&select.value===roadScenarioIds[0],'Default to first drive and all roads');
    check(JSON.stringify(Array.from(select.options,o=>o.value))===JSON.stringify([...roadScenarioIds,'circle-lap','hairpin-turn']),'Separate flat practice');
    check(!ui.focusTest('not-a-road')&&ui.focusTest('grade-control')&&select.value==='grade-control'&&
      single.dataset.route==='grade-control'&&document.activeElement===single&&!calls.length,'Map focus cannot drive');
    ui.busy(true);run.click();single.click();
    check(run.disabled&&single.disabled&&!calls.length&&!ui.focusTest('s-bend'),'Manual driving excludes the test driver');
    ui.busy(false);
    select.value='s-bend';select.dispatchEvent(new Event('change'));
    check(!calls.length&&single.dataset.route==='s-bend','Selection alone cannot drive');
    const test=single.onclick();run.click();
    check(run.disabled&&single.disabled&&calls.length===1&&calls[0].args.scenarioId==='s-bend','Start exactly one selected test');
    resolve();await test;
    value.workspace.playground={id:'ground',scenarioId:'s-bend'};ui.refresh(value);
    check(actions.contains(run)&&select.value==='s-bend','Keep the controls on the configured ground');
    const job=run.onclick();
    check(calls.at(-1).args.scenarioId==='road-series','Start the series from the same launcher');
    const switching={scenarioId:'road-series',stage:'switching',active:true,caseIndex:0,results:[],progress:1/roadScenarioIds.length};
    ui.update(switching);
    check(!find('lap-stop').disabled&&run.disabled,'Switching remains cancellable');
    await find('lap-stop').onclick();
    check(calls.at(-1).name==='playground_lap_stop'&&calls.at(-1).args.scope==='lap','Stop the active test only');
    ui.update({...switching,active:false,stage:'interrupted',reason:'cancelled'});
    resolve();await job;
    find('lap-close').click();
    check(!find('road-last').hidden,'Report survives dismissal');
    ui.update({scenarioId:'lead-braking',stage:'driving',active:true,vehicleScale:10,samples:210,
      totalCourseDistanceM:18.44,stationM:18.5,routeLengthM:35,metrics:{minGapM:1.41},speedMps:1.2,totalSimTimeS:18.7});
    const braking=find('road-line').textContent;
    check(braking.includes('18.44 m')&&braking.includes('最小净距 1.41 m')&&!braking.includes('35.00 m'),
      'Follow the lead vehicle without promising an end-of-lane target');
    ui.update({scenarioId:'pedestrian-crosswalk',stage:'braking',active:true,vehicleScale:10,samples:225,
      stationM:12.2,waitingForClearance:true,totalCourseDistanceM:12.2,metrics:{pedestrianTravelM:5.27,lineGapM:.91},speedMps:0,totalSimTimeS:14});
    const crossing=find('road-line').textContent;
    check(find('road-title').textContent.includes('停车让行'),'Stopped while waiting for pedestrian');
    check(crossing.includes('距停止线 0.91 m')&&crossing.includes('行人已走 5.27 m'),'Keep waiting for the crosswalk to clear');
    ui.update({scenarioId:'s-bend',stage:'checking',active:true});
    ui.update({scenarioId:'s-bend',stage:'failed',active:false,reason:'link-down',driveIssued:false});
    const restore=find('lap-actions').querySelector('button.v3-primary:not([hidden])');
    const reconnect=restore.onclick();
    check(calls.at(-1).name==='run_radio_link','Reconnect is explicit');
    value.projectId='second';ui.update(idle);ui.refresh(value);
    resolve();await reconnect;
    check(calls.length===4&&find('road-last').hidden&&find('lap-panel').hidden,'No reports or deferred retries cross projects');
    value.workspace.playground={id:'water'};ui.refresh(value);
    check(find('road-options').hidden&&!ui.focusTest('s-bend'),'Never select a road in another venue');
    return {passed:true,commands:calls.map(c=>c.name)};
  }finally{
    ui.dispose();root.remove();
    check(!find('road-options')&&!find('lap-panel'),'Release all controls');
  }
})
