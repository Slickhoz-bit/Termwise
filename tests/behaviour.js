// Regression tests for the issues found in review. Usage: node behaviour.js ../index.html
const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(process.argv[2]||'../index.html','utf8');
const errs=[],ok=m=>console.log('ok  '+m),bad=m=>errs.push('FAIL '+m);
const check=(c,m)=>c?ok(m):bad(m);
function load(opts={}){
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://x.test/'+(opts.hash||''),pretendToBeVisual:true,beforeParse(w){
    w.scrollTo=()=>{};w.addEventListener('error',e=>errs.push('page error: '+e.message));
    if(opts.storage!==undefined)w.localStorage.setItem('termwise.v1',opts.storage);
    if(opts.native)w.Android=opts.native(w)}});
  return dom.window}
const go=(w,h)=>{w.location.hash=h;w.dispatchEvent(new w.HashChangeEvent('hashchange'))};
const $=(w,s)=>w.document.querySelector(s);

// 1. Search keeps the same input element while typing (IME composition is not disturbed)
{const w=load();go(w,'glossary');const a=$(w,'#gq');a.value='kid';a.dispatchEvent(new w.Event('input'));const b=$(w,'#gq');
 check(a===b,'glossary search input is not rebuilt on input');
 go(w,'build');const c=$(w,'#bq');c.value='-itis';c.dispatchEvent(new w.Event('input'));check(c===$(w,'#bq'),'build search input is not rebuilt on input');
 check(w.document.querySelectorAll('#blist [data-term]').length>20,'build search finds terms by part "-itis"');
 c.value='cardi/o';c.dispatchEvent(new w.Event('input'));check(w.document.querySelectorAll('#blist [data-term]').length>5,'build search finds terms by part "cardi/o"')}

// 2. Word-part quiz never offers a second correct (synonymous) option
{const w=load(),T=w.__TW;let worst=0;T.QZ.mode='part';
 for(const s of ['gen','orient','cv','resp','dig','uri','rep','neu','msk','skin','endo','blood','sense']){T.QZ.sys=[s];
  for(let i=0;i<200;i++)for(const q of T.makeQuiz()){const wrong=q.opts.filter(o=>o!==q.a);if(wrong.some(o=>T.clash(o,q.a)))worst++;if(new Set(q.opts).size!==q.opts.length)worst++}}
 check(worst===0,'no synonym or duplicate options in 2,600 word-part quizzes ('+worst+' bad)');
 const pairs=[['below, deficient','below, under'],['within, inside','within'],['upon, above','above, excessive'],['condition','condition, state'],['vessel','blood vessel'],['eardrum, middle ear','eardrum']];
 check(pairs.every(([a,b])=>T.clash(a,b)),'known synonym pairs are detected');
 T.QZ.mode='abbr';let dup=0;for(let i=0;i<200;i++)for(const q of T.makeQuiz())if(new Set(q.opts).size!==4)dup++;check(dup===0,'abbreviation quiz always has 4 distinct options');
 T.QZ.mode='plural';let pb=0;for(let i=0;i<200;i++)for(const q of T.makeQuiz()){if(new Set(q.opts).size!==4)pb++;if(q.pl.alt&&q.opts.includes(q.pl.alt))pb++}check(pb===0,'plural quiz options are distinct and never include the other accepted plural')}

// 3. Two-device merge never loses progress
{const w=load(),T=w.__TW;const ids=T.DECK.slice(0,10);
 const mk=(n,off,u)=>{const c={};ids.slice(off,off+n).forEach((id,i)=>c[id]={r:1,iv:1,ef:2.5,l:0,due:20000+i,u:u+i});return{cards:c,updated:u+100,days:[20000+off]}};
 const A=mk(7,0,1000),B=mk(4,6,2000);const m=T.merge(A,B);
 check(Object.keys(m.cards).length===10,'merge keeps the union of cards (A has 0-6, B has 6-9 → 10, got '+Object.keys(m.cards).length+')');
 check(m.cards[ids[6]].u===2000,'merge keeps the newer copy of a card studied on both devices');
 check(m.days.length===2,'merge keeps study days from both devices')}

