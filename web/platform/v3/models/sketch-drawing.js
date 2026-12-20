import {profileContours,outsideCorners} from './sketch-outline.js';

const fmt=n=>String(Number(n.toFixed(3)));
const coord=(x,y)=>x+','+y;
const steps=[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000];

// Section at a local Y coordinate of the same sampled loops used in 3D. Horizontal
// segments follow the upper half-open convention to avoid double hits.
export function sectionBands(points,at=0){
  const xs=[];
  for(const [i,[x,y]] of points.entries()){
    const [u,v]=points[(i+1)%points.length];
    if((y>at)!==(v>at))xs.push(x+(at-y)*(u-x)/(v-y));
  }
  xs.sort((a,b)=>a-b);
  const bands=[];
  for(let i=0;i+1<xs.length;i+=2)if(xs[i+1]>xs[i])bands.push([xs[i],xs[i+1]]);
  return bands;
}

export function sketchDrawing({svg,tr,onDrag,onPick,onDimension}){
  const doc=svg.ownerDocument;
  let frame,drag;
  function node(tag,attrs={},text=''){
    const element=doc.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
    element.textContent=text;return element;
  }
  function render({part,step,mode,drawing,activePoint,activeCut,editingCuts,invalid,sectionY=0}){
    const w=Math.max(300,svg.clientWidth),h=Math.max(174,svg.clientHeight);
    const small=w<490||h<306,font=small?11:13,section=mode==='section';
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    const elements=[],append=(...items)=>elements.push(...items);
    const line=(x1,y1,x2,y2,cls)=>node('line',{x1,y1,x2,y2,class:cls});
    const text=(x,y,content,cls='cad-coord',attrs={})=>node('text',{x,y,'font-size':font,class:cls,...attrs},content);
    const axes=drawing?drawing.span:part?.sizeM.map(n=>n*1000);
    if(!axes){svg.replaceChildren();frame=null;return;}
    const width=axes[0],height=axes[section?2:1];
    const scale=Math.min((w-(small?108:152))/width,(h-(small?78:122))/height);
    const cx=w/2+(small?7:13),cy=h/2+(small?5:8);
    const X=x=>cx+x*scale,Y=y=>cy-y*scale;
    const left=X(-width/2),right=X(width/2),top=Y(height/2),bottom=Y(-height/2);
    frame={cx,cy,scale,draw:!!drawing,edit:editingCuts&&!section&&!drawing};
    const interval=steps.find(n=>n*scale>=22)??1000,unit=interval*scale;
    const grid=[];
    for(let i=-Math.floor(cx/unit);cx+i*unit<w;i++)grid.push('M'+(cx+i*unit)+' 0V'+h);
    for(let i=-Math.floor(cy/unit);cy+i*unit<h;i++)grid.push('M0 '+(cy+i*unit)+'H'+w);
    append(node('path',{d:grid.join(''),class:'cad-grid'}),
      line(0,cy,w,cy,'cad-axis'),line(cx,0,cx,h,'cad-axis'),
      text(w-8,cy-7,'+X','cad-coord',{'text-anchor':'end'}),text(cx+(small?46:7),17,section?'+Z':'+Y'),
      text(12,h-11,tr('每格 ','Grid ')+fmt(interval)+' mm'));
    function path(loop){
      return 'M'+loop.points.map(([x,y])=>coord(X(x),Y(y))).join('L')+'Z';
    }
    function surface(d,cls='cad-surface'){return node('path',{d,class:cls,'fill-rule':'evenodd'});}
    function center(x,y,px=5){
      append(line(x-px,y,x+px,y,'cad-cross'),line(x,y-px,x,y+px,'cad-cross'));
    }
    if(drawing){
      const pts=drawing.points.map(([x,y])=>coord(X(x),Y(y)));
      append(node('rect',{x:left,y:top,width:width*scale,height:height*scale,class:'cad-bounds'}));
      if(pts.length)append(node('polyline',{points:pts.join(' '),class:'cad-stroke'}));
      if(pts.length>=3)append(node('line',{x1:X(drawing.points[0][0]),y1:Y(drawing.points[0][1]),x2:X(drawing.points.at(-1)[0]),y2:Y(drawing.points.at(-1)[1]),class:'cad-axis'}));
      center(cx,cy);
      for(const [i,[x,y]] of drawing.points.entries()){
        const selected=i===activePoint;
        append(node('circle',{cx:X(x),cy:Y(y),r:selected?6:4,class:'cad-handle'+(selected?' is-current':'')}),
          text(X(x)+8,Y(y)-8,String(i+1)),node('circle',{cx:X(x),cy:Y(y),r:10,'data-vertex':i,class:'cad-hit'}));
      }
      svg.replaceChildren(...elements);return;
    }
    const {outer,inner,holes,depth,floor}=profileContours(part,step);
    if(section){
      function slices(loop,lo,hi){
        return sectionBands(loop.points,sectionY).map(([x,u])=>'M'+coord(X(x),Y(lo))+'V'+Y(hi)+'H'+X(u)+'V'+Y(lo)+'Z').join('');
      }
      const base=-depth/2+floor;
      let d=slices(outer,-depth/2,depth/2);
      if(inner)d+=slices(inner,base,depth/2);
      for(const cut of holes)d+=slices(cut,-depth/2,base);
      append(surface(d,'cad-section'));
      if(inner&&floor>0){
        append(line(right+3,Y(base),right+13,Y(base),'cad-dim-line'),line(right+3,bottom,right+13,bottom,'cad-dim-line'),
          text(right+8,bottom+16,tr('底 ','Base ')+fmt(floor),'cad-anno',{'text-anchor':'middle'}));
      }
    }else{
      const cutPaths=holes.map(path).join('');
      if(inner){
        append(surface(path(outer)+path(inner),'cad-rim'));
        if(floor>0)append(surface(path(inner)+cutPaths));
      }else append(surface(path(outer)+cutPaths));
      const {clearanceMm,wallMm}=part.profile;
      if(clearanceMm!==undefined&&step>=2){
        const inset=(wallMm+clearanceMm)*scale;
        append(node('rect',{x:left+inset,y:top+inset,width:width*scale-2*inset,height:height*scale-2*inset,class:'cad-bounds'}));
        for(const [x,y] of outsideCorners(part))
          append(node('circle',{cx:X(x),cy:Y(y),r:5,class:'cad-corner-warning'}));
      }
      center(cx,cy);
      for(const hole of holes){
        const {x,y,index,sx,sy,w:cutW,h:cutH}=hole.cut;
        const xx=X(x),yy=Y(y),selected=editingCuts&&activeCut===index;
        if(selected)append(surface(path(hole),invalid?'cad-cut-bad':'cad-cut-active'));
        center(xx,yy);
        if(editingCuts)append(node('rect',{x:xx-Math.max(11,cutW*scale/2),y:yy-Math.max(11,cutH*scale/2),
          width:Math.max(22,cutW*scale),height:Math.max(22,cutH*scale),'data-cut':[index,sx,sy].join(','),class:'cad-hit'}));
      }
    }
    function dimension(x,y,label,key,angle=0){
      const group=node('g',{transform:'translate('+x+' '+y+') rotate('+angle+')',class:'cad-measure','data-dimension':key,role:'button',tabindex:0,'aria-label':label});
      const span=label.length*font*.62+15;
      group.append(node('rect',{x:-span/2,y:-12,width:span,height:24,rx:5}),text(0,4,label,'cad-anno',{'text-anchor':'middle'}));
      append(group);
    }
    const topY=top-(small?21:29),leftX=left-(small?24:36);
    append(line(left,top-4,left,topY-6,'cad-dim-line'),line(right,top-4,right,topY-6,'cad-dim-line'),
      line(left,topY,right,topY,'cad-dim-line'),line(left-4,top,leftX-6,top,'cad-dim-line'),
      line(left-4,bottom,leftX-6,bottom,'cad-dim-line'),line(leftX,top,leftX,bottom,'cad-dim-line'));
    for(const [x,y] of [[left,topY],[right,topY],[leftX,top],[leftX,bottom]])
      append(line(x-3,y+3,x+3,y-3,'cad-dim-tick'));
    dimension(cx,topY,(section&&sectionY?tr('外宽 ','Width '):'')+fmt(width)+' mm','widthMm');
    dimension(leftX,cy,fmt(height)+' mm',section?'depthMm':'heightMm',-90);
    if(!section&&editingCuts&&holes.length&&!invalid){
      const hole=part.profile.holes?.[activeCut];
      const x=Math.abs(hole?.xMm??0),y=Math.abs(hole?.yMm??0);
      if(!hole?.suppressed&&hole?.mirrorX&&x*scale>56){
        const base=Y(hole.mirrorY?y:hole.yMm);
        append(line(X(-x)+6,base,X(x)-6,base,'cad-pitch'));
        dimension(cx,base,fmt(2*x)+' mm','xMm');
      }
      if(!hole?.suppressed&&hole?.mirrorY&&y*scale>54){
        const edge=X(hole.mirrorX?x:hole.xMm);
        append(line(edge,Y(y)+6,edge,Y(-y)-6,'cad-pitch'));
        dimension(edge,cy,fmt(2*y)+' mm','yMm',-90);
      }
    }
    if(!section&&part.profile.cornerMm&&width*scale>130&&height*scale>64){
      const off=part.profile.cornerMm*scale*(1-Math.SQRT1_2);
      append(line(right-off,bottom-off,right+13,bottom+12,'cad-dim-line'));
      dimension(right+14,bottom+18,'R'+fmt(part.profile.cornerMm),'cornerMm');
    }
    svg.replaceChildren(...elements);
  }
  function local(event){
    const m=svg.getScreenCTM();
    if(!frame||!m)return null;
    const {x,y}=new DOMPoint(event.clientX,event.clientY).matrixTransform(m.inverse());
    return [(x-frame.cx)/frame.scale,(frame.cy-y)/frame.scale];
  }
  svg.addEventListener('keydown',e=>{
    const target=e.target.closest('[data-dimension]');
    if(target&&['Enter',' '].includes(e.key)){e.preventDefault();onDimension(target.dataset.dimension);}
  });
  svg.addEventListener('pointerdown',e=>{
    if(e.button!==0||!frame||drag)return;
    const hit=e.target.closest('[data-dimension],[data-cut],[data-vertex]')?.dataset;
    if(hit?.dimension){onDimension(hit.dimension);return;}
    if(!frame.draw&&!frame.edit)return;
    const start=local(e);if(!start)return;
    const cut=hit?.cut?.split(',').map(Number);
    drag={start,vertex:hit?.vertex===undefined?null:Number(hit.vertex),cut,moved:false};
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove',e=>{
    if(!drag||!svg.hasPointerCapture(e.pointerId))return;
    const p=local(e);if(!p)return;
    if(!drag.moved&&Math.hypot(...p.map((n,i)=>n-drag.start[i]))*frame.scale<3)return;
    if(drag.cut||drag.vertex!==null){onDrag(drag,p);drag.moved=true;}
  });
  svg.addEventListener('pointerup',e=>{
    if(!drag||!svg.hasPointerCapture(e.pointerId))return;
    const p=local(e),done=drag;drag=null;
    if(p&&!done.moved)onPick(done,p);
  });
  for(const event of ['pointercancel','lostpointercapture'])svg.addEventListener(event,()=>{drag=null;});
  return {render};
}
