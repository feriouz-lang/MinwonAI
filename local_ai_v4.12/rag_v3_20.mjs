import {matchingRows,procedureScope,activityMode,modeRows} from './scope_relations.mjs';
import {requestFrame,applicability} from './applicability.mjs';
import {sectionKey} from './e5_search.mjs';
export const INDEX_VERSION = 5;
export const EVIDENCE_BUDGET = 2100;
export const norm = text => text.normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
const article = /제\s*\d+\s*조(?:\s*의\s*\d+)?/g;
const authority = new Map([['법령', 3], ['업무지침', 2], ['업무자료', 1], ['과거답변사례', 0]]);
const ignored = new Set('저희 인근 평소 있어 얼마나 자주 어느 설치되어 붙었는데 알려주시기 있습니다 안녕하세요 안녕하십니까 안녕 아직 새로운 새로 다른 또한 전에 다시 위해 않은 상태인데 한번 여부 관련 귀하 저는 제가 해당 관련 경우 사항 여부 확인 문의 질의 요청 내용 방법 대한 대해 어떻게 검토 궁금 답변 부탁 알려 주세요 알려주세요 가능한 가능합니까 있나요 되나요 처리합니다 필요한 올해 최근 대원 대원입니다 진학 진학했는데 받아야 하는지 받았습니다 것으로 알고 있는데 하나요 궁금합니다 이미 받은 따라 별도로 별도 해당자 받고 받았는데 근거 직접 정의 내용 대응 편성여부 되며 바랍니다 학생인 경우에도'.split(' '));

function terms(text) {
  const words = text.normalize('NFKC').toLowerCase().match(/[가-힣a-z0-9]{2,}/g) || [];
  return [...new Set([...words.map(word => {
    const stem = word.replace(/(?:했는데|하였는데|했습니다|받았습니다|입니다|합니다|됩니다|해야|되는|받아야|받았는데|습니까)$/,'').replace(/(?:하였는지|되었는지|하는지|받는지|하도록|할까요|할지|인가요|인지|으로부터|에서는|으로|에서|에게|까지|부터|에게서|이라면|이라도|에도|의|을|를|은|는|이|가|에|도|와|과)$/, '');
    return stem.length >= 2 ? stem : word;
  }).filter(word => word.length >= 2 && !ignored.has(word) && !/^(?:\d+(?:년|월|일|차)?|제\d+)$/.test(word)),
  ...[...text.matchAll(article)].map(match => norm(match[0]))])];
}

// Search phrasing is independent of the confirmed text shown to the reviewer.
export function searchIssue(issue) {
  return issue.normalize('NFKC').trim().replace(/^\d+[.)]\s+/u,'').replace(/[?.。]+$/u, '')
    .replace(/(?:에 (?:대해|관해) )?(?:알려\s*주(?:세요|십시오)|확인해\s*주(?:세요|십시오)|안내해\s*주(?:세요|십시오))$/u, '')
    .trim()
    .replace(/([가-힣]{2,})(?:의)?\s+(?:실시|시행|수행)(?:의)?\s*(?=주기|횟수|빈도)/gu, '$1 ')
    .replace(/(검사|점검|측정|검증|교육|실시|갱신|제출|운영)(?:의)?\s*(?:빈도|실시\s*간격)(?=\s|은|는|이|가|$)/gu, '$1 주기')
    .replace(/(주기|횟수)(?:는|가)\s+(?:얼마나\s*되나요|어떻게\s*되나요|어느\s*정도인가요)$/u, '$1')
    .replace(/얼마나\s*자주\s+(\S+(?:검사|점검|측정|검증|교육|갱신|제출))(?:를|을)?\s+(?:하나요|합니까|실시하나요)$/u, '$1 주기')
    .replace(/(검사|점검|측정|검증|교육|실시|갱신|제출|운영)(?:를|을|는)?\s+(?:얼마나\s*자주|몇\s*번이나)\s+(?:하나요|하나|하죠|합니까|실시하나요)$/u, '$1 주기')
    .replace(/(검사|점검|심사|평가)에서\s+(?=[가-힣]+\s+판정을)/gu, '$1 ')
    .replace(/(부적합|적합|불합격|합격)일\s+때/gu, '$1 시')
    .replace(/([가-힣]+)\s+판정을\s+받(?:은|는|을)\s+경우/gu, '$1 시')
    .replace(/(\S+?)(?:은|는)\s+(.+?)\s+편성에서\s+제외되는\s+대상(?:인가요|인지)$/u, '$1의 $2 편성 제외 대상 여부')
    .replace(/(통지서|안내문|고지서)에\s+따라\s+([가-힣]+)(?:을|를)\s+(이수|수강|제출|납부)해야\s+하는지$/u, '$1에 따른 $2 $3 의무')
    .replace(/^((?:장기(?:간)?|단기(?:간)?)\s+.+?)(?:으로|로)\s+(.+?)\s+받지\s+못한\s+이유$/u, '$2 받지 못한 이유 ($1)')
    .replace(/(교육|훈련)(?:을)?\s+(?:받지\s+못한\s+경우|미이수\s+시)\s+과태료(?:가)?\s+부과(?:되는지|\s+여부)$/u, '$1 받지 못하면 과태료 부과되는지')
    .replace(/(?<![가-힣])(미성년|성년)자(?:의|가|는)?\s/gu, '$1 ')
    .replace(/(허가|인가|승인)(?:를|을)\s+받을\s+수\s+있(?:는지|나요|습니까)$/u, '$1 가능 여부')
    .replace(/([가-힣]+)(?:을|를)\s+(열람|복사|복제|발급|조회)하기\s+위해\s+신청하는\s+절차$/u, '$1 $2 신청 절차')
    .replace(/([가-힣]+)(?:에|에서)\s+(출입|접근|이용)할\s+수\s+있(?:는지|나요|습니까)$/u, '$1 $2 가능 여부')
    .replace(/([가-힣]{2,})(?:으로|로)\s+사용할\s+수\s+있(?:는지|나요|습니까)$/u, '$1 사용 가능 여부')
    .trim();
}

export function splitIssues(text) {
  const rows = text.split(/\n+|(?=\s+\d+[.)]\s)/)
    .map(row => row.replace(/^\s*(?:\d+[.)]|[-•])\s*/, '').trim()).filter(Boolean);
  return [...new Set(rows)];
}