// 4. Corrupt or old saved state never blanks the page
for(const s of ['{"nt":null}','{"set":null}','{"days":"x"}','{"set":{"sys":["cv"]}}','not json','{"cards":{"t:gastritis":{"due":"x"}}}','[]','null']){
  const w=load({storage:s});check(!!$(w,'#app h2'),'boots with saved state '+s);
  if(s==='{"set":{"sys":["cv"]}}')check(w.__TW.state().set.np===10,'missing new-cards-per-day falls back to 10')}

// 5. Odd routes fall back to Review
for(const h of ['#__proto__','#constructor','#toString','#nope']){const w=load({hash:h});check(!!$(w,'#show,#introOk'),'route '+h+' shows Review')}

// 6. Build it: Check can't be repeated; leaving the tab doesn't render Build into another tab
{const w=load();go(w,'build');$(w,'[data-bm="make"]').click();const T=w.__TW;
 // answer correctly by tapping the right chips in order
 const ans=[...w.document.querySelectorAll('[data-pk]')];const wanted=w.__TW.TERMS.find(t=>$(w,'.def').textContent===t.def);
 const order=wanted.segs.filter(x=>!x.v).map(x=>T.PART[x.k].d);
 for(const dsp of order){const b=[...w.document.querySelectorAll('[data-pk]:not([disabled])')].find(b=>b.textContent===dsp);b.click()}
 $(w,'#chk').click();check(!$(w,'#chk')&&!!$(w,'#bnext'),'after a correct answer Check is replaced by Next');
 check(/1 built/.test($(w,'.kind').textContent),'score counts once');
 go(w,'quiz');check($(w,'h2').textContent==='Quiz','quiz tab shows the quiz')}

// 7. Header due count respects topic filter; "Learn more" hidden when nothing is left
{const w=load({storage:JSON.stringify({intro:true,set:{np:10,sys:['cv']},cards:{'t:gastritis':{r:1,iv:1,ef:2.5,l:0,due:0,u:1},'t:cardiology':{r:1,iv:1,ef:2.5,l:0,due:0,u:1}},updated:1})});
 check($(w,'#stDue').textContent==='1','header due count only counts topics in review');
 const T=w.__TW;const all={};T.DECK.forEach(id=>all[id]={r:2,iv:30,ef:2.5,l:0,due:999999,u:1});
 const w2=load({storage:JSON.stringify({intro:true,cards:all,updated:1})});check(!$(w2,'#more'),'"Learn more" is hidden when every card has been started')}

// 8. Hard on a new card brings it back later this session
{const w=load({storage:JSON.stringify({intro:true,updated:1})});const T=w.__TW;const c=T.sched(undefined,1);check(c.iv===0,'Hard on a new card schedules it for later today');
 const first=$(w,'.term').textContent;$(w,'#show').click();check(/later today/.test($(w,'[data-g="1"]').textContent),'Hard button says "later today" on a new card');
 $(w,'[data-g="1"]').click();let seen=false;for(let i=0;i<8;i++){if($(w,'.term')&&$(w,'.term').textContent.replace(/\s/g,'')===first.replace(/\s/g,''))seen=true;if($(w,'#show')){$(w,'#show').click();$(w,'[data-g="2"]').click()}}
 check(seen,'the Hard card is shown again within the session')}

// 9. Keyboard: Space shows the answer, 1–4 grade; focus lands on a control after re-render
{const w=load({storage:JSON.stringify({intro:true,updated:1})});
 w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:' ',bubbles:true}));check(!!$(w,'.grades'),'Space shows the answer');
 check(w.document.activeElement&&w.document.activeElement.dataset.g==='2','focus moves to the Good button');
 w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'3',bubbles:true}));check(!!$(w,'#show'),'pressing 3 grades the card');
 check($(w,'#live').getAttribute('aria-live')==='polite','live region present')}

