async page=>{
  // Run via playwright-cli run-code --filename=tools/platform-xiao-robot-browser.js
  // in an isolated, fresh context at /platform/?workbench=3&lang=zh-CN.
  // The current project is untouched. Edits use only the new disposable copy.
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const button=name=>page.getByRole('button',{name,exact:true});
  const kit='seeed-xiao-robot-kit',board='seeed-xiao-esp32s3-plus';
  const pending=[],errors=[];
  const failed=response=>{if(response.status()>=400&&/xiao-robot-kit|xiao-esp32s3-plus|esp32sim\.wasm/.test(response.url()))pending.push(response.status());};
  const error=reason=>errors.push(String(reason).slice(0,140));
  page.on('pageerror',error);page.on('response',failed);
  try{
    await page.setViewportSize({width:1630,height:990});
    await page.waitForFunction(()=>window.aiespWorkbench?.getProject?.()?.projectId,null,{timeout:90000});
    const oldId=await page.evaluate(()=>window.aiespWorkbench.getProject().projectId);
    await page.getByRole('banner').getByRole('button',{name:/⌄$/}).first().click();
    await page.getByText('新建项目',{exact:true}).first().click();
    await page.locator('[name=starter][value=seeed-xiao-robot-kit]').check();
    await button('确定').click();
    await page.waitForFunction(oldId=>{
      const w=window.aiespWorkbench;
      return w?.getProject()?.projectId!==oldId&&w?.getProject()?.scene.productId==='seeed-xiao-esp32s3-plus'&&
        w?.observeModelDisplays?.().some(d=>d.attached);
    },oldId,{timeout:120000});
    await page.locator('[data-imported-mesh-preview]').first().waitFor({state:'visible'});
    const initial=await page.evaluate(async()=>{
      const w=window.aiespWorkbench,p=w.getProject(),kit=await w.execute('model_kit_mounts',{});
      return {model:p.models[0].id,nodeCount:p.models[0].nodes.length,empty:p.models[0].nodes.some(n=>n.id==='xiao-slot'&&!n.mesh),
        sku:p.scene.productId,accessories:p.scene.accessories.length,build:p.build?.lastBuild?.paths?.length,
        mount:kit.seats[0]?.binding?.nodeId,source:p.files['main/main.c']?.length};
    });
    check(initial.sku===board&&initial.model===kit&&initial.nodeCount===33&&initial.empty&&initial.mount==='xiao-slot'&&initial.build===4,
      'Expected an empty U3 seat, attached Plus and four firmware artifacts');
    await button('▶ 启动').click();
    await page.waitForFunction(()=>document.body.innerText.includes('XIAO self-test complete: outputs idle, servos centered'),null,{timeout:90000});
    const sample=async(mask)=>page.evaluate(async mask=>{
      const w=window.aiespWorkbench,s=await w.api.observe(),modelId='seeed-xiao-robot-kit';
      const motor=id=>s.motors.find(entry=>entry.id===id)?.signedDuty,servo=id=>s.servos.find(entry=>entry.id===id)?.pulseWidthUs;
      const output=[motor('M1'),motor('M2'),servo('SERVO1'),servo('SERVO2')];
      if(mask&&!output.every((value,i)=>Number.isFinite(value)&&Math.abs(value-mask[i])<(i<2?.01:2)))return null;
      const poses=['wheel-right','wheel-left','shoulder-right','shoulder-left'].map(nodeId=>w.projectModels.getMeshNode({modelId,nodeId})?.quaternion.toArray());
      return {output,time:s.motorOutput?.guestTime,feedback:s.motorOutput?.feedback,poses};
    },mask);
    const read=async mask=>{
      const end=Date.now()+10000;
      while(Date.now()<end){const value=await sample(mask);if(value)return value;await page.waitForTimeout(35);}
      throw Error('Expected actual LEDC output '+mask.join(', ')+' but got '+JSON.stringify((await sample()).output));
    };
    const idle=[0,0,1500,1500],first=await read(idle),outputs=[];
    check(first.feedback===false&&first.time>4.7,'Expected an open-loop electrical self-test');
    for(const [key,mask] of [['R',[.45,0,1500,1500]],['L',[0,.45,1500,1500]],['F',[.45,.45,1500,1500]],
      ['B',[-.45,-.45,1500,1500]],['U',[0,0,1720,1280]],['D',[0,0,1280,1720]],['S',idle]]){
      const before=await sample();
      await page.getByRole('button',{name:new RegExp(' · '+key+'$')}).first().click();
      const value=await read(mask);
      const different=(a,b)=>1-Math.abs(a.reduce((n,v,i)=>n+v*b[i],0))>1e-6;
      if(key==='R'||key==='L'){
        const driven=key==='R'?0:1;
        await page.waitForTimeout(190);
        const live=await sample();
        check(different(value.poses[driven],live.poses[driven]),'Wheel did not move: '+key);
        check(!different(value.poses[1-driven],live.poses[1-driven]),'Disconnected wheel followed sibling: '+key);
      }else if(key==='U'||key==='D'){
        check([2,3].every(i=>different(before.poses[i],value.poses[i])),'Both servo pivots must move');
      }
      outputs.push({key,output:value.output,guestS:value.time});
    }
    const before=await page.evaluate(()=>aiespWorkbench.getProject().revision);
    await button('查看安装位').click();
    const focus=await page.evaluate(()=>{
      const w=aiespWorkbench,v=w.observerCamera.get();
      // After loading firmware the assembly can have a different global yaw.
      const node=w.projectModels.getMeshNode({modelId:'seeed-xiao-robot-kit',nodeId:'xiao-slot'});
      const local=point=>node.worldToLocal(node.position.clone().fromArray(point));
      return {...v,fromRear:local(v.eyeMm).z<-.05&&local(v.targetMm).length()<1e-5};
    });
    check(focus.fromRear&&focus.context==='models:assembly','Expected a view from behind the carrier');
    check(await page.evaluate(()=>aiespWorkbench.getProject().revision)===before,'Inspection edited the project');
    await button('拆下主控').click();
    await button('装上主控').waitFor({state:'visible'});
    const detached=await page.evaluate(()=>window.aiespWorkbench.observeModelDisplays().length===0);
    check(detached,'Unmounting left a rendered module');
    await page.evaluate(()=>aiespWorkbench.execute('workbench_observer_view',{panel:'models',front:true}));
    const empty=await page.evaluate(()=>aiespWorkbench.execute('model_kit_focus',{modelId:'seeed-xiao-robot-kit',nodeId:'xiao-slot'}));
    check(empty.controllerId===null&&empty.view.targetMm.every((v,i)=>Math.abs(focus.targetMm[i]-v)<.01),'Lost the empty socket position');
    await button('正面').first().click();
    const front=await page.evaluate(()=>{
      const w=aiespWorkbench,v=w.observerCamera.get();
      const node=w.projectModels.getMeshNode({modelId:'seeed-xiao-robot-kit',nodeId:'xiao-slot'});
      return node.worldToLocal(node.position.clone().fromArray(v.eyeMm)).z>.05;
    });
    check(front,'Front must return to the opposite side of the U3 socket after starting firmware');
    await button('装上主控').click();
    const mounted=()=>page.waitForFunction(()=>window.aiespWorkbench.observeModelDisplays().some(item=>item.attached),null,{timeout:60000});
    await mounted();
    await button('更多操作：XIAO Robot Kit').click();
    await page.getByRole('menuitem',{name:'从装配移除',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'从装配移除',exact:true}).click();
    await button('装回 XIAO Robot Kit').waitFor({state:'visible'});
    const bare=await page.evaluate(()=>{
      const w=window.aiespWorkbench,p=w.getProject();
      return {parts:p.models.length,sku:p.scene.productId,source:p.files['main/main.c']?.length,build:p.build.lastBuild.paths.length,
        displays:w.observeModelDisplays().length,preview:!!document.querySelector('[data-imported-mesh-preview]')};
    });
    check(!bare.parts&&bare.sku===board&&bare.source===initial.source&&bare.build===4&&!bare.displays&&!bare.preview,'Removing the body changed the electronics');
    await button('装回 XIAO Robot Kit').click();await mounted();
    await page.evaluate(()=>window.aiespWorkbench.saveProject());
    const saved=await page.evaluate(()=>window.aiespWorkbench.getProject().projectId);
    await page.reload();
    await page.waitForFunction(saved=>window.aiespWorkbench?.getProject?.()?.projectId===saved,saved,{timeout:90000});
    await mounted();
    check(!pending.length&&!errors.length,'Browser errors '+JSON.stringify({pending,errors}));
    return {initial,outputs,detached,bare,restoredAfterReload:true,errors};
  }finally{page.off('pageerror',error);page.off('response',failed);}
}
