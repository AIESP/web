import {Vector3} from '../../vendor/three.module.min.js';

// Markers stay anchored to their projected points. First fit the numbers,
// then expand their names in free space without covering any other anchor.
// Match the 24 px badge height and 14 px leader in viewport.css.
export function placeCourseMarkers(pixels,width,height){
  const boxes=[];
  const options=['above','below','right','left'];
  function place(i,side,w){
    const [x,y,z]=pixels[i];
    if(Math.abs(z)>1||x<5||x>width-5||y<5||y>height-5)return;
    const left=side==='left'?x-14-w:side==='right'?x+14:x-w/2;
    const top=side==='above'?y-38:side==='below'?y+14:y-12;
    const right=left+w,bottom=top+24;
    if(left<2||top<2||right>width-2||bottom>height-2)return;
    if(pixels.some(([a,b])=>a>left-6&&a<right+6&&b>top-6&&b<bottom+6))return;
    if(boxes.some((r,j)=>r&&i!==j&&r.left<right+4&&r.right>left-4&&r.top<bottom+4&&r.bottom>top-4))return;
    return {left,right,top,bottom,side,compact:w===24};
  }
  // In a short pane the best spot for one number may be the only space
  // for its neighbour. Try the next side if needed (at most five pins).
  function fit(i){
    if(i<0)return true;
    for(const side of i?options:['below','left','above','right']){
      const box=place(i,side,24);
      if(!box)continue;
      boxes[i]=box;
      if(fit(i-1))return true;
      boxes[i]=null;
    }
    return false;
  }
  if(pixels.length>5||!fit(pixels.length-1)){
    // A panel can be collapsed almost to zero. Keep what still fits.
    for(let i=pixels.length-1;i>=0;i--){
      for(const side of options){
        boxes[i]=place(i,side,24);
        if(boxes[i])break;
      }
    }
  }
  for(let i=0;i<boxes.length;i++){
    if(boxes[i])boxes[i]=place(i,boxes[i].side,i?126:50)??boxes[i];
  }
  return boxes;
}

// DOM only. The scene, depth buffer, camera feeds and lidar never see pins.
export function createCourseMarkers(mount,root,camera){
  let layer,shown;
  const point=new Vector3();
  function clear(){
    if(!layer)return;
    layer.remove();layer=null;shown=null;
  }
  function update(markers){
    if(!markers?.length)return clear();
    if(shown!==markers){
      clear();
      shown=markers;
      const doc=mount.ownerDocument;
      layer=doc.createElement('div');
      layer.className='v3-course-markers';
      for(const {id,number,label} of markers){
        const pin=doc.createElement('span'),name=doc.createElement('span');
        pin.className='v3-course-marker';pin.dataset.gate=id;
        name.textContent=label;pin.setAttribute('aria-label',label?number+' '+label:number);
        pin.append(number,name);layer.append(pin);
      }
      mount.append(layer);
    }
    const width=mount.clientWidth,height=mount.clientHeight;
    const pixels=markers.map(({positionM})=>{
      point.fromArray(positionM).multiplyScalar(1000);
      root.localToWorld(point).project(camera);
      return [(1+point.x)*width*.5,(1-point.y)*height*.5,point.z];
    });
    const boxes=placeCourseMarkers(pixels,width,height);
    for(let i=0;i<pixels.length;i++){
      const box=boxes[i],pin=layer.children[i];
      pin.hidden=!box;
      if(!box)continue;
      pin.lastElementChild.hidden=box.compact||i===0;
      if(i===0)pin.firstChild.textContent=box.compact?markers[i].number[0]:markers[i].number;
      pin.dataset.side=box.side;
      pin.style.left=pixels[i][0]+'px';pin.style.top=pixels[i][1]+'px';
    }
  }
  return {update,clear};
}
