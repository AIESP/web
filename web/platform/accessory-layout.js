// Pure, bounded presentation layout. Inputs are measured geometry bounds in mm;
// this module does not touch transforms, materials, connectors or guest routing.
const limit=32,obstacleLimit=33,maxCoordinate=1e7;
const vector=value=>Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=maxCoordinate);
function bounds(value){
  if(!value||!vector(value.min)||!vector(value.max)||value.min.some((n,i)=>n>value.max[i]))throw Error('Invalid measured accessory bounds');
  return {min:[...value.min],max:[...value.max]};
}

/**
 * Place measured, already-rotated local AABBs to the right of fixed obstacles.
 * Each item is {id,bounds:{min,max},position:[x,y,z]}; bounds exclude the item
 * root's translation but include its rotation, scale and source CAD offsets.
 * Returned translations preserve z. Scene order determines rows and columns;
 * no placement state or completion-order history is retained.
 */
export function planVisualAccessoryLayout(items=[],obstacles=[],{columns=3,gapMm=12}={}){
  if(!Array.isArray(items)||items.length>limit||!Array.isArray(obstacles)||obstacles.length>obstacleLimit)throw Error('Accessory layout exceeds bounded scene size');
  if(!Number.isInteger(columns)||columns<1||columns>3||!Number.isFinite(gapMm)||gapMm<=0||gapMm>1000)throw Error('Invalid accessory layout spacing');
  const ids=new Set();
  const measured=items.map(item=>{
    if(typeof item?.id!=='string'||!item.id||ids.has(item.id)||!vector(item.position))throw Error('Accessory layout requires unique ids and finite positions');
    ids.add(item.id);return {...item,bounds:bounds(item.bounds)};
  });
  const fixed=obstacles.map(bounds),widths=Array(columns).fill(0),heights=[];
  for(const[itemIndex,item]of measured.entries()){
    const row=Math.floor(itemIndex/columns),column=itemIndex%columns;
    widths[column]=Math.max(widths[column],item.bounds.max[0]-item.bounds.min[0]);heights[row]=Math.max(heights[row]||0,item.bounds.max[1]-item.bounds.min[1]);
  }
  const startX=fixed.length?Math.max(...fixed.map(box=>box.max[0]))+gapMm:0;
  const startTop=fixed.length?Math.max(...fixed.map(box=>box.max[1])):0;
  const lefts=widths.map((_,i)=>startX+widths.slice(0,i).reduce((sum,width)=>sum+width+gapMm,0));
  const tops=heights.map((_,i)=>startTop-heights.slice(0,i).reduce((sum,height)=>sum+height+gapMm,0));
  return measured.map((item,index)=>{
    const row=Math.floor(index/columns),column=index%columns;
    const position=[lefts[column]-item.bounds.min[0],tops[row]-item.bounds.max[1],item.position[2]];
    if(!vector(position))throw Error('Measured accessory layout exceeds coordinate bounds');
    return {id:item.id,position,row,column};
  });
}