function indexStream(doc) {
  const units = [];
  for (const page of doc.pages) {
    const raw = page.text;
    const lines = raw.split('\n').filter(line => line.trim());
    if (!lines.length || lines.filter(line => /[·ㆍ.]{3,}\s*\d+\s*$/.test(line)).length >= Math.max(2, lines.length / 4)) continue;
    let navigationTitle='';
    const headings = doc.category === '법령'
      ? /(?:^|\n)[ \t]*(제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\([^)]{1,100}\))/g
      : /(?:^|\n)[ \t]*((?:[□■]|[\u{F0000}-\u{FFFFD}]\s*|질문\s+|[0-9]+[.]\s+|[0-9]+\s+(?=[가-힣])|[가-힣][.]\s+)[^\n]{2,100})/gu;
    const starts = [...raw.matchAll(headings)].map(match => ({
      start: match.index + Number(match[0].startsWith('\n')), title: match[1].replace(/\s+/g, ' ').trim()
    }));
    if (starts[0]?.start !== 0) starts.unshift({start: 0, title: ''});
    const lawNames = [...raw.matchAll(/(?:^|\n)[ \t]*([^\n]+)\n[ \t]*\[시행/g)].map(m => m[1].trim());
    starts.forEach(({start, title}, index) => {
      const end = starts[index + 1]?.start ?? raw.length;
      const pieces=[raw.slice(start,end).trim()];
      let endPage=page.page;
      let incomplete=false;
      if(doc.category==='법령' && title && end===raw.length){
        for(const next of doc.pages.slice(doc.pages.indexOf(page)+1)){
          if(next.page!==endPage+1){incomplete=true;break;}
          const marker=next.text.search(headings);
          const prefix=next.text.slice(0,marker<0?undefined:marker).trim();
          if(prefix)pieces.push(prefix);
          endPage=next.page;
          if(marker>=0){if(!prefix)endPage--;break;}
          if(pieces.join('').length>4000){incomplete=true;break;}
        }
      }
      const complete=pieces.filter(Boolean).join('\n');
      const navigationOnly=title && norm(complete)===norm(title);
      if(doc.category!=='법령' && navigationOnly && /^\d+\s/.test(title))navigationTitle=title;
      if(doc.category!=='법령' && title && /^\d+\s/.test(title) && !navigationOnly)navigationTitle='';
      let cursor = start;
      while (cursor < end) {
        let stop = Math.min(end, cursor + 430);
        if (stop < end) {
          const boundary = Math.max(raw.lastIndexOf('\n', stop), raw.lastIndexOf(' ', stop));
          if (boundary > cursor + 280) stop = boundary;
        }
        const text = raw.slice(cursor, stop).trim();
        if (text.length >= 12 && !/[·ㆍ.]{3,}\s*\d+\s*$/.test(text)) {
          units.push({page: page.page, start: cursor, title, text, complete, endPage, incomplete, sectionStart: start, normal: norm(navigationTitle + ' ' + title + ' ' + text),
            kind: doc.category === '법령' ? (title ? '조문' : '법령 문단') : '자료 문단',
            law: page.law || (lawNames.length === 1 ? lawNames[0] : ''), ambiguous: page.unresolved || (!page.law && (lawNames.length > 1 || [...raw.matchAll(/\[\s*시행/g)].length > 1))});
        }
        cursor = stop < end ? stop - 75 : end;
      }
    });
  }
  return units;
}

export function buildIndex(doc) {
  if (!doc.pages.some(page=>page.sections?.length)) return indexStream(doc);
  const streams = new Map();
  for (const page of doc.pages) {
    for(const section of page.sections ?? [page]){
      const law=section.law || '';
      if(!streams.has(law)) streams.set(law,[]);
      streams.get(law).push({...page,...section});
    }
  }
  return [...streams.values()].flatMap(pages=>indexStream({...doc,pages}));
}

const equivalentGroups = [
 ['편성제외','제외대상','제외되는자','법정제외','편성에서제외','편성의제외'],
 ['신청','신고','서류제출','증빙서류'],
 ['교육통지서','교육훈련통지서','교육이수','교육참석','교육대상'],
 ['이수','참석','수강','실적','수료'],
];
const expandedTerms = keys => [...new Set(equivalentGroups.filter(group=>group.some(key=>keys.includes(key))).flat())];
const phraseHits = (text, variants) => variants.filter(key=>norm(text).includes(key));
const issueTerms = text => {
  const keys=terms(text);
  const joined=norm(text);
  return [...new Set([...keys,...equivalentGroups.flat().filter(key=>key.length>=3 && joined.includes(key))])];
};

// General administrative vocabulary. Document subjects are extracted from each query.
const generic = new Set('행정 민원 대상 대상자 대원 주민 사람 신청자 근무자 교육 훈련 절차 처리 대응 내용 방법 의무 규정 적용 확인 필요 관련 서류 기관 담당자 통지서 통지 기준 시간 기한 가능 제외 편성 결정 신고 제출 신청 안내 조정 배출 설치 취소 파견'.split(' '));
const actionPattern = /편성\s*(?:에서\s*)?제외|직권\s*제외|부분\s*공개|교육\s*(?:이수|참석|훈련|통지)|통지서|취소|환불|연장|신고|제출|신청|지급|납부|배출|인가|허가|파견|설치|조정|결정|공개|편성|제외|등록|발급|변경|정정|이수|참석|수강|수료|처리/g;
const conditionPattern = /(?:다만|단[,.，:\s]|제외하|제외된|한정|에\s*한하|하여야|경우에만|경우에는|조건|미만|이상|이내|때에는|경우|가능하면|수\s*있다면|할\s*수\s*있으면)/;
const rolePattern = /대학원생|대학생|재학생|학생|보호자|교직원|공무원|근로자|사용자|사업주|임대인|임차인|신청인|수급자|수급권자|민원인/g;
const conditionCategories = /(?:석사|박사|미성년|성년|신규|기존|개인|법인|국내|국외|온라인|방문)(?:과정|자|자격)?/g;
// Related administrative actions are generic cues, not interchangeable legal outcomes.
const actionFamilies = [
 ['신청','신고','제출','접수'],
 ['대상','해당','적용','제외','편성','편성제외','자격'],
 ['교육이수','교육참석','교육대상','교육을받','이수','참석','수강','수료'],
 ['취소','철회'],
 ['환불','반환'],
 ['발급','교부']
];
const compatible = (wanted, found, body) => {
  if(found.includes(wanted))return 2;
  return actionFamilies.some(group=>group.includes(wanted)&&group.some(key=>body.includes(key))) ? 1 : 0;
};
const actions = text => [...new Set([...text.matchAll(actionPattern)].map(match => norm(match[0]).replace('편성에서제외','편성제외')))];
const repeatIntent = /재(?:이수|수강|수료|신청|신고|제출|발급|등록|검사|교육|훈련)|다시.{0,12}(?:받|하|내|들|신청|신고|제출|발급)|(?:이미|기존).{0,14}(?:실적|인정|유효)/;
const transitions = /퇴직|퇴사|이직|전입|전출|이사|전학|이전|이관|소속변경|주소변경|관할변경|자격변경|해지|갱신|승계/g;
const transitionGroups = [['퇴직','퇴사'],['전입','전출','이사','주소변경','관할변경'],['이직','소속변경','이관'],['이전','승계']];
const priorRule = /(?:실적|이력|이수|수료|수강|완료|신청|제출|발급|등록).{0,32}(?:인정|유효|승계|갈음|면제|중복|다시|재차|불필요)|(?:이미|기존|종전|이전|전에).{0,30}(?:면제|갈음|인정|생략|불필요|의무|다시)|재(?:이수|수강|수료|신청|신고|제출|발급|등록|검사|교육|훈련)|(?:다시|재차|중복).{0,10}(?:받|하|내|들|신청|신고|제출|발급)/;
const specifics = keys => keys.filter(key => !generic.has(key) && !/^제\d+조/.test(key) &&
  !actions(key).some(action => action === key || '재'+action === key));
const hasTerm = (text, key) => {
  const escaped = key.replace(/[^가-힣a-z0-9]/g, '');
  if (!escaped) return false;
  return new RegExp(escaped.split('').join('\\s*'), 'i').test(text.normalize('NFKC'));
};

// Gate opposing procedures only when their trigger is tied to the action.
const oppositeDirections = [
  [/제외|탈퇴|제명/, /편입|재편성|재가입/],
  [/발생|신설|취득/, /소멸|상실|폐지/],
  [/신청|접수|등록/, /취소|철회|말소/]
];
const restrictedRoles = /강사|교관|진행요원|심사위원|평가위원|관리자|감독자|사업주|임대인|임차인|근로자|운영자/g;

function incompatibleDirection(request, scopes) {
  return oppositeDirections.some(pair => {
    const own=pair.findIndex(pattern=>pattern.test(request));
    if(own<0 || pair[1-own].test(request))return false;
    const supporting=scopes.some(scope=>pair[own].test(scope) && !pair[1-own].test(scope));
    return !supporting && scopes.some(scope=>pair[1-own].test(scope));
  });
}

function incompatibleRole(title, body, issue, source) {
  const requested=norm(issue);
  const complaint=norm(source);
  const leading=[norm(title || body.split('\n')[0]), ...body.split('\n').map(norm)];
  // Heading labels and explicitly restricted beneficiaries are stronger than mentions.
  return leading.some((section,i)=>[...section.slice(0,85).matchAll(restrictedRoles)].some(match=>{
    const role=match[0];
    const anchored=i===0 ? new RegExp(role+'(?:관리|교육|훈련|연수|심사|평가|자격|등록|신청|의무)').test(section)
      : new RegExp('^(?:대상|적용대상|기존위촉|신규위촉|위촉된)?'+role+'(?:는|은|만|에한하|의경우|가|에게|부터)').test(section);
    const ownsRole=new RegExp('(?:저는|제가|저의신분은)'+role+'|'+role+'(?:입니다|으로서|로서|로위촉|로근무)').test(complaint);
    return anchored && !requested.includes(role) && !ownsRole;
  }));
}

export function assessEvidence(hit, issue, source, direct) {
  const complete=hit.complete ?? hit.t;
  const body = hit.title && complete.startsWith(hit.title) ? complete.slice(hit.title.length) : complete;
  const issueKeys = terms(issue);
  const sourceSubjects = specifics(terms(source));
  const issueSubjects = specifics(issueKeys);
  const shared = keys => keys.filter(key => hasTerm(body, key));
  const subject = shared(issueSubjects);
  const context = shared(sourceSubjects);
  const query = norm(issue);
  const bodyKey = norm(body);
  const requestedActions = actions(issue).filter(action => action !== '처리');
  const foundActions = actions(body);
  const operative = requestedActions.filter(action=>!['통지서','교육통지','교육훈련'].includes(action));
  if(/(?:교육|훈련).{0,10}(?:받는|받아|받을)/.test(query)&&!operative.includes('교육이수')) operative.push('교육이수');
  const required = operative.length ? operative : requestedActions;
  const repeats = repeatIntent.test(query) || /(?:실적|이력|이수|수료|완료).{0,6}(?:인정|승계|유효)/.test(query);
  const changes = [...new Set([...norm(issue+' '+source).matchAll(transitions)].map(match=>match[0]))];
  const contextChanges = [...new Set(changes.flatMap(term=>transitionGroups.find(group=>group.includes(term)) ?? [term]))];
  const scopes = body.split(/(?:\n\s*[∙•○※▪]|[.!?。]\s+)/).map(norm).filter(Boolean);
  const linkedScopes = repeats ? scopes.filter(part=>priorRule.test(part) && required.length &&
    required.every(wanted=>compatible(wanted,actions(part),part)) &&
    !/(?:미이수|불참|미제출|미신고|미신청|미등록|미발급)/.test(part)) : [];
  const relevantRule = linkedScopes.length > 0;
  const coversChange = !contextChanges.length || linkedScopes.some(part=>contextChanges.some(change=>part.includes(change)));
  const explicitDomain = /교육|훈련/.test(query) && /이수|참석|수강|수료|받는지|받아야/.test(query);
  const domainLinked = !explicitDomain || /(?:교육|훈련).{0,22}(?:이수|수료|수강|실적|대상|인정|받|참석)|(?:이수|수료|수강|실적).{0,22}(?:교육|훈련)/.test(bodyKey);
  const actionLevels = required.map(wanted=>compatible(wanted,foundActions,bodyKey));
  const background = actions(source).filter(action=>action.length>=3 && !required.includes(action));
  const backgroundHits=background.filter(action=>foundActions.includes(action) || bodyKey.includes(action));
  const expandedSubjects=issueSubjects.filter(key=>key.endsWith('생') && key.length>=3 && hasTerm(body,key.slice(0,-1)));
  const questionHeading=/^질문\s/.test(hit.title);
  const questionAnchors=questionHeading ? specifics(terms(hit.title.replace(/^질문\s+/,''))).filter(key=>key.length>=3) : [];
  const queryContext=norm(issue+' '+source);
  const matchedQuestionAnchors=questionAnchors.filter(key=>queryContext.includes(key));
  const questionPenalty=questionAnchors.length && matchedQuestionAnchors.length/questionAnchors.length<0.4 ? 7 : 0;
  const subjectSpecificity=subject.filter(key=>key.length>=3 && !generic.has(key)).length;
  const qualification=/(?:자격|대상|가능|여부|받는지|받아야|의무)/.test(query);
  const applicability=/(?:대상|의무|자격)(?:이|에|은|에해당)?(?:아니|아님|없|있|해당|된다|으로한다)|(?:에서|을)제외|제외되는(?:자|학생|사람)/.test(bodyKey);
  const qualificationScore=qualification && actionLevels.some(Boolean) && applicability ? 7 : 0;
  const groundedQualification=qualificationScore && backgroundHits.length ? 5 : 0;
  const actorPrerequisite=bodyKey.match(/^.{0,6}?([가-힣]{2,6})하여.{1,18}된(?:자|사람)/)?.[1];
  const transition=/부칙|경과조치|적용례|시행일/.test(hit.title);
  const actionMatches = required.filter((_,i)=>actionLevels[i]>0);
  const explicitSubjects = [...new Set(issue.match(rolePattern) ?? [])];
  const requestedConditions = [...new Set([...(issue.replace(/(?:기존|이미)\s*(?:에\s*)?(?:받은\s*)?(?=[가-힣]*(?:통지서|안내문|고지서|문서|서류))/g,'').match(conditionCategories) ?? []), ...quantities(issue.replace(/\d+\s*년\s*차/gu,''))])];
  const matchedConditions = shared(requestedConditions);
  const specificAction = actionMatches.some(action => /편성제외|부분공개|교육이수|교육참석|교육통지|취소|환불/.test(action));
  const anchored = Boolean((relevantRule && coversChange) || subject.length || expandedSubjects.length || specificAction || (context.length && actionMatches.length));
  let reason = '';
  if (hit.title && norm(complete)===norm(hit.title)) reason = '탐색용 제목 · 본문 없음';
  else if (hit.category === '법령' && (hit.ambiguous || hit.incomplete || !hit.title)) reason = '법령 소속 또는 조문 경계 확인 필요';
  else if (authority.get(hit.category) < 2) reason = '비교 자료이며 직접 근거로 사용하지 않음';
  else if (requestedConditions.length && matchedConditions.length !== requestedConditions.length) reason = '명시된 적용 조건과 대조 필요';
  else if (actorPrerequisite && !norm(issue+' '+source).includes(actorPrerequisite)) reason = '행위로 제한된 적용 대상 미확인';
  else if (explicitSubjects.length && explicitSubjects.some(key=>!shared([key]).length&&!expandedSubjects.includes(key))) reason = '명시된 대상 불일치';
  else if (/(?:어떻게|대응방법|처리방법)/.test(query) && issueSubjects.length &&
      !issueSubjects.filter(key=>key.length>=2).every(key=>hasTerm(body,key))) reason = '개별 상황에 직접 적용되는 절차 미확인';
  else if (incompatibleRole(hit.title,body,issue,source)) reason = '근거의 행위 주체 불일치';
  else if (incompatibleDirection(query, [norm(hit.title),...scopes].filter(part=>/(?:신고|신청|제출|접수|발생|소멸|편입|취소|철회|등록)/.test(part)))) reason = '행정행위 또는 사유의 방향 불일치';
  else if (!domainLinked) reason = '행위와 연결된 대상 영역 미확인';
  else if (repeats && !relevantRule) reason = '기존 이력의 인정·효력 또는 재처리 근거 미확인';
  else if (repeats && !coversChange) reason = '상태 변경 후에도 기존 처리가 유효한지 확인할 근거 미확보';
  else if (required.length && actionMatches.length !== required.length) reason = '행정행위 불일치';
  else if (!required.length && !subject.length && !expandedSubjects.length) reason = '쟁점 자체의 식별 근거 미확보';
  else if (!anchored) reason = '민원 대상 또는 구체 절차를 원문에서 확인할 수 없음';
  else if (issueSubjects.length && !subject.length && !expandedSubjects.length && !specificAction) reason = '쟁점의 대상과 직접 일치하지 않음';
  else if (transition && !/부칙|경과조치|적용례|시행일|시행시기/.test(query)) reason = '적용 시점에 관한 조문';
  else if (direct.length < 2 && !(relevantRule && coversChange) && !specificAction && !expandedSubjects.length && !subject.some(key => key.length >= 4)) reason = '직접 일치 근거 부족';
  return {accepted: !reason, reason, subject, context, actionMatches, matchedConditions, expandedSubjects, backgroundHits, qualificationScore, groundedQualification, questionPenalty, subjectSpecificity, actionStrength:actionLevels.reduce((sum,n)=>sum+n,0)};
}

function substantiveBody(hit, passage) {
  const lines=passage.split(/\n/).map(line=>line.trim()).filter(Boolean);
  while(lines.length && hit.title && norm(lines[0])===norm(hit.title))lines.shift();
  // An appendix caption can be nested under a separate running page heading.
  while (lines.length && /^(?:참고|별표|별지|부록|붙임)\s*\d+(?:[-–]\d+)?(?:[ .)\]：:]|$)/u.test(lines[0]) &&
      !/(?:한다|된다|있다|없다|하여야|가능하다)[.。]?$/u.test(lines[0])) lines.shift();
  return lines.filter(line=>!/^[.·ㆍ…\s\d-]+$/.test(line) &&
    !/^(?:목차|차례)$|[.·ㆍ…]{2,}\s*\d*$/.test(line)).join('\n');
}

