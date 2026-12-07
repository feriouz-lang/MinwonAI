// Compare only explicit, ordered cohort rows. A bare number in prose is not a range.
export const flat=s=>s.normalize('NFKC').replace(/\s+/gu,'');
const ordinal=/(\d+)\s*(?:[~∼～–-]\s*(\d+)\s*)?(년\s*차|학년|단계|등급)(?:\s*(이상|이하|미만|초과))?/u;
export function cohortOf(s){
  const m=s.match(ordinal);
  if(!m)return null;
  const a=Number(m[1]),b=Number(m[2]??a);
  return {unit:flat(m[3]),low:m[4]==='이하'||m[4]==='미만'?0:a+(m[4]==='초과'?1:0),
    high:m[4]==='이상'||m[4]==='초과'?Infinity:b-(m[4]==='미만'?1:0),label:m[0],end:m.index+m[0].length};
}
export function matchingRows(question,text){
  const target=cohortOf(question);
  if(!target)return [];
  return text.split('\n').filter(line=>{
    const cohort=cohortOf(line);
    return cohort&&cohort.unit===target.unit&&cohort.low<=target.low&&cohort.high>=target.high&&
      /^\s*[:：|·]?\s*\d+(?:\s*[~∼～–-]\s*\d+)?\s*(?:시간|분|회|개월|원)(?:\s|$)/u.test(line.slice(cohort.end));
  });
}
const negDuty=/의무(?:가|는)?없|대상(?:이|자가)?아[니닙님]|(?:받|하|참석하|이수하|수강하)지않아도|필요(?:가)?없|면제(?:됩|됩니다|대상입니다)/u;
// A rule for a different number range does not validate the requested person's assertion.
export function cohortAnswerFinding(question,source,answer){
  const rows=matchingRows(question,source);
  if(!rows.length)return '';
  const target=cohortOf(question);
  const value=line=>line.slice(cohortOf(line).end).trim().match(/^(\d+\s*(?:시간|분|회|개월|원))/u)?.[0];
  const expected=new Set(rows.map(value).filter(Boolean).map(flat));
  const claimed=answer.split(/[.!?。;；\n]|[,，]\s*(?=\d)/u);
  let covered=false;
  for(const clause of claimed){
    const cohort=cohortOf(clause);
    if(cohort&&(cohort.unit!==target.unit||cohort.low>target.low||cohort.high<target.high))continue;
    const values=[...flat(clause).matchAll(/\d+(?:시간|분|회|개월|원)/gu)].map(m=>m[0]);
    if(values.some(n=>!expected.has(n)))return '해당 연차·등급 행의 수치와 답변 불일치';
    if(values.some(n=>expected.has(n)))covered=true;
  }
  return covered?'':'해당 연차·등급의 수치 누락';
}
export function dispositionFinding(question,text,answer){
  const sentences=answer.split(/(?<=[.!?。])\s+|\n/u);
  for(const sentence of sentences){
    const statement=flat(sentence);
    if(negDuty.test(statement)&&!text.split(/\n|(?<=[.!?。])\s+/u).some(line=>negDuty.test(flat(line)))){
      return '의무 부존재·대상 제외를 뒷받침하는 근거 문장 없음';
    }
    if(matchingRows(question,text).length&&negDuty.test(statement))return '해당 구간의 적용 행과 대상 제외 판단 불일치';
  }
  return '';
}
// Keep the entire original bullet with its continuations. Only independently
// labelled alternatives may be removed. Retain exceptions attached to a main rule.
export function procedureScope(frame,text){
  if(!frame.asksSteps&&!frame.asksPapers)return text;
  const blocks=text.split(/\n(?=\s*[※∙•])/u);
  const title=text.match(/[⑴-⒇]\s*([가-힣]+)\s*신청\s*(?:및\s*)?절차/u)?.[1];
  const track=title||(frame.decisions.length===1?frame.decisions[0]:'');
  const topics=frame.issue.match(/[가-힣]{1,8}(?:요금|수수료|료|비용)(?=\s)/gu)??[];
  return blocks.filter(block=>{
    if(!/^\s*※/u.test(block)||/다만|제외|불구하고/u.test(block))return true;
    const compact=flat(block);
    const other=compact.match(/(유예|면제|갱신|환불|반환|감면|허가|인가|등록)신청/u)?.[1];
    if(track&&other&&other!==track)return false;
    if(topics.length&&/[가-힣]{1,8}(?:요금|수수료|료|비용)\s+[^\n]{0,12}신청/u.test(block)&&!topics.some(t=>compact.includes(t)))return false;
    const triggering=compact.match(/^※(.{2,24}?)에따른/u)?.[1];
    return !(triggering&&frame.subjectCause.length&&!frame.subjectCause.some(c=>triggering.includes(c)));
  }).join('\n');
}

