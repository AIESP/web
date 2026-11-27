// Physical insertion state only; this does not assert power, voltage or a
// manufacturer-compatible route. The caller still validates exact hardware.
const idOf=item=>item?.accessoryId??item?.id;
const parentOf=item=>item?.viaAccessoryId??item?.wiring?.viaAccessoryId;
export function accessoryDescendantIds(items,id) {
  const seen=new Set([id]),result=[];
  for(let index=0,parents=[id];index<parents.length&&index<256;index++)for(const item of items||[]) {
    const child=idOf(item);
    if(parentOf(item)===parents[index]&&typeof child==='string'&&!seen.has(child)){seen.add(child);result.push(child);parents.push(child);}
  }
  return result;
}
export function accessoryPathConnected(items,id,connected=null) {
  const seen=new Set();
  while(typeof id==='string'&&seen.size<256) {
    if(seen.has(id))return false;seen.add(id);
    const matches=(items||[]).filter(item=>idOf(item)===id);
    if(matches.length!==1)return false;
    const item=matches[0];
    if(connected?!connected.has(id):item.connected===false)return false;
    const parent=parentOf(item);if(parent===undefined)return true;id=parent;
  }
  return false;
}
export function refreshAccessoryPaths(items) {
  return items.map(item=>parentOf(item)===undefined?item:{...item,effectiveConnected:accessoryPathConnected(items,idOf(item))});
}