function evidenceFit(hit, passage, issue) {
  const body=substantiveBody(hit,passage);
  const text=norm(body);
  const query=norm(issue);
  if(!text || text.length<12)return {reason:'제목·목차에 본문 근거 없음'};
  if(/^(?:목차|차례)(?:\s|$)/.test(passage.trim()) ||
      /^(?:\d+[.)]\s+[^\n]+\n?){2,}$/.test(body))return {reason:'목차는 탐색 위치로만 사용'};
  const template=/YYYY|MM월\s*DD일|[□]\s*(?:기타|해당)|날짜\s*[:：]\s*[○〇]/i.test(passage) ||
    /서식|양식|예시|안내문|경고문|표준문안/.test(hit.title) &&
    /○\s*○|전화번호\s*[:：]|알려드립니다|기재란/.test(passage);
  if(template && !/서식|양식|예시|안내문|경고문|문안/.test(query))return {reason:'서식은 직접 근거로 사용하지 않음'};

  const asksFrequency=/주기|빈도|얼마나자주|몇회|몇번/.test(query);
  const frequency=/(?:\d+년에\d+회|\d+(?:일|주|개월|년)(?:마다|에한번|에\d+회)|(?:일|주|월|분기|반기|연|년)\d+회|\d+회분기별)/.test(text);
  if(asksFrequency && !frequency)return {reason:'본문에 검사·실시 횟수 또는 간격 없음'};
  if(asksFrequency){
    const action=issue.match(/([가-힣]{2,})\s+(?:주기|횟수)\s*$/)?.[1];
    const sectionKey=norm(hit.title)+text;
    if(action && ![action, action.slice(-2)].some(key=>sectionKey.includes(key+'주기') ||
      sectionKey.includes(key+'횟수') || sectionKey.includes(key+'는') || sectionKey.includes(key+'를'))) {
      return {reason:'요청한 행위의 실시 주기 미확인'};
    }
  }
  const asksOwner=/(?:관리|운영|점검|처리|감독)(?:의)?(?:책임|주체|담당)(?:기관|부서)?/.test(query);
  const duty=/주관으로|담당한다|가담당|이담당|소관|점검자관리책임자/.test(text);
  if(asksOwner && !duty)return {reason:'본문에 담당 주체 또는 책임 배분 없음'};
  const indirectOwner=asksOwner && /전산|통계|정보시스템/.test(text) &&
    !/전산|통계|정보시스템/.test(query) && !/관리책임자/.test(text);
  const frequencyLabel=asksFrequency && /(?:검사|점검|실시|검증|교육|운영|갱신|제출|처리)주기/.test(text);
  return {bonus:(asksFrequency?9:0)+(frequencyLabel?12:0)+(asksOwner?(/관리책임자/.test(text)?12:4):0)-(indirectOwner?14:0)};
}