// 10. Android bridge: speech, recognizer alternatives, permission denial, update banners
{const calls=[];const native=w=>({speak:(t,r)=>calls.push(['speak',t,r]),stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>true,
   startListen:()=>calls.push(['listen']),stopListen(){},checkUpdates:()=>calls.push(['check']),openUrl:u=>calls.push(['open',u]),reload:()=>calls.push(['reload']),
   pageReady:()=>calls.push(['ready']),appInfo:()=>JSON.stringify({versionName:'1.0',versionCode:1,page:5,downloadedPage:false})});
 const w=load({native});check(calls.some(c=>c[0]==='ready'),'page reports ready to the app');
 go(w,'say');$(w,'#sl').click();check(calls.some(c=>c[0]==='speak'),'Listen uses the phone voice');
 const target=w.__TW.TERMS.find(t=>$(w,'.def').textContent===t.def).w;
 $(w,'#sd').click();check(calls.some(c=>c[0]==='listen'),'Say it starts the phone recognizer');
 w.__nativeEvent('state','listening');w.__nativeEvent('partial','some');w.__nativeEvent('final',JSON.stringify(['something else',target]));w.__nativeEvent('state','idle');
 check(/Clear match/.test($(w,'.fb').textContent),'the best of the recognizer alternatives is scored');
 $(w,'#sd').click();w.__nativeEvent('error','not_granted');w.__nativeEvent('state','idle');check(/Microphone access is blocked/.test($(w,'.fb').textContent),'a blocked microphone gets a clear message');
 w.__nativeEvent('update','apk:1.1|https://github.com/Slickhoz-bit/Termwise/releases/download/latest/Termwise.apk');
 check(!$(w,'#upd').hidden&&/1.1/.test($(w,'#upd').textContent),'new APK shows a download banner');$(w,'#updGo').click();check(calls.some(c=>c[0]==='open'),'banner opens the download');
 w.__nativeEvent('update','page:9');$(w,'#updGo').click();check(calls.some(c=>c[0]==='reload'),'downloaded update can be applied with Reload');
 go(w,'review');check(w.__back()===false,'Back on Review exits');go(w,'quiz');check(w.__back()===true,'Back on another tab returns to Review')}

// 11. Second-review fixes
{const w=load(),T=w.__TW;
 // plural quiz never marks an accepted English plural wrong
 T.QZ.mode='plural';let pe=0;for(let i=0;i<300;i++)for(const q of T.makeQuiz())if(q.opts.some(o=>o!==q.a&&q.pl.alts.includes(o)))pe++;
 check(pe===0,'plural quiz never offers an accepted alternative plural as a wrong answer');
 check(T.PLUR.find(p=>p.s==='appendix').alts.includes('appendixes'),'appendixes listed as accepted');
 // every explicit synonym group clashes, and no same-type pair in a group appears in a part quiz
 const disp=Object.keys(T.PDISP);let miss=[];for(const g of T.SYN)for(const a of g)for(const b of g){if(!T.PDISP[a])miss.push(a);else if(T.PDISP[b]&&!T.clashPart(a,b))miss.push(a+'/'+b)}
 check(!miss.length,'synonym groups are all known parts and clash ('+miss.slice(0,3).join(',')+')');
 T.QZ.mode='part';let sp=0;for(const s of ['gen','cv','resp','dig','rep','neu','msk','blood']){T.QZ.sys=[s];for(let i=0;i<150;i++)for(const q of T.makeQuiz()){const d=q.q;for(const o of q.opts){if(o===q.a)continue;const od=disp.find(x=>T.PDISP[x].m===o&&T.PDISP[x].t===T.PDISP[d].t);if(od&&T.clashPart(od,d))sp++}}}
 check(sp===0,'no synonym-group distractors in 1,200 part quizzes ('+sp+')');
 // reset is not undone by a merge with the old remote copy
 const old={cards:{'t:gastritis':{r:1,iv:1,ef:2.5,l:0,due:20000,u:1000}},days:[20000],updated:1000};
 const reset={cards:{},resetAt:5000,updated:5000};const m=T.merge(reset,old);
 check(!m.cards['t:gastritis']&&m.resetAt===5000,'a reset survives sync with an older copy');
 const later={cards:{'t:gastritis':{r:1,iv:1,ef:2.5,l:0,due:20001,u:6000}},updated:6000};check(!!T.merge(m,later).cards['t:gastritis'],'cards studied after a reset are kept');
 // short-affix search
 const n=q=>T.TERMS.filter(t=>T.matchTerm(t,q)).length;
 check(n('a-')<=12&&n('a-')>0,'searching "a-" finds only terms with the prefix a- ('+n('a-')+')');
 check(n('-itis')>30&&n('cardi/o')>=10,'part searches still work');
 // build list shows every match
 go(w,'build');const bq=$(w,'#bq');bq.value='';bq.dispatchEvent(new w.Event('input'));check(w.document.querySelectorAll('#blist [data-term]').length===T.TERMS.length,'build list shows every match');
 // font stylesheet does not block rendering
 check(/media="print" onload=/.test(w.document.documentElement.outerHTML),'web font loads without blocking the page')}
{const w=load({native:w=>({speak(){},stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>false,startListen(){},stopListen(){},checkUpdates(){},openUrl(){},reload(){},pageReady(){},appInfo:()=>'{}'})});
 w.__nativeEvent('update','apk:1.1|https://x');check(!$(w,'#upd').hidden,'banner shows');$(w,'#updX').click();check($(w,'#upd').hidden,'banner can be dismissed')}

