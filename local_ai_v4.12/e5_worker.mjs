import {env,pipeline} from './vendor/e5/transformers.min.js';

async function openModel(){
  env.allowRemoteModels=false;
  env.allowLocalModels=true;
  env.useBrowserCache=false;
  env.backends.onnx.wasm.wasmPaths=new URL('./vendor/e5/',import.meta.url).href;
  env.backends.onnx.wasm.numThreads=3;
  env.backends.onnx.wasm.proxy=false;
  for(const relative of ['./06_임베딩모델/','../06_임베딩모델/','../../06_임베딩모델/']){
    const root=new URL(relative,import.meta.url);
    try{
      const response=await fetch(new URL('multilingual-e5-large/config.json',root),{signal:AbortSignal.timeout(5000)});
      if(!response.ok)continue;
      const config=await response.json();
      if(config.hidden_size!==1024)continue;
    }catch{continue;}
    env.localModelPath=root.href;
    return pipeline('feature-extraction','multilingual-e5-large',{quantized:true});
  }
  throw new Error('06_임베딩모델/multilingual-e5-large 경로를 찾지 못했습니다.');
}

self.onmessage=async({data:{type,text,resume}})=>{
  let embed;
  try{
    embed=await openModel();
    const dim=1024;
    const output=new Float32Array(text.length*dim);
    const prefix=type==='index'?'passage: ':'query: ';
    const mask=resume?.mask??new Uint8Array(text.length);
    if(resume)output.set(resume.vectors);
    const positions=text.map((_,i)=>i).filter(i=>!mask[i]);
    const prior=text.length-positions.length;
    if(type==='index')positions.sort((a,b)=>text[a].length-text[b].length);
    const start=performance.now();
    for(let i=0;i<positions.length;i+=2){
      const indices=positions.slice(i,i+2);
      const batch=await embed(indices.map(j=>prefix+text[j]),{pooling:'mean',normalize:true});
      if(batch.dims.at(-1)!==dim)throw new Error('E5 임베딩 차원 불일치');
      indices.forEach((j,k)=>output.set(batch.data.subarray(k*dim,(k+1)*dim),j*dim));
      indices.forEach(j=>mask[j]=1);
      const done=prior+i+indices.length;
      self.postMessage({type:'progress',done,total:text.length,elapsed:(performance.now()-start)/1000,...(type==='index'&&((i+indices.length)%20===0||done===text.length)?{checkpoint:{mask,vectors:output}}:{})});
    }
    await embed.dispose();
    embed=null;
    self.postMessage({type:'result',value:output},[output.buffer]);
  }catch(error){self.postMessage({type:'error',value:error.message||String(error)});}
};
