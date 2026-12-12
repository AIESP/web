// Start with the default Stackoma V6 project and no saved playground.
async page=>{
  const check=(condition,message)=>{if(!condition)throw Error(message);};
  const call=(name,args={})=>page.evaluate(([name,args])=>aiespWorkbench.execute(name,args),[name,args]);
  await page.waitForFunction(()=>!!window.aiespWorkbench?.playground);
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  const list=page.locator('.v3-course-choice');
  await list.first().waitFor();
  check(await list.count()===3,'Three venue choices');
  check(await page.locator('.v3-course-choice.is-suggested').getAttribute('data-playground')==='ground','Wheeled project');
  await page.waitForFunction(()=>[...document.querySelectorAll('.v3-course-choice img')].every(node=>node.naturalWidth>0));
  check(!await page.evaluate(()=>aiespWorkbench.getProject().workspace.playground),'No automatic course change');
  const venue=id=>page.locator('.v3-course-choice[data-playground="'+id+'"]');
  const stored=()=>page.evaluate(()=>aiespWorkbench.getProject().workspace.playground);
  await venue('air').click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().workspace.playground?.id==='air');
  check((await stored()).scenarioId===null,'A wheeled robot should not start a hover exercise');
  await call('playground_configure',{id:'none'});
  await venue('ground').click();
  await page.waitForFunction(()=>aiespWorkbench.getProject().workspace.playground?.scenarioId==='straight-lane');
  const tests=page.locator('.v3-trials-panel');
  await tests.waitFor();
  await page.waitForFunction(()=>document.querySelector('.v3-trial-identity')?.textContent.includes('chassis'));
  check((await stored()).vehicleScale===10,'Ground scale');
  const result=await call('playground_trial_read');
  check(result.vehicle.controllerId==='chassis','Measure the physical controller, independent of the code editor');
  check(await page.evaluate(()=>aiespWorkbench.getControllerContext().id==='primary'),'Choosing a course should not switch the code target');
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'仿真',exact:true}).click();
  const mobileTest=page.locator('.v3-playground-commands .v3-mobile-trials');
  await mobileTest.click();
  await tests.getByRole('button',{name:'返回场景'}).click();
  await mobileTest.waitFor();
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No mobile page overflow');
  check((await stored()).scenarioId==='straight-lane','Mobile navigation must preserve the scenario');
  return {passed:true,controller:result.vehicle.controllerId};
}
