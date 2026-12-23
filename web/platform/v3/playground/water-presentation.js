const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));

/** A display preference, never a change to the water or a mounted sensor. */
export function waterPresentationStyle({cameraRole='sensor',observerClarity=true,visibilityM=30,lightingLux=6500,heightAboveWaterM=0}={}) {
  const enhanced=cameraRole==='observer'&&observerClarity===true;
  const visibility=Number.isFinite(visibilityM)?Math.max(.05,visibilityM):30;
  const strength=Math.sqrt(Math.max(0,Number.isFinite(lightingLux)?lightingLux:6500)/12_000);
  const physicalExtinction=clamp(4/visibility,.08,7);
  // An elevated observer looks through air first. Relieve the distant fog
  // without erasing the depth tint of the seabed. No effect on sensors.
  const height=enhanced&&Number.isFinite(heightAboveWaterM)?Math.max(0,heightAboveWaterM):0;
  const blend=clamp((height-3)/33,0,1);
  const tint=.02*blend*blend*(3-2*blend);
  return {
    enhanced,
    mediumExtinction:enhanced?Math.min(.004,physicalExtinction*.018)+tint:physicalExtinction,
    fogVisibilityM:enhanced?Math.max(650,visibility*6,height*1.65):visibility,
    environmentIntensity:enhanced?Math.max(.82,.55*Math.min(1.8,strength)):.21*Math.min(1.8,strength),
    ambientIntensity:enhanced?Math.max(.62,.52*strength):.21*strength,
    background:enhanced?(height>0?'#418597':'#46777a'):'#255d6a',
    particleOpacity:enhanced?.18:1,
  };
}
