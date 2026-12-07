import {cohortOf,matchingRows,cohortAnswerFinding,actorFinding,ageRuleFinding,activityMode,modeRows,cohortCadenceFinding,modeClaimFinding,dispositionFinding} from './scope_relations.mjs';
// Construct the request context from the confirmed wording. Roles and qualifying
// events below are linguistic cues rather than page IDs or expected decisions.
const key=text=>text.normalize('NFKC').replace(/[^가-힣a-zA-Z0-9]/gu,'').toLowerCase();
const steps=/신청|제출|접수|신고/u;
const papers=/서류|증빙|구비/u;
const record=/신청서|신고서|증명서|확인서|증빙|진단서|사본|등록증|첨부|서류.{0,8}(?:없|불필요|생략|면제)/u;
const procedure=/제출|접수|방문|온라인|신고|신청하|신청합|신청할|신청을/u;
const decisions=/유예|면제|허가|인가|갱신|환불|반환|감면|등록/g;
const endEvent=/소멸|해소|해제|종료|만료/u;
const nextAction=/재소집|재개|재시행|다시.{0,8}(?:받|참석|실시)|의무.{0,6}(?:부과|발생)|해야|하여야|받아야|이수해야|면제된다|의무가없/u;
const officialRole=/([가-힣]{0,10}(?:위원장|기관장|단장|대장|책임자|관리자|감독자|위원|강사|교관))(?:의)?(?:교육|훈련|연수|과정|대상)/u;
const generalRole=/일반|주민|대원|이용자|참여자|근로자/u;
function cause(text){
  const phrase=text.match(/([가-힣]{2,})(?:\s+([가-힣]{2,}))?에\s*(?:따른|따라|의한|의해)/u);
  return phrase?[phrase[1],phrase[2]].filter(Boolean).filter(x=>!['경우','사유','지침','규정','내용','안내문','통지서','기존','기준','결정','도달','발생','도래','참여'].includes(x)&&!/(?:통지서|안내문|고지서)$/.test(x)):[];
}
export function requestFrame(issue,source='',issues=[issue],index=0){
  issue=issue.trim().replace(/^\d+[.)]\s+/u,'');
  const q=key(issue);
  const notice=/(?:통보|통지|결과안내)(?:받는|받을|되는|하는|의)?(?:방법|방식|경로|수단)/u.test(q);
  const topic=issue.trim().replace(/^\d+[.)]\s*/u,'').match(/^([가-힣]{2,})(?:의|을|를)?\s+(?:이용|신청|열람|반환|갱신|대여|지급|수강|발급|심사|등록|처리|결과)/u)?.[1]?.replace(/(?:의|을|를)$/u,'');
  const namedTopic=topic&&!/^(?:신청|열람|심사|행정|처리|민원|해당|기존|추가|그|이번|이용|교육|등록|일반|재학|결과|신규|별도)$/u.test(topic)?topic:'';
  const asksPapers=papers.test(q),asksSteps=!notice&&steps.test(q)&&/방법|절차|어떻게|어디|서류/u.test(q);
  const specific=[...new Set(q.match(decisions)??[])];
  const context=index?issues[index-1].replace(/^\d+[.)]\s+/u,''):source.split(/[.!?。\n]/u)[0]||'';
  const inherited=(asksPapers||asksSteps)&&!specific.length&&!/[가-힣]{2,}(?:의|을|를)\s*신청/u.test(issue)&&
    /^(?:그|해당|관련|신청|제출|구비|필요|어떤|절차|서류)/u.test(issue.trim());
  const contextDecisions=inherited?[...new Set(context.match(decisions)??[])]:[];
  const explicitCause=text=>{
    const terms=cause(text);
    if(terms.length)return terms;
    return /질병|질환|입원|치료/u.test(text)?[text.match(/질병|질환|입원|치료/u)[0]]:[];
  };
  const ownCause=explicitCause(issue);
  const subjectCause=ownCause.length?ownCause:(inherited||((asksSteps||asksPapers)&&specific.some(w=>context.includes(w))))?explicitCause(context):[];
  const age=(/연령|나이|몇세|\d+세/u.test(q)||(/연령|나이|몇\s*세/u.test(context)&&/대원|개인|자격|회원|가입자/u.test(q)&&!/(?:단체|직장|해체)/u.test(q)))&&/종료|언제까지|끝|해제|마치는/u.test(q);
  const after=/(?:사유|기간|상태|조건).{0,6}(?:해소|소멸|종료|만료).{0,5}(?:후|뒤|이후|되면|되었)/u.test(q);
  const bareProcedure=(asksPapers||asksSteps)&&!q.replace(/구비|신청|제출|신고|관련|절차|서류|방법|필요한|어떤|및|문의|안내|질의/gu,'');
  const contextTopic=inherited&&context!==issue?context.match(/(?:^|\s)([가-힣]{2,})\s+(?:이용|참가|지원|신청|등록|허가|갱신)/u)?.[1]:'';
  return {issue,q,notice,namedTopic,contextTopic,bareProcedure,asksPapers,asksSteps,age,after,subjectCause,decisions:specific.length?specific:contextDecisions};
}
export function applicability(frame,passage,title='',answer=false){
  const faq=/^\s*질문(?:\s|[:：])/u.test(passage);
  if(faq&&frame.subjectCause.length)return '개별 사례의 사실관계를 일반 적용 사유로 사용할 수 없음';
  const t=key(passage),heading=key(title),q=frame.q;
  if(!answer){
    const mode=activityMode(q);
    if(mode&&!modeRows(mode,passage).length)return '질의한 행위에 연결된 실시·신청 방법 미확인';
    const activity=q.match(/(?:보충|추가|재)(?:교육|신청|검사|접수|심사)/u)?.[0];
    if(activity&&/일반/u.test(q)&&/대상\s*\n\s*[-∙•][^\n]*(?:인정자|대상자|신청자)\s*중/u.test(passage))return '일부 대상에 한정된 절차를 일반 대상에게 적용할 수 없음';
    if(activity&&!t.includes(activity)&&!heading.includes(activity))return '별도로 요청한 행위의 적용 근거 없음';
    if(/타지역|다른지역|타시군/u.test(q)&&!/타지역|다른지역|관외|현지|타시군|주소지외/u.test(t))return '관할이 다른 경우의 적용 조건 미확인';
    const personalEnd=/(?:개인|개별|대원|회원|가입자).{0,15}(?:자격|편성|가입).{0,4}(?:종료|끝|만료)/u.test(q);
    if(personalEnd){
      if(/해체|명의변경|단체이전/u.test(heading))return '단체 변경 절차는 개인 자격 종료 사유를 제시하지 않음';
      const boundary=/\d+세.{0,28}까지|(?:회원|대원|가입|자격|편성).{0,20}(?:종료|만료|상실|탈퇴)|(?:종료|만료|상실).{0,12}(?:되는|하는)(?:날|때|경우)/u;
      if(!boundary.test(t))return '개인 자격이 끝나는 요건 또는 시점 미확인';
    }
    if(frame.age&&/해체|명의변경|기관이전/u.test(heading))return '개인 자격 종료와 기관 변경 신고의 대상 불일치';
    if(cohortOf(frame.issue)&&/교육|수강|연수/u.test(q)&&/의무|시간|대상|받아야/u.test(q)&&!matchingRows(frame.issue,passage).length){
      const lines=passage.split(/\n|[.!?。]\s/u);
      if(!lines.some(line=>{const specific=cohortOf(line),wanted=cohortOf(frame.issue);return specific&&specific.unit===wanted.unit&&specific.low<=wanted.low&&specific.high>=wanted.high&&
        /(?:교육|수강|연수).{0,15}(?:의무|받아야|면제|대상)|(?:의무|면제).{0,12}(?:교육|수강|연수)/u.test(key(line));}))return '해당 연차·등급과 요청한 행위의 적용 관계 미확인';
    }
  }
  if(frame.notice){
    const channel=/(문자|전자우편|이메일|메일|우편|공문|전화|누리집|포털|시스템|서면|온라인|방문|게시|앱)/u;
    const spoken=passage.split(/[.!?。\n]/u).some(line=>channel.test(line)&&/통지|통보|안내|발송|보내|전달|받|알려/u.test(line));
    if(!spoken)return '결과 알림 행위와 전달 경로의 연결 미확인';
    if(!answer&&frame.namedTopic&&!key(title+' '+passage).includes(frame.namedTopic))return '신청 대상 업무가 배정 근거와 다름';
  }
  if(!answer&&frame.bareProcedure&&!frame.decisions.length&&!frame.subjectCause.length&&!frame.contextTopic)
    return '신청 대상 또는 사유를 특정할 수 없음';

  if(!answer&&frame.bareProcedure&&frame.contextTopic&&!t.includes(frame.contextTopic)&&!frame.subjectCause.length)return '앞 쟁점의 신청 대상 미확인';
  if(frame.age){
    const cutoff=/\d+(?:세|살)(?:(?:가되는|에도달하는|가끝나는|인)?(?:해|연도|날)(?:의)?(?:\d{1,2}월\d{1,2}일|말일|말|마지막날)?)?(?:까지|에종료|로종료|에해제)|\d+세(?:에도달하면|가되면).{0,12}(?:종료|해제)/u;
    if(!cutoff.test(t))return '연령과 종료 시점을 연결하는 기준 미확인';
  }
  if(frame.after){
    const linked=passage.split(/(?:[.!?。]\s|\n\s*[∙•※])/u).map(key).some(s=>{
      const pos=s.search(endEvent);
      if(frame.decisions.length&&!frame.decisions.some(w=>s.slice(Math.max(0,pos-32),pos+12).includes(w)))return false;
      return pos>=0&&nextAction.test(s.slice(pos,pos+95))&& !/(?:소멸|해소)되지(?:않|아니)/u.test(s.slice(pos,pos+15));
    });
    const effects=passage.split(/\n\s*[∙•※]|[.!?。]\s/u).map(key)
      .map(s=>s.match(/(?:사유|요건|조건|상태)(?:가)?(?:해소|소멸|종료)(?:되는|된|될)?(?:시|후|때|경우)(.*)/u)?.[1]).filter(Boolean);
    const resumes=effects.some(e=>/^(?:즉시|다시|지체없이)?(?:재소집|재개|재시행|재등록|재신청|의무부과)/u.test(e));
    const defers=effects.some(e=>/^(?:당해연도|해당연도|이번|해당기간)?(?:는|은)?(?:유예|연기|면제|중지|보류)/u.test(e));
    if(resumes&&defers)return '같은 조건 이후 상이한 조치의 적용 범위 확인 필요';
    if(!linked)return '사유 해소 이후의 조치·의무 미확인';
  }
  if(frame.decisions.length&&(frame.after||frame.subjectCause.length||frame.asksPapers)&&
    !frame.decisions.some(word=>t.includes(word)))return '신청·처분 대상 행위 불일치';
  if(frame.subjectCause.length&&!frame.age){
    // An eligibility conclusion needs the trigger itself. A general procedural rule
    // may cover the request if it names the same procedure and its proof requirements.
    const conditionClauses=passage.split(/(?:[.!?。]\s|\n\s*[∙•※])/u).map(key)
      .filter(clause=>frame.subjectCause.some(word=>clause.includes(key(word))));
    const applies=conditionClauses.some(clause=>!frame.decisions.length||
      frame.decisions.some(word=>clause.includes(word)));
    const generalForm=frame.asksPapers&&!faq&&frame.decisions.some(word=>new RegExp(word+'신청(?:및)?절차|'+word+'신청서.{0,24}사유').test(t))&&
      /(?:사유|요건)(?:를|을)?(?:증명|증빙)|사유증빙/u.test(t);
    if(frame.decisions.length>1&&!frame.asksPapers&&
      !frame.decisions.every(word=>conditionClauses.some(clause=>clause.includes(word))))return '복수 처분별 적용 요건 미확보';
    if(!applies&&!generalForm)return '질문에 명시된 적용 사유를 근거에서 확인하지 못함';
  }
  if(frame.asksPapers&&!record.test(t))return '제출 서류 또는 제출 생략 근거 미확인';
  if(frame.asksSteps&&!procedure.test(t))return '신청·제출 절차 미확인';
  if(frame.after&&/교육|훈련/u.test(q)&&!/교육|훈련/u.test(t))return '후속 의무의 대상 행위 불일치';
  if((generalRole.test(q)||/(?:교육|훈련)(?:의)?시간/u.test(q))&&!officialRole.test(q)){
    const role=officialRole.exec(heading)||officialRole.exec(t.slice(0,45));
    if(role&&!q.includes(role[1])&&!/(?:대원|주민|이용자|근로자)(?:은|는|교육|등일반|1년차|12년차)/u.test(t))
      return '제한된 직책·역할을 일반 대상에게 적용할 수 없음';
  }
  if(answer){
    if(/(?:작성할부분|표기설명|근거행|경계와후속조치|협력주체는협력주체)/u.test(t))return '내부 작성 표시 포함';
    if(/확인방법|조회방법|어디서확인|어디에서확인/u.test(q)&&
      !/홈페이지|포털|누리집|사이트|전화|앱|시스템|담당|센터|창구|방문|전자우편|문의/u.test(t))return '확인 경로에 대한 답변 미확보';
  }
  return '';
}

