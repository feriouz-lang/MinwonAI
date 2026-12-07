import {assess} from './scope47.mjs';
import {exportDB,importDB} from './knowledge_db.mjs';
import {createWllamaEngine} from './ai_adapter_v3_20.mjs';
import {buildIndex,INDEX_VERSION,norm} from './rag_v3_20.mjs';
import {indexEmbedding,semanticSearch,validEmbedding,reusableCheckpoint} from './e5_search.mjs';
import {structurePdfPage} from './pdf_structure.mjs';
import {indexManifest} from './trace_index.mjs';
import {autoKeywords,buildCatalog,recommendations,shareCandidates} from './officer_search.mjs';
import {messages,outputLimit,validate,evidenceGap,cleanDraftAnswer} from './officer_reply.mjs';
import {numbered,displayText,preview} from './evidence_view.mjs';
const $=id=>document.getElementById(id);
// Same-origin mutual exclusion for v4.6 and later tabs.
if(navigator.locks){
  let decide;const acquired=new Promise(resolve=>{decide=resolve;});
  navigator.locks.request('civil-defense-ai-active-tab',{ifAvailable:true},async lock=>{decide(!!lock);if(lock)await new Promise(()=>{});}).catch(()=>decide(false));
  if(!await acquired){document.querySelector('main').replaceChildren();const msg=document.createElement('p');msg.textContent='민원AI가 다른 탭에서 실행 중입니다. 기존 탭을 종료한 후 이 페이지를 새로고침하세요.';document.querySelector('main').append(msg);throw Error('민원AI 중복 실행 차단');}
}
const diag=$('diag'), clearLib=$('clearLib'),lib=$('library'),libStatus=$('libStatus');
const categories=['법령','업무지침','과거답변사례','업무자료'];
let docs=[],loading=false,importing=false,engine=null,modelReady=false,groups=[],confirmed=null,catalog=null,journal=[],reviewedModel='';
function logDiag(line){diag.textContent+=new Date().toLocaleTimeString()+' '+line+'\n';}
function status(value){$('status').textContent=value;}
function add(el,tag,text,cls){const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;el.append(node);return node;}
const cpuStatus = document.getElementById('gpuInfo');
if (crossOriginIsolated) {
  cpuStatus.textContent = 'wllama CPU 3스레드 · 공유 메모리 사용 가능';
} else if (navigator.serviceWorker && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
  cpuStatus.textContent = 'CPU 3스레드 준비 중 · 화면이 한 번 새로고침됩니다.';
  try {
    const reloaded = new URL(location.href).searchParams.has('local_cpu');
    if (reloaded) throw Error('브라우저에서 공유 메모리를 사용할 수 없습니다.');
    await navigator.serviceWorker.register('./local_ai_worker_v3_48.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once:true}));
    }
    const next = new URL(location.href);
    next.searchParams.set('local_cpu', '1');
    location.replace(next);
  } catch (error) {
    cpuStatus.textContent = 'CPU 3스레드 초기화 실패 · ' + error.message;status(cpuStatus.textContent);
  }
} else {
  cpuStatus.textContent = 'VS Code에서 이 HTML을 Open with Live Server로 열어 주세요.';status(cpuStatus.textContent);
}

