import {readModelBinary} from '../../model-binary.js';
import {projectError} from '../project.js';
import {hashProjectBytes} from '../project-storage.js';

// Only for pinned, same-origin example files. A stalled connection can be
// retried once, but a failed size, decompression or hash check must stop.
export async function readTemplateAsset(url,pin,{fetchImpl=globalThis.fetch,onProgress,idleMs=30000,signal}={}) {
  const {bytes,sha256,compression}=pin,total=pin.gzipBytes??bytes;
  const invalid=()=>projectError('INVALID_EXAMPLE','The example file does not match the pinned version.');
  const unavailable=()=>projectError('EXAMPLE_UNAVAILABLE','Could not download the example file.');
  for(let attempt=1;attempt<=2;attempt++){
    signal?.throwIfAborted();
    const request=new AbortController();
    const cancel=()=>request.abort();
    signal?.addEventListener('abort',cancel,{once:true});
    let timeout,loaded=0,last=-1,received=false;
    const progress=()=>{
      clearTimeout(timeout);
      timeout=setTimeout(()=>request.abort(),idleMs);
      const percent=Math.floor(loaded*100/total);
      if(percent!==last)onProgress?.({phase:'download',loaded,total,attempt});
      last=percent;
    };
    try {
      progress();
      const response=await fetchImpl(url,{credentials:'same-origin',redirect:'error',signal:request.signal,...(attempt===2?{cache:'reload'}:{})});
      if(!response.ok||!response.body){
        request.abort();
        if(attempt===1&&(response.status===408||response.status>=500))continue;
        throw unavailable();
      }
      received=true;
      const body=response.body.pipeThrough(new TransformStream({transform(chunk,output){
        loaded+=chunk.byteLength;
        if(loaded>total)throw invalid();
        progress();output.enqueue(chunk);
      }}),{signal:request.signal});
      const data=await readModelBinary({body,headers:response.headers},compression,bytes);
      clearTimeout(timeout);
      if(loaded!==total||data.byteLength!==bytes||await hashProjectBytes(data)!==sha256)throw invalid();
      signal?.throwIfAborted();
      return data;
    }catch(error){
      signal?.throwIfAborted();
      if(['INVALID_EXAMPLE','EXAMPLE_UNAVAILABLE','CRYPTO_UNAVAILABLE'].includes(error.code))throw error;
      // A compressed stream can fail even when transport completed normally.
      if(received&&!request.signal.aborted&&!(error instanceof TypeError&&loaded<total))throw invalid();
      request.abort();
      if(attempt===2)throw unavailable();
    }finally{clearTimeout(timeout);signal?.removeEventListener('abort',cancel);}
  }
}
