// Run in the task-owned headless Playwright session at runtime407/review.html.
// Change start/count for each batch; close and verify the session between batches.
async page => {
 await page.waitForFunction(()=>window.ready===true);
 return await page.evaluate(({start,count})=>window.audit.run(start,count),{start:0,count:10});
}