// Recover only explicit parenthesized table cells. Unlabelled prose is left to the other checks.
export function actorRows(source){
  const records=[];
  let period='',actor='';
  for(const line of source.split('\n')){
    const cadence=line.trim().match(/^((?:매월|매년|월|분기|반기|주|연)\s*\d+\s*회)$/u);
    if(cadence){period=cadence[1];actor='';continue;}
    const cell=line.match(/\((주관|대상|내용)\)\s*[:：]\s*(.+)/u);
    if(!cell||!period)continue;
    if(cell[1]==='주관')actor=cell[2].replace(/\s*주관\s*$/u,'').trim();
    if(cell[1]==='대상'&&actor){records.push({period,actor,target:cell[2].trim()});period='';actor='';}
  }
  return records;
}
const roleKey=text=>flat(text).replace(/[ㆍ·･,]/gu,'').replace(/분기마다|매분기/gu,'분기1회').replace(/반기마다|매반기/gu,'반기1회').replace(/매월|월마다/gu,'월1회').replace(/1회1회/gu,'1회');
export function actorFinding(source,answer){
  const rows=actorRows(source);
  if(rows.length<2)return '';
  const clauses=answer.split(/[.!?。;；\n]|[,，]\s+(?=[가-힣]+(?:은|는|에서))/u).map(roleKey);
  for(const row of rows){
    if(!clauses.some(clause=>clause.includes(roleKey(row.actor))&&clause.includes(roleKey(row.period))))return '점검·실시 주기와 담당 주체의 연결 미확인';
  }
  return '';
}

// A channel or mode must describe the requested activity within one source row.
// An unrelated mention elsewhere on the same page cannot supply its method.
export function activityMode(issue){
  const question=flat(issue);
  if(!/방법|방식|어떻게/u.test(question))return '';
  return question.match(/(?:보충|추가|정기|수시|재)(?:교육|연수|검사|심사|신청|접수)/u)?.[0]??'';
}
export function modeRows(activity,text){
  if(!activity)return [];
  const mode=/집합|비대면|대면|사이버|온라인|현장|방문|우편|전자|서면|누리집|홈페이지|앱|전화|창구/u;
  const rows=text.split(/\n(?=\s*(?:[∙•∘※*\-]|[^\n]{1,35}\s{2,}[∙•]))|(?<=[.!?。])\s+/u);
  return rows.filter(row=>row.split('\n').some(line=>{
    const t=flat(line),at=t.indexOf(activity);
    if(at<0||/미제출|불이행|미이수/u.test(t))return false;
    const local=t.slice(Math.max(0,at-24),at+activity.length+55);
    const steps=/(?:한뒤|한후|거쳐|통해|순서로).{2,25}(?:보내|전송|실시|제출|신청|수강|이수|접수|확인|측정|작성|발송)|(?:으로|로)(?:진행|실시|접수)합니다/u;
    return mode.test(local)||steps.test(local);
  })).map(row=>row.trim());
}

// For a question limited to age, preserve each legal paragraph separately.
// If the excluded persons are enumerated, retain the exclusion in the lead.
// Keep the list too whenever an entry itself contains an age qualification.
export function ageParagraphs(issue,wantsEnd,options){
  if(!(wantsEnd||/연령|나이|몇\s*세/u.test(issue))||/제외\s*대상|제외\s*사유|제외자|직종|제출|서류/u.test(issue))return null;
  if(options.length!==1)return null;
  const text=options[0].text;
  if(!/[①-⑳]/u.test(text)||!(/\d+\s*세.{0,30}부터.{0,12}\d+\s*세/su.test(text)))return null;
  const paragraphs=text.split(/(?=[①-⑳])/u).filter(p=>/^[①-⑳]/u.test(p));
  const title=text.split(/[①-⑳]/u)[0].trim();
  const units=paragraphs.map(p=>{
    let rule=p.replace(/<개정\s*[^>]+>/gu,'').trim();
    const list=rule.search(/\n\s*1\.\s/u);
    if(list>=0&&/다음\s*각\s*호.{0,10}제외/su.test(rule.slice(0,list))&&!/\d+\s*(?:세|살)/u.test(rule.slice(list))){
      rule=rule.slice(0,list);
    }
    return rule.replace(/\s*\n\s*/gu,' ').trim();
  });
  const main=units.shift();
  if(!main)return null;
  const general=[main],alternatives=[];
  for(const unit of units){
    if(/\d+\s*(?:세|살)/u.test(unit))alternatives.push(unit);
    else general.push(unit);
  }
  return [[title,...general],...alternatives.map(unit=>[title,unit])].map(lines=>['적용 기준',lines]);
}

