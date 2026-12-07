export const E5_DIMENSION=1024;
const signature='multilingual-e5-large-q8-1024-xf2.17.2-mean-l2-v1';
const expectedUnits=doc=>doc.index?.length??0;
export const validEmbedding=doc=>doc.embedding?.signature===signature &&
  doc.embedding.vectors instanceof Float32Array &&
  doc.embedding.vectors.length===expectedUnits(doc)*E5_DIMENSION;
export const sectionKey=(filename,category,unit)=>JSON.stringify([filename,category,unit.page,unit.law??'',unit.sectionStart??unit.start]);

function request(data,onProgress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./e5_worker.mjs',import.meta.url),{type:'module'});
    const timeout=ms=>setTimeout(()=>finish(reject,new Error('E5 응답 시간 초과')),ms);
    let timer=timeout(240000);
    function refresh(ms){clearTimeout(timer);timer=timeout(ms);}
    function finish(fn,value){clearTimeout(timer);worker.terminate();fn(value);}
    worker.onmessage=({data:message})=>{
      if(message.type==='progress'){refresh(240000);onProgress?.(message);return;}
      if(message.type==='error')finish(reject,new Error(message.value));
      else finish(resolve,message.value);
    };
    worker.onerror=event=>finish(reject,new Error(event.message||'E5 작업 실행 실패'));
    worker.onmessageerror=()=>finish(reject,new Error('E5 작업 데이터 수신 실패'));
    try{worker.postMessage(data);}catch(error){finish(reject,error);}
  });
}

export const unitText=unit=>[unit.law,unit.title,unit.text].filter(Boolean).join(" ").replace(/\s+/gu," ");
export function reusableCheckpoint(old,doc){
 const source=validEmbedding(old)?{vectors:old.embedding.vectors,mask:new Uint8Array(old.index.length).fill(1)}:old.checkpoint;
 if(!source||(!validEmbedding(old)&&source.signature!==signature)||source.vectors.length!==old.index.length*E5_DIMENSION||source.mask.length!==old.index.length)return undefined;
 const map=new Map(old.index.map((u,i)=>[unitText(u),i]).filter(([,i])=>source.mask[i]));
 const mask=new Uint8Array(doc.index.length),vectors=new Float32Array(doc.index.length*E5_DIMENSION);
 doc.index.forEach((u,i)=>{const j=map.get(unitText(u));if(j!==undefined){mask[i]=1;vectors.set(source.vectors.subarray(j*E5_DIMENSION,(j+1)*E5_DIMENSION),i*E5_DIMENSION);}});
 return {signature,mask,vectors};
}
export async function indexEmbedding(doc,onProgress){
  const text=doc.index.map(unitText);
  const c=doc.checkpoint;
  const resume=c?.signature===signature&&c.mask instanceof Uint8Array&&c.mask.length===text.length&&c.vectors instanceof Float32Array&&c.vectors.length===text.length*E5_DIMENSION?c:undefined;
  const vectors=text.length?await request({type:'index',text,resume},message=>onProgress?.({...message,checkpoint:message.checkpoint?{...message.checkpoint,signature}:undefined})):new Float32Array(0);
  if(vectors.length!==text.length*E5_DIMENSION)throw new Error('임베딩 색인 크기 불일치');
  return {signature,vectors};
}

export async function semanticSearch(docs,issues,keywords=[],details=false){
  if(!docs.length||!issues.length||!docs.some(doc=>expectedUnits(doc))||!docs.every(validEmbedding))return null;
  const terms=keywords.join(' ');
  const strings=issues.map(issue=>[issue,terms].filter(Boolean).join(' '));
  const vectors=await request({type:'query',text:strings});
  if(vectors.length!==strings.length*E5_DIMENSION)throw new Error('검색 임베딩 크기 불일치');
  return strings.map((_,row)=>{
    const query=vectors.subarray(row*E5_DIMENSION,(row+1)*E5_DIMENSION);
    const scores=new Map();
    for(const doc of docs)doc.index.forEach((unit,i)=>{
      const key=sectionKey(doc.filename,doc.category,unit);
      let score=0;
      for(let j=0;j<E5_DIMENSION;j++)score+=query[j]*doc.embedding.vectors[i*E5_DIMENSION+j];
      if(score>(scores.get(key)??-Infinity))scores.set(key,score);
    });
    return new Map([...scores].sort((a,b)=>b[1]-a[1])
      .map(([key,score],i)=>[key,details?{rank:i+1,score}:i+1]));
  });
}
