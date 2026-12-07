import {matchingRows,cohortOf} from './scope_relations.mjs';
import {searchIssue,norm} from './rag_v3_20.mjs';

const crossRef = /\(\s*(?:참고|별표|별지|붙임|서식)\s*\d+(?:\s*[,·]\s*(?:참고|별표|별지|붙임|서식)?\s*\d+)*\s*\)/gu;
const safeSpace = value=>value.replace(/[ \t]{2,}/gu,' ').trim();
const protectedContent = /(?:다만|한정|제외|예외|불구하고|이상|이하|미만|초과|이내|금지|불가|하여야|조건|적합|책임자|시설주|주관|담당|부재|경우|대상|\d)/u;

function sourceRows(text){
  const rows=[];
  for(const raw of text.trim().split(/\n/u)){
    const line=safeSpace(raw);
    if(!line)continue;
    const standalone=/^[∙•※∘*\-󰊱-󰊽]|^\d+[.)]\s|^(?:구분|내용|대상|[가-힣 ]{1,12}(?:\d+\s*회|주기))$/u;
    if(!rows.length||standalone.test(line))rows.push(line);
    else rows[rows.length-1]+=' '+line;
  }
  return rows;
}

export function compactEvidence(row){
  const issue=norm(searchIssue(row.issue));
  const ownerQuestion=/(?:관리|운영|점검)(?:의)?(?:책임|담당|주체)/u.test(issue);
  const frequency=/주기|빈도|횟수|얼마나자주/u.test(issue);
  const conditionalUse=/부적합|미충족|미달|불합격/u.test(issue)&&/할수|가능|허용/u.test(issue);
  const seen=new Set();
  return row.options.map(({text})=>{
    const rows=ownerQuestion||conditionalUse?sourceRows(text):text.split('\n');
    const result=rows.flatMap((raw,i)=>{
      let line=safeSpace(raw.replace(crossRef,'').replace(/^[∙•※∘*\-]+\s*/u,''));
      if(!line||/^(?:구분 내용|구분|내용|점|검)$/u.test(line))return [];
      // Clearly identified footnotes about mechanical work can be skipped in a permission question.
      if(conditionalUse && /^\*\*/u.test(raw) && !/다만|기한|기준|이내|초과|예외|한정|하여야/u.test(line))return [];
      // In a role table the action cell belongs to the preceding actor and target.
      // A period label folded in from the next row must start a separate record.
      if(ownerQuestion && /^\(내용\)\s*[:：]/u.test(line)){
        const next=line.match(/\s+((?:월|분기|반기|연)\s*\d+\s*회)\s*$/u);
        return next?[line.slice(0,next.index),next[1]]:[line];
      }
      if(ownerQuestion && /^미개방시설은/u.test(norm(line)) &&
        /작업시행/u.test(norm(line))&&!/주관|담당|책임|지자체/u.test(line))return [];
      if(ownerQuestion && /^동절기시설관리/u.test(norm(line)))return [];
      if(ownerQuestion && /(?:동파방지|보온재)/u.test(line)&&!/주관|담당|책임|다만|제외/u.test(line))return [];
      if(frequency && /^(?:검사|실시)주체/u.test(line) && !/주기|횟수|면제|예외/u.test(line))return [];
      if(frequency && /^(?:검사|실시)대상.*시설종류/u.test(line) && !/다만|한정|제외|에한/u.test(line))return [];
      if(conditionalUse&&/^※/u.test(raw)&&/작업\s*병행/u.test(line)&&!/필수|하여야|다만|기준|예외/u.test(line))return [];
      if(conditionalUse&&/조치를 시행한 경우/u.test(line)&&/대체 지정/u.test(line)&&!/다만|예외/u.test(line))return [];
      if(ownerQuestion&&/사업 추진실적 및 통계 취합/u.test(line)&&!/주관|담당|책임/u.test(line))return [];
      if(i===0 && /^(?:\d+[.)]?\s+|[󰊱-󰊽]\s*)/u.test(line) && !protectedContent.test(line.replace(/^\d+[.)]?\s+/u,'')))return [];
      const key=norm(line);
      if(seen.has(key))return [];
      seen.add(key);
      return [line];
    });
    return result.join('\n');
  }).filter(Boolean);
}

