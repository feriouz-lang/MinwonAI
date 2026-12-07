// Procedural questions need evidence for both the operation and its channel.
const actions = {
  intake: /신청|접수|제출|등록|내시|내면/u,
  delivery: /통보|통지|안내|알려|알림|전달|발송|송부|보내|받으|받게|받습|수령/u
};
const channels = [
  /방문|방문접수|찾아가|찾아오|찾아와|직접가|직접오|직접방문|창구/u,
  /전자우편|이메일|메일|e-?mail/u, /문자|에스엠에스|sms/u, /등기|우편/u,
  /전화|유선/u, /누리집|웹사이트|홈페이지|온라인|인터넷/u, /팩스|모사전송/u
];
const textKey = text=>text.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
function channelIds(text){
  // Electronic mail contains the Korean word for postal mail.
  return channels.flatMap((rule,i)=>rule.test(i===3?text.replace(/전자우편/gu,''):text)?[i]:[]);
}

export function methodFinding(row,answer){
  const question=textKey(row.issue);
  if(!/방법|방식|경로|어디|어떻게|수단/u.test(question))return '';
  const notification=/통보|통지|결과.{0,8}(?:안내|전달|받)/u.test(question);
  const operation=notification?actions.delivery:actions.intake.test(question)?actions.intake:null;
  if(!operation)return '';
  const clauses=text=>text.split(/[.!?。;；\n]/u).map(textKey).filter(Boolean);
  const negated=clause=>/불가|금지|하지않|하지못|할수없/u.test(clause);
  const sources=row.options.flatMap(o=>clauses(o.text)).filter(clause=>operation.test(clause)&&!negated(clause));
  const supported=new Set(sources.flatMap(channelIds));
  if(!supported.size)return '배정 근거에서 해당 행위의 접수·통보 경로를 식별할 수 없음';
  const statements=clauses(answer).map(clause=>clause.replace(/신청(?:인|자|결과|내역|번호)/gu,''));
  const linked=statements.some(clause=>{
    const ids=channelIds(clause);
    return !negated(clause)&&operation.test(clause)&&ids.length&&ids.every(id=>supported.has(id));
  });
  const conflicting=statements.some(clause=>channelIds(clause).length&&(negated(clause)||channelIds(clause).some(id=>!supported.has(id))));
  return linked&&!conflicting?'':'쟁점의 행위와 배정 근거의 전달·접수 경로가 답변에서 연결되지 않음';
}

const rhythm=/(?:\d+\s*(?:년|개월|월|주|일)(?:에|마다)?|매년|매월|매주|매일|연|월|주|일|분기|반기)\s*\d+\s*(?:회|번)/u;
const canonical=text=>textKey(text).replace(/(?:1년에|1년마다|매년|연간)/gu,'연').replace(/번/gu,'회');
const periodQuestion=/빈도|주기|횟수|얼마나자주|몇회|몇번/u;
const labelOnly=/^(?:(?:검사|점검|실시|운영|관리|교육|조사)?(?:대상|주기|빈도|횟수|종류)|시설종류|구분|내용|[-—?·∙\s])+$/u;
const clean=text=>text.replace(/^[∙•※*\-\s]+|[∙•:：\s]+$/gu,'').trim();
function targetValue(line){
  return clean(line.replace(/^(?:(?:검사|점검|교육|조사|실시|운영)?대상|적용대상|시설종류|구분)(?:\s*시설종류)?\s*[∙•:：|]?\s*/u,''))
    .replace(/(?:에서는|에는|은|는)$/u,'').trim();
}

const unknown=/미상|미기재|불명|확인필요|미확인|^[-—?]+$/u;
const scopeHeader=/^(?:(?:검사|점검|교육|조사|실시|운영|적용)?대상|시설종류)(?:\s|[:：∙•]|$)/u;
const keyLine=text=>textKey(clean(text)).replace(/[∙•]/gu,'');
export const needsPeriodCheck=issue=>periodQuestion.test(textKey(issue));

// Each binding has provenance in one excerpt. Never inherit a target across references.
export function preservePeriods(issue,original,compressed){
  if(!needsPeriodCheck(issue))return {text:compressed,relations:[]};
  const lines=original.split(/\r?\n/u);
  const relations=[], required=new Set();
  const unclear=()=>({error:'원문에서 적용 대상과 주기의 대응을 확인할 수 없음',relations:[]});
  let scope='',scopeIndex=-1, previous=-1;
  for(const [i,raw] of lines.entries()){
    const line=clean(raw);
    if(!line)continue;
    if(scopeHeader.test(line)){
      scope=targetValue(line);
      scopeIndex=i;
    }
    const matches=[...line.matchAll(new RegExp(rhythm.source,'gu'))];
    if(matches.length>1)return unclear();
    if(matches.length){
      const match=matches[0];
      let label=targetValue(line.slice(0,match.index).replace(/^(?:검사|점검|교육|조사)?주기\s*/u,''));
      if(!label||labelOnly.test(textKey(label))){
        const prev=clean(lines[previous]??'');
        label=prev&&prev.length<=40&&!labelOnly.test(textKey(prev))&&!rhythm.test(prev)&&!/[.※:：|]/u.test(prev)
          ?targetValue(prev):scope;
        if(previous>=0)required.add(previous);
      }
      if(!label||labelOnly.test(textKey(label))||unknown.test(textKey(label))||/[|]/u.test(label))return unclear();
      if(scopeIndex>=0)required.add(scopeIndex);
      required.add(i);
      relations.push({label,period:match[0]});
    }
    previous=i;
  }
  // Test ordered rows, including duplicate values. A value elsewhere cannot satisfy this row.
  const packed=compressed.split('\n');
  let cursor=0;
  const missing=[...required].sort((a,b)=>a-b).some(i=>{
    const index=packed.findIndex((line,j)=>j>=cursor&&keyLine(line)===keyLine(lines[i]));
    if(index<0)return true;
    cursor=index+1;
    return false;
  });
  if(!missing)return {text:compressed,relations};
  // Restore the required source rows at their original positions. If compression rewrote
  // another row beyond recognition, keep the whole excerpt instead of guessing its position.
  let next=0;
  const restored=[];
  for(const [i,line] of lines.entries()){
    if(next<packed.length&&keyLine(line)===keyLine(packed[next])){
      restored.push(required.has(i)?line:packed[next]); next++;
    }else if(required.has(i))restored.push(line);
  }
  return {text:next===packed.length?restored.join('\n'):original,relations};
}
export function periodAnswerFinding(relations,answer){
  const parts=answer.split(/[,，;；.!?。\n]/u).map(canonical);
  for(const {label,period} of relations){
    const target=canonical(label),value=canonical(period);
    let found=false;
    for(const part of parts){
      const start=part.indexOf(target);
      if(start<0)continue;
      const tail=part.slice(start+target.length);
      const first=tail.match(/(?:연|월|주|일|분기|반기|매월|매주|매일|\d+(?:년|개월|월|주|일)(?:에|마다)?)\d+회/u);
      if(!first||relations.some(other=>other.label!==label&&tail.slice(0,first.index).includes(canonical(other.label))))continue;
      if(first[0]!==value)return '답변의 적용 대상과 주기가 원문에 배정된 값과 다름';
      found=true;
    }
    if(!found)return '답변에서 적용 대상과 해당 주기의 연결 미확인';
  }
  return '';
}
