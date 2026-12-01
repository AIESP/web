// Only generated Pages geometry may use this reserved sibling path. Textures
// retain their ordinary local-file policy in the renderer and asset inventory.
const alias=/^\.\.\/_pages-geometry\/(gzip|gzip-xor-shuffle-24|gzip-split-indexed-12)\/([a-f0-9]{64})\.pages\.gz$/;
const local=name=>typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(name)&&!name.split('/').some(part=>part==='..'||part==='.'||!part);
export function geometryAssetName(metadata){
  const name=metadata.binary,match=typeof name==='string'&&name.match(alias);
  if(match){
    if(metadata.binaryCompression!==match[1]||metadata.artifacts?.[name]!==match[2])throw Error('Invalid geometry transport digest or compression binding');
  }else if(!local(name))throw Error('Invalid local model geometry path');
  return name;
}
export function geometryAssetUrl(metadata,modelUrl){
  const name=geometryAssetName(metadata),url=new URL(name,modelUrl),match=name.match(alias);
  if(match){
    const assets=new URL('../',modelUrl);
    if(!/\/assets\/[a-zA-Z0-9][a-zA-Z0-9._-]*\/model\.json(?:\.gz)?$/.test(modelUrl.pathname)||url.origin!==modelUrl.origin||url.pathname!==assets.pathname+`_pages-geometry/${match[1]}/${match[2]}.pages.gz`)throw Error('Geometry transport must stay inside local platform/assets');
  }
  const digest=metadata.artifacts?.[name];
  if(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest))url.searchParams.set('sha256',digest);
  return url;
}