const MAX_PASSAGE = 800;
const MAX_PARENT = 1250;

function guidePassages(block) {
  if (block.length <= MAX_PASSAGE) return [block];
  // A leading bullet carries its continuations and all attached provisos.
  // Numbered subsections and separate procedure topics may depend on each other.
  const bullets = [...block.matchAll(/^\s*[∙•]\s+/gm)];
  const first = bullets[0]?.index ?? 0;
  const next = bullets[1]?.index ?? 0;
  const lead = next ? block.slice(first,next).trim() : '';
  const prefix = block.slice(0,first);
  return [
    ...(lead && lead.length <= MAX_PASSAGE && !/[⑴-⒇]/.test(prefix) &&
      !/(?:위|앞|제\s*\d+\s*항).{0,12}(?:불구하고|예외|준용)/.test(block.slice(next)) ? [lead] : []),
    ...(block.length <= MAX_PARENT ? [block] : [])
  ];
}

const papersOrProcedure=issue=>/제출\s*서류|구비\s*서류|신청\s*절차/u.test(issue);

export function evidencePassages(hit, issue, source) {
  const full = hit.complete ?? hit.t;
  if (hit.category !== '법령') {
    // In a PDF reading stream a table header may follow a complete guide subsection.
    const table=full.search(/\n\s*구분[ \t]{2,}[^\n]+\n[^\n]*(?:관련|근거)/);
    const block=(table>0?full.slice(0,table):full).trim();
    const pieces=guidePassages(block);
    const mode=activityMode(issue);
    if(mode){
      // Isolate a self-contained table row only inside an explicit multi-row layout.
      // Keep the containing rule if qualifiers outside that row could change its scope.
      if(//u.test(block)&&!/다만|불구하고|예외|한정/u.test(block)){
        for(const record of block.split(/\n\s*\s*\n/u)){
          if(record.length<=MAX_PASSAGE&&modeRows(mode,record).length)pieces.unshift(record.trim());
        }
      }
    }
    if(papersOrProcedure(issue)){
      const sections=block.split(/\n(?=\s*[⑴-⒇])/u);
      if(sections.length>1){
        const scope=sections[0].split('\n').slice(0,2).join('\n');
        for(const section of sections.slice(1)){
          if(/절차|서류|신청/u.test(section.split('\n')[0])&&section.length+scope.length<MAX_PARENT)pieces.unshift(scope+'\n'+section);
        }
      }
    }
    return pieces.filter(passage=>assessEvidence({...hit,t:passage,complete:passage},issue,source,hit.matched ?? []).accepted);
  }
  const body = /^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\([^)]*\)/;
  const lead = full.match(body)?.[0] ?? '';
  const remaining = full.slice(lead.length).trim();
  const parts = remaining.split(/\n(?=\s*[①-⑳])/);
  // A paragraph with an explicit override elsewhere must travel with that text.
  if (!lead || parts.length < 2 || /제\s*\d+\s*항.{0,18}(?:불구하고|예외|제외한다)/.test(full)) {
    return full.length <= MAX_PARENT ? [full] : [];
  }
  const eligible=parts.filter(part=>/^[①-⑳]/.test(part.trim()) && part.length<=MAX_PASSAGE &&
    assessEvidence({...hit,t:part,complete:part},issue,source,hit.matched ?? []).accepted);
  return eligible.length ? eligible : parts.some(part=>part.length>MAX_PASSAGE) && full.length <= MAX_PARENT ? [full] : [];
}

