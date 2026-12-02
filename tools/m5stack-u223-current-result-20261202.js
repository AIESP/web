async(page)=>await page.evaluate(()=>{if(window.failure)throw Error(window.failure);return window.result;})
