const flat=s=>(s||'').replace(/\s+/gu,'');
const article=/^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\(/u;
const question=/^\s*(?:질문|문\s*[:：]|Q[.:])/iu;
const answer=/(?:^|\s)(?:답(?:변)?\s*[:：]|답\s+|A[.:])/u;
// Only join identified document spans. Never cross a parallel law stream.
export function sections(doc,keyOf){
 const blocks=[],byId=new Map(),parents=new Map();
 for(const u of doc.index){
  const id=keyOf(doc.filename,doc.category,u);
  if(byId.has(id))continue;
  const law=u.law||'',raw=(u.complete||u.text).trim(),prior=parents.get(law);
  if(!u.title&&law&&prior&&u.page<=prior.endPage&&u.page>=prior.page&&flat(prior.original).includes(flat(u.text))){
   prior.keys.push(id);byId.set(id,prior);continue;
  }
  const b={id,keys:[id],filename:doc.filename,category:doc.category,page:u.page,endPage:u.endPage||u.page,
   law,title:u.title||'',original:raw,matchedOriginal:u.text,ambiguous:!!(u.ambiguous||u.incomplete),u};
  blocks.push(b);byId.set(id,b);
  if(law&&article.test(b.title))parents.set(law,b);
 }
 const occurrences=new Map();
 for(const b of blocks){if(b.title)occurrences.set(b.title,(occurrences.get(b.title)||0)+1);}
 for(let i=0;i<blocks.length-1;i++){
  const b=blocks[i],next=blocks[i+1];if(!b.original||next.page>b.endPage+1||next.law!==b.law)continue;
  const needsAnswer=question.test(b.original)&&!answer.test(b.original);
  const isTitle=b.title&&flat(b.title)===flat(b.original);
  // A repeated running heading can separate a section from its continuation table.
  const table=next.original.slice(next.title.length).trimStart();
  const continued=!b.law&&b.title&&next.page===b.endPage+1&&
    (occurrences.get(next.title)||0)>1&&/^(?:구분|항목|대상)\s+(?:내용|기준|종류|세부)/u.test(table)&&
    (b.original.match(/[가-힣]{3,}/gu)||[]).some(term=>flat(table).includes(term));
  if((continued||needsAnswer&&answer.test(next.original.slice(0,30))||isTitle&&!next.title)&&!article.test(next.original)&&!question.test(next.original)){
   b.original+='\n'+next.original;b.keys.push(...next.keys);b.endPage=next.endPage;b.expanded=true;blocks.splice(i+1,1);
  }
 }
 return blocks;
}
export function usable(b){
 const t=b.original.trim(),body=flat(t).replace(/^\d+/u,'');
 if(/^(?:인쇄|출력일시|출력자|문의사항에도움|추가설명이필요|안녕하십니까)/u.test(body)&&!/(?:하여야|하여서는|할수있|규정에따라|대상은)/u.test(body))return false;
 if(!body||body===flat(b.title)||body.length<14||!/[가-힣a-z]{2}/iu.test(body))return false;
 if(question.test(t)&&!answer.test(t))return false;
 if(/^\d*\s*\d{4}년도.{0,18}(편람|지침)$/u.test(body))return false;
 if(/^(안녕하십니까|귀하께서|감사합니다)/u.test(body)&&!/(하여야|할수있|한다|대상은|규정에따라|실시합|가능합)/u.test(body))return false;
 return true;
}
