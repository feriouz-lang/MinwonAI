// Runtime uses only the registered document and issue. Labels are review decisions.
const flat=s=>(s||'').replace(/\s+/gu,'');
const words=s=>(s.match(/[가-힣]{2,}/gu)||[]).map(w=>w.replace(/(?:으로|에서|에게|여부|인가요|은|는|이|가|을|를|의|와|과)$/u,'')).filter(w=>w.length>=2);
function score(q,t){
 const body=flat(t),terms=words(q);
 return terms.reduce((n,w)=>{
  if(body.includes(w))return n+w.length;
  // Institution names often appear inside a compound describing its member.
  const head=w.length>=4?w.slice(0,-1):'';
  return n+(head&&words(t).includes(head)?head.length:0);
 },0);
}
const circles='①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
function paragraphs(s){
 const numbered=[...s.matchAll(/([①-⑳])([^①-⑳]*)/gu)].map(m=>({num:circles.indexOf(m[1])+1,text:m[2].trim()}));
 if(numbered.length)return numbered;
 const header=s.match(/^제\s*\d+\s*조(?:의\s*\d+)?\s*\([^)]*\)/u);
 return header?[{num:null,text:s.slice(header[0].length).trim()}]:[];
}
function branches(s){return s.split(/\n\s*(?=\d+\.\s)/u);}
function referenced(hit,docs){
 const ref=flat(hit.original).match(/[영법]제(\d+)조제(\d+)항/);
 if(!ref||!hit.law)return '';
 const name=ref[0].startsWith('영')?flat(hit.law).replace(/시행규칙$/,'시행령'):flat(hit.law).replace(/시행규칙$|시행령$/,'');
 const doc=docs.find(d=>d.filename===hit.filename);
 for(const u of doc?.index||[])if(flat(u.law)===name&&flat(u.title).startsWith('제'+ref[1]+'조(')){
  const p=paragraphs(u.complete).find(x=>x.num===Number(ref[2]));if(p)return branches(p.text)[0];}
 return '';
}
function audienceMatch(issue,clause){
 const terms=words(issue);
 return terms.some(term=>term.length>=2&&(flat(clause).includes(term)||term.length>=3&&flat(clause).includes(term.slice(-2))));
}
function procedureExcerpt(issue,raw){
 // Keep enclosing procedure, common prerequisites and trailing notes; isolate parallel examples.
 const [body,...table]=raw.split(/\n(?=구분\s{2,})/u);
 if(!/(?:절차|제출|신청|증빙|서류)/u.test(issue)||!/(?:절차|제출)/u.test(body.split('\n')[0]))return null;
 const blocks=body.split(/(?=^\*\s)/mu);
 let matched=false;
 const out=blocks.map(b=>{
   const clauses=b.split(/,\s+(?=[^,]{2,180}(?:경우|에 따른))/u);
   // Standalone examples of other groups do not qualify the shared procedure.
   const example=b.match(/^\*[^\n:]{2,60}\s등\([^\n]*\)[ \t]*(?:\n|$)/u);
   if(example&&!audienceMatch(issue,example[0].split('등(')[0]))return b.slice(example[0].length);
   if(clauses.length<2)return b;
   const chosen=clauses.filter(x=>audienceMatch(issue,x.split(/경우|때/u)[0])&&/경우/u.test(x));
   if(chosen.length!==1||!/(?:증명|제출|첨부|갈음)/u.test(chosen[0]))return b;
   matched=true;
   return '* '+chosen[0].trim()+'\n';
 });
 // A matching table may contain additional constraints; preserve it for officer review.
 if(!matched||audienceMatch(issue,table.join(' ').split('\n').slice(2).join(' ')))return null;
 return out.join('').trim();
}
export function assess(issue,h,docs=[]){
 const raw=h.original||h.text||'',base={...h,text:raw,scope:'추가 확인',reason:'대상과 조건을 원문에서 확인하세요.'};
 const article=flat(h.title).match(/^제\d+조(?:의\d+)?/u)?.[0];
 if(article&&h.law){
  if(h.ambiguous)return base;
  if(/각\s*호\s*외의\s*부분/u.test(raw.slice(0,150))){
   const parent=referenced(h,docs);
   const audience=parent.split(/범위|다음 각 호/)[0].split(/따른|따라|되는|해당하는/u).pop();
   if(!parent)return {...base,reason:'상위 규정의 적용 대상을 확인할 필요가 있습니다.'};
   if(audience.trim()&&!audienceMatch(issue,audience))return {...base,scope:'적용 대상 다름·확인 필요',reason:'상위 규정의 적용 대상 · '+audience.trim()};
  }
  const candidates=[];
  for(const p of paragraphs(raw)){
   const [lead,...items]=branches(p.text);
   for(const item of items)candidates.push({p,lead,item,n:score(issue,item)});
  }
  candidates.sort((a,b)=>b.n-a.n);
  const c=candidates[0];
  if(c&&(c.n>=3||c.n===2&&candidates.length>1&&candidates[1].n===0)&&c.n>(candidates[1]?.n||0)){
   const siblings=candidates.filter(x=>x.p===c.p&&x!==c);
   if(siblings.some(x=>/다만[,，]|불구하고|특례/u.test(x.item)))return {...base,reason:'다른 호에 단서가 있어 적용 범위를 원문에서 확인하세요.'};
   const no=c.item.match(/^(\d+)\./)?.[1];
   let lead=c.lead;
   // A proviso explicitly restricted to a single sibling only qualifies that sibling.
   lead=lead.replace(/다만,\s*제\s*(\d+)\s*호의[^.]*\./gu,(t,n)=>n===no||/및|또는|호부터|호까지|불구하고|제\s*\d+\s*호.*제\s*\d+\s*호/u.test(t)?t:'');
   let leaf=c.item,suffix='';
   const [itemLead,...letters]=c.item.split(/\n\s*(?=[가-하]\.\s)/u);
   if(letters.length>1){
    const choices=letters.map(text=>({text,n:score(issue,text)})).sort((a,b)=>b.n-a.n);
    if(choices[0].n>=3&&choices[0].n>choices[1].n&&!letters.some(text=>/다만|불구하고|제외하고/u.test(text))){
     leaf=itemLead+'\n'+choices[0].text;suffix=choices[0].text.trim()[0]+'목';
    }
   }
   const shared=paragraphs(raw).filter(p=>p.num!==c.p.num&&new RegExp('제\\s*'+c.p.num+'\\s*항').test(p.text)&&/불구하고|예외|특례/u.test(p.text));
   return {...base,scope:'직접 적용 후보',reason:'상위 항과 해당 호를 함께 발췌',text:[h.law+' '+article+(c.p.num?'제'+c.p.num+'항':'')+'제'+no+'호'+suffix,lead,leaf,...shared.map(p=>circles[p.num-1]+p.text)].join('\n')};
  }

 }
 const proc=procedureExcerpt(issue,raw);if(proc)return {...base,scope:'직접 적용 후보',text:proc,reason:'동일 절차의 공통 요건과 대상별 증빙 예시를 함께 확인하세요.'};
 if(h.ambiguous)return base;
 if(score(issue,raw)>=5)return {...base,scope:'보충 근거 후보',reason:'관련 본문이 있습니다. 개인별 적용 조건은 담당자가 확인하세요.'};
 return base;
}
export function extraChecks(issue,sources,answer){
 const t=flat(sources.map(s=>s.text).join('\n')),a=flat(answer),out=[];
 function supports(s,law,ref){
  const txt=flat(s.text);
  if(law&&flat(s.law)!==law&&!txt.includes(law+ref))return false;
  const paths=[...txt.matchAll(/제\d+조(?:의\d+)?(?:제\d+항)?(?:제\d+호)?(?:[가-하]목)?/gu)].map(m=>m[0]);
  const art=txt.match(/^제\d+조(?:의\d+)?(?=\()/u)?.[0];
  if(art)for(const p of paragraphs(s.text)){
   const path=art+(p.num?'제'+p.num+'항':'');paths.push(path);
   for(const item of branches(p.text).slice(1)){
    const n=item.match(/^(\d+)\./u);if(!n)continue;
    const itemPath=path+'제'+n[1]+'호';paths.push(itemPath);
    for(const m of item.matchAll(/^\s*([가-하])\.\s/gmu))paths.push(itemPath+m[1]+'목');
   }
  }
  return paths.some(path=>path===ref||path.startsWith(ref)&&/^(?:제\d+[항호]|[가-하]목)/u.test(path.slice(ref.length)));
 }
 for(const ref of a.matchAll(/제\d+조(?:의\d+)?(?:제\d+항(?:제\d+호)?|제\d+호)(?:[가-하]목)?/gu))if(!sources.some(s=>supports(s,'',ref[0])))out.push('확정 발췌와 조·항·호 인용 불일치');
 if(/(?:계획|일정)\s*\(안\)/u.test(sources.map(s=>s.text).join(' '))&&/확정(?:되었|됐|입니다|되었습니다)/u.test(answer)&&!t.includes('확정되었'))out.push('계획안을 확정으로 서술');
 const clauses=sources.flatMap(s=>s.text.split(/[.!?。\n]+/u)).map(flat);
 for(const m of answer.matchAll(/([가-힣]{2,8})(?:을|를)?\s*(?:하여야|해야\s*합|할\s*의무)/gu)){
  const action=m[1].replace(/(?:을|를)$/u,'');
  const matches=clauses.filter(t=>t.includes(action));
  if(matches.length&&matches.some(t=>/할수있|가능|재량/u.test(t))&&!matches.some(t=>/하여야|해야|의무/u.test(t)))out.push('재량 또는 가능 규정을 의무로 단정');
 }
 for(const m of answer.matchAll(/([가-힣]{2,}(?:청|부|처|원|센터|기관|부서|학교)|기관|부서|학교)(?:에|에게)\s+[^.!?。\n]{0,42}?제출/gu)){
  if(!clauses.some(t=>t.includes(m[1]+'에')&&t.includes('제출')))out.push('제출처와 발급 주체 구분 · 확정 근거에서 제출처 확인 필요');
 }
 const deny=/(?:제외 대상이 아닙|제외되지 않|제외 대상에 해당하지 않)/u;
 if(deny.test(answer)&&sources.some(s=>s.scope==='직접 적용 후보'&&/제외되\s*는/.test(s.text)&&/한정한다/u.test(s.text))&&!/다만|예외|경우에는/u.test(answer))out.push('선정된 항·호의 제외 효과와 반대되는 결론');
 for(const doc of answer.matchAll(/([가-힣]{2,}(?:증명서|진단서|확인서|신청서)|진단서|증명서|확인서)\s*(?:를|을)?\s*(?:제출|첨부|준비)/gu)){
  if(!t.includes(doc[1]))out.push('확정 근거에 없는 제출 서류');
 }
 for(const m of answer.matchAll(/(?:「([^」]+)」|([가-힣]+법(?:\s*시행령|\s*시행규칙)?))\s*(제\s*\d+\s*조(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?)/gu)){
  const law=flat(m[1]||m[2]),ref=flat(m[3]);
  if(!sources.some(s=>supports(s,law,ref)))out.push('확정 근거와 법령명·조문 연결 불일치');
 }
 const claims=new Map();
 for(const line of answer.split(/[.!?。\n]+/u)){
  if(/다만|예외|경우|한정|조건/u.test(line))continue;
  const subject=line.match(/([가-힣]{2,})(?:은|는)\s/u)?.[1]||'';
  for(const [effect,positive,negative] of [
   ['대상',/대상(?:입니다|에해당합니다)/u,/대상(?:이아닙니다|에해당하지않습니다)/u],
   ['가능',/(?<!불)가능(?:합니다|하다)/u,/불가능(?:합니다|하다)|가능하지않/u],
   ['제외',/제외됩니다/u,/제외되지않/u]]){
   const polarity=negative.test(flat(line))?-1:positive.test(flat(line))?1:0;
   if(!polarity)continue;
   const key=subject+'|'+effect;
   if(claims.get(key)===-polarity)out.push('긍정·부정 결론 병존 · 적용 조건 대조 필요');
   claims.set(key,polarity);
  }
 }
 return [...new Set(out)];
}