let db=null;
function openStore(name,create){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=()=>{if(create)req.result.createObjectStore('library');else req.transaction.abort();};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
function readDocs(store){
  return new Promise((resolve,reject)=>{
    const req=store.transaction('library').objectStore('library').get('docs');
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
const ready=(async()=>{
  try{
    db=await openStore('civil-defense-reference-v340',true);
    const saved=await readDocs(db);
    if(Array.isArray(saved)){docs=saved;return;}
    let old;
    try{old=await openStore('civil-defense-reference-v31',false);}
    catch(e){if(e.name==='AbortError')return;throw e;}
    try{docs=(await readDocs(old)??[]).map(d=>{delete d.embedding;return d;});}
    finally{old.close();}
    await persist();
  }catch(e){libStatus.textContent='자료 저장소 확인 필요 · '+e.message;}
})();
async function persist(){if(!db){libStatus.textContent+=' · 저장 불가: 이번 실행에서만 유지';return;}try{await new Promise((resolve,reject)=>{const t=db.transaction('library','readwrite');t.objectStore('library').put(docs,'docs');t.oncomplete=resolve;t.onerror=reject;t.onabort=reject;});}catch{libStatus.textContent+=' · 브라우저 저장 실패: 이번 실행에서만 유지';}}
function renderLib(){for(const d of docs)if(d.indexVersion!==INDEX_VERSION||!Array.isArray(d.index)){d.index=buildIndex(d);d.indexVersion=INDEX_VERSION;delete d.embedding;delete d.checkpoint;}lib.replaceChildren();['법령','업무지침','업무자료','과거답변사례'].forEach((category)=>{const box=document.createElement('section');box.className='field';const h=document.createElement('h3');h.textContent=category==='법령'?'법령·행정규칙':category;const input=document.createElement('input');input.type='file';input.accept='.pdf,.json';input.multiple=true;input.disabled=loading||importing;input.onchange=()=>register([...input.files],category);const head=add(box,'div','','library-head');head.append(h);const pick=add(head,'button','파일 등록','secondary');input.hidden=true;pick.onclick=()=>input.click();head.append(input);for(const d of docs.filter(x=>x.category===category)){const row=document.createElement('div');row.className='library-row';add(row,'span',d.filename,'library-name');add(row,'span',d.pages.length+'쪽','small');const b=document.createElement('button');b.className='danger';b.textContent='삭제';b.disabled=loading||importing;b.onclick=async()=>{docs=docs.filter(x=>x!==d);changed();renderLib();await persist();};const edit=document.createElement('button');edit.className='secondary';edit.textContent='색인 수정';edit.disabled=loading||importing;edit.onclick=()=>editDocument(d);row.append(b,edit);box.append(row);}lib.append(box);});controls();}
function editDocument(d){
 const panel=$('editIndexPanel');panel.replaceChildren();panel.hidden=false;
 add(panel,'h3',d.filename+' · 추출 원문 수정');
 const sel=add(panel,'select','');for(const p of d.pages){const o=add(sel,'option','PDF '+p.page+'쪽');o.value=p.page;}
 const raw=add(panel,'textarea','');const load=()=>{raw.value=d.pages.find(p=>p.page===Number(sel.value)).text;};sel.onchange=load;load();
 add(panel,'button','취소','secondary').onclick=()=>{panel.hidden=true;panel.replaceChildren();};
 add(panel,'button','수정 저장 및 변경 색인 갱신','secondary').onclick=async()=>{
 if(loading||importing||!docs.includes(d))return;const page=d.pages.find(p=>p.page===Number(sel.value));if(raw.value===page.text)return;
 if(!raw.value.trim()||!confirm('추출 원문을 수정합니다. 원본 PDF는 변경되지 않습니다. 계속할까요?'))return;
 importing=true;panel.hidden=true;renderLib();try{const old={...d};d.pages=d.pages.map(p=>p===page?{page:p.page,text:raw.value}:p);d.index=buildIndex(d);d.checkpoint=reusableCheckpoint(old,d);delete d.embedding;changed();await persist();await indexDocuments([d]);}finally{importing=false;renderLib();controls();}
 };panel.scrollIntoView({block:'nearest'});
}
function notifyDone(message,kind='완료'){if(!$('notifyEnabled').checked)return;document.title='['+kind+'] 민원AI v4.13';try{if(Notification.permission==='granted')new Notification('민원AI',{body:message});}catch{}try{if(audioContext){const o=audioContext.createOscillator(),g=audioContext.createGain();o.connect(g);g.connect(audioContext.destination);g.gain.value=.12;o.frequency.value=660;o.start();o.stop(audioContext.currentTime+.35);}}catch{}}
let audioContext; $('notifyEnable').onclick=async()=>{try{audioContext??=new AudioContext();await audioContext.resume();}catch{}try{if('Notification' in window)await Notification.requestPermission();}catch{}$('notifyEnabled').checked=true;$('notifyStatus').textContent='알림 활성화 · 바탕화면 권한 '+(globalThis.Notification?.permission??'미지원');};
const embeddingStatus=document.getElementById('embeddingStatus');
async function indexDocuments(items){
  const missing=items.filter(doc=>!validEmbedding(doc));
  const totalUnits=missing.reduce((n,d)=>n+d.index.length,0), start=performance.now();let completed=0;
  if(!missing.length){embeddingStatus.textContent='갱신할 자료가 없습니다 · 기존 색인 재사용';return;}
  catalog=null;
  let filename='',n=0;let saving=Promise.resolve();
  const paint=()=>{
    const sec=(performance.now()-start)/1000;
    embeddingStatus.textContent=`전체 ${n}/${totalUnits} (${totalUnits?Math.floor(n/totalUnits*100):0}%) · 경과 ${Math.floor(sec)}초 · 남은 예상 ${n?Math.ceil(sec/n*(totalUnits-n))+'초':'산정 중'} · ${filename}`;
  };
  const timer=setInterval(paint,1000);
  try{
    await releaseGenerator();
    for(const doc of missing){
      filename=doc.filename;paint();
      doc.embedding=await indexEmbedding(doc,({done,total,elapsed,checkpoint})=>{
        n=completed+done;paint();if(checkpoint){doc.checkpoint=checkpoint;saving=saving.then(()=>persist());}
      });
      await saving;delete doc.checkpoint;completed+=doc.index.length;
      await persist();
    }
    embeddingStatus.textContent='의미 색인 준비 완료 · '+completed+'개 · 경과 '+Math.round((performance.now()-start)/1000)+'초';notifyDone(embeddingStatus.textContent);
  }catch(error){
    embeddingStatus.textContent='의미 색인 실패 · 키워드 검색 사용 · '+error.message;
    logDiag(embeddingStatus.textContent);
  }finally{await saving;clearInterval(timer);}
}
document.getElementById('indexExisting').onclick=async()=>{
  if(loading||importing)return;
  importing=true;renderLib();controls();
  try{await indexDocuments(docs);}finally{importing=false;renderLib();controls();}
};
$('indexRefresh').onclick=$('indexExisting').onclick;
async function register(files,category){if(loading||importing||!files.length)return;importing=true;renderLib();controls();const notes=[],registered=[];try{for(const f of files){try{let items=[];if(/\.pdf$/i.test(f.name)){const pdfjs=await import('./vendor/pdfjs/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;const pdf=await pdfjs.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,cMapUrl:new URL("./vendor/pdfjs/cmaps/",import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL("./vendor/pdfjs/standard_fonts/",import.meta.url).href}).promise;try{const pages=[];for(let i=1;i<=pdf.numPages;i++){libStatus.textContent=`${f.name} ${i}/${pdf.numPages}쪽 추출 중`;const p=await pdf.getPage(i);const c=await p.getTextContent();pages.push({page:i,...structurePdfPage(c.items.filter(x=>typeof x.str==='string'),category)});p.cleanup();}items=[{filename:f.name,pages}];}finally{await pdf.destroy();}}else{const j=JSON.parse(await f.text());items=Array.isArray(j.documents)?j.documents:[j];if(!items.length)throw Error('문서 없음');}const validated=items.map(d=>{if(!Array.isArray(d.pages)||new Set(d.pages.map(p=>p?.page)).size!==d.pages.length||!d.pages.every(p=>p&&typeof p.text==='string'&&Number.isInteger(p.page)&&p.page>0))throw Error('지원하지 않는 JSON 페이지 구조');return {filename:String(d.filename||f.name),category,pages:d.pages.map(p=>({page:p.page,text:p.text,...(/\.pdf$/i.test(f.name)?{sections:p.sections,unresolved:p.unresolved}:{})}))};});for(const d of validated){if(!d.pages.some(p=>p.text.trim())){notes.push(d.filename+': 텍스트 없음 (스캔 PDF 가능)');continue;}const prior=docs.find(x=>x.category===category&&x.filename===d.filename);docs=docs.filter(x=>x!==prior);d.index=buildIndex(d);if(prior&&validEmbedding(prior)&&JSON.stringify(prior.pages)===JSON.stringify(d.pages))d.embedding=prior.embedding;else if(prior)d.checkpoint=reusableCheckpoint(prior,d);d.indexVersion=INDEX_VERSION;docs.push(d);registered.push(d);notes.push(d.filename+' 등록 완료 · 빈 페이지 '+d.pages.filter(p=>!p.text.trim()).length+'개');}}catch(e){notes.push(f.name+' 실패: '+e.message);}}changed();libStatus.textContent=notes.join(' / ');await persist();if(registered.length)await indexDocuments(registered.filter(d=>docs.includes(d)));}finally{importing=false;renderLib();controls();}}
clearLib.onclick=async()=>{if(loading||importing||!confirm('등록 자료를 모두 삭제할까요?'))return;docs=[];changed();renderLib();libStatus.textContent='전체 삭제 완료';embeddingStatus.textContent='';await persist();};
const defaults={replyTemplate:'1. 안녕하십니까? 귀하께서 국민신문고를 통해 신청하신 민원(1AA-0000-0000000)에 대하여 다음과 같이 답변드립니다.\n\n2. 귀하의 민원내용은 "{{민원요지}}"에 관한 것으로 판단됩니다.\n\n3. 귀하의 민원에 대한 검토 결과는 다음과 같습니다.\n\n{{쟁점별답변}}\n\n4. 문의사항에 도움이 되셨기를 바라며, 추가 설명이 필요한 경우에는 0000과 000 담당자(000-000-0000)에게 연락주시면 안내드리도록 하겠습니다.  끝.'};
function loadTemplate(){try{$('replyTemplate').value=localStorage.getItem('complaint-template-v413')??defaults.replyTemplate;}catch{$('replyTemplate').value=defaults.replyTemplate;}}
function validTemplate(t){return ['{{민원요지}}','{{쟁점별답변}}'].every(k=>t.split(k).length===2);}
loadTemplate();$('restoreTemplate').onclick=()=>{loadTemplate();$('templateStatus').textContent='불러오기 완료';};
$('resetTemplate').onclick=()=>{$('replyTemplate').value=defaults.replyTemplate;$('templateStatus').textContent='표준 양식 복원 (저장 전)';};
$('saveTemplate').onclick=()=>{try{if(!validTemplate($('replyTemplate').value))throw Error('자동 삽입 표시 두 개를 각각 한 번 유지하세요.');localStorage.setItem('complaint-template-v413',$('replyTemplate').value);$('templateStatus').textContent='저장 완료';}catch(e){$('templateStatus').textContent='저장 실패 · '+e.message;}};
function assembleTemplate(template,issues,rows){const labels='가나다라마바사아자차카타파하';const body=rows.map((row,i)=>'  '+(labels[i]||String(i+1))+'. '+row.issue+'\n    - '+(row.answer?.trim()||'[답변 생성 실패 또는 미실행 · 담당자 작성 필요]')).join('\n\n');return template.replace(/\{\{민원요지\}\}|\{\{쟁점별답변\}\}/gu,k=>k==='{{민원요지}}'?issues.join(', '):body);}
document.getElementById('inspectIndex').onclick=()=>{const view=document.getElementById('indexView');view.replaceChildren();const q=norm(document.getElementById('indexQuery').value);const rows=docs.flatMap(d=>d.index.map(u=>({d,u}))).filter(({d,u})=>!q||norm(d.filename+u.text+u.title).includes(q));add(view,'p',`검색 단위 ${rows.length}개 · 최대 60개 표시`);for(const {d,u} of rows.slice(0,60)){const x=document.createElement('details');add(x,'summary',`${d.filename} · PDF ${u.page}쪽 · ${u.kind} ${u.title}`);add(x,'p',u.text);view.append(x);}};

function clearDraft(){
  document.title='민원 답변 초안 작성기 v4.13';
  $('progress').textContent='';
  journal=[];$('draftPanel').hidden=true;$('final').value='';$('approved').checked=false;$('results').replaceChildren();
}
function changed(){
  $('tokenPreview').textContent='';
  catalog=null;groups=[];confirmed=null;clearDraft();$('choices').replaceChildren();$('preciseProgress').textContent='';$('preciseLive').textContent='';controls();
}
function updateDraftCounts(){
  const issues=$('issues').value.split(/\r?\n/u).filter(line=>line.trim()).length;
  $('draftCounts').textContent=`(쟁점 ${issues}건 / 선택 ${groups.reduce((n,g)=>n+g.picks.filter(c=>c.selected).length,0)}건)`;
}
function controls(){
  updateDraftCounts();
  const busy=loading||importing;
  $('dbExport').disabled=busy||!docs.length||!docs.every(validEmbedding);
  $('dbImport').disabled=$('dbFile').disabled=busy;$('dbPick').disabled=busy;
  const needsModel=confirmed?.some(g=>!evidenceGap(g.issue,g.sources));
  for(const id of ['issues','complaint','splitIssues','reset','clearLib','replyTemplate','resetTemplate','restoreTemplate','saveTemplate'])$(id).disabled=busy;
  $('search').disabled=busy||!$('issues').value.trim();
  $('unload').disabled=busy||!modelReady;
  $('loadBtn').disabled=busy||modelReady||!needsModel||!crossOriginIsolated;
  const indexed=docs.length>0&&docs.every(validEmbedding);
  $('indexExisting').disabled=busy||indexed||!docs.length;
  $('indexExisting').textContent=indexed?'등록 자료 의미 색인 완료 ✓':'등록자료 색인';
  $('indexExisting').classList.toggle('indexComplete',indexed);
  $('indexRefresh').disabled=busy||!docs.length;
  $('preciseSearch').disabled=busy||!groups.length||!!confirmed||!crossOriginIsolated;
  $('confirm').disabled=busy||!groups.length||!!confirmed;
  $('unlock').hidden=!confirmed;$('unlock').disabled=busy;
  $('generate').disabled=busy||!confirmed||(!modelReady&&needsModel&&(!crossOriginIsolated));
  $('approved').disabled=$('final').disabled=busy;
  $('copy').disabled=busy||!$('final').value.trim()||$('final').value.includes('[담당자 확인 후 작성');
  for(const node of lib.querySelectorAll('button,input'))node.disabled=busy;
  for(const node of $('results').querySelectorAll('button'))node.disabled=busy;
  for(const node of $('choices').querySelectorAll('input,button,textarea'))node.disabled=busy||!!confirmed;
}
function choiceLabel(c){
  return [c.shared?'다른 쟁점의 관련 근거 · 검토 필요':'',c.rank?'검색 '+c.rank+'위':'',c.category,c.filename,c.page?'PDF '+c.page+(c.endPage>c.page?'–'+c.endPage:'')+'쪽':'',c.law,c.title].filter(Boolean).join(' · ');
}
function inspect(parent,label,txt){
  const details=add(parent,'details','');add(details,'summary',label);add(details,'pre',txt,label==='변경 없는 추출 원문'?'raw-extract':'reading-extract');
}
function draw(){
  $('choices').replaceChildren();
  for(const [i,g] of groups.entries()){
    const card=add($('choices'),'section','','field');card.dataset.issue=i;
    add(card,'h3',numbered(g.issue,i));
    add(card,'p','자동 검색어 · '+autoKeywords(g.issue).join(', '),'small');
    if(!g.picks.length)add(card,'p','추천 근거 없음 · 추가로 검색하거나 근거를 직접 입력하세요.','muted');
    const count=add(card,'p','','small');
    const sync=()=>{count.textContent='선택한 근거 '+g.picks.filter(c=>c.selected).length+'개 / '+g.picks.length+'개';updateDraftCounts();};
    sync();
    const ai=add(card,'section','','field');add(ai,'h4','AI 정밀 검색');
    const run=add(ai,'button','이 쟁점 AI 정밀 검색','secondary');run.onclick=()=>runPrecise([g]);
    const edit=add(ai,'textarea','');edit.value=g.aiQuery||'';edit.placeholder='AI 검색어 · 수정 가능';edit.oninput=()=>{g.aiQuery=edit.value;};
    add(ai,'button','검색어 수정 및 재검색','secondary').onclick=()=>runPrecise([g],true);
    const sections=new Map();
    for(const [key,label] of [['initial','최초 추천 근거'],...(g.searches||[]).map((r,j)=>[j,(r.ai?'AI 정밀 검색 결과 · ':'추가 검색 · ')+r.query+' · 검색 '+r.total+'개 / 새 근거 '+r.added+'개']),...(g.picks.some(c=>c.manual)?[['manual','직접 입력 근거']]:[])]){
      const area=add(card,'section','');add(area,'h4',label);sections.set(key,area);
    }
    const buckets=new Map();
    for(const c of [...g.picks].sort(displayRankOrder)){
      const section=c.manual?'manual':c.batch??'initial';const key=JSON.stringify([section,c.category]);
      if(!buckets.has(key)){const area=add(sections.get(section),'section','');add(area,'h4',c.category);const more=add(area,'details','');add(more,'summary','추가 후보 더 보기');buckets.set(key,{area,more,n:0});}
      const bucket=buckets.get(key);const box=add(bucket.n++<5||c.selected||c.rank===1?bucket.area:bucket.more,'div','','field choice');
      const label=add(box,'label',''),mark=document.createElement('input');
      mark.type='checkbox';mark.checked=c.selected;label.append(mark,document.createTextNode(choiceLabel(c)));
      if(c.scope)add(box,'p',c.scope+' · '+c.reason,'small');
      if(c.ambiguous)add(box,'p','법령 소속이나 이어지는 조문을 원본에서 확인하세요.','small');
      inspect(box,'근거 원문 보기',displayText(c.original));
      c.initialText??=c.text;
      const bar=add(box,'div','','excerpt-actions');
      const show=add(bar,'button','발췌문 보기','secondary');
      const full=add(bar,'button','원문 전체를 발췌문으로 사용','secondary');
      full.hidden=!!c.manual;
      const view=add(box,'div','','excerpt-view');
      const text=add(box,'textarea','');text.setAttribute('aria-label','모델에 전달할 근거 발췌');
      const editBar=add(box,'div','','excerpt-actions');
      const editBtn=add(editBar,'button','발췌문 수정하기','secondary');
      const finish=add(editBar,'button','수정 완료','secondary');
      const restore=add(editBar,'button','기본 내용으로 복원','secondary');
      let editing=false;
      const render=()=>{view.textContent=displayText(c.text);text.value=c.text;view.hidden=editing;text.hidden=!editing;editBtn.hidden=editing;finish.hidden=restore.hidden=!editing;show.setAttribute('aria-pressed',String(!c.fullMode));full.setAttribute('aria-pressed',String(!!c.fullMode));};
      mark.onchange=()=>{c.selected=mark.checked;if(c.selected&&box.parentNode===bucket.more){const next=[...bucket.area.children].find(n=>n.classList.contains("choice")&&Number(n.dataset.displayRank)>Number(box.dataset.displayRank));bucket.area.insertBefore(box,next||bucket.more);bucket.more.hidden=bucket.more.children.length===1;}sync();};
      box.dataset.displayRank=String(c.rank??Number.MAX_SAFE_INTEGER);
      show.onclick=()=>{if(c.fullMode){c.fullText=c.text;c.text=c.excerptText??c.initialText;c.fullMode=false;}editing=false;render();};
      full.onclick=()=>{if(!c.fullMode){c.excerptText=c.text;c.text=c.fullText??displayText(c.original);c.fullMode=true;}editing=false;render();};
      editBtn.onclick=()=>{editing=true;render();text.focus();};
      text.oninput=()=>{c.text=text.value;};
      finish.onclick=()=>{editing=false;render();};
      restore.onclick=()=>{c.text=c.fullMode?displayText(c.original):c.initialText;render();};
      render();
    }
    for(const b of buckets.values()){b.more.hidden=b.more.children.length===1;b.area.append(b.more);}
    const bar=add(card,'details','','field');add(bar,'summary','근거 직접 검색');
    const query=add(bar,'input','');query.type='search';query.placeholder='추가로 찾을 자료';query.setAttribute('aria-label','추가 자료 검색어');
    const search=add(bar,'button','추가 자료 검색','secondary');
    search.onclick=async()=>{
      const q=query.value.trim();if(!q||confirmed||loading||importing)return;
      loading=true;controls();
      try{const [hits]=await retrieve([g.issue+' '+q]);let added=0;g.searches??=[];const batch=g.searches.length;for(const hit of hits)if(!g.picks.some(c=>c.id===hit.id)){g.picks.push({...makePick(hit,g.issue),batch});added++;}
        g.searches.push({query:q,total:hits.length,added});draw();status('추가한 근거 후보 '+added+'개');}catch(e){status(e.message);}finally{loading=false;controls();}
    };
    const direct=add(card,'details','');add(direct,'summary','근거 직접 입력');
    const name=add(direct,'input','');name.type='text';name.placeholder='자료명과 쪽수 또는 출처';name.setAttribute('aria-label','직접 입력 출처');
    const raw=add(direct,'textarea','');raw.setAttribute('aria-label','직접 입력 원문');
    const save=add(direct,'button','입력 근거 추가','secondary');save.onclick=()=>{
      if(!name.value.trim()||!raw.value.trim()){status('근거의 출처와 원문을 모두 입력하세요.');return;}
      g.picks.push({id:crypto.randomUUID(),manual:true,filename:name.value.trim(),category:'직접 입력',original:raw.value,text:raw.value,selected:true});draw();controls();
    };
  }
  controls();
}
function displayRankOrder(a,b){return (a.rank??Number.MAX_SAFE_INTEGER)-(b.rank??Number.MAX_SAFE_INTEGER)||scopeOrder(a,b);}
function scopeOrder(a,b){
 const level=x=>x.manual||x.scope==='직접 적용 후보'?0:x.scope==='보충 근거 후보'?1:x.scope==='추가 확인'?2:3;
 return level(a)-level(b)||(categories.indexOf(a.category)+5)%5-(categories.indexOf(b.category)+5)%5;
}
function makePick(hit,issue){const c=assess(issue,hit,docs);return {...c,initialText:c.text,selected:false};}
async function retrieve(issues){
  const started=performance.now();
  await releaseGenerator();
  catalog??=buildCatalog(docs);
  let ranks=null;
  const indexed=docs.filter(validEmbedding);
  try{ranks=await semanticSearch(indexed,issues,[],true);}catch(e){logDiag('E5 검색 실패 · '+e.message);}
  embeddingStatus.textContent=ranks?'E5-large 우선 · BM25 보조 · 색인된 자료 '+indexed.length+'/'+docs.length:'BM25 · 사용 가능한 의미 색인 없음';
  const ranked=issues.map((q,i)=>recommendations(docs,catalog,q,ranks?.[i],issues,i));logDiag('검색 '+((performance.now()-started)/1000).toFixed(2)+'초');return ranked;
}
$('issues').oninput=()=>{changed();status('수정됨 · 재검색 필요');};
$('complaint').oninput=()=>{changed();status('민원 원문 수정됨 · 쟁점 확인 및 재검색 필요');};
$('splitIssues').onclick=()=>{
  const text=$('complaint').value.trim();
  if(!text)return;
  if($('issues').value.trim()&&!confirm('기존 쟁점을 원문 문장으로 교체할까요?'))return;
  $('issues').value=text.split(/(?<=[.!?。])\s*|\n+|\s+(?=또한\s|아울러\s|그리고\s)/u).map(v=>v.trim()).filter(Boolean).join('\n');
  changed();status('문장을 쟁점 후보로 옮겼습니다. 검색 전에 수정하세요.');
};
$('search').onclick=async()=>{
  const issues=$('issues').value.split(/\r?\n/u).filter(line=>line.trim());
  if(!issues.length||loading||importing)return;
  if(groups.length&&!confirm('기존 근거 선택과 초안을 지우고 다시 검색할까요?'))return;
  loading=true;controls();status('쟁점별 근거를 찾고 있습니다.');
  try{const context=$('complaint').value.trim();const base=await retrieve(context?[...issues,context]:issues);const found=shareCandidates(base.slice(0,issues.length),issues,context?base.at(-1):[]);clearDraft();confirmed=null;groups=issues.map((issue,i)=>{const started=performance.now();const picks=found[i].map(h=>makePick(h,issue));logDiag('쟁점 '+(i+1)+' 적용 검토·발췌 '+(performance.now()-started).toFixed(1)+'ms');if($('autoPick').checked){const eligible=picks.filter(c=>c.scope==='직접 적용 후보'&&c.sem>=.90&&c.lexicalMatch&&!c.ambiguous&&!evidenceGap(issue,[c]));const best=eligible.sort(scopeOrder).find(c=>c.fit&&c.category!=='과거답변사례');if(best)best.selected=true;}return {issue,picks};});
    draw();status('모델에 전달할 근거를 선택·편집한 뒤 확정하세요.');logDiag('검색 완료 · '+found.map(x=>x.length).join('/')+'개 추천 · 생성 호출 0');}
  catch(e){status('검색 오류 · '+e.message);}
  finally{loading=false;controls();}
};
$('preciseSearch').onclick=()=>runPrecise(groups);
$('preciseStop').onclick=()=>{stopRequested=true;if(active||!modelReady&&engine)$('stop').onclick();logDiag('정밀 검색 중단 요청');};
function parseQueries(raw,finish){
 const parts=raw.replace(/<think>[\s\S]*?<\/think>/g,'').split(/[,;\n、]+/u).map(x=>x.trim().replace(/^[-*\d. )]+/u,'')).filter(Boolean);
 if(finish==='length'&&!/[,;\n、]\s*$/u.test(raw))parts.pop();
 return [...new Set(parts.filter(x=>x.length>=2&&x.length<=65))].slice(0,5);
}
async function runPrecise(targets,manual=false){
 if(loading||importing||confirmed||!targets.length)return;
 preciseLoading=true;stopRequested=false;const start=performance.now();let stage='준비',i=0,begin=start,addedTotal=0;
 const paint=()=>{$('preciseProgress').textContent=`전체 ${Math.floor((performance.now()-start)/1000)}초 · 쟁점 ${i}/${targets.length} · 현재 ${Math.floor((performance.now()-begin)/1000)}초 · ${stage}${active?.row.stage?' · '+active.row.stage:''}${active?.row.generatedTokens!=null?' · 생성 '+active.row.generatedTokens+'토큰':''}`;};
 const timer=setInterval(paint,1000);$('preciseStop').disabled=false;logDiag('AI 정밀 검색 시작 · '+targets.length+'개 쟁점');
 try{
 const expanded=[];
 if(!manual){stage='Qwen 모델 적재';paint();logDiag(stage);if(!modelReady)await $('loadBtn').onclick();if(!modelReady||stopRequested)throw Error('모델 준비 실패 또는 중단');}
 loading=true;controls();
 for(const g of targets){if(stopRequested)break;i++;begin=performance.now();stage='검색어 생성';
 let queries;
 if(manual){queries=parseQueries(g.aiQuery||'','stop');}else{
 const row={answer:'',stage:'첫 출력 대기'};const raw=$('preciseLive');raw.textContent='';active={row,raw,paint};paint();
 logDiag('정밀 검색어 생성 시작 · '+g.issue+' · 출력 상한 48토큰');
 const [r]=await engine.request({type:'run',messages:[{role:'system',content:'민원 표현을 법령에서 쓰는 권리·의무·행위·대상 용어로 바꿔 3~5개를 쉼표로 구분. 원문 반복보다 법률 용어 우선. 설명·조문번호 금지. /no_think'},{role:'user',content:g.issue}],limit:48,checkContext:true});
 if(stopRequested)break;queries=parseQueries(r.generated_text||'',r.finish_reason);active=null;g.aiQuery=queries.join(', ');logDiag('정밀 검색어 · '+g.aiQuery+' · 종료 '+r.finish_reason);
 }
 if(queries.length)expanded.push({g,queries});else logDiag('유효 검색어 없음 · '+g.issue);
 }
 active=null;
 if(!stopRequested&&expanded.length){stage='Qwen 해제 및 E5 검색';paint();logDiag(stage);
 const requests=expanded.flatMap(({g,queries})=>queries.map(q=>({g,q})));
 const hits=await retrieve(requests.map(({g,q})=>g.issue+' '+q));
 if(!stopRequested){for(const {g,queries} of expanded){const pool=new Map();requests.forEach((r,j)=>{if(r.g===g)hits[j].forEach((h,k)=>{const old=pool.get(h.id);const score=(old?.score||0)+1/(10+k);pool.set(h.id,{h,score});});});
 const candidates=[...pool.values()].sort((a,b)=>b.score-a.score).map(x=>x.h);g.searches??=[];const batch=g.searches.length;let added=0;
 for(const h of candidates){if(added>=30)break;if(!g.picks.some(c=>c.id===h.id)){g.picks.push({...makePick(h,g.issue),batch});added++;}}
 g.searches.push({query:queries.join(', '),total:candidates.length,added,ai:true});addedTotal+=added;logDiag('정밀 검색 결과 · '+g.issue+' · 후보 '+candidates.length+'개 · 신규 '+added+'개');}
 }}
 stage=stopRequested?'중단':'완료 · 신규 근거 '+addedTotal+'개';status(stage);if(!stopRequested)notifyDone('AI 정밀 검색 종료 · 신규 근거 '+addedTotal+'개','정밀 검색 종료');
 }catch(e){stage=stopRequested?'중단':'실패 · '+e.message;status(stage);logDiag(stage);}
 finally{active=null;clearInterval(timer);paint();preciseLoading=false;loading=false;$('stop').disabled=true;$('preciseStop').disabled=true;draw();controls();}
}

$('confirm').onclick=()=>{
  const selected=groups.map(g=>({issue:g.issue,sources:g.picks.filter(c=>c.selected).sort(scopeOrder).map(c=>({...c}))}));
  if(selected.some(g=>g.sources.some(c=>!c.text.trim()))){status('선택한 근거의 발췌문이 비어 있습니다. 내용을 입력하거나 선택을 해제하세요.');return;}
  if(selected.some(g=>g.sources.some(c=>c.scope?.startsWith('적용 대상 다름')))){status('적용 대상이 다른 추천 근거의 선택을 해제하세요. 별도로 확인한 원문은 직접 근거로 등록할 수 있습니다.');return;}
  confirmed=selected;controls();status('근거 확정 · 쟁점별 '+selected.map(g=>g.sources.length).join('/')+'개. 근거가 없는 쟁점은 담당자 확인으로 표시합니다.');

};
$('unlock').onclick=()=>{if(journal.length&&!confirm('근거를 편집하면 현재 초안을 초기화합니다. 계속할까요?'))return;confirmed=null;$('tokenPreview').textContent='';clearDraft();draw();};
$('reset').onclick=()=>{if(($('issues').value||groups.length)&&!confirm('입력한 민원요지와 작업 결과를 초기화할까요?'))return;$('issues').value='';$('complaint').value='';changed();status('입력 초기화 완료');};
let active=null,stopRequested=false,loadCancelled=false,preciseLoading=false;
function onProgress(update){
  if(!active||stopRequested)return;
  Object.assign(active.row,update);
  if(update.contentTokens!=null)logDiag('입력 확인 '+update.contentTokens+'토큰');
  active.paint();
}
function onText(piece){
  if(!active||stopRequested)return;
  active.row.answer+=piece;
  active.raw.textContent=active.row.answer;
}
$('loadBtn').onclick=async()=>{
  if((!preciseLoading&&!confirmed?.some(g=>!evidenceGap(g.issue,g.sources)))||loading||importing)return;
  const url=new URL('../Qwen3-8B-Q4_K_M.gguf',import.meta.url).href;
  loading=true;loadCancelled=false;controls();$('stop').disabled=false;const loadStart=performance.now();const tick=()=>status('답변 모델 준비 중 · '+Math.floor((performance.now()-loadStart)/1000)+'초');tick();const loadTimer=setInterval(tick,1000);
  const worker=createWllamaEngine({diag:logDiag,text:onText,progress:onProgress});engine=worker;
  try{await worker.request({type:'load',url,size:'8B'});
    if(loadCancelled)throw Error('사용자 중단');
    modelReady=true;reviewedModel='Qwen3-8B-Q4_K_M.gguf';status('모델 준비 완료');}
  catch(e){await worker.dispose().catch(()=>{});engine=null;modelReady=false;logDiag('모델 준비 실패 · '+e.message);status(loadCancelled?'모델 준비 중단':'모델 준비 실패 · '+e.message);}
  finally{clearInterval(loadTimer);loading=false;$('stop').disabled=true;controls();}
};
async function releaseGenerator(){
  if(!engine)return;
  const previous=engine;await previous.dispose();engine=null;modelReady=false;
  logDiag('생성 모델 해제 완료');
}
async function unload(){
  if(loading||importing)return;
  loading=true;modelReady=false;controls();
  try{await releaseGenerator();status('모델 해제 완료 · 사용할 모델을 불러오세요.');}
  catch(e){status('모델 해제 오류 · '+e.message);}
  finally{loading=false;controls();}
}
$('unload').onclick=unload;
$('stop').onclick=()=>{
  if(!active){if(preciseLoading)stopRequested=true;loadCancelled=true;void engine?.dispose().catch(e=>logDiag(e.message));}
  else{stopRequested=true;engine?.abort();active.row.stage='중단 요청 · 런타임 응답 대기';active.paint();}
  $('stop').disabled=true;status('사용자 중단 요청');logDiag('사용자 중단 요청');
};
$('generate').onclick=async()=>{
  if(!confirmed||loading||importing)return;
  if(!validTemplate($('replyTemplate').value)){status('답변 양식의 자동 삽입 표시 두 개를 각각 한 번 유지하세요.');return;}
  const missing=confirmed.map((g,i)=>({g,i})).filter(x=>!x.g.sources.length);
  const revisit=i=>{ $('unlock').onclick(); if(!confirmed)document.querySelector(`[data-issue="${i}"]`)?.scrollIntoView({block:'start'}); };
  if(missing.length===confirmed.length){alert('모든 쟁점의 근거를 선택하지 않았습니다. 근거를 다시 선택해 주세요.');revisit(missing[0].i);return;}
  if(missing.length&&confirm(missing.map(x=>'"'+x.g.issue+'"의 근거를 선택하지 않았습니다.').join('\n')+'\n\n다시 선택하시겠습니까?')){revisit(missing[0].i);return;}
  const gaps=confirmed.map((g,i)=>({i,reason:evidenceGap(g.issue,g.sources)})).filter(x=>x.reason);
  if(gaps.length===confirmed.length){alert('모든 쟁점의 근거가 부족합니다. 근거를 다시 편집하세요.');return;}
  if(gaps.some(x=>confirmed[x.i].sources.length)&&!confirm(gaps.filter(x=>confirmed[x.i].sources.length).map(x=>'쟁점 '+(x.i+1)+' · '+x.reason).join('\n')+'\n\n나머지 쟁점만 작성할까요? 취소하면 근거를 다시 편집할 수 있습니다.'))return;
  if(!modelReady&&confirmed.some(g=>!evidenceGap(g.issue,g.sources))){await $('loadBtn').onclick();if(!modelReady)return;}
  if(journal.length&&!confirm('현재 작성한 초안을 지우고 다시 생성할까요?'))return;
  const selected=confirmed;
  loading=true;controls();
  let plans;
  try{
    plans=[];
    for(const g of selected){
      const sources=g.sources;
      const gap=evidenceGap(g.issue,g.sources)||evidenceGap(g.issue,sources);
      const prompt=gap?[]:messages(g.issue,sources);
      const count=gap?0:await engine.request({type:'count',messages:prompt});
      plans.push({sources,gap,prompt,count});
    }
    const summary=plans.map((p,i)=>'쟁점 '+(i+1)+' · '+(p.gap?p.gap:p.count+'토큰')).join(' / ');
    $('tokenPreview').textContent=summary;logDiag('생성 전 실제 입력 · '+summary);
    if(plans.some(p=>p.count+outputLimit(p.sources)>4096)){status('확정 발췌와 출력 예산이 4096토큰을 넘습니다. 근거 확정을 해제해 발췌를 검토하세요.');return;}
    if(plans.some(p=>p.count>300))logDiag('300토큰 권장 목표 초과 · 확정 근거로 계속 생성');
  }catch(e){status('입력 토큰 확인 실패 · '+e.message);return;}
  finally{loading=false;controls();}
  clearDraft();loading=true;stopRequested=false;controls();$('stop').disabled=false;
  const start=performance.now(),lines=[];let done=0,failures=0;
  const sec=t=>Math.floor((performance.now()-t)/1000).toString().padStart(2,'0');
  const timer=setInterval(()=>active?.paint(),1000);
  try{
    for(const [i,g] of confirmed.entries()){
      const begin=performance.now(),title=numbered(g.issue,i);
      const {gap,prompt,sources,count}=plans[i];
      const maxTokens=outputLimit(sources);
      const row={issue:g.issue,inputTokensBefore:count,sources:g.sources.map(s=>({label:choiceLabel(s),original:s.original,text:s.text})),messages:prompt,
        evidenceChars:g.sources.reduce((n,s)=>n+s.text.length,0),outputLimit:maxTokens,answer:'',finish:'',elapsed:0,findings:[],stage:'입력 준비'};
      journal.push(row);
      const box=add($('results'),'section','','field');add(box,'h3',title);
      const state=add(box,'p','입력 준비'),raw=add(box,'pre','');raw.className='liveAnswer';
      if(prompt.length)inspect(box,'실제 모델 입력 메시지',JSON.stringify(prompt,null,2));
      const paint=()=>{$('progress').textContent='전체 '+sec(start)+'초 · 쟁점 '+(i+1)+'/'+confirmed.length+' · 현재 '+sec(begin)+'초 · 완료 '+done+'/'+confirmed.length;};
      active={row,raw,paint};paint();
      if(stopRequested){row.stage='미실행 · 앞 쟁점에서 중단';row.findings=[row.stage];}
      else if(!g.sources.length||gap){row.stage='추가 확인 필요';row.findings=[gap||'확정 근거 없음'];}
      else{
        logDiag('AI 호출 시작 · 쟁점 '+(i+1)+' · 확정 근거 '+row.evidenceChars+'자 · 출력 상한 '+maxTokens+'토큰');
        try{
          const [r]=await engine.request({type:'run',finalDraft:true,messages:prompt,limit:maxTokens,checkContext:true});
          row.answer=cleanDraftAnswer(r.generated_text);row.finish=r.finish_reason||'';row.usage=r.usage;row.timings=r.timings;
          row.generatedTokens=r.usage?.completion_tokens??row.generatedTokens;
          if(stopRequested)throw Error('사용자 중단');
          const checks=validate(g.issue,g.sources,row.answer,row.finish);row.warnings=checks.filter(x=>x==='국민신문고 답변 문장 형식 미확인');row.findings=checks.filter(x=>!row.warnings.includes(x));
          row.stage=row.finish!=='stop'?'생성 미완료':row.findings.length?'자동 검증 보류':'자동 검증 통과';
          if(row.finish==='stop')done++;else failures++;
        }catch(e){
          row.stage=stopRequested?'사용자 중단':'처리 실패';row.finish=stopRequested?'aborted':'error';
          row.findings=[row.stage+' · '+e.message];if(!stopRequested)failures++;
          status(row.findings[0]);logDiag(row.findings[0]);
        }finally{row.elapsed=(performance.now()-begin)/1000;logDiag('AI 호출 종료 · 쟁점 '+(i+1)+' · '+row.stage+' · '+row.elapsed.toFixed(1)+'초');}
      }
      state.textContent=row.stage+(row.findings.length?' · '+row.findings.join(' / '):' · 담당자 검토 필요')+(row.warnings?.length?' · 문체 참고: '+row.warnings.join(' / '):'');
      raw.textContent=row.answer;
      if(row.messages.length){
        const stats=[];
        if(row.usage)stats.push('입력 '+row.usage.prompt_tokens+'토큰','출력 '+row.usage.completion_tokens+'토큰');
        else if(row.generatedTokens!=null)stats.push('중단 전 수신 '+row.generatedTokens+'토큰');
        if(row.timings?.prompt_ms!=null)stats.push('프롬프트 '+(row.timings.prompt_ms/1000).toFixed(2)+'초');
        if(row.timings?.predicted_ms!=null)stats.push('생성 '+(row.timings.predicted_ms/1000).toFixed(2)+'초');
        if(stats.length)add(box,'p',stats.join(' · '),'small');
      }
      lines.push(title+'\n'+(row.answer?.trim()||'[답변 생성 실패 또는 미실행 · 담당자 작성 필요]'));
      $('final').value=assembleTemplate(validTemplate($('replyTemplate').value)?$('replyTemplate').value:defaults.replyTemplate,confirmed.map(g=>g.issue),journal);$('draftPanel').hidden=false;
      paint();
    }
    const applied=journal.filter(j=>j.answer?.trim()).length;const review=journal.filter(j=>j.findings.length||j.warnings?.length).length;
    const summary=(stopRequested?'사용자 중단':failures?'실패·미완료 포함':done===confirmed.length?'생성 종료':'미생성 쟁점 포함')+
      ' · 생성 완료 '+done+'/'+confirmed.length+' · 수정용 초안 반영 '+applied+'/'+confirmed.length+' · 검토 필요 '+review+' · 전체 '+sec(start)+'초';
    status(summary);$('progress').textContent=summary;if(!stopRequested){const kind=applied===confirmed.length?'완료':done<confirmed.length?'추가 확인 필요':'검토 필요';notifyDone(summary,kind);}
  }finally{clearInterval(timer);active=null;loading=false;$('stop').disabled=true;controls();}
};
$('final').oninput=()=>{$('approved').checked=false;controls();};
$('approved').onchange=controls;
$('copy').onclick=()=>{if($('copy').disabled)return;if((journal.some(j=>j.findings.length||j.warnings?.length)||$('final').value.includes('[답변 생성 실패'))&&!confirm('검토 필요 또는 미완료 쟁점이 있습니다. 근거와 답변을 대조하고 필요한 수정을 완료했습니까? 확인한 경우에만 저장하세요.'))return;const d=new Date(),pad=n=>String(n).padStart(2,'0');const stamp=d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'_'+pad(d.getHours())+pad(d.getMinutes())+pad(d.getSeconds());const url=URL.createObjectURL(new Blob(['\uFEFF',$('final').value],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='민원답변_'+stamp+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('TXT 저장 요청 완료');};
$('saveDiag').onclick=async()=>{
  const data={version:'4.13',model:reviewedModel,log:diag.textContent,documents:await indexManifest(docs),issues:groups,results:journal};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='민원AI_v4_3_진단.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('dbExport').onclick=async()=>{if(loading||importing)return;importing=true;controls();try{const {blob,filename}=await exportDB(docs);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);$('dbStatus').textContent='내보내기 완료 · '+(blob.size/1e6).toFixed(2)+' MB';}catch(e){$('dbStatus').textContent='실패 · '+e.message;}finally{importing=false;controls();}};
$('dbPick').onclick=()=>$('dbFile').click();$('dbFile').onchange=()=>{$('dbStatus').textContent=$('dbFile').files[0]?.name||'';};
$('dbImport').onclick=async()=>{if(loading||importing)return;const f=$('dbFile').files[0];if(!f){$('dbStatus').textContent='DB 파일을 선택하세요.';return;}importing=true;controls();try{const incoming=await importDB(f);if(!confirm('기존 등록 자료 전체를 교체합니다. 먼저 백업했는지 확인하세요. 계속할까요?'))return;if(!db)throw Error('브라우저 저장소 사용 불가');await new Promise((resolve,reject)=>{const t=db.transaction('library','readwrite');t.objectStore('library').put(incoming,'docs');t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error);});docs=incoming;changed();renderLib();embeddingStatus.textContent='저장한 의미 색인 재사용';$('dbStatus').textContent='가져오기 완료 · '+docs.length+'개 자료 · '+docs.reduce((n,d)=>n+d.index.length,0)+'개 검색 단위';}catch(e){$('dbStatus').textContent='실패 · '+e.message;}finally{importing=false;controls();}};
await ready;renderLib();controls();
