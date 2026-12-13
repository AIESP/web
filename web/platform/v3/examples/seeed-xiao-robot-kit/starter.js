import {projectError,validateProject} from '../../project.js';
import {hashProjectBytes} from '../../project-storage.js';
import {readProjectZip} from '../../project-zip.js';
import {decodeGlbMesh,glbNodeRecords} from '../../models/glb-mesh.js';
import {identityMeshPose,MODEL_MESH_MIME,validateImportedMeshModel} from '../../models/imported-mesh-schema.js';
import {readModelBinary} from '../../../model-binary.js';
import {XIAO_PLUS} from '../../../xiao-robot-pwm.js';
import {FIRMWARE,ASSEMBLY} from './assets.js';
import {projectModelProductBindings} from '../../model-electronics.js';

const id='seeed-xiao-robot-kit';
const assetsRoot=new URL('../../../assets/seeed-xiao-robot-kit/',import.meta.url);
function invalid(){return projectError('INVALID_EXAMPLE','XIAO Robot Kit template verification failed.');}

// Refuse stale firmware, metadata and mesh bytes before writing any assets.
async function readPinned(fetchImpl,url,pin) {
  url.searchParams.set('v',pin.sha256);
  const response=await fetchImpl(url,{credentials:'same-origin',redirect:'error'});
  if(!response.ok||!response.body)throw projectError('EXAMPLE_UNAVAILABLE','Could not download the XIAO Robot Kit example.');
  const bytes=new Uint8Array(await readModelBinary(response,pin.compression,pin.bytes));
  if(bytes.byteLength!==pin.bytes||await hashProjectBytes(bytes)!==pin.sha256)throw invalid();
  return bytes;
}

async function readAssembly(fetchImpl) {
  const record=await readPinned(fetchImpl,new URL('assembly.json',assetsRoot),ASSEMBLY);
  const assembly=JSON.parse(new TextDecoder().decode(record));
  if(assembly.id!==id||assembly.schemaVersion!==1||assembly.binding.productId!==XIAO_PLUS)throw invalid();
  const data=await readPinned(fetchImpl,new URL('robot.glb.gz',assetsRoot),{...assembly,compression:'gzip'});
  const nodes=glbNodeRecords(decodeGlbMesh(data));
  const assetId='mesh-'+assembly.sha256;
  const resource={id:assetId,type:'model-mesh',storage:'local',sha256:assembly.sha256,bytes:data.byteLength,mime:MODEL_MESH_MIME};
  const model=validateImportedMeshModel({
    kind:'imported-mesh',id,name:'XIAO Robot Kit',assetId,nodes,
    // The original STEP looks towards +Z after the Y-up conversion. Face
    // the workbench's −Z front camera without rewriting the CAD frames.
    pose:{...identityMeshPose(),rotationRad:[0,Math.PI,0]},
    placements:nodes.map(node=>({nodeId:node.id,name:assembly.nodes[node.id].name})),
    source:{format:'glb2',name:'robot.glb',axis:'y-up',unit:'m',
      preparation:'Seeed Studio XIAO Robot Kit 0924 STEP. +X, +Z, −Y in metres. The separate XIAO Plus module sits at U3. Phone and power bank reference volumes omitted.'},
    productBindings:[assembly.binding],bindingPresets:[assembly.binding],
  });
  return {model,resource,data,assembly};
}

export async function readXiaoRobotTemplate({fetchImpl=globalThis.fetch,validateScene}={}) {
  const [firmware,{model,resource,data,assembly}]=await Promise.all([
    readPinned(fetchImpl,new URL('./self-test.aiesp.zip',import.meta.url),FIRMWARE),
    readAssembly(fetchImpl),
  ]);
  const {project,assets}=await readProjectZip(firmware,{validateScene});
  if(project.projectId!=='example-'+id||project.scene.productId!==XIAO_PLUS)throw invalid();
  project.resources.push(resource);
  project.models=[model];
  for(const item of project.scene.accessories){
    const pin=item.parameters.connector;
    const driven=pin==='U3'?null:item.parameters.nodeId.replace(/^motor-/,'wheel-').replace(/^servo-/,'shoulder-');
    if(!driven)continue;
    const axis=assembly.axes[driven];
    if(!axis||!assembly.nodes[driven])throw invalid();
    Object.assign(item.parameters,{driven,axis});
  }
  validateProject(project,{validateScene});
  assets.push({sha256:assembly.sha256,bytes:data.byteLength,mime:MODEL_MESH_MIME,data});
  return {project,assets};
}

// Only restore the geometry. Keep every authored file, controller, wiring
// change and firmware image in the active project exactly as the user left it.
export async function prepareXiaoAssemblyRestore({project,store,fetchImpl=globalThis.fetch}) {
  const models=project.models??[];
  if(models.some(model=>model.id===id))throw projectError('MODEL_ID_COLLISION','The chassis already exists.');
  const {model,resource,data}=await readAssembly(fetchImpl);
  if(project.scene.productId!==XIAO_PLUS||projectModelProductBindings(project).some(b=>b.controllerId==='primary'))model.productBindings=[];
  const prior=project.resources.find(item=>item.id===resource.id);
  if(prior&&Object.keys(resource).some(key=>resource[key]!==prior[key]))throw invalid();
  const receipt=await store.putAsset(data,{kind:'source',mime:resource.mime});
  if(receipt.sha256!==resource.sha256)throw invalid();
  return {model,operations:[
    {type:'set',field:'models',value:[...models,model]},
    ...(prior?[]:[{type:'set',field:'resources',value:[...project.resources,resource]}]),
  ]};
}
