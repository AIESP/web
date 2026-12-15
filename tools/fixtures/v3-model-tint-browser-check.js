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
 const opacity=form.getByLabel('不透明度',{exact:true});
 await opacity.fill('45');
 await apply.click();
 await page.waitForFunction(()=>aiespWorkbench.getProject().models[0].placements.some(o=>o.nodeId==='frame'&&o.opacity===0.45));
 const tinted=await v();
 const node=tinted.placements.find(o=>o.nodeId==='frame');
 if(node.color!=='#ff1133'||node.pose||JSON.stringify(strip(tinted))!==JSON.stringify(strip(original)))throw Error('Opacity changed the color, pose or another part');
 const reset=form.getByRole('button',{name:'恢复原色',exact:true});
 await reset.click({timeout:5000});
 await form.getByRole('button',{name:'恢复继承的不透明度'}).click();
 await apply.click({timeout:7000});
 await page.waitForFunction(()=>!aiespWorkbench.getProject().models[0].placements.some(o=>o.nodeId==='frame'&&o.color),null,{timeout:5000});
 const restored=await v();
 if(JSON.stringify(original)!==JSON.stringify(restored))throw Error('Restore must preserve order, pose and mounting');
 return {opacity:node.opacity,color:changed.placements.find(t=>t.nodeId==='frame')?.color,restored:JSON.stringify(original)===JSON.stringify(restored)};
}
