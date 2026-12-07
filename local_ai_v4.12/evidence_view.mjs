import {autoKeywords} from './officer_search.mjs';
export function numbered(issue,i){return /^\s*\d+\s*[.)]/u.test(issue)?issue:(i+1)+'. '+issue;}
// Extract whole legal paragraphs only. The officer sees/edits the proposed text before confirmation.
export function proposedText(hit,issue){
  const s=hit.original;
  if(hit.category!=='법령'||!/[①-⑳]/u.test(s)){
    // Keep complete answer and table/exception context; never cut by character count.
    const qa=s.match(/(?:^|\n)\s*답(?:변)?\s*[:：]?\s+([\s\S]+)/u);
    if(qa&&qa[1].trim().length>20)return qa[1].trim();
    return s;
  }
  const [heading,...paragraphs]=s.split(/(?=[①-⑳])/u);
  const keys=autoKeywords(issue).filter(k=>k.length>1);
  const score=p=>keys.reduce((n,k)=>n+(p.replace(/\s/gu,'').includes(k)?1:0),0);
  const scores=paragraphs.map(score),best=Math.max(...scores);
  if(!best||paragraphs.length<2)return s;
  const chosen=paragraphs.filter((p,i)=>scores[i]===best||/불구하고|준용|특례/u.test(p));
  if(chosen.some(p=>/제\s*\d+\s*항|전항|앞\s*항/u.test(p.replace(/(?:법|영)\s*제\s*\d+\s*조\s*제\s*\d+\s*항/gu,''))))return s;
  return [heading.trim(),...chosen.map(p=>p.trim())].filter(Boolean).join('\n');
}
const structure=/^\s*(?:[①-⑳※∙•○□■*|]|\d+\s*[.)]|[가-힣]\.|제\s*\d+\s*조|[-–]\s)/u;
export function displayText(raw){
  const lines=raw.replace(/\r\n?/gu,'\n').split('\n'),out=[];
  for(const line of lines){
    const cell=/\t|\S {4,}\S|\|/u.test(line);
    const t=cell?line.trimEnd():line.trim().replace(/ {2,}/gu,' ').replace(/(?<=[가-힣]) *[･ㆍ] *(?=[가-힣])/gu,'·').replace(/(제|별지)\s+(?=\d)/gu,'$1').replace(/(\d) +(?=조|항|호|개월|회|년|월|일)/gu,'$1');
    const prev=out.at(-1)||'';
    if(!prev||!t||structure.test(t)||/[.!?。:：]$/u.test(prev)||/\t|\S {4,}\S|\|/u.test(prev)||/\t|\S {4,}\S|\|/u.test(line)||/^\s*(?:구분|대상|주기|담당|검사종류)\s/u.test(line)){
      out.push(t);continue;
    }
    // Only join likely wrapped prose; keep short table cells and standalone labels.
    if(prev.length<4||t.length<3){out.push(t);continue;}
    const tight=/(?:되|하|이|있|없|하였|또|거|받|하)$/u.test(prev)&&/^(?:는|며|고|어|여|습|다|지|였|나)/u.test(t);
    out[out.length-1]=prev+(tight?'':' ')+t;
  }
  return out.join('\n').trim();
}
export function preview(raw,title=''){
  const content=raw.trim().startsWith(title)?raw.trim().slice(title.length):raw;
  const text=displayText(content).replace(/^[\s①-⑳∙•○]+/u,'');
  let parts=[];
  for(const line of text.split('\n')){
    if(!line.trim())continue;
    if(structure.test(line))parts=[];
    const end=line.match(/(?:[가-힣)」][.!?。](?=\s|$))/u);
    if(end){parts.push(line.slice(0,end.index+end[0].length));return parts.join(' ').trim();}
    parts.push(line.trim());
  }
  return text.trim()?'완결 문장 없음 · '+text.split('\n').find(s=>s.trim()):'';
}
