import {projectError} from './project.js';

const SVG='http://www.w3.org/2000/svg';
const tags=new Set(['svg','g','path','rect','circle','ellipse','line','polyline','polygon','text','title','desc']);
const textTags=new Set(['text','title','desc']);
const numbers=new Set(['x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','width','height','stroke-width','stroke-miterlimit','font-size']);
const opacity=new Set(['opacity','fill-opacity','stroke-opacity']);
const options={
  'fill-rule':['nonzero','evenodd'],
  'stroke-linecap':['butt','round','square'],
  'stroke-linejoin':['round','bevel','miter'],
  'text-anchor':['start','middle','end'],
  'dominant-baseline':['auto','middle','central','hanging','alphabetic'],
  'font-family':['sans-serif','system-ui','serif','monospace'],
  'font-weight':['normal','bold','400','500','600','700','800','900'],
  'preserveAspectRatio':['none','xMidYMid meet','xMidYMid slice'],
};
const scalar=/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/u;
const paths=/^[mMlLhHvVcCsSqQtTaAzZ0-9.,eE+\-\s]+$/u;
const paint=/^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|[a-z]{1,32}|rgba?\([0-9.,%\s]+\))$/iu;
export const SVG_STICKER_LIMITS=Object.freeze({bytes:65_536,elements:256,depth:16,rasterEdge:512,aspect:24});
const fail=(message,code='UNSAFE_STICKER_SVG')=>{throw projectError(code,message);};
const valid=(value,max=32_768)=>scalar.test(value)&&Math.abs(Number(value))<=max;
const numberList=(text)=>text.trim().split(/[\s,]+/u);
const finiteList=(value)=>numberList(value).every(part=>valid(part));
const checkSignal=signal=>{if(signal?.aborted)fail('Sticker task was cancelled.','STICKER_CANCELLED');};

function allowedAttribute(key,value) {
  if (numbers.has(key)) return valid(value);
  if (opacity.has(key)) return valid(value,1)&&Number(value)>=0;
  if (Object.hasOwn(options,key)) return options[key].includes(value);
  if (['fill','stroke','color'].includes(key)) return value.length<64&&paint.test(value);
  if (key==='d') return paths.test(value)&&(value.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/gu)||[]).every(part=>valid(part));
  if (key==='points'||key==='stroke-dasharray') return value==='none'||finiteList(value);
  if (key==='transform') {
    const calls=[...value.matchAll(/(?:matrix|translate|scale|rotate|skew[XY])\(([-+0-9.,eE\s]+)\)/gu)];
    return calls.length>0&&calls.length<=16&&calls.every(match=>finiteList(match[1]))&&
      value.replace(/(?:matrix|translate|scale|rotate|skew[XY])\(([-+0-9.,eE\s]+)\)/gu,'').trim()==='';
  }
  return false;
}

