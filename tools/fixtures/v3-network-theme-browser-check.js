// Run with a fresh workbench=3 Stackoma page. No helper is connected.
async page=>{
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await page.evaluate(()=>{aiespWorkbench.openPanel('network');});
  const mode=page.locator('.network-connection select[data-mode]');
  const results=[];
  for(const [value,selector] of [['public-relay','[data-cloud-help]'],['local-helper','[data-local-help]']]){
    await mode.selectOption(value);
    const card=page.locator('.network-setup'+selector);
    await card.waitFor({state:'visible'});
    for(const theme of ['dark','light']){
      await page.emulateMedia({colorScheme:theme});
      await page.waitForFunction(next=>document.documentElement.dataset.theme===next,theme);
      results.push(await card.evaluate((card,theme)=>{
        const panel=card.closest('.network-panel');
        const rgb=color=>color.match(/[\d.]+/g).map(Number);
        const luminance=channels=>channels.slice(0,3).reduce((sum,byte,i)=>{
          const v=byte/255;
          return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
        },0);
        function background(element){
          const [r,g,b,a=1]=rgb(getComputedStyle(element).backgroundColor);
          if(a===1)return [r,g,b];
          const behind=background(element.parentElement);
          return [r,g,b].map((v,i)=>a*v+(1-a)*behind[i]);
        }
        const surface=luminance(background(card));
        if((theme==='dark'&&surface>.2)||(theme==='light'&&surface<.7))throw Error('Wrong '+theme+' setup card');
        if(card.scrollWidth>card.clientWidth+1||panel.scrollWidth>panel.clientWidth+1)throw Error('Network guide overflows');
        let minimum=Infinity;
        for(const selector of ['.network-description','.network-helper','.network-helper a','strong','li','code','p','a']){
          const nodes=(selector.startsWith('.')?panel:card).querySelectorAll(selector);
          if(!nodes.length)throw Error('Missing '+selector);
          for(const node of nodes){
            const bg=luminance(background(node)),fg=luminance(rgb(getComputedStyle(node).color));
            const ratio=(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
            if(!(ratio>=4.5))throw Error(theme+' '+selector+' contrast '+ratio);
            minimum=Math.min(minimum,ratio);
          }
        }
        return {mode:panel.querySelector('[data-mode]').value,theme,minimumContrast:minimum.toFixed(2)};
      },theme));
    }
  }
  return {passed:true,results};
}