export function draftTokenBudget(assigned) {
  return Math.min(640, 42 + 90 * assigned.filter(ids => ids.length).length);
}

function lookupChannels(issue,source,passage){
  const question=norm(issue);
  const lookup=/확인방법|조회방법|어디서|어디에서|어디로|어떻게확인|어떻게조회|확인사이트|확인경로/u;
  if(!(lookup.test(question)||(/확인|조회/u.test(question)&&lookup.test(norm(source)))))return [];
  const fields=question.match(/일정|시간표|장소|결과|현황/gu)??[];
  const channels=new Set();
  for(const block of passage.split(/(?=[∙•※])|\n/u)){
    const text=norm(block);
    if(!fields.some(field=>text.includes(field)))continue;
    const pattern=/([가-힣a-z0-9]{2,25}?(?:포털|누리집|홈페이지|웹사이트|사이트|앱|주민센터|행정복지센터|담당부서|담당자))(?=등|을|를|에|으|로|통해|문의를|확인|조회|[,.:;]|$)/gu;
    for(const match of text.matchAll(pattern)){
      const before=text.slice(Math.max(0,match.index-18),match.index);
      const after=text.slice(match.index+match[0].length,match.index+match[0].length+45);
      if(/등록|입력|표출/u.test(after)&&!/확인가능|조회가능|문의/u.test(after))continue;
      if(/통해|통한|확인|조회|문의/u.test(after)||/일정[:：]$/u.test(before))channels.add(match[1]);
    }
  }
  return [...channels];
}