// 12. Concept cards and scenarios (Phase 1)
{const w=load({storage:JSON.stringify({intro:true,set:{np:30,sys:['cc']},updated:1})});
 check(/Concept/.test($(w,'.kind').textContent),'review shows a concept card when only Coordinated Care is selected');
 $(w,'#show').click();check(/Source:/.test($(w,'.card').textContent),'concept card shows its source');
 go(w,'quiz');check($(w,'[data-qm="scen"]').getAttribute('aria-pressed')==='true','scenarios are the default quiz');
 $(w,'#qgo').click();const q=$(w,'.def').textContent;check(q.length>20,'a scenario question is shown');
 if($(w,'[data-mo]')){$(w,'[data-mo]').click();$(w,'#mchk').click()}else $(w,'[data-o]').click();check(/Source:/.test($(w,'.fb').textContent),'scenario answer shows rationale and source');
 const T=w.__TW;T.QZ.mode='scen';let bad=0;for(let i=0;i<100;i++)for(const x of T.makeQuiz())if(!x.opts.includes(x.a)||new Set(x.opts).size!==x.opts.length)bad++;check(bad===0,'scenario quizzes always contain the answer once');
 const wa=T.SCEN.find(x=>x.wa);check(!!wa,'Washington items are flagged')}

// 13. Dosage calculation trainer
{const w=load(),T=w.__TW;let bad=[];const S=T.state();
 for(const s of [true,false])for(const ml of [0,1]){S.calc.strict=s;S.calc.mlhr=ml;
  for(const g of T.DOSE)for(let i=0;i<400;i++){const q=g[2]();
   if(q.kind==="opt"){if(!q.opts.includes(q.ans))bad.push(g[0]+': answer not in options');continue}
   if(!isFinite(q.ans)||q.ans<=0)bad.push(g[0]+': bad answer '+q.ans);
   const typed=T.fx(q.ans,q.d);const c=T.checkDose(q,typed);if(!c.ok)bad.push(g[0]+': exact answer '+typed+' marked wrong ('+c.msg+')');
   const last=q.da[q.da.length-1];if(!last.includes(T.fx(q.ans,q.d)))bad.push(g[0]+': steps end '+last+' not '+typed);
   if(/NaN|undefined|Infinity/.test(q.q+q.da.join()+q.sense))bad.push(g[0]+': text has NaN/undefined');}}
 S.calc.strict=true;S.calc.mlhr=1;
 check(bad.length===0,'every generated problem accepts its own answer and shows matching steps ('+bad.slice(0,3).join('; ')+')');
 const q={ans:0.5,d:1};check(!T.checkDose(q,'.5').ok&&/leading zero/.test(T.checkDose(q,'.5').msg),'missing leading zero is caught');
 const q2={ans:2,d:1};check(!T.checkDose(q2,'2.0').ok&&/trailing zero/i.test(T.checkDose(q2,'2.0').msg),'trailing zero is caught');
 S.calc.strict=false;check(T.checkDose(q2,'2.0').ok,'zero rule can be switched off');S.calc.strict=true;
 const q3={ans:83.333,d:1};check(/round/.test(T.checkDose(q3,'83.33').msg),'unrounded answer gets a rounding hint');
 check(T.checkDose({ans:62.5,d:1},'62.5').ok,'62.5 accepted');
 go(w,'quiz');w.document.querySelector('[data-qm="dose"]').click();$(w,'#qgo').click();
 const inp=$(w,'#sp');if(inp){inp.value='0';$(w,'#spc').click()}else $(w,'[data-o]').click();
 check(/Sense check/.test($(w,'.fb').textContent),'worked steps and a sense check are shown after answering')}