export function ageRuleFinding(source,answer,endsOnly=false){
  if(!/[①-⑳]/u.test(source))return '';
  const clauses=answer.split(/[.!?。]\s+|\n/u).map(flat);
  for(const part of source.split(/[①-⑳]/u)){
    const rule=flat(part);
    const upper=rule.match(/부터(\d+세).{0,24}까지/u)?.[1];
    if(!upper)continue;
    if(clauses.some(c=>c.includes(upper+'미만'))&&!rule.includes(upper+'미만'))return '연령 상한이 미만으로 변경됨';
    const lower=rule.match(/(\d+세).{0,28}부터/u)?.[1];
    if(!clauses.some(c=>c.includes(upper))||(!endsOnly&&lower&&!clauses.some(c=>c.includes(lower))))return '원문 연령 구간의 하한·상한 일부 누락';
    if(!/불구하고|다만.{0,12}(?:경우|때)/u.test(rule))continue;
    if(/하게할수있/u.test(rule)&&!clauses.some(c=>c.includes(upper)&&/(?:하게|하도록)(?:할|명할|지시할|요구할)수있/u.test(c)))return '행위를 직접 수행하는 권한과 수행하게 할 권한 구별 미확인';
    const actor=part.trim().match(/^([가-힣 ]{2,24}?)(?:은|는)\s/u)?.[1];
    const approval=rule.match(/심의|동의|승인|협의|의결/u)?.[0];
    const reference=rule.match(/제\d+조제\d+호[가-힣]목/u)?.[0];
    if(!clauses.some(c=>c.includes(upper)&&(!actor||c.includes(flat(actor)))&&(!approval||c.includes(approval))&&(!reference||c.includes(reference))&&
       (!/할수있/u.test(rule)||/수있|가능/u.test(c))))return '별도 연령 상한의 조건·심의 또는 재량 관계 미확인';
  }
  return '';
}

export function describeCohort(line){
  const cohort=cohortOf(line);
  if(!cohort)return line;
  const tail=line.slice(cohort.end).trim().match(/^[:：|·]?\s*(\d+(?:\s*[~∼～–-]\s*\d+)?\s*(시간|분|회|개월|원))\s*(.*)$/u);
  if(!tail)return line;
  return ['적용 구간: '+cohort.label,'표의 수치: '+tail[1],tail[3]?'같은 행의 구분: '+tail[3]:''].filter(Boolean).join('\n');
}
const recurrences=[
  /매월|매달|달마다|월마다|월간|한달에|월당|월\d+시간/u,
  /매년|매해|해마다|연간|년마다|1년에/u,
  /매일|날마다|하루에|일마다/u,
  /매주|주마다|주당|일주일에/u,
  /매분기|분기마다|분기별/u,
  /매반기|반기마다|반기별/u
];
export function cohortCadenceFinding(question,source,answer){
  const rows=matchingRows(question,source);
  if(!rows.length)return '';
  const columnHeaders=source.split('\n').filter(line=>!cohortOf(line)&&/구분|시간표|시간\s*[:：]|월별\s*시간/u.test(line));
  const output=flat(answer),linked=flat([...columnHeaders,...rows].join(' '));
  for(const cadence of recurrences){
    if(cadence.test(output)&&!cadence.test(linked))return '교육시간·수량에 원문에 없는 반복 주기를 부여함';
  }
  return '';
}

export function scopedModeText(activity,text){
  if(!activity)return text;
  return text.split('\n').map(line=>{
    if(!flat(line).includes('('+activity+')'))return line;
    const columns=line.split(/\s+[･·ㆍ]\s+/u);
    if(columns.length<2)return line;
    const index=columns.findIndex(c=>flat(c).includes('('+activity+')'));
    if(index<0||columns.some(c=>/다만|제외|한정|시에는|불구하고/u.test(c)))return line;
    const heading=index>0?columns[0].match(/^.*?[:：]\s*/u)?.[0]??'':'';
    return heading+columns[index];
  }).join('\n');
}
export function modeClaimFinding(issue,source,answer){
  const activity=activityMode(issue);
  if(!activity)return '';
  const actual=flat(scopedModeText(activity,source));
  const output=flat(answer);
  const types=['사이버','집합','서면','우편','전화','방문','창구','모바일'];
  const unsupported=types.find(type=>output.includes(type)&&!actual.includes(type)&&
    !(type==='사이버'&&/온라인|비대면/u.test(actual)));
  if(unsupported)return '선정된 행에 연결되지 않은 실시 방식: '+unsupported;
  return '';
}