function authorizationSupport(issue,passage){
  const question=norm(issue);
  if(!/부적합|불합격|미충족|미달/u.test(question)||
    !/사용할수|이용할수|사용가능|이용가능|전환가능/u.test(question))return 0;
  const text=norm(passage);
  const prerequisite=/(?:기준|요건|검사)(?:에|를)?(?:적합|충족|통과)(?:할|한|하는)(?:경우|때|경우에만)/u;
  const action=/(?:사용|이용|전환)(?:가능|할수|할수있|허용|한다|$)|(?:로전환)/u;
  const condition=prerequisite.exec(text);
  return condition&&action.test(text.slice(condition.index,condition.index+80))?18:0;
}

function requestedScope(issue,passage){
  const text=norm(passage);
  const measures=[...new Set([...issue.matchAll(/(일|주|월|분기|반기|연도)별/gu)].map(match=>match[1]))];
  if(measures.length>=2){
    const occurrences=measures.filter(period=>
      new RegExp('(?:^|[^가-힣0-9])(?:매\\s*)?'+(period==='연도'?'(?:연|년)':period)+'(?:\\s*\\d+\\s*회|별(?=\\s|[,:：·)]|$))','u').test(passage));
    if(occurrences.length!==measures.length)return {reason:'요청한 복수 주기를 모두 제시하지 않음'};
  }
  const outcome=issue.match(/과태료|과징금|범칙금|부담금|이행강제금|수수료/u)?.[0];
  if(outcome&&!text.includes(outcome))return {reason:'요청한 처분 또는 금액이 본문에 없음'};
  const timing=outcome&&/언제|시점|부과시기|부과되는지|부과여부/u.test(norm(issue));
  const hasCondition=timing&&new RegExp(
    '(?:불참|불응|위반|미이행|미제출|기한경과)(?:한|하는)?(?:대상자|자|경우|때)?(?:에게는|에게|에는|에한해|에는만|에|만)?'+outcome+'(?:를|을)?(?:부과|징수|고지)','u').test(text);
  return {bonus:hasCondition?8:0};
}

