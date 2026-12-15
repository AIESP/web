// CSS hex alpha and a separate opacity describe the same property. Keep
// independent channels in projects so later color edits preserve opacity.
const pattern='^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$';
export const materialFields=()=>({
  color:{type:'string',pattern},
  opacity:{type:'number',minimum:0,maximum:1},
});

export function materialChannels(color,opacity,invalid){
  if(typeof color==='string'&&/^#[0-9a-f]{8}$/i.test(color)){
    if(opacity!==undefined)invalid('Use either #RRGGBBAA or a separate opacity, not both.');
    opacity=parseInt(color.slice(7),16)/255;
    color=color.slice(0,7);
  }
  return {color,opacity};
}
