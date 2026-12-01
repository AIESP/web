import {HOST_NODE} from './assembly.js';
import {physicalAccessoryRoute,physicalAccessoryReservation} from './accessory-routing.js';

// Explicit application is the only bridge from the editor to guest routing.
// Unsupported graph edges remain visual; no new peripheral support is implied.
export function projectAssemblyScene(scene,graph,catalog) {
  const product=catalog.products.find(p=>p.id===scene.productId);
  const next={...structuredClone(scene),assembly:{...structuredClone(graph),appliedRevision:graph.revision},accessories:graph.devices.map(d=>({id:d.id,catalogId:d.catalogId,parameters:structuredClone(d.parameters),wiring:d.binding==='logical-uart1'?{mode:'logical',port:'uart1'}:{mode:'visual'}}))};
  for(const device of next.accessories){
    const link=graph.links.find(l=>l.a&&l.b?.nodeId===device.id&&l.b.portId==='in');if(!link)continue;
    device.wiring=link.a.nodeId===HOST_NODE&&link.a.portId==='grove'?{mode:'physical',interfaceId:'grove'}:{mode:'physical',viaAccessoryId:link.a.nodeId,portId:link.a.portId};
  }
  // Evaluate the complete tentative graph, so a leaf can see its hub ancestry.
  const tentative=structuredClone(next);
  for(const device of next.accessories)if(device.wiring.mode==='physical'&&physicalAccessoryReservation(product,device,catalog.accessories.find(d=>d.id===device.catalogId),tentative,catalog))throw Error('部分针脚由内部功能占用，不能外接。');
  for(const device of next.accessories)if(device.wiring.mode==='physical'&&!physicalAccessoryRoute(product,device,catalog.accessories.find(d=>d.id===device.catalogId),tentative,catalog))device.wiring={mode:'visual'};
  return next;
}
