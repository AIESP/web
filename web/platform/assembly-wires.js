// Diagram coordinates only; these paths never describe a physical cable.
const number=value=>Number(value.toFixed(2));
const point=p=>p.map(number).join(' ');
export function assemblyWireRoute(a,b,{lane=0,sourceBox,targetBox}={}) {
  const start=a||[b[0]-56,b[1]-24],finish=b||[a[0]+56,a[1]+24],dx=finish[0]-start[0];
  if(dx>=32){
    const reach=Math.min(160,Math.max(16,dx*.48)),c1=[start[0]+reach,start[1]],c2=[finish[0]-reach,finish[1]];
    return {d:`M ${point(start)} C ${point(c1)} ${point(c2)} ${point(finish)}`,label:[(start[0]+finish[0])/2,(start[1]+finish[1])/2-9],start,finish,bounds:{right:Math.max(start[0],finish[0]),bottom:Math.max(start[1],finish[1])}};
  }
  // Reversed/manual placements travel around the outside of both cards.
  const right=Math.max(sourceBox?.right??start[0],targetBox?.right??finish[0],start[0])+28+(lane%4)*12,left=Math.max(4,Math.min(sourceBox?.left??start[0]-40,targetBox?.left??finish[0],finish[0])-20),bottom=Math.max(sourceBox?.bottom??start[1],targetBox?.bottom??finish[1],start[1],finish[1])+28+(lane%4)*12;
  const vertices=[start,[right,start[1]],[right,bottom],[left,bottom],[left,finish[1]],finish];
  let d=`M ${point(start)}`;
  for(let i=1;i<vertices.length-1;i++){
    const prev=vertices[i-1],corner=vertices[i],next=vertices[i+1],before=Math.hypot(corner[0]-prev[0],corner[1]-prev[1]),after=Math.hypot(next[0]-corner[0],next[1]-corner[1]),radius=Math.min(12,before/2,after/2);
    if(!radius){d+=` L ${point(corner)}`;continue;}
    const enter=corner.map((v,j)=>v+(prev[j]-v)*radius/before),leave=corner.map((v,j)=>v+(next[j]-v)*radius/after);d+=` L ${point(enter)} Q ${point(corner)} ${point(leave)}`;
  }
  d+=` L ${point(finish)}`;return {d,label:[(right+left)/2,bottom-9],start,finish,bounds:{right,bottom}};
}
