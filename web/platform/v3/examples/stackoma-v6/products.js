export const STACKOMA_V6_ASSEMBLY_SHA = '8ec97084052fc0bfcbba7882491f955c7a622db581d50a1b9a340a3dea5387bd';

export function hasStackomaV6Assembly(project) {
  const model = project.models?.find(model=>model.id==='stackoma-v6' && model.kind==='imported-mesh');
  return !!model && project.resources.some(resource=>resource.id===model.assetId && resource.sha256===STACKOMA_V6_ASSEMBLY_SHA);
}

// Rigid placements in the released GLB's node frames, in metres. K151's base
// seats on the head mount with its screen forward. Core2's rear seats on the
// cradle with its screen downward. The library models retain their mm scale.
export const STACKOMA_PRODUCT_BINDINGS = [
  {controllerId:'primary',productId:'m5stack-k151',modelId:'stackoma-v6',nodeId:'stackchan-unit',
    replaceNodes:['stackchan-head','stackchan-display','stackchan-expression'],
    positionM:[0,.0435,.00558],rotationRad:[0,Math.PI,0]},
  {controllerId:'chassis',productId:'m5stack-k010-v11',modelId:'stackoma-v6',nodeId:'core2-unit',
    replaceNodes:['core2-display'],positionM:[0,-.00825,0],rotationRad:[Math.PI/2,0,0]},
];
