
import {validEmbedding} from './e5_search.mjs';
import {INDEX_VERSION,buildIndex} from './rag_v3_20.mjs';
const format='minwon-v340-db-1';
const categories=['법령','업무지침','과거답변사례','업무자료'];
export function check(docs){if(!Array.isArray(docs)||!docs.length)throw Error('등록 자료 없음');const seen=new Set();for(const d of docs){if(typeof d.filename!=='string'||!categories.includes(d.category)||!Array.isArray(d.pages)||!d.pages.every(p=>Number.isInteger(p.page)&&p.page>0&&typeof p.text==='string')||d.indexVersion!==INDEX_VERSION||!Array.isArray(d.index)||!validEmbedding(d))throw Error('미완료 또는 호환되지 않는 색인: '+d.filename);const key=JSON.stringify([d.category,d.filename]);if(seen.has(key))throw Error('중복 자료');seen.add(key);if(!d.embedding.vectors.every(Number.isFinite))throw Error('잘못된 벡터');if(JSON.stringify(buildIndex(d))!==JSON.stringify(d.index))throw Error('원문과 검색 단위 불일치: '+d.filename);}}
function summary(docs){return docs.map(d=>`${d.filename}: ${d.index?.length??0}개 / ${validEmbedding(d)?'완료':'미완료'}`).join('\n')+'\n전체 '+docs.reduce((n,d)=>n+(d.index?.length??0),0)+'개';}
function encode(v){const bytes=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
function decode(s){const raw=atob(s);if(raw.length%4)throw Error('벡터 길이 오류');const b=Uint8Array.from(raw,c=>c.charCodeAt(0));return new Float32Array(b.buffer);}

export async function exportDB(docs){check(docs);const payload={format,createdAt:new Date().toISOString(),docs:docs.map(d=>({...d,embedding:{signature:d.embedding.signature,base64:encode(d.embedding.vectors)}}))};const raw=new Blob([JSON.stringify(payload)],{type:'application/json'});const compressed=typeof CompressionStream==='function';const blob=compressed?await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob():raw;return {blob,filename:'민원AI_업무DB_'+new Date().toISOString().slice(0,10)+(compressed?'.json.gz':'.json')};}
export async function importDB(f){const raw=f.name.endsWith('.gz')?await new Response(f.stream().pipeThrough(new DecompressionStream('gzip'))).text():await f.text();const p=JSON.parse(raw);if(p.format!==format||!Array.isArray(p.docs))throw Error('지원하지 않는 DB 형식');const docs=p.docs.map(d=>({...d,embedding:{signature:d.embedding?.signature,vectors:decode(d.embedding?.base64)}}));check(docs);return docs;}