// Temporal questions about a table require each applicable cohort, not just one
// number copied from an adjacent professional/supervisory row.
export function cohortFinding(frame,original,answer){
  const applicable=matchingRows(frame.q,original);
  if(applicable.length)return cohortAnswerFinding(frame.issue,original,answer);
  if(!generalRole.test(frame.q)||!/시간|기간/u.test(frame.q))return '';
  const rows=[...original.matchAll(/(\d+\s*(?:[~∼～~-]\s*\d+)?\s*년\s*차(?:\s*(?:이상|이하))?)\s+(\d+\s*시간)/gu)];
  const output=key(answer);
  for(const [,cohort,hours] of rows){
    const pos=output.indexOf(key(cohort));
    if(pos<0||output.slice(pos+key(cohort).length).match(/\d+시간/u)?.[0]!==key(hours))return '연차별 적용 대상과 교육 시간의 연결 미확인';
  }
  return '';
}

export function scopedRow(frame,line){
  if(!generalRole.test(frame.q)||officialRole.test(frame.q)||!/시간|기간/u.test(frame.q))return true;
  const role=line.match(/^\s*(?:[가-힣]+\s+)?((?:[가-힣]*)(?:위원장|기관장|단장|대장|책임자|관리자|감독자|교관|강사))\s*[:：]?\s*\d+\s*시간/u)?.[1];
  return !role||frame.q.includes(key(role));
}

