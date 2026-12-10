// Exact raster silhouette of the selected first-edition 03 main mark.
// The source board is retained; only its white matte and ink colours change.
export const PULSE_SOURCE_CROP = Object.freeze({x:112,y:232,width:446,height:340});
const source = new URL('./pulse-03-mark-source.png', import.meta.url);
const mounted = new WeakMap();

function darkHeader(header) {
  for(let element=header;element;element=element.parentElement){
    const values=getComputedStyle(element).backgroundColor.match(/[\d.]+/g)?.map(Number);
    if(!values||values.length<3||(values[3]??1)<.5)continue;
    const rgb=values.slice(0,3).map(value=>{const s=value/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});
    return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]<.35;
  }
  return false;
}

export function usePulseBrand(header) {
  const mark=header?.querySelector('.v3-brand-mark');
  if(!mark)return;
  mounted.get(header)?.();
  const doc=header.ownerDocument,win=doc.defaultView,image=new Image();
  const icon=doc.createElement('canvas');icon.width=icon.height=128;icon.setAttribute('aria-hidden','true');
  const context=icon.getContext('2d');if(!context)return;
  let masks,disposed=false;
  function paint(){
    if(!masks||disposed)return;
    const theme=darkHeader(header)?'dark':'light';if(mark.dataset.theme===theme)return;
    const raster=masks[theme],width=120,height=width*PULSE_SOURCE_CROP.height/PULSE_SOURCE_CROP.width;
    context.clearRect(0,0,128,128);context.drawImage(raster,4,(128-height)/2,width,height);
    mark.dataset.theme=theme;header.dataset.brandTheme=theme;header.style.setProperty('--v3-brand-ink',theme==='dark'?'#f7faf8':'#111111');
    const favicon=doc.querySelector('link[rel=icon]');if(favicon)favicon.href=icon.toDataURL('image/png');
  }
  image.onload=()=>{
    if(disposed)return;
    const {width,height}=PULSE_SOURCE_CROP,original=doc.createElement('canvas');original.width=width;original.height=height;
    const sourceContext=original.getContext('2d',{willReadFrequently:true});if(!sourceContext)return;
    sourceContext.drawImage(image,0,0,width,height,0,0,width,height);
    const pixels=sourceContext.getImageData(0,0,width,height).data;masks={};
    for(const [theme,ink]of [['light',17],['dark',248]]){
      const raster=doc.createElement('canvas');raster.width=width;raster.height=height;
      const target=raster.getContext('2d'),result=target.createImageData(width,height);
      for(let i=0;i<pixels.length;i+=4){
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2],green=g>r+5&&g>b+2;
        const coverage=(255-r)/(green?255:248);if(coverage<.06)continue;
        result.data[i]=green?0:ink;result.data[i+1]=green?202:ink;result.data[i+2]=green?157:ink;
        result.data[i+3]=Math.round(Math.min(1,Math.max(0,(coverage-.02)/.98))*255);
      }
      target.putImageData(result,0,0);masks[theme]=raster;
    }
    mark.replaceChildren(icon);mark.dataset.identity='pulse-03-v1';delete mark.dataset.theme;paint();
  };
  const observer=new MutationObserver(paint);
  for(let element=header;element;element=element.parentElement)observer.observe(element,{attributes:true,attributeFilter:['class','style','data-theme']});
  const media=win.matchMedia('(prefers-color-scheme: dark)');media.addEventListener('change',paint);win.addEventListener('resize',paint);
  function dispose(){disposed=true;observer.disconnect();media.removeEventListener('change',paint);win.removeEventListener('resize',paint);win.removeEventListener('pagehide',dispose);mounted.delete(header);}
  win.addEventListener('pagehide',dispose,{once:true});mounted.set(header,dispose);image.src=source.href;
  return dispose;
}
