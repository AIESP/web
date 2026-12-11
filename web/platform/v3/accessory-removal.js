import {assemblyContext,editAssembly,initialAssembly} from '../assembly.js';
import {projectAssemblyScene} from '../assembly-runtime.js';
import {validateSystemSpec} from './system/system-spec.js';
import {projectError} from './project.js';

/** Removing a catalog item disconnects its cables and its explicit payload mount. */
export function planAccessoryRemoval({scene,system={},catalog,accessoryId}){
  const graph=scene.assembly||initialAssembly(scene,catalog),device=graph.devices.find(device=>device.id===accessoryId);
  if(!device)throw projectError('ACCESSORY_NOT_FOUND','Choose an accessory currently present in this controller’s assembly.');
  const links=graph.links.filter(link=>link.a?.nodeId===accessoryId||link.b?.nodeId===accessoryId);
  const nextGraph=editAssembly(graph,{type:'remove',id:accessoryId},assemblyContext(scene,catalog));
  const nextScene=projectAssemblyScene(scene,nextGraph,catalog);
  let nextSystem=structuredClone(system),mounts=[];
  if(nextSystem?.plant){
    mounts=nextSystem.plant.mounts?.filter(mount=>mount.target.kind==='accessory'&&mount.target.id===accessoryId)||[];
    nextSystem.plant.mounts=(nextSystem.plant.mounts||[]).filter(mount=>!mounts.some(removed=>removed.id===mount.id));
  }
  if(nextSystem.type==='aiesp-system'){
    const product=catalog.products.find(product=>product.id===scene.productId);
    nextSystem=validateSystemSpec(nextSystem,product.runtime.board,{productId:product.id,accessoryIds:nextScene.accessories.map(accessory=>accessory.id)});
  }
  return {scene:nextScene,system:nextSystem,removed:{device:structuredClone(device),links:structuredClone(links),mounts},requiresReload:true};
}