// 14. Lab values and ABG drills
{const w=load(),T=w.__TW;let bad=[];
 for(let i=0;i<3000;i++){const q=T.labQuestion();const m=q.q.match(/: (\d+(?:\.\d+)?)/);const v=+m[1];const x=T.LABS.find(l=>q.q.startsWith(l.name+':'));const[a,b]=T.labR(x);
  const want=v<a?'Low':v>b?'High':'Within the normal range';if(q.a!==want)bad.push(q.q+' keyed '+q.a)}
 check(!bad.length,'lab questions are keyed correctly against the range table ('+bad.slice(0,2).join('; ')+')');
 let ab=[];for(let i=0;i<3000;i++){const q=T.abgQuestion();const[,ph,co2,hco3]=q.q.match(/pH ([\d.]+), PaCO2 (\d+) mm Hg, HCO3 (\d+)/).map(Number);
  const acid=ph<7.35,resp=acid?co2>45:co2<35,met=acid?hco3<22:hco3>26;if(resp===met)ab.push(q.q);
  const want=(resp?'Respiratory ':'Metabolic ')+(acid?'acidosis':'alkalosis');if(q.a!==want)ab.push(q.q+' keyed '+q.a)}
 check(!ab.length,'ABG questions have one clear primary cause and are keyed correctly ('+ab.slice(0,2).join('; ')+')');
 go(w,'glossary');w.document.querySelector('[data-gtab="labs"]').click();const inp=w.document.querySelector('[data-lab="na"][data-end="0"]');inp.value='136';inp.dispatchEvent(new w.Event('change'));
 check(JSON.stringify(T.labR(T.LABS[0]))==='[136,145]','an edited lab range is saved and used');
 inp.value='150';inp.dispatchEvent(new w.Event('change'));check(T.labR(T.LABS[0])[0]===136,'an invalid range is rejected');
 $(w,'#labReset').click();check(T.labR(T.LABS[0])[0]===135,'ranges reset to defaults');
 check(T.DECK.some(id=>id.startsWith('l:')),'lab range cards are in the review deck')}

