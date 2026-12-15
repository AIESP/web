// Fresh ?workbench=3&lang=zh-CN&example=none on a disposable origin only.
async page=>{
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const close=(actual,expected)=>actual.length===expected.length&&actual.every((n,i)=>Math.abs(n-expected[i])<1e-6);
  await page.evaluate(async()=>{const w=aiespWorkbench;const p=w.getProject();if(p.scene.productId!=='m5stack-stopwatch')await w.execute("controller_replace",{controllerId:"primary",productId:"m5stack-stopwatch"});await w.setSpace('build');w.showResource('models');w.openPanel("models");w.showAi()});
  const panel=page.locator('.v3-mesh-panel');
  const button=name=>panel.getByRole('button',{name,exact:true});
  const field=(label,axis)=>panel.getByRole('group',{name:label,exact:true}).getByRole('spinbutton',{name:axis,exact:true});
  const view=()=>page.evaluate(()=>aiespWorkbench.observerCamera.get());
  const geometry=()=>page.evaluate(()=>aiespWorkbench.getProject().models);
  const call=(name,args)=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  await page.waitForFunction(()=>aiespWorkbench.projectModels.getDeviceSizeMm()?.[0]===52&&!!aiespWorkbench.observerCamera.get());
  await button('添加部件').click();
  const first=(await geometry())[0];
  check(close(first.parts[0].sizeM,[.008,.004,.006]),'StopWatch default size');
  check(first.positionM[0]>.030&&first.positionM[0]<.045,'Part should be beside the watch');
  await panel.getByRole('tab',{name:'← 部件列表'}).click();
  const dest=panel.getByRole('combobox',{name:'添加到'});
  check(await dest.inputValue()==='child','Default parent missing');
  await dest.selectOption('root');
  await button('添加部件').click();
  const [a,b]=(await geometry())[0].parts;
  check(!b.parentId&&b.positionM[0]>(a.sizeM[0]+b.sizeM[0])/2,'Root sibling overlaps first part');
  const original=await geometry();
  await button('定位选中').click();const zoom=await view();
  await button('查看整机').click();const whole=await view();
  const distance=v=>Math.hypot(...v.eyeMm.map((x,i)=>x-v.targetMm[i]));
  check(distance(zoom)<distance(whole)&&JSON.stringify(await geometry())===JSON.stringify(original),'Focus moved parts or did not zoom');
  const rotation=[0,0,Math.SQRT1_2,Math.SQRT1_2];
  const cube={shape:'box',sizeM:[.008,.004,.006]};
  const modelId='strap',partId='hole-guide';
  await call('model_save',{id:modelId,name:'挂耳',positionM:[.03,0,0],scale:[2,3,1],parts:[
    {...cube,id:'frame',name:'支座',positionM:[.005,0,0],rotation},
    {...cube,id:partId,name:'耳片',parentId:'frame',positionM:[.004,0,0]},
    {...cube,id:'tip',name:'端点',parentId:partId,positionM:[.006,0,0]},
  ]});
  const selected=await call('model_select',{kind:'parametric',modelId,partId,focus:true});
  check(!!selected.view?.eyeMm,'AI selection did not focus the observer');
  const read=()=>call('model_part_read',{modelId,partId});
  const before=await read();
  check(before.relativeTo.id==='frame'&&close(before.assemblyPositionM,[.04,.012,0]),'Mixed up assembly and parent positions');
  check((await panel.locator('.v3-mesh-path').innerText()).includes('挂耳 › 支座 › 耳片'),'Missing parent chain');
  const axis=panel.locator('.v3-position-compass b').first();
  check(await axis.evaluate(e=>parseFloat(e.style.top)<25),'Parent X should point up');
  await button('整机坐标').click();
  check(await axis.evaluate(e=>parseFloat(e.style.left)>75),'Assembly X should point right');
  check(await field('整机位置 · mm','Y').inputValue()==='12','Wrong assembly input');
  await field('整机位置 · mm','Y').fill('18');
  await button('相对父级').click();
  check(await field('相对位置 · mm','X').inputValue()==='6','Failed inverse transform');
  await call('project_write_file',{path:'main/main.c',content:'// concurrent code'});
  await button('保存修改').click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().models.at(-1).parts[1].positionM[0]>.0059);
  const translated=await read();
  check(close(translated.assemblyPositionM,[.04,.018,0]),'Position changed during concurrent code edit');
  await panel.getByText('名称与几何层级',{exact:true}).click();
  const parent=panel.getByRole('combobox',{name:'几何父部件'});
  check(await parent.locator('option').count()===2,'Descendants should not be valid parents');
  await parent.selectOption('');
  await button('保存修改').click();
  await page.waitForFunction(()=>!aiespWorkbench.getProject().models.at(-1).parts[1].parentId);
  const reparented=await read();
  check(close(reparented.assemblyPositionM,translated.assemblyPositionM)&&close(reparented.part.rotation,rotation),'Reparent moved or rotated the part');
  check((await call('project_read_file',{path:'main/main.c'})).content==='// concurrent code','Saving a part reverted the file');
  const x=field('相对位置 · mm','X');
  await x.fill('13');
  const stored=await call('model_part_set',{modelId,part:{...reparented.part,color:'#ffcc22'}});
  check(await x.inputValue()==='13'&&await button('保存修改').isDisabled(),'An overlapping model edit replaced or accepted a draft');
  const warning=panel.locator('.v3-mesh-conflict');
  check(await warning.isVisible()&&await warning.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return document.elementFromPoint(rect.left+8,rect.top+8)===el;
  }),'Model conflict explanation not visible beside save controls');
  await button('撤销输入').click();
  check(await warning.isHidden()&&await button('保存修改').isEnabled()&&Math.abs(Number(await x.inputValue())-stored.part.positionM[0]*1000)<1e-6,'Did not refresh the stored pose');
  check((await read()).part.color==='#ffcc22','Revert overwrote the concurrent model edit');
  check(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Sidebar overflow');
  return {sizeMm:first.parts[0].sizeM.map(n=>n*1000),positionMm:reparented.assemblyPositionM.map(n=>Math.round(n*1000)),focused:true};
}