export function rankEvidence(docs, source, confirmedIssues, keywords = [], semanticRanks = null) {
  const issues = confirmedIssues.map(searchIssue);
  const frames=issues.map((issue,i)=>requestFrame(issue,source,issues,i));
  const all = docs.flatMap(doc => {
    const pages = new Map(doc.pages.map(page => [page.page, page.text]));
    return (doc.index ?? buildIndex(doc)).map(unit => ({
      ...unit, filename: doc.filename, category: doc.category, text: unit.text,
      t: unit.text, raw: pages.get(unit.page) ?? unit.text
    }));
  });
  const common = specifics(terms(source)).slice(0, 50);
  const sharedRoles=[...source.matchAll(rolePattern)].map(match=>match[0]);
  const retrievalIssues=issues.map((issue,i)=>frames[i].age&&!/연령|나이|세/u.test(issue)?issue+' '+(issues[i-1]??''):issue);
  const queries = retrievalIssues.map(issue => issueTerms(issue).slice(0, 35));
  const tags = [...new Set(keywords.map(norm).filter(key => key.length >= 2))].slice(0, 20);
  const extensions = queries.map((keys,i)=>[...new Set([...expandedTerms([...keys,...common]),...actionFamilies.filter(group=>actions(issues[i]).some(action=>group.includes(action))).flat()])]);
  const postings = new Map([...new Set([...common, ...queries.flat(), ...extensions.flat(), ...tags])].map(key => [key, []]));
  all.forEach((hit, index) => {
    for (const [key, indices] of postings) if (hit.normal.includes(key)) indices.push(index);
  });
  const weight = key => Math.log(1 + all.length / (1 + postings.get(key).length));
  const lists = queries.map((keys, issueIndex) => {
    const candidates = new Map();
    for (const key of keys) for (const i of postings.get(key)) {
      if (!candidates.has(i)) candidates.set(i, []);
      candidates.get(i).push(key);
    }
    const original = new Set(candidates.keys());
    for (const key of [...extensions[issueIndex],...common,...tags]) {
      for(const i of postings.get(key) ?? []) if(!candidates.has(i))candidates.set(i,[]);
    }
    const lexicalCandidates=new Set(candidates.keys());
    const semantic=semanticRanks?.[issueIndex];
    if(semantic?.size)all.forEach((hit,i)=>{
      if(semantic.has(sectionKey(hit.filename,hit.category,hit))&&!candidates.has(i))candidates.set(i,[]);
    });
    return [...candidates].flatMap(([i, direct]) => {
      const hit = all[i];
      const heading = norm(hit.title);
      const support = common.filter(key => hit.normal.includes(key) && !direct.includes(key));
      const tagged = tags.filter(key => hit.normal.includes(key));
      const explicitArticle = direct.some(key => references(hit.title).includes(key));
      const phrase = direct.some(key => key.length >= 4 && !/^제\d+조/.test(key));
      const expanded = phraseHits(hit.normal,extensions[issueIndex]);
      const semanticRank=semantic?.get(sectionKey(hit.filename,hit.category,hit));
      if (direct.length < 2 && !support.length && !tagged.length && !explicitArticle && !phrase && !expanded.length && !semanticRank) return [];
      const fit = assessEvidence(hit, retrievalIssues[issueIndex], source, direct);
      const score = fit.qualificationScore + fit.groundedQualification - fit.questionPenalty + fit.subject.length * 2 + fit.subjectSpecificity * 3 + fit.expandedSubjects.length * 2 + fit.actionStrength * 2
        + (fit.actionMatches.length ? Math.min(2,fit.backgroundHits.length)*4 : 0)
        + direct.reduce((sum,key)=>sum+weight(key)*(generic.has(key)?0.25:1)*(heading.includes(key)?1.35:1),0)
        + Math.min(support.reduce((sum, key) => sum + weight(key) * 0.25, 0), 2)
        + Math.min(tagged.length * 0.55, 1.1) + Math.min(expanded.length,4)*0.35+(semanticRank?4/(1+(semanticRank-1)/5):0);
      const lexicalRoute=original.has(i)?'직접':lexicalCandidates.has(i)?'확장':'';
      return [{...hit, fit, semanticRank, lexicalRoute, pass:[lexicalRoute,semanticRank?'의미':''].filter(Boolean).join('·'), matched: [...new Set([...direct, ...support, ...tagged])], score}];
    }).sort((a,b) => b.score - a.score);
  });
  const refs = new Map();
  const assigned = issues.map(() => []);
  const delivery = issues.map(() => Object.create(null));
  const snippets = [];
  let budget = EVIDENCE_BUDGET;
  const candidates = lists.map((list,i)=>list.flatMap(hit=>{
    if(!hit.fit.accepted)return [];
    const passages=evidencePassages(hit,retrievalIssues[i],source);
    const ranked=passages.flatMap(original=>{
      const passage=procedureScope(frames[i],original);
      const mismatch=applicability(frames[i],passage,hit.title);
      if(mismatch){hit.deliveryRejection=mismatch;return [];}
      const substance=evidenceFit(hit,passage,issues[i]);
      if(substance.reason){hit.deliveryRejection=substance.reason;return [];}
      const scoped=semanticRanks?requestedScope(issues[i],passage):{bonus:0};
      if(scoped.reason){hit.deliveryRejection=scoped.reason;return [];}
      const fit=assessEvidence({...hit,t:passage,complete:passage},retrievalIssues[i],source,hit.matched);
      if(!fit.accepted)return [];
      const matches=queries[i].filter(key=>hasTerm(passage,key)&&!generic.has(key));
      const scope=quantities(passage).filter(value=>!norm(source).includes(norm(value)));
      const unmatchedScope=/(?:신청|신고|제출)/.test(issues[i]) ? Math.min(2,scope.length)*2 : 0;
      const passageKey=norm(passage);
      const issueKey=norm(issues[i]);
      const requested=actions(issues[i]).filter(action=>!['교육훈련','통지서','교육통지','처리'].includes(action));
      const operativeLaw=hit.category==='법령' && requested.some(action=>
        new RegExp(action+'(?:를|을)?(?:부과하|부과한|처분하)').test(passageKey));
      const formOnly=/(?:통지서를받은후|기재란|서명란|작성예시)/.test(passageKey) &&
        !/서식|양식|작성방법/.test(issueKey);
      const qualifiers=[...issues[i].matchAll(/\(([^()]+)\)/g)]
        .flatMap(match=>specifics(terms(match[1])))
        .filter(key=>!/^(?:장기간?|단기간?|기간|기타)$/.test(key));
      const qualifierMatch=qualifiers.some(key=>hasTerm(passage,key));
      if(qualifiers.length && !hasTerm(passage,qualifiers[0])) { hit.qualifierRejected=true; return []; }
      const namedContext=qualifierMatch && /한정|다만|요건|대상/.test(passageKey);
      const measuredCondition=!/^질문\s/.test(hit.title) && namedContext && passage.split(/(?=^\s*[∙•※]\s*)/m).some(block=>hasTerm(block,qualifiers[0]) && quantities(block).length && /이상|이내|미만|초과/.test(block));
      const headingPenalty=(hit.title ? 0 : 5) + (/서식|양식/.test(norm(passage)) && !/(?:서식|양식)/.test(issues[i]) && !/(?:제출하|접수하|신고하|요청하|신청시)/.test(norm(passage)) ? 7 : 0);
      const roleSupport=!/^질문\s/.test(hit.title) && /(?:신청|신고|제출)/.test(issueKey) && sharedRoles.some(role=>hasTerm(passage,role)||
        role.endsWith('생')&&hasTerm(passage,'학생'));
      const channels=lookupChannels(issues[i],source,passage);
      const contextualProcedure=frames[i].asksPapers&&frames[i].decisions.length&&
        frames[i].decisions.some(word=>passageKey.includes(word+'신청'))&&
        /신청(?:및)?절차|첨부서류|구비서류/u.test(passageKey);
      const ageRange=frames[i].age&&/\d+세.{0,25}부터\d+세.{0,25}까지/u.test(passageKey);
      const cohortBonus=matchingRows(issues[i],passage).length?20:0;
      const ageInquiry=frames[i].age||/연령|나이|몇세/u.test(frames[i].q);
      const primaryRange=ageInquiry&&hit.category==='법령'&&/\d+세.{0,25}부터\d+세.{0,25}까지/u.test(passageKey)&&
        fit.subject.some(word=>word.length>=3&&!generic.has(word))?23:0;
      const score=primaryRange+cohortBonus+(ageRange?20:0)+(contextualProcedure?16:0)+(channels.length?12:0)+authorizationSupport(issues[i],passage)+substance.bonus+(roleSupport?5:0)+(operativeLaw?8:0)-(formOnly?14:0)+(namedContext?8:0)+(measuredCondition?18:0)+(measuredCondition && passage.length<=MAX_PASSAGE?16:0)+fit.qualificationScore+fit.groundedQualification-fit.questionPenalty-unmatchedScope-headingPenalty+
        fit.subjectSpecificity*3+fit.expandedSubjects.length*2+fit.actionStrength*2+
        Math.min(2,fit.backgroundHits.length)*4+matches.reduce((sum,key)=>sum+weight(key),0);
      // Semantic similarity supplies a bounded ranking signal after the same
      // applicability gates. It never admits a rejected excerpt.
      const semanticBonus=hit.semanticRank?4/(1+(hit.semanticRank-1)/5):0;
      return [{hit,passage,channels,score:score+semanticBonus+scoped.bonus-(passage.length>MAX_PASSAGE?5:0)}];
    }).sort((a,b)=>b.score-a.score);
    hit.deliveryScore=ranked[0]?.score;
    hit.deliveryStatus=ranked.length?'전달 가능':hit.qualifierRejected?'쟁점의 괄호 조건 불일치':hit.deliveryRejection || '조건을 보존한 발췌 없음';
    return ranked;
  }));
  function deliver({hit,passage},index){
    const existing=[...refs].find(([,prev])=>prev.filename===hit.filename&&prev.law===hit.law&&prev.page===hit.page&&prev.sectionStart===hit.sectionStart);
    const id=existing?.[0] ?? 'R'+String(refs.size+1).padStart(2,'0');
    if(assigned[index].includes(id))return false;
    const reused=delivery.some(group=>group[id]?.includes(passage));
    const cost=reused?0:passage.length;
    if(cost>budget){hit.deliveryStatus='전달 예산 초과';return false;}
    hit.deliveryStatus=existing?'공동 활용':'선정';
    if(!existing)refs.set(id,{...hit,t:hit.complete});
    delivery[index][id]=[passage];
    assigned[index].push(id);
    if(!reused)snippets.push(`[${id}] ${passage}`);
    budget-=cost;
    return true;
  }
  const primary=candidates.map((list,index)=>{
    list.sort((a,b)=>b.score-a.score || a.passage.length-b.passage.length ||
      authority.get(b.hit.category)-authority.get(a.hit.category));
    return list.find(candidate=>deliver(candidate,index));
  });
  // Reserve space for each issue before adding a separately supported lookup channel.
  primary.forEach((first,index)=>{
    if(!first?.channels.length)return;
    candidates[index].find(next=>next.hit.page!==first.hit.page &&
      next.channels.some(channel=>!first.channels.some(existing=>existing.endsWith(channel)||channel.endsWith(existing))) &&
      deliver(next,index));
  });
  const shortages=lists.map((list,i)=>assigned[i].length?'':list.find(hit=>hit.deliveryRejection)?.deliveryRejection || (list.some(hit=>hit.fit.accepted)
    ? '조건을 보존한 근거를 전달 예산에 넣지 못함':'직접 관련 근거 미확보'));
  // Do not send unresolved alternatives to the generator. Give the reviewer the
  // source location only when the same trigger has incompatible consequences.
  const reviewRefs=lists.map((list,i)=>{
    if(assigned[i].length||!frames[i].after)return null;
    const conflict='같은 조건 이후 상이한 조치의 적용 범위 확인 필요';
    const hit=list.find(h=>authority.get(h.category)>=2 && applicability(frames[i],h.complete??h.t,h.title)===conflict);
    if(!hit)return null;
    shortages[i]=conflict;
    return {filename:hit.filename,page:hit.page,text:hit.complete??hit.t,reason:conflict};
  });
  return {refs,assigned,delivery,snippets,budget,lists,common,shortages,reviewRefs,indexed:all.length};
}