export function answerFinding(frame,evidence,answer){
  const q=frame.q,a=key(answer);
  const unsupported=dispositionFinding(frame.issue,evidence,answer)||cohortCadenceFinding(frame.issue,evidence,answer)||modeClaimFinding(frame.issue,evidence,answer);
  if(unsupported)return unsupported;
  if(frame.age||/연령|나이|몇세/u.test(q)){const finding=ageRuleFinding(evidence,answer,frame.age);if(finding)return finding;}
  if(/\d+세가되는해/u.test(key(evidence))&&/(?:기간|사이)(?:안|내)?에?(?:서)?(?:생긴|태어난|출생한)(?:사람|경우|자)/u.test(a))
    return '연령 도달 기준을 출생일 구간으로 변경함';
  if(/책임|담당|주관|주체/u.test(q)){const mismatch=actorFinding(evidence,answer);if(mismatch)return mismatch;}
  if(/시간/u.test(q)&&/\d+\s*시간/u.test(evidence)&&!/\d+시간/u.test(a))return '질문에 필요한 시간 수치 누락';
  if(/(?:누가|어느기관|담당기관|책임기관)/u.test(q)&&
    !/주관|관리|담당|책임|소관|실시|점검|문의/u.test(a))return '기관 또는 역할 답변 미확보';
  if(/주기|빈도/u.test(q)&&!/(?:\d+(?:년|월|일|주|회|번)|매년|분기|반기)/u.test(a))return '주기 또는 실시 횟수 미확보';
  const labels=/^(?:기본 조치|협력 주체|정기 역할|경계와 후속 조치|작성할 부분|대상별 주기)\s*[:：]/mu;
  if(labels.test(answer)||/(.{12,80}[.。])\s*\1/u.test(answer))return '내부 분류 표시 또는 동일 문장 반복';
  if(frame.asksPapers){
    for(const line of evidence.split(/\n|[.!?。]\s/u)){
      const qualifiers=cause(line);
      const documents=line.match(/[가-힣]{2,10}(?:증명서|확인서|진단서)/gu)??[];
      if(qualifiers.length&&documents.some(doc=>a.includes(key(doc)))&&
        !qualifiers.some(word=>a.includes(word)||frame.subjectCause.includes(word)))return '별도 사유에 한정된 서류를 일반화함';
    }
    for(const d of destinations(evidence)){
      const subjects=d.subject.split(/[,，]/u).map(key).filter(Boolean);
      const subject=subjects.at(-1);
      // A filing destination can span a hierarchy printed with interpuncts.
      const position=a.indexOf(subject);
      const branch=a.slice(position+subject.length,position+subject.length+75);
      const destination=branch.indexOf(key(d.other)),defaultOffice=branch.indexOf(key(d.primary));
      if(!a.includes(key(d.primary))||!subjects.every(name=>a.includes(name))||position<0||
          destination<0||(defaultOffice>=0&&defaultOffice<destination))
        return '대상에 따라 달라지는 제출처의 구분 누락';
    }
    const original=key(evidence);
    const applicationAndProof=/(?:신청서|신고서)(?:별지.{0,14}서식)?(?:및|와|과)(?:[가-힣]{0,16})(?:증빙|증명|확인)서류/u.test(original);
    if(applicationAndProof&&(!/신청서|신고서/u.test(a)||!/증빙|증명|확인서|진단서/u.test(a)))
      return '함께 제출하는 신청 양식과 증빙 자료 중 일부 누락';
    const records=evidence.match(/[가-힣]{2,12}(?:증명서|진단서|확인서|신청서|신고서|사본)/gu)??[];
    const requested=answer.match(/[가-힣]{2,12}(?:증명서|진단서|확인서|신청서|신고서|사본)/gu)??[];
    if(requested.some(name=>!key(evidence).includes(key(name))))return '배정 근거에 없는 구체적 서류';
    if(records.length&&requested.length===0&&!/증빙서류|사유를증명|서류제출.{0,5}(?:없|면제)/u.test(a))return '제출 서류 내용 미확인';
  }
  return cohortFinding(frame,evidence,answer);
}

// Capture an explicit two-branch filing destination, including line breaks in PDF tables.
export function destinations(text){
  const flat=text.replace(/[ \t\r\n]+/gu,' ');
  return [...flat.matchAll(/([가-힣·ㆍ･ ]{2,38}?)\s*\(([^()]{2,50}?)(?:은|는)\s+([^()]{2,65}?)\)\s*(?:에게|에|으로)\s*제출/gu)].map(m=>({
    primary:m[1].split(/해당\s+|(?:을|를)\s+/u).at(-1).trim(),
    subject:m[2].trim(),other:m[3].trim()
  }));
}
