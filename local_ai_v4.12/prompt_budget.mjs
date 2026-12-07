import {scheduleCompact} from './schedule_rows.mjs';
// Only whole independently labelled blocks are selectable. Leave ambiguous prose and tables intact.
const fold=s=>s.normalize('NFKC').replace(/[^\p{L}\d]/gu,'');
function hits(query,heading){
 const h=fold(heading);
 return (query.match(/[가-힣a-z\d]{2,}/giu)||[]).reduce((n,t)=>{
  const w=t.replace(/(?:으로|에서|에게|에는|은|는|이|가|의|을|를)$/u,'');
  return n+(w.length>=2&&h.includes(w)?w.length:0);
 },0);
}
function excerpt(issue,source){
 const text=source.text.trim();
 if(text.length<180)return text;
 const parts=text.split(/(?=^[ \t]*[⑴-⒇])/mu);
 if(parts.length<3)return text;
 const [intro,...blocks]=parts;
 const scores=blocks.map(b=>hits(issue,b.split(/[:：\n]/u)[0]));
 const best=Math.max(...scores);
 if(!best||/(?:및|또는|그리고|와 |과 |[,·])/u.test(issue))return text;
 const chosen=blocks.filter((b,i)=>scores[i]===best||/(?:조건|예외|단서|제외|유의|대상|자격|특례)/u.test(b.split(/[:：\n]/u)[0]));
 const anchors=blocks.filter((_,i)=>scores[i]===best).map(b=>fold(b.split(/[:：\n]/u)[0].replace(/^[⑴-⒇]\s*/u,''))).filter(Boolean);
 if(blocks.some(b=>!chosen.includes(b)&&/(?:다만|경우|한하여|제외|예외|단서|이내|이상|미만|초과)/u.test(b)&&anchors.some(a=>fold(b).includes(a))))return text;
 if(chosen.some(b=>/(?:전항|전호|위 각|제\s*\d+\s*[항호])/u.test(b)))return text;
 return [intro,...chosen].join('').trim();
}
export function pack(issue,sources){
 const seen=new Set();
 return sources.flatMap(s=>{const text=scheduleCompact(issue,excerpt(issue,s)),key=text.replace(/\s+/gu,' ').trim();
  if(!key||seen.has(key))return [];seen.add(key);return [{...s,text}];
 });
}
