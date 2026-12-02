window.coverage=async function(names){
 const m=review.model,root=m.group,gl=review.renderer.getContext(),read=()=>{const a=new Uint8Array(900*800*4);gl.readPixels(0,0,900,800,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;},rows=[];
 for(const name of names){
  const face=root.getObjectByName(name);if(!face)throw Error('Missing source surface '+name);
  const part=review.metadata.parts.find(p=>p.name===name);if(part&&part.basis!=='image-measurement')throw Error('Never hide source CAD');
  const own=[face,...(face.userData.inspectionCompanions||[])],visible=own.map(o=>o.visible);
  try{for(const progress of[0,1]){
   const kit=name.startsWith('included-bridge-'),travel=kit?(name==='included-bridge-front-paper'?18:((name==='included-bridge-visible-head-photo')?-12:0)):(name==='name-paper'?24:-24),target=kit?[32,22,6+travel*progress]:[0,0,8+travel*progress],shift=kit?[32,22,-2+travel*progress]:[0,0,travel*progress];
   for(const rawPos of[[0,0,-100],[35,-45,-90],[-35,-45,-90],[0,0,100],[35,-45,90],[-35,-45,90],[0,100,8],[0,-100,8],[-100,0,8],[100,0,8],[-100,-50,12],[100,50,12],[-100,.3,15],[-100,-.3,15],[-12.05,-100,15],[100,12.05,15]]){
    const pos=rawPos.map((v,i)=>v+shift[i]);own.forEach(o=>o.visible=false);review.show(pos,42,target,progress);const hidden=read();own.forEach((o,i)=>o.visible=visible[i]);review.show(pos,42,target,progress);const rgb=read();let changedPixels=0;
    for(let i=0;i<rgb.length;i+=4)if(Math.max(Math.abs(rgb[i]-hidden[i]),Math.abs(rgb[i+1]-hidden[i+1]),Math.abs(rgb[i+2]-hidden[i+2]))>25)changedPixels++;
    rows.push({name,cameraMm:pos,targetMm:target,progress,changedPixels});
   }
  }}finally{own.forEach((o,i)=>o.visible=visible[i]);}
 }
 review.show(undefined,undefined,undefined,0);return rows;
};