function references(text) {
  return [...text.matchAll(/제\s*\d+\s*(?:조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?|항|호)/g)].map(m => norm(m[0]));
}

function quantities(text) {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(?:개월|만원|시간|일|년|분|원|%)/g)]
    .map(match => match[0].replace(/[\s,]/g, ''));
}

function supportsVerbatim(clean, hit) {
  const sentences = text => text.split(/(?<=[.!?。])(?:\s+|$)/).map(sentence => sentence.trim()).filter(Boolean);
  const text = hit.title && hit.t.startsWith(hit.title) ? hit.t.slice(hit.title.length).trim() : hit.t;
  const source = text.replace(/^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\([^\n)]*\)\s*/, '');
  const content = sentences(source).map(sentence => sentence.replace(/^[①-⑳]\s*/, ''));
  const normalizeQuote = text => text.normalize('NFKC').replace(/\s+/g, '').replace(/[.!?。]+$/, '');
  const answer = sentences(clean).map(normalizeQuote);
  const originals = content.map(normalizeQuote);
  const conditions = content.filter(sentence => conditionPattern.test(sentence)).map(normalizeQuote);
  return answer.length > 0 && answer.every(sentence => originals.includes(sentence)) &&
    conditions.every(sentence => answer.includes(sentence));
}

export function checkDraft(answer, issues, evidence, finishReason) {
  const lines = [...answer.matchAll(/(?:^|\n)\s*(\d+)\s*[.)]\s*([^\n]*)/g)];
  const numbered = lines.every(line => Number(line[1]) >= 1 && Number(line[1]) <= issues.length);
  return issues.map((issue, index) => {
    const entries = lines.filter(line => Number(line[1]) === index + 1);
    const body = entries[0]?.[2]?.trim() ?? '';
    const ids = [...body.matchAll(/\[(R\d+)\]/g)].map(match => match[1]);
    const clean = body.replace(/\s*\[R\d+\]/g, '').trim();
    const hits = ids.map(id => evidence.refs.get(id)).filter(Boolean);
    const labels = hits.map(hit => [hit.filename, hit.law, hit.title, hit.t].join(' '));
    // Keep identifiers tied to the same source. A mere occurrence inside a different article is not enough.
    const allowed = new Set(hits.flatMap(hit => {
      const titleRefs = references(hit.title);
      return hit.kind === '조문' ? titleRefs : [];
    }));
    let reason = '';
    if (!evidence.assigned[index].length) reason = '적합한 근거 부족';
    else if (!numbered || entries.length !== 1 || !clean) reason = '답변 번호 누락 또는 중복';
    else if (finishReason === 'length' && index + 1 === Number(lines.at(-1)?.[1])) reason = '출력 한도 도달';
    else if (!ids.length || ids.some(id => !evidence.assigned[index].includes(id) || !evidence.refs.has(id)) || /\[\s*R/i.test(clean)) reason = '배정된 근거 인용 필요';
    else if (/확인\s*필요|근거\s*부족/.test(clean) || clean.length < 12 || norm(clean) === norm(issue) || (norm(issue).length >= 8 && norm(clean).startsWith(norm(issue)))) reason = '답변 내용 보완 필요';
    else if (references(clean).some(ref => !allowed.has(ref))) reason = '조·항·호 표기 원문 대조 필요';
    else if ([...clean.matchAll(/「([^」]+)」/g)].some(m => !labels.some(label => norm(label).includes(norm(m[1]))))) reason = '인용 문서명 원문 대조 필요';
    else if (quantities(clean).some(quantity => !hits.some(hit => quantities(hit.t).includes(quantity))))
      reason = '기간·금액·수치 원문 대조 필요';
    else if (!hits.every(hit => supportsVerbatim(clean, hit))) reason = '결론·적용 조건과 근거의 일치 여부 담당자 확인';
    return {issue, body, ids, clean, reason};
  });
}
