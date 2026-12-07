import {sectionKey} from './e5_search.mjs';
import {sections,usable} from './context_expand.mjs';
const norm=s=>(s||'').normalize('NFKC').replace(/[^가-힣a-z0-9]/giu,'').toLowerCase();

const priority=['법령','업무지침','과거답변사례','업무자료'];
const stop=new Set('문의 질의 궁금합니다 알려주세요 무엇인가요 대해서 대한 관련 경우 여부 있나요 있는지 합니다 그리고 어떤 어떻게'.split(' '));
function words(text){
  return (text.normalize('NFKC').toLowerCase().match(/[가-힣a-z0-9]+/gu)??[])
    .map(w=>w.replace(/(?:에서는|으로는|에게는|에서|에게|으로|에는|까지|의|을|를|은|는|이|가|와|과)$/u,s=>w.length-s.length>=2?'':s))
    .filter(w=>w.length>=2&&!stop.has(w));
}
export const autoKeywords=text=>[...new Set(words(text))];
function tokens(text){
  const out=[];
  for(const w of words(text)){
    out.push(w);
    if(w.length>2&&/^[가-힣]+$/u.test(w))for(let i=0;i<w.length-1;i++)out.push('~'+w.slice(i,i+2));
  }
  return out;
}
const ref=/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/gu;
function references(text){return [...text.matchAll(ref)].map(m=>[norm(m[0]),m.index,m[0].length]);}
export function buildCatalog(docs){
 const records=[],df=new Map(),articles=new Map();
 for(const d of docs)for(const b of sections(d,sectionKey)){
  const tf=new Map(),terms=tokens([b.title,b.title,b.law,b.original].join(' '));
  for(const t of terms)tf.set(t,(tf.get(t)||0)+1);
  for(const t of tf.keys())df.set(t,(df.get(t)||0)+1);
  const item={...b,tf,n:terms.length,heading:norm(b.title),body:norm(b.original)};
  records.push(item);
  if(b.law&&b.category==='법령'){
   const first=references(b.title)[0];
   if(first&&first[1]===0)articles.set(norm(b.law)+first[0],item.id);
  }
 }
 return {records,df,articles,avg:records.reduce((s,r)=>s+r.n,0)/Math.max(1,records.length)};
}
function cited(text,articles){
 const ids=[];
 for(const [number,offset] of references(text)){
  const prefix=norm(text.slice(Math.max(0,offset-60),offset));
  for(const [name,id] of articles)if((prefix+number).endsWith(name))ids.push(id);
 }
 return [...new Set(ids)];
}
export function recommendations(docs,cat,issue,semantic,context=[issue],position=0,mode='fusion'){
 const qwords=autoKeywords(issue),terms=new Set(tokens(issue)),all=[],named=new Set(cited(issue,cat.articles));
 const unique=qwords.filter(w=>(cat.df.get(w)||0)<cat.records.length*.08);
 for(const r of cat.records){
  let bm=0;
  for(const t of terms){const f=r.tf.get(t);if(!f)continue;
   bm+=(t.startsWith('~')?.28:1)*Math.log1p((cat.records.length-cat.df.get(t)+.5)/(cat.df.get(t)+.5))*f*2.2/(f+1.2*(.25+.75*r.n/cat.avg));}
  const sims=r.keys.map(k=>semantic?.get(k)?.score).filter(Number.isFinite);
  const sem=sims.length?Math.max(...sims):null;
  const heading=qwords.filter(w=>r.heading.includes(w)).length,coverage=qwords.filter(w=>r.body.includes(w)).length;
  const rare=unique.filter(w=>r.body.includes(w)).length;
  const phrase=qwords.some((w,i)=>i>0&&r.body.includes(qwords[i-1]+w));
  const direct=named.has(r.id)||references(issue).some(([n])=>references(r.title)[0]?.[0]===n&&(!r.law||!named.size));
  all.push({r,sem,bm,rare,heading,coverage,phrase,direct});
 }
 const lexical=all.filter(x=>x.bm>0||x.direct).sort((a,b)=>Number(b.direct)-Number(a.direct)||b.bm-a.bm);
 const dense=all.filter(x=>x.sem!=null).sort((a,b)=>b.sem-a.sem);
 // Abstain only when both signals are weak. Unknown terms alone are normal in complaints.
 const anchored=qwords.filter(w=>cat.records.some(r=>r.body.includes(w)));
 if(!named.size && qwords.length>=3 && anchored.length*2<=qwords.length && (dense[0]?.sem??0)<.84 && !lexical[0]?.direct)return [];
 const pool=new Set();
 function collect(list,field){
  const counts=new Map();
  list.forEach((x,i)=>{x[field]=i+1;const n=counts.get(x.r.category)||0;counts.set(x.r.category,n+1);if(i<60||n<32)pool.add(x);});
 }
 collect(lexical,'br');collect(dense,'dr');
 const boosts=new Map();
 for(const x of [...pool]){
  if((x.dr<=10||x.br<=10)&&x.coverage&&usable(x.r)){
   for(const id of cited(x.r.original,cat.articles))boosts.set(id,(boosts.get(id)||0)+1);
  }
 }
 for(const x of all)if(boosts.has(x.r.id))pool.add(x);
 const ranked=[];
 for(const x of pool){
  const b=x.r;if(!usable(b))continue;
  const cite=boosts.get(b.id)||0;
  const relevant=x.direct||x.rare||x.phrase||x.heading>=2||cite||(!unique.length&&x.coverage>=2)||(x.sem>=.90&&x.dr<=5);
  if(!relevant)continue;
  const rank=(i)=>i?1/(16+i):0;
  x.score=mode==='rrf'?rank(x.br)+rank(x.dr):rank(x.br)+1.28*rank(x.dr)+
   .017*Math.min(3,x.rare)+.012*Math.min(3,x.heading)+.018*Number(x.phrase)+
   .085*Number(x.direct)+.038*Math.min(2,cite)+.004*Math.min(5,x.coverage);
  ranked.push(x);
 }
 ranked.sort((a,b)=>Math.floor(b.score*500)-Math.floor(a.score*500)||priority.indexOf(a.r.category)-priority.indexOf(b.r.category)||b.score-a.score);
 const counts=new Map(),seen=new Set(),out=[];
 for(const x of ranked){
  const b=x.r,n=counts.get(b.category)||0,key=b.filename+'\n'+b.law+'\n'+b.body;
  if(n>=12||seen.has(key))continue;
  counts.set(b.category,n+1);seen.add(key);
  out.push({id:b.id,filename:b.filename,category:b.category,page:b.page,endPage:b.endPage,law:b.law,title:b.title,
   original:b.original,text:b.original,matchedOriginal:b.matchedOriginal,expanded:b.expanded,ambiguous:b.ambiguous,
   lexicalMatch:x.bm>0,fit:!!(x.direct||x.rare&&x.coverage>=2),sem:x.sem,bm:x.bm,semanticRank:x.dr,bmRank:x.br,score:x.score,rank:out.length+1});
 }
 return out;
}

export function shareCandidates(found,issues,extra=[]){
 const pool=new Map([...extra,...found.flat()].map(h=>[h.id,h]));
 return found.map((hits,i)=>{
  const own=new Set(hits.map(h=>h.id)), keys=autoKeywords(issues[i]);
  const shared=[...pool.values()].filter(h=>!own.has(h.id)&&h.category==='법령'&&h.rank<=5&&!h.ambiguous&&keys.filter(k=>norm(h.original).includes(norm(k))).length>=2).slice(0,5);
  return [...shared.map(h=>({...h,rank:null,shared:true,sem:null,fit:false})),...hits];
 });
}
