// Run with an isolated zh-CN desktop, example=none. The hidden flag and
// width change are controlled stimuli. Observe the browser's own RO events.
async page=>{
  const check=(value,message)=>{if(!value)throw Error(message);};
  await page.waitForFunction(()=>!!window.aiespWorkbench?.getProject());
  await page.evaluate(()=>aiespWorkbench.openPanel('models'));
  await page.waitForSelector('#scene-mount canvas:visible');
  const result=await page.evaluate(async()=>{
    const mount=document.querySelector('#scene-mount');
    const toolbar=document.querySelector('.viewer-observer-controls');
    const frames=async count=>{while(count--)await new Promise(resolve=>requestAnimationFrame(resolve));};
    const modal=()=>!!document.querySelector('#workbench-error[open]');
    const message='ResizeObserver loop completed with undelivered notifications.';
    const prior=Object.getOwnPropertyDescriptor(document,'hidden'),width=mount.style.width;
    const box=document.createElement('div');
    box.style.cssText='position:fixed;left:-100px;width:8px;height:8px';
    let hidden=false,warnings=0,calls=0;
    const onError=event=>{if(event.isTrusted&&event.message===message)warnings++;};
    const observer=new ResizeObserver(()=>{if(!calls++)box.style.width='14px';});
    await frames(8);
    const initialHeight=mount.clientHeight,states=[];
    window.addEventListener('error',onError,true);
    try{
      Object.defineProperty(document,'hidden',{get:()=>hidden,configurable:true});
      for(let index=0;index<4;index++){
        hidden=!hidden;document.dispatchEvent(new Event('visibilitychange'));
        mount.style.width=(mount.clientWidth-index-1)+'px';
        await frames(5);
        states.push({height:mount.clientHeight,toolbar:!toolbar.hidden,warnings,modal:modal()});
      }
      document.body.append(box);
      observer.observe(box);await frames(6);
      const native={warnings,modal:modal()};
      // A script actually throwing with this text must still be reported.
      window.dispatchEvent(new ErrorEvent('error',{message,error:new Error(message)}));
      const reported=modal();
      return {initialHeight,states,native,reported};
    }finally{
      observer.disconnect();box.remove();
      window.removeEventListener('error',onError,true);
      if(prior)Object.defineProperty(document,'hidden',prior);else delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));mount.style.width=width;
      document.querySelector('#workbench-error[open]')?.close();
    }
  });
  check(result.initialHeight>0&&result.states.every(s=>s.toolbar&&s.height===result.initialHeight&&!s.warnings&&!s.modal),'Resize changed the toolbar or triggered a loop');
  check(result.native.warnings===1&&!result.native.modal,'Browser warning lost or misreported as fatal');
  check(result.reported,'Actual script exception hidden');
  return result;
}
