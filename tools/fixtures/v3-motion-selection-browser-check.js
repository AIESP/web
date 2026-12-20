// Use a disposable fresh zh-CN profile. No guest or hardware input is required.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.setViewportSize({width:1440,height:920});
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject()?.models?.length);
  const tab=name=>page.getByRole('tab',{name,exact:true}).first().click();
  await tab('设备');
  const stage=page.locator('#scene-mount'),ruler=stage.locator('.viewer-scale-ruler');
  await page.locator('#scene-mount[data-model-status=ready] .viewer-scale-ruler[data-scale-mm]').waitFor();
  const fit=()=>page.getByRole('button',{name:'适应',exact:true}).click();
  const scale=async()=>Number(await ruler.getAttribute('data-scale-mm'));
  await fit();
  const initial=await scale();
  const canvas=stage.locator('canvas[data-engine]').first();
  const scroll=()=>canvas.evaluate(el=>{
    for(let index=0;index<14;index++)el.dispatchEvent(new WheelEvent('wheel',{deltaY:700,bubbles:true,cancelable:true}));
  });
  await scroll();
  const far=await scale();
  check(initial>0&&far>initial&&far<initial*100,'Repeated wheel input retains a device-scale ruler');
  await scroll();check(await scale()===far,'Zoom reaches a stable outer limit');
  await fit();check(await scale()===initial,'Fit restores the physical scale');
  const expectScale=value=>page.waitForFunction(value=>Number(document.querySelector('#scene-mount .viewer-scale-ruler')?.dataset.scaleMm)===value,value,{timeout:3000});
  await page.evaluate(()=>{
    const camera=aiespWorkbench.observerCamera,view=camera.get();
    // Simulate a saved orbit from a version with the 10000x zoom limit.
    camera.set({...view,eyeMm:view.eyeMm.map((v,i)=>view.targetMm[i]+(v-view.targetMm[i])*10000)});
  });
  await expectScale(far);
  await page.evaluate(()=>{aiespWorkbench.observerCamera.fit();});
  await expectScale(initial);
  await page.evaluate(()=>{aiespWorkbench.observerCamera.zoom(1e6);});
  await expectScale(far);
  await fit();

  await page.locator('.v3-project-button').click();
  await page.getByRole('menuitem',{name:'新建项目',exact:true}).click();
  await page.locator('[name="starter"][value="servo-bench"]').check();
  await page.getByRole('dialog').getByRole('button',{name:'确定',exact:true}).click();
  const motion=page.locator('.v3-motion-panel'),view=motion.locator('.ps-viewport canvas');
  await view.waitFor({timeout:15000});
  const system=()=>page.evaluate(()=>JSON.stringify(aiespWorkbench.getProject().system));
  const before=await system();
  const diagram=page.locator('.v3-connections-panel'),inspector=diagram.locator('.pd-inspector');
  const select=motion.locator('.ps-motion-info select');
  const physical=diagram.locator('.pd-physical');
  const expectSelection=async(body,joint)=>{
    await motion.locator('.ps-view-state[data-body-id="'+body+'"][data-joint-id="'+joint+'"]').waitFor();
    check(await select.inputValue()===joint,'Joint selector matches the viewport');
  };
  const inspect=inspector.getByRole('button',{name:'查看驱动与供电',exact:true});
  await tab('系统连接图');
  await diagram.locator('[data-diagram-view=mechanical]').click();
  await physical.locator('summary').click();
  await physical.getByRole('button',{name:'关节 · axle',exact:true}).click();
  await expectSelection('','axle');await inspect.click();
  await page.locator('.ps-route-summary button[aria-pressed=true]').filter({hasText:'CH1 · axle'}).waitFor();
  await tab('系统连接图');await page.keyboard.press('Escape');
  if(await inspector.isVisible())await inspector.getByRole('button',{name:'关闭连接详情'}).click();
  const lever=diagram.locator('.pd-relation-row [data-node-id="body:primary:lever"]');
  await lever.click();await expectSelection('lever','tilt');
  check(await inspect.isVisible(),'Lever has its authored incoming drive route');
  await inspector.getByRole('button',{name:'在机构运动中定位'}).click();
  await expectSelection('lever','tilt');
  await inspect.click();
  await page.locator('.ps-route-summary button[aria-pressed=true]').filter({hasText:'CH0 · tilt'}).waitFor();
  await tab('系统连接图');
  await select.selectOption('axle');
  await inspector.locator('.pd-inspector-heading strong').filter({hasText:'关节 · axle'}).waitFor();
  await expectSelection('','axle');
  await motion.getByRole('button',{name:'重新居中',exact:true}).click();
  // Hit the physical mesh using its hover label. Avoid assumptions about
  // dock dimensions or the projected position of a specific assembly.
  const point=await view.evaluate(el=>{
    const rect=el.getBoundingClientRect();
    for(let y=.15;y<.85;y+=.025)for(let x=.55;x<.96;x+=.025){
      el.dispatchEvent(new PointerEvent('pointermove',{clientX:rect.left+rect.width*x,clientY:rect.top+rect.height*y,pointerType:'mouse'}));
      if(el.title.includes('lever')&&el.title.includes('tilt'))return {x:rect.width*x,y:rect.height*y};
    }
  });
  check(point,'Hover identifies the lever and its real joint');
  await view.click({position:point});
  await expectSelection('lever','tilt');
  check(await lever.getAttribute('aria-pressed')==='true','Picking a mesh selects its body in the diagram');
  await inspector.getByRole('button',{name:'关闭连接详情'}).click();
  await physical.getByRole('button',{name:'刚体 · ground',exact:true}).click();
  await expectSelection('ground','');
  check(!await inspect.isVisible(),'Unconnected body cannot inherit the previous PWM route');
  await inspector.getByRole('button',{name:'关闭连接详情'}).click();
  await diagram.locator('.pd-relation-row [data-node-id="device:primary:pwm"]').first().click();
  await inspect.click();
  await page.locator('.ps-route-summary button[aria-pressed=true]').filter({hasText:'CH0 · tilt'}).waitFor();
  await expectSelection('','tilt');
  check((await system())===before,'Observation leaves the saved mechanism unchanged');
  return {passed:true,scaleMm:{initial,far},body:'lever',joint:'tilt',channels:[0,1]};
}
