// Open ?workbench=3&lang=zh-CN&demo=seeed-xiao-robot-kit in a fresh desktop profile.
async page=>{
 await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
 const v=async()=>page.evaluate(()=>aiespWorkbench.getProject().models.find(m=>m.nodes||m.placements));
 const original=await v();
 const select=page.locator('button.v3-mesh-tree-item[data-model-part-id=frame]');
 if(!await select.isVisible())await page.getByRole('button',{name:'模型',exact:true}).first().click();
 await select.click({timeout:8000});
 const form=page.locator('.v3-mesh-placement');
 const input=form.getByLabel('模型颜色'),apply=form.getByRole('button',{name:'保存修改'});
 await input.fill('#ff1133',{timeout:6500});
 await apply.click({timeout:7000});
 await page.waitForFunction(()=>aiespWorkbench.getProject().models[0].placements.some(o=>o.nodeId==='frame'&&o.color==='#ff1133'),null,{timeout:5000});
 const changed=await v();
 const strip=m=>m.placements.filter(o=>o.nodeId!=='frame');
 if(JSON.stringify(strip(original))!==JSON.stringify(strip(changed)))throw Error('changed sibling');
 const reset=form.locator('.v3-mesh-tint button');
 await reset.click({timeout:5000});
 await apply.click({timeout:7000});
 await page.waitForFunction(()=>!aiespWorkbench.getProject().models[0].placements.some(o=>o.nodeId==='frame'&&o.color),null,{timeout:5000});
 const restored=await v();
 if(JSON.stringify(original)!==JSON.stringify(restored))throw Error('Restore must preserve order, pose and mounting');
 return {color:changed.placements.find(t=>t.nodeId==='frame')?.color,restored:JSON.stringify(original)===JSON.stringify(restored)};
}