const measure = /\d+(?:[,.]\d+)?\s*(?:개월|시간|만원|퍼센트|년|일|주|월|분|회|건|명|원|톤|㎡|㎥|%)/gu;
const clauses = text=>text.split(/(?<=[.!?。])\s*|\n|[;；]/u).map(norm).filter(Boolean);
const duration = value=>norm(value).replace(/(?<!\d)1년에(?=\d+회)/gu,'연');
const ownership = /(?:시\s*도|시\s*군\s*구|읍\s*면\s*동|시설주|관리\s*책임자|대리인|지자체|지방자치단체|중앙|[가-힣]{2,10}(?:공단|공사|관리자|사업자|소유자))(?=\s*(?:가|는|은|의|에서|를|및|\(|주관|담당|,|·|\/|$))/gmu;

export function verifyDraft(row, answer){
  const source=row.options.map(option=>option.text).join('\n');
  const issue=norm(searchIssue(row.issue));
  const output=norm(answer);
  const original=norm(source);
  const errors=[];
  const ending=answer.trim().replace(/[.!。]+$/u,'');
  const beforeNida=ending.at(-3)?.charCodeAt(0)??0;
  const formal=ending.endsWith('니다')&&beforeNida>=0xac00&&(beforeNida-0xac00)%28===17;
  if(!formal&&!/(?:십시오|세요)$/u.test(ending)) errors.push('국민신문고 답변 문장 형식 미확인');
  const numericSource=source.replace(/(?:[’‘'])(\d{2})년/gu,(m,y)=>row.issue.includes('20'+y+'년')?'20'+y+'년':m);
  const allowedMeasures=new Set([...numericSource.matchAll(measure)].map(([text])=>norm(text)));
  const cohort=cohortOf(row.issue);
  const numericAnswer=cohort&&matchingRows(row.issue,source).length?answer.replace(/\d+\s*년\s*차/gu,m=>{
    const n=cohortOf(m);return n.low===cohort.low&&n.high===cohort.high?'':m;
  }):answer;
  const claimText=numericAnswer.replace(/\d+\s*(?:년제|년차|년생)/gu,m=>row.issue.replace(/\s/gu,'').includes(m.replace(/\s/gu,''))?'':m);
  if([...claimText.matchAll(measure)].some(([value])=>!allowedMeasures.has(norm(value)) &&
    ![...allowedMeasures].some(allowed=>norm(value).replace(/개월$/,'월')===allowed.replace(/개월$/,'월')))){
    errors.push('원문에 없는 수치 또는 단위');
  }
  const assertedStages=[...answer.matchAll(/(처리|승인|허가|발급|지급|교부)(?:가|이)?\s*(?:됩|합|된|할수|할 수)/gu)];
  if(assertedStages.some(([,stage])=>!original.includes(stage)))errors.push('근거가 확인되지 않은 행정 처리 단계');
  if(!row.periodRelations?.length&&/주기|빈도|횟수|얼마나자주/.test(issue)){
    const table=source.split(/\n/);
    const answerClauses=clauses(answer.replace(/[,，](?!\d)/gu,';')).map(duration);
    for(const [i,line] of table.entries()){
      const match=line.match(/(\d+\s*년(?:에|마다)\s*\d+\s*회)/u);
      if(!match)continue;
      const label=norm(line.slice(0,match.index)||'') || norm(table[i-1]??'');
      const pattern=duration(match[0]);
      const compactLabel=label.replace(/^검사주기/u,'');
      if(!answerClauses.some(clause=>(!compactLabel?clause.includes(pattern):new RegExp(compactLabel+'(?:은|는|의|에대해서는|의검사주기는|검사는|의경우)?'+pattern,'u').test(clause)))){
        errors.push('대상과 검사·실시 주기의 연결 미확인');
      }
    }
  }
  if(/주기|빈도|횟수|얼마나자주/u.test(issue)){
    for(const match of source.matchAll(/([^\n:：]*?검사)\s*연\s*(\d+)\s*회/gu)){
      const label=norm(match[1].replace(/^[^가-힣]*/u,''));
      if(!clauses(answer).some(part=>new RegExp(label+'[^.]{0,14}(?:연|년에)'+match[2]+'회','u').test(part)))errors.push(label+' 연간 횟수 누락');
    }
    for(const match of source.matchAll(/([가-힣]{1,12}\s*검사)\s*[:：][^\n]*?([가-힣]{1,12}\s*검사)와\s*병행/gu)){
      const [subject,partner]=match.slice(1).map(norm);
      if(!clauses(answer).some(part=>part.includes(subject)&&part.includes(partner)&&/병행|함께|같이/u.test(part)))errors.push(subject+' 병행 관계 미확인');
    }
  }
  if(/가능|할수|허용|전환|면제|과태료|부과|자격|제외/u.test(issue)){
    for(const [pattern,label] of [
      [/임시(?:로)?폐쇄/u,'임시 폐쇄'],[/재의뢰|재검사/u,'재검사'],[/정당한사유없이|무단/u,'원인 행위'],
      [/고의/u,'고의'],[/경고후/u,'경고 후'],[/개선(?:의)?여지가?없/u,'개선 가능성 제한']
    ]){
      if(pattern.test(original)&&!pattern.test(output))errors.push(label+' 누락');
    }
    if(/재의뢰는[^\n]*해당\s*분기\s*내/u.test(source)&&
      !clauses(answer).some(part=>/재의뢰|재검사/u.test(part)&&/분기(?:안|내|이내)/u.test(part)))errors.push('재검사 기한 누락');
    // Keep the scope and direction of recognized positive or negative criteria.
    for(const match of source.matchAll(/([가-힣]+)\s*(?:의\s*)?(?:수질)?\s*기준에\s*(부적합|적합)/gu)){
      const expected=norm(match[1]);
      if(!clauses(answer).some(part=>new RegExp(expected+'(?:의)?(?:수질|안전|품질)?기준(?:에|을|이)?'+
          (match[2]==='적합' ? '(?:적합(?!하지않|하지못|이아니|여부와관계없)|충족)' : '부적합'), 'u').test(part) &&
        !/(?:검사없이|무조건|적합여부와관계없이)/u.test(part))){
        errors.push(match[1]+' 기준 조건 미확인');
      }
    }
    for(const match of source.matchAll(/(\d+\s*(?:개월|일|년|회))(?:\s*[을를이가])?\s*(이상|이하|이내|미만|초과)/gu)){
      if(!new RegExp(norm(match[1])+'[을를이가]?'+match[2],'u').test(output)) errors.push(match[0]+'의 범위 또는 예외 미확인');
    }
  }
  const conditionalDefaults=source.matchAll(/(특별한\s*사유가\s*없는\s*한|정당한\s*사유가\s*없는\s*한|별도의\s*규정이\s*없는\s*한)[,，]?([^\n.!?。]+)/gu);
  for(const [,exception,rule] of conditionalDefaults){
    const ruleMeasures=[...rule.matchAll(measure)].map(match=>norm(match[0]));
    if(ruleMeasures.length && clauses(answer).some(part=>ruleMeasures.some(value=>part.includes(value)) &&
      /반드시|무조건|해야|하여야|의무/u.test(part) && !part.includes(norm(exception)))){
      errors.push('조건이 붙은 기준을 예외 없는 의무로 표현');
    }
  }
  const materialExceptions=[...source.matchAll(/(?:다만|예외적으로)[,，]?[ \t]*([^.!?。]{4,135})(?:[.!?。]|$)/gmu)];
  if(materialExceptions.some(([,clause])=>{
    const markers=[...clause.matchAll(/(?:미만|초과|이내|이상|제외|면제|갈음|생략|연장|금지|불가)/gu)].map(([word])=>word);
    return markers.length && markers.some(marker=>!output.includes(marker));
  }))errors.push('원문에 표시된 예외·특례 일부 미확인');
  if(/관리책임|책임기관|관리주체|담당|주관/u.test(issue)){
    const owners=[...new Set([...(row.compact?.join('\n')||source).matchAll(ownership)].map(([owner])=>norm(owner)))];
    if(owners.some(owner=>!output.includes(owner)))errors.push('담당 주체 일부 누락');
  }
  return [...new Set(errors)];
}
