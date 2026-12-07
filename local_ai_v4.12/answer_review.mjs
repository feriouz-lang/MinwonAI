import {norm} from './rag_v3_20.mjs';

const measurePattern = /\d+(?:[,.]\d+)*\s*(?:개월|시간|만원|퍼센트|년|일|주|분|회|건|명|원|%)/g;
const schedulePattern = /\d+\s*(?:년|개월|일|주|시간)\s*(?:에|마다)\s*\d+\s*회|(?:매년|매월|분기별|반기별|연|월|분기|반기)\s*\d+\s*회|\d+\s*회\s*\(\s*(?:분기별|반기별|매월)/g;
const conditionPattern = /([가-힣\d ]{2,36}?)(?:한|된|인|하는|되는|할|에\s*해당할)\s*(?:경우(?:에만|로\s*한정)?|자에\s*한하)/g;
const affirmative = /(?:할|될|받을|쓸)\s*수\s*있|가능(?:하|합|한|합니다)|(?:부과|허용|전환|면제|승인|지급|환불)(?:합|하|됩|된|받)/;
const pieces = text=>text.split(/[.!?。\n]|[;；]/).map(part=>part.trim()).filter(Boolean);

function schedules(text){
  return [...text.matchAll(schedulePattern)].map(match=>{
    const phrase=norm(match[0]);
    const count=phrase.match(/(\d+)회/)?.[1];
    if(/회분기별/.test(phrase) && count)return '연'+count+'회';
    if(/분기별/.test(phrase) && count)return '분기'+count+'회';
    return phrase.replace(/^1년에|^매년/,'연').replace(/^1개월에|^매월/,'월');
  });
}

function conditions(line) {
  return [...line.matchAll(conditionPattern)].map(match=>{
    const words=match[1].replace(/^\s+/,'').trim().split(/\s+/);
    return norm(words.slice(-3).join(''));
  }).filter(value=>value.length>=4);
}

export function reviewAnswer(row, answer, complaint='') {
  if(!answer)return [];
  const evidence=row.options.map(option=>option.text).join('\n');
  const text=norm(answer);
  const reasons=[];
  if(/모든|누구나|예외\s*없이|무조건/.test(answer) &&
    !/모든|누구나|예외\s*없이|무조건/.test(evidence)){
    reasons.push('근거에서 확인되지 않은 포괄 적용');
  }
  const prohibitions=[...evidence.matchAll(/([가-힣]{2,12})[ \t]+([가-힣0-9]{2,12})[ \t]+(?:실시|운영|사용|제출|신청|허용)[ \t]+금지/g)];
  if(prohibitions.some(([,subject,scope])=>pieces(answer).some(line=>{
    const clause=norm(line);
    return new RegExp(subject+'(?:은|는|도|을|를)?[가-힣0-9]{0,5}'+scope).test(clause) &&
      /실시|운영|사용|제출|신청|허용/.test(clause) &&
      !/금지|불가|않|제외|제한/.test(clause);
  }))){
    reasons.push('근거에서 금지한 대상·기간을 허용으로 서술');
  }
  const requirements=[...answer.matchAll(/(증명|증빙|제출|신고|신청|납부)(?:을|를)?\s*(?:하여야|해야|하셔야|해야만)/g)];
  if(requirements.some(([,action])=>!norm(evidence).includes(action))){
    reasons.push('근거에서 확인되지 않은 의무 또는 제출 요건');
  }
  const metadataYears=row.options.flatMap(o=>[...(o.filename||'').matchAll(/(?:19|20)\d{2}\s*년/gu)].map(m=>m[0]));
  const supported=new Set([...evidence.matchAll(measurePattern),...complaint.matchAll(measurePattern)]
    .map(match=>norm(match[0])).concat(metadataYears.map(norm)));
  if([...answer.matchAll(measurePattern)].some(match=>!supported.has(norm(match[0])))){
    reasons.push('근거 또는 민원 원문에서 확인되지 않은 수치·기간');
  }
  const pastFact = /(\d+\s*(?:개월|시간|년|일|주|회))\s*(?:이상|이하|초과|미만)?[^.!?。\n]{0,45}(?:하였|했|받았|이수했|거주했|근무했|지났|되었습니다)/g;
  const complaintMeasures = new Set([...complaint.matchAll(measurePattern)].map(match=>norm(match[0])));
  if([...answer.matchAll(pastFact)].some(match=>!complaintMeasures.has(norm(match[1])))){
    reasons.push('근거의 수치·기간을 확인되지 않은 개인 이력으로 서술');
  }
  if(/주기|얼마나자주|몇회|몇번/.test(norm(row.issue))){
    const required=[...new Set(schedules(evidence))];
    const reported=schedules(answer);
    if(required.length>1 && required.some(rule=>!reported.includes(rule))){
      reasons.push('근거에 구분된 검사·실시 주기 일부 누락');
    }
  }
  if(/가능|가능여부|허용|쓸수|사용할수/.test(norm(row.issue)) &&
    /전환|허용|금지|사용가능|할수있/.test(norm(evidence)) &&
    !/가능|불가|못|없|허용|금지|제한|전환|조건|할수있|이용할수|쓸수/.test(text)){
    reasons.push('가능 여부에 대한 직접 답변 누락');
  }
  if(/책임기관|관리책임|담당기관|담당부서|관리주체/.test(norm(row.issue))){
    const namedOwners=[...evidence.matchAll(/주관\s*\)\s*[:：]\s*([가-힣]{2,16})\s*주관/g)]
      .map(match=>norm(match[1]));
    const uniqueOwners=[...new Set(namedOwners)];
    if(uniqueOwners.length>1 && uniqueOwners.some(owner=>!text.includes(owner))){
      reasons.push('업무에 따라 달라지는 담당 주체 일부 누락');
    }
  }
  if(/가능|사용|허용|면제|부과|제외|환불|승인|지급/.test(norm(row.issue)) && affirmative.test(answer)){
    const applicable=pieces(evidence).filter(line=>conditions(line).length && affirmative.test(line));
    // A claim of permission can be narrower than the source. Withhold it if
    // none of the recognized source conditions survives in the draft.
    const required=applicable.flatMap(conditions);
    if(required.length && !required.some(condition=>text.includes(condition))){
      reasons.push('허용·처분을 제한하는 적용 조건의 원문 일치 미확인');
    }
    const restrictions=pieces(evidence).filter(line=>/무단|고의|정당한\s*사유\s*없이/.test(line));
    if(restrictions.length && /부과|비용|불이익|제재|처분/.test(row.issue) &&
      !/무단|고의|정당한\s*사유\s*없이/.test(answer)){
      reasons.push('처분의 원인 행위 또는 정당한 사유 조건 누락');
    }
  }
  return reasons;
}