// 15. Select-all-that-apply, practice exam, progress
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;
 const sata=T.SCEN.filter(x=>x.multi);check(sata.length>=8,'select-all-that-apply items exist ('+sata.length+')');
 const ex=T.examItems(85);check(ex.length===85,'an 85-question exam has 85 items');
 const cnt={};ex.forEach(q=>{const a=q.area||(q.sc&&q.sc.area);cnt[a]=(cnt[a]||0)+1});
 const cc=cnt.cc||0,hp=cnt.hp||0;check(cc>hp,'Coordinated Care gets more questions than Health Promotion, as in the test plan ('+JSON.stringify(cnt)+')');
 check(new Set(ex.filter(q=>q.sc).map(q=>q.sc.id)).size===ex.filter(q=>q.sc).length,'no scenario repeats within an exam');
 go(w,'quiz');w.document.querySelector('[data-qm="scen"]').click();T.QZ.areas=['cc'];
 // force a select-all item
 $(w,'#qgo').click();const R=T.QZ.run;R.qs[0]=Object.assign({},R.qs[0],{q:sata[0].q,qt:'scen',a:sata[0].ans,keys:sata[0].keys,multi:true,opts:sata[0].opts.slice(),sc:sata[0],area:sata[0].area});
 w.document.querySelector('[data-qm]');go(w,'review');go(w,'quiz');
 const opts=[...w.document.querySelectorAll('[data-mo]')];check(opts.length===sata[0].opts.length,'select-all options render as toggles');
 // pick all keys plus one wrong
 sata[0].keys.forEach(k=>{const i=R.qs[0].opts.indexOf(k);w.document.querySelector(`[data-mo="${i}"]`).click()});
 const wi=R.qs[0].opts.findIndex(o=>!sata[0].keys.includes(o));w.document.querySelector(`[data-mo="${wi}"]`).click();
 $(w,'#mchk').click();check(new RegExp('Partial credit: '+(sata[0].keys.length-1)+' of '+sata[0].keys.length).test($(w,'.fb').textContent),'select-all is scored plus/minus with partial credit');
 check(T.state().qa.cc&&T.state().qa.cc.n===1,'answers are recorded by exam area');
 // timed exam ends at the deadline
 go(w,'quiz');$(w,'#qquit').click();w.document.querySelector('[data-qm="exam"]').click();$(w,'#qgo').click();check(!!$(w,'#tmr'),'timed exam shows a countdown');
 T.QZ.run.deadline=Date.now()-1;}

// 16. Second full review fixes
{const old=JSON.stringify({intro:true,set:{np:10,sys:['gen','orient','cv','resp','abbr']},updated:1});const w=load({storage:old}),T=w.__TW,S=T.state();
 check(['cc','ph','sf','rr'].every(k=>S.set.sys.includes(k)),'topics added by an update are switched on for existing users');
 const w2=load({storage:JSON.stringify({intro:true,set:{np:10,sys:['cv'],known:T.state().set.known},updated:1})});check(w2.__TW.state().set.sys.join()==='cv','a topic the user switched off stays off');
 const w3=load({storage:JSON.stringify({intro:true,set:{np:30,sys:T.state().set.known},updated:1})});const q=[];for(let i=0;i<30;i++){if(!$(w3,'#show'))break;q.push($(w3,'.kind').textContent);$(w3,'#show').click();$(w3,'[data-g="2"]').click()}
 const kinds=new Set(q.map(x=>x.split('·')[1].trim().split(' ')[0]));check(kinds.size>=5,'new cards rotate through topics ('+kinds.size+' topics in the first 30)');
 const w4=load({storage:JSON.stringify({calc:{types:['nope']},updated:1})});check(w4.__TW.state().calc.types.length===0,'unknown dosage problem types are dropped');
 const T4=w4.__TW;let altSeen=0,bad=0;for(let i=0;i<2000;i++){const g=T4.DOSE.find(d=>d[0]==='wt')[2]();if(g.alt!==undefined){altSeen++;const c=T4.checkDose(g,T4.fx(g.alt,1));if(!c.ok||!/rounded the weight/.test(c.msg))bad++}}
 check(altSeen>0&&bad===0,'rounding kg first is accepted with an explanation');
 check(/Right value, but a trailing zero/.test(T4.checkDose({ans:2,d:1},'2.0').msg),'format is checked only after the value is right');
 check(T4.checkDose({ans:345.5,d:1},'1.0').msg==='','a wrong value is not described as a formatting problem');}

setTimeout(()=>{console.log(errs.length?errs.join('\n'):'NO ERRORS');process.exit(errs.length?1:0)},1600);