/** Copy approved static vector shapes into a fresh SVG document. */
export function sanitizeSvgSticker(input,{document=globalThis.document}={}) {
  const limits=SVG_STICKER_LIMITS;
  if (typeof input!=='string'||input.length>limits.bytes||new TextEncoder().encode(input).length>limits.bytes) {
    fail('Sticker SVG must contain at most 64 KiB of vector markup.','STICKER_SVG_LIMIT');
  }
  const xml=input.trim().replace(/^<\?xml(?=\s)[^?]{1,180}\?>\s*/u,'');
  if (/<\?|<!\s*(?:DOCTYPE|ENTITY)/iu.test(xml)) fail('SVG processing instructions and entity declarations are disabled.');
  const view=document?.defaultView;
  if (!view?.DOMParser) fail('Sticker SVG rendering requires a browser.','STICKER_RENDER_UNAVAILABLE');
  const parsed=new view.DOMParser().parseFromString(xml,'image/svg+xml');
  const root=parsed.documentElement;
  if (root?.localName!=='svg'||root.prefix||![SVG,null].includes(root.namespaceURI)||
    parsed.getElementsByTagName('parsererror').length) fail('Provide a valid inline SVG document.');
  const dimensions=root.getAttribute('viewBox')?.trim()
    || `0 0 ${(root.getAttribute('width')||'').replace(/px$/u,'')} ${(root.getAttribute('height')||'').replace(/px$/u,'')}`;
  const parts=numberList(dimensions);
  if (parts.length!==4||!parts.every(part=>valid(part))) fail('Sticker SVG needs a finite viewBox or numeric width and height.');
  const [, , width, height]=parts.map(Number);
  if (width<=0||height<=0||Math.max(width/height,height/width)>limits.aspect) fail('Sticker SVG viewBox has an unsupported size or aspect ratio.');
  const imageWidth=Math.max(1,Math.round(limits.rasterEdge*width/Math.max(width,height)));
  const imageHeight=Math.max(1,Math.round(limits.rasterEdge*height/Math.max(width,height)));
  const clean=document.implementation.createDocument(SVG,'svg');
  let count=0;
  function copy(source,target,depth) {
    if (++count>limits.elements||depth>limits.depth) fail('Sticker SVG contains too many nested shapes.','STICKER_SVG_LIMIT');
    const tag=source.localName;
    if (!tags.has(tag)||source.prefix||![SVG,null].includes(source.namespaceURI)||(tag==='svg'&&depth!==1)) {
      fail('Sticker SVG supports static shapes and text only.');
    }
    for (const attr of source.attributes) {
      const {name,value}=attr;
      if (depth===1&&name==='xmlns'&&value===SVG) continue;
      if (attr.namespaceURI||attr.prefix) fail('SVG attributes cannot use an external namespace.');
      if (depth===1&&['width','height','viewBox','version'].includes(name)) continue;
      if (!allowedAttribute(name,value.trim())) fail('Sticker SVG contains an unsupported attribute or paint reference.');
      target.setAttribute(name,value.trim());
    }
    for (const child of source.childNodes) {
      if (child.nodeType===1) {
        if (textTags.has(tag)||!['svg','g'].includes(tag)) fail('A sticker shape cannot contain other elements.');
        const element=clean.createElementNS(SVG,child.localName);
        copy(child,element,depth+1);
        target.append(element);
      } else if (child.nodeType===3) {
        if (textTags.has(tag)) target.append(clean.createTextNode(child.nodeValue));
        else if (child.nodeValue.trim()) fail('Sticker text must be inside a text element.');
      } else if (child.nodeType!==8) fail('Sticker SVG contains unsupported document content.');
    }
  }
  copy(root,clean.documentElement,1);
  clean.documentElement.setAttribute('viewBox',parts.map(Number).join(' '));
  clean.documentElement.setAttribute('width',String(imageWidth));
  clean.documentElement.setAttribute('height',String(imageHeight));
  return {svg:new view.XMLSerializer().serializeToString(clean.documentElement),width:imageWidth,height:imageHeight};
}

export async function rasterizeSvgSticker(source,{signal,document=globalThis.document}={}) {
  checkSignal(signal);
  const {svg,width,height}=sanitizeSvgSticker(source,{document});
  const view=document.defaultView;
  const url=view.URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  const image=new view.Image();
  const abort=()=>{image.src='';};
  signal?.addEventListener('abort',abort,{once:true});
  try {
    image.src=url;
    try { await image.decode(); }
    catch { checkSignal(signal); fail('The approved sticker could not be drawn.','STICKER_RASTER_FAILED'); }
    checkSignal(signal);
    const canvas=document.createElement('canvas');
    canvas.width=width;
    canvas.height=height;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    if (!context) fail('Sticker canvas is unavailable.','STICKER_RENDER_UNAVAILABLE');
    context.drawImage(image,0,0,width,height);
    const rgba=context.getImageData(0,0,width,height).data;
    for (let at=3;at<rgba.length;at+=4) {
      if (rgba[at]>0) return {svg,canvas,aspect:width/height};
    }
    fail('The sticker contains no visible pixels.','EMPTY_STICKER');
  } finally {
    signal?.removeEventListener('abort',abort);
    view.URL.revokeObjectURL(url);
  }
}
