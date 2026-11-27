// Run using the task-owned Playwright CLI wrapper session. Synthetic review
// values exercise draft/stale isolation and are never published as device scores.
async page => {
  const assert=(condition,message)=>{if(!condition)throw Error(message);},platform=new URL('./',page.url()),errors=[],checks=[];
  // Routing disables the test context's HTTP cache, so source-tree edits are
  // exercised even when the previous run fetched a heuristic-cacheable CSS file.
  await page.route('**/platform/**',route=>route.continue());
  await page.setViewportSize({width:1440,height:1080});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('adaptation.html?id=m5stack-c123',platform).href);await page.waitForSelector('#detail h2');
  await page.evaluate(()=>{localStorage.removeItem('esp-online-tester:appearance-reviews:v1');});await page.reload();await page.waitForSelector('#detail h2');
  assert((await page.locator('#detail h2').textContent()).includes('C123'),'Exact SKU deep link');
  assert((await page.locator('.overall strong').textContent()).includes('尚未'),'Unknown overall is not zero or 100');
  assert((await page.locator('.metrics').textContent()).includes('已列 6 项'),'Semantic inventory is displayed');checks.push('Exact SKU/unknown score/semantic counts');
  await page.locator('#kind').selectOption('controller');await page.locator('#brand').selectOption('M5Stack');await page.locator('#search').fill('U120');assert(await page.locator('.device-item').count()===0,'Accessory LCD must not be reclassified as selectable controller');
  await page.locator('#kind').selectOption('internal-product');assert(await page.locator('.device-item').count()>0,'Historical firmware identity stays separately discoverable');checks.push('Picker-hidden records are separate from controllers');
  await page.locator('#search').fill('');await page.locator('#kind').selectOption('accessory');await page.locator('#search').fill('A149');await page.locator('[data-subject-id="m5stack-atomic-voice-base-a149"]').click();
  assert((await page.locator('#detail').textContent()).includes('未采用'),'Rejected real external review attempt visible without awarding points');
  await page.getByRole('button',{name:'校验当前模型',exact:true}).click();await page.waitForFunction(()=>document.getElementById('review-status').textContent.includes('指纹一致'));checks.push('Actual asset and transitive renderer binding');
  const publicState=await page.evaluate(async()=>{const r=await(await fetch('./catalog/adaptation-audit.json')).json();return {subject:r.subjects.find(s=>s.id==='m5stack-atomic-voice-base-a149'),renderer:r.renderer.sha256};});
  const testReview={format:'esp-appearance-review',schemaVersion:1,subjectId:publicState.subject.id,rubricVersion:'appearance-v1',reviewer:{kind:'human',name:'Browser fixture only',version:'1'},reviewedAt:'2026-11-27T00:00:00Z',bindings:{assetSha256:publicState.subject.asset.sha256,rendererSha256:publicState.renderer,capture:{description:'Synthetic state-isolation fixture, no actual appearance judgment.',sha256:'1'.repeat(64)},references:[{id:'fixture-only-reference',sha256:'2'.repeat(64)}],renders:[{view:'fixture-only-front',sha256:'3'.repeat(64)}]},items:['silhouette','openings','connectors','surface','render'].map(id=>({id,score:3,visibleEvidence:['Synthetic test value; not device evidence.'],limitations:['State-isolation fixture only.']})),limitations:['Never publish this fixture as a device review.'],verdict:'approved'};
  const upload=async value=>{await page.locator('#review-file').setInputFiles({name:'fixture-review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});};
  await upload(testReview);await page.waitForFunction(()=>document.getElementById('review-status').textContent.includes('已导入本机外观草稿'));assert((await page.locator('.metrics .metric-value').first().textContent()).includes('75'),'Bound draft appearance score');assert((await page.locator('.overall strong').textContent()).includes('尚未'),'No fake runtime or overall completion');
  assert(await page.evaluate(()=>JSON.parse(localStorage.getItem('esp-online-tester:appearance-reviews:v1'))[0].verdict)==='draft','Import approval is forcibly draft');checks.push('Bound local draft does not grant runtime/overall/approval');
  testReview.bindings.assetSha256='0'.repeat(64);await upload(testReview);await page.waitForFunction(()=>document.getElementById('review-status').textContent.includes('过期评审'));assert((await page.locator('.metrics .metric-value').first().textContent()).includes('尚未'),'Stale appearance score excluded');checks.push('Changed asset binding invalidates score');
  await page.getByRole('button',{name:'移除本机评审',exact:true}).click();assert(await page.evaluate(()=>JSON.parse(localStorage.getItem('esp-online-tester:appearance-reviews:v1')).length)===0,'Local test review removed');
  const templateDownload=page.waitForEvent('download');await page.getByRole('button',{name:'导出评审模板',exact:true}).click();const template=await templateDownload;assert(template.suggestedFilename().endsWith('-appearance-review.json'),'Template export');checks.push('Template export and local removal');
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No narrow viewport horizontal overflow');assert(!await page.locator('#catalog-panel').isVisible(),'Mobile deep link prioritizes current assessment');await page.locator('#catalog-toggle').click();assert(await page.locator('#brand').isVisible(),'Mobile filters can open');await page.locator('#catalog-toggle').click();checks.push('390px viewport and collapsible filters');
  await page.setViewportSize({width:1440,height:1080});
  await page.goto(new URL('adaptation.html?id=m5stack-c123',platform).href);await page.waitForSelector('#detail h2');await page.getByRole('link',{name:'打开工作台 ↗',exact:true}).click();await page.locator('#product-adaptation[href$="id=m5stack-c123"]').waitFor({state:'visible'});
  const current=await page.evaluate(()=>({name:document.getElementById('product-name').textContent,href:document.getElementById('product-adaptation').getAttribute('href')}));assert(current.name.includes('AtomS3'),'Assessment opens the selected workbench SKU');assert(current.href.endsWith('id=m5stack-c123'),'Workbench assessment link tracks selected SKU');checks.push('Selected SKU round trip to workbench');
  await page.locator('#product-adaptation').click();await page.waitForSelector('#detail h2');
  assert(errors.length===0,'No browser exceptions: '+errors.join('; '));
  return {checks,errors,scoreFixturePublished:false,localReviewRemoved:true};
}
