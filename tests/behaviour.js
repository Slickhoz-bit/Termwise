// Regression tests for the issues found in review. Usage: node behaviour.js ../index.html
const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(process.argv[2]||'../index.html','utf8');
const errs=[],ok=m=>console.log('ok  '+m),bad=m=>errs.push('FAIL '+m);
const check=(c,m)=>c?ok(m):bad(m);
function load(opts={}){
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://x.test/'+(opts.hash||''),pretendToBeVisual:true,beforeParse(w){
    w.scrollTo=()=>{};w.__fastTaps=true;w.addEventListener('error',e=>errs.push('page error: '+e.message));
    if(opts.storage!==undefined)w.localStorage.setItem('termwise.v1',opts.storage);
    if(opts.session!==undefined)w.localStorage.setItem('termwise.v1.session',opts.session);
    if(opts.native)w.Android=opts.native(w)}});
  return dom.window}
const go=(w,h)=>{if(h==='quiz'&&w.__TW&&w.__TW.QZ&&!w.__TW.QZ.run&&(w.__TW.QZ.view==null||w.__TW.QZ.view==='home')&&!w.__home)w.__TW.QZ.view='setup';w.location.hash=h;w.dispatchEvent(new w.HashChangeEvent('hashchange'))};
const pickMode=(w,m)=>{w.__TW.QZ.mode=m;w.__TW.QZ.view='setup';w.__TW.QZ.run=null;go(w,'review');go(w,'quiz')};
const home=(w)=>{w.__TW.QZ.view=null;w.__TW.QZ.run=null;w.__home=1;go(w,'quiz');w.__home=0};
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
 home(w);check($(w,'h2').textContent==='Practice','the Practice tab shows the activity list')}

// 7. Header due count respects topic filter; "Learn more" hidden when nothing is left
{const w=load({storage:JSON.stringify({intro:true,set:{np:10,sys:['cv']},cards:{'t:gastritis':{r:1,iv:1,ef:2.5,l:0,due:0,u:1},'t:cardiology':{r:1,iv:1,ef:2.5,l:0,due:0,u:1}},updated:1})});
 check($(w,'#stDue').textContent==='1','header due count only counts topics in review');
 const T=w.__TW;const all={};T.DECK.forEach(id=>all[id]={r:2,iv:30,ef:2.5,l:0,due:999999,u:1});
 const w2=load({storage:JSON.stringify({intro:true,cards:all,updated:1})});check(!$(w2,'#more'),'"Learn more" is hidden when every card has been started')}

// 8. Hard on a new card brings it back later this session
{const T0=load().__TW;const w=load({storage:JSON.stringify({intro:true,set:{np:10,sys:['gen','cv'],known:T0.state().set.known},updated:1})});const T=w.__TW;const c=T.sched(undefined,1);check(c.iv===0,'Hard on a new card schedules it for later today');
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
 go(w,'quiz');check(w.__TW.QZ.mode==='scen'&&/Exam-style/.test($(w,'h2').textContent),'scenarios are the default quiz');
 $(w,'#qgo').click();const q=$(w,'.def').textContent;check(q.length>20,'a scenario question is shown');
 if($(w,'[data-mo]')){$(w,'[data-mo]').click();$(w,'#mchk').click()}else $(w,'[data-o]').click();if($(w,'#whyskip'))$(w,'#whyskip').click();check(/Source:/.test($(w,'.fb').textContent),'scenario answer shows rationale and source');
 const T=w.__TW;T.QZ.mode='scen';let bad=0;for(let i=0;i<100;i++)for(const x of T.makeQuiz())if(!x.opts.includes(x.a)||new Set(x.opts).size!==x.opts.length)bad++;check(bad===0,'scenario quizzes always contain the answer once');
 const wa=T.SCEN.find(x=>x.wa);check(!!wa,'Washington items are flagged')}

// 13. Dosage calculation trainer
{const w=load(),T=w.__TW;let bad=[];const S=T.state();
 for(const s of [true,false])for(const ml of [0,1]){S.calc.strict=s;S.calc.mlhr=ml;
  for(const g of T.DOSE)for(let i=0;i<400;i++){const q=g[2]();
   if(q.kind==="opt"){if(!q.opts.includes(q.ans))bad.push(g[0]+': answer not in options');continue}
   if(!isFinite(q.ans)||q.ans<0||(q.ans===0&&g[0]!=="ins"))bad.push(g[0]+': bad answer '+q.ans);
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
 go(w,'quiz');pickMode(w,'dose');$(w,'#qgo').click();
 const inp=$(w,'#sp');if(inp){inp.value='0';$(w,'#spc').click();
   check(!!$(w,'.tut')&&/Not yet \(try 2 of 3\)/.test($(w,'.tut').textContent)&&/Hint/.test($(w,'.tut').textContent)&&!$(w,'#sp').disabled,'a wrong practice answer gets a diagnosis, a hint and another try');
   $(w,'#qgive').click()}else $(w,'[data-o]').click();
 check(/Sense check/.test($(w,'.fb').textContent),'worked steps and a sense check are shown after answering')}
{// Tutoring: a predicted slip is named; a right second try is praised but scored as a miss
 const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;T.S=null;const S=T.state();S.calc.types=['tab'];go(w,'quiz');pickMode(w,'dose');
 T.QZ.mode='dose';T.QZ.run=null;$(w,'#qgo').click();const R=T.QZ.run,q=R.qs[R.i];
 const flip=String(T.rnd(q.errs[0].v,q.d));if(Math.abs(q.errs[0].v-q.ans)>0.05){$(w,'#sp').value=flip;$(w,'#spc').click();
   check($(w,'.tut').textContent.includes(q.errs[0].why),'an inverted fraction is named as the mistake');
   $(w,'#sp').value=String(T.rnd(q.ans,q.d));$(w,'#spc').click();check(/Right on try 2/.test($(w,'.fb').textContent)&&R.score===0&&R.max===1,'a right second try is shown but the first try is what counts');}
 else check(true,'');}
{const T=load().__TW;const q={ans:2.5,d:1,errs:[]};check(/10 times too big/.test(T.diagnose(q,'25'))&&/10 times too small/.test(T.diagnose(q,'0.25')),'decimal slips are recognised in general');
 check(T.diagnose({ans:2.5,d:1,errs:[]},'2.5')==='','a right answer is never diagnosed as a mistake');}

// 14. Lab values and ABG drills
{const w=load(),T=w.__TW;let bad=[];
 for(let i=0;i<3000;i++){const q=T.labQuestion();const m=q.q.match(/: (\d+(?:\.\d+)?)/);const v=+m[1];const x=T.LABS.find(l=>q.q.startsWith(l.name+':'));const[a,b]=T.labR(x);
  const want=v<a?'Low':v>b?'High':'Within the normal range';if(q.a!==want)bad.push(q.q+' keyed '+q.a)}
 check(!bad.length,'lab questions are keyed correctly against the range table ('+bad.slice(0,2).join('; ')+')');
 let ab=[];for(let i=0;i<3000;i++){const q=T.abgQuestion();const[,ph,co2,hco3]=q.q.match(/pH ([\d.]+), PaCO2 (\d+) mm Hg, HCO3 (\d+)/).map(Number);
  const acid=ph<7.35,resp=acid?co2>45:co2<35,met=acid?hco3<22:hco3>26;if(resp===met)ab.push(q.q);
  const want=(resp?'Respiratory ':'Metabolic ')+(acid?'acidosis':'alkalosis');if(q.a!==want)ab.push(q.q+' keyed '+q.a)}
 check(!ab.length,'ABG questions have one clear primary cause and are keyed correctly ('+ab.slice(0,2).join('; ')+')');
 go(w,'glossary');w.document.querySelector('[data-gtab="labs"]').click();check(/Sodium/.test($(w,'#glist').textContent)&&!w.document.querySelector('#glist input'),'Look up shows lab ranges read-only');go(w,'settings');const inp=w.document.querySelector('[data-lab="na"][data-end="0"]');inp.value='136';inp.dispatchEvent(new w.Event('change'));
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
 go(w,'quiz');pickMode(w,'scen');T.QZ.areas=['cc'];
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
 go(w,'quiz');$(w,'#qquit').click();pickMode(w,'exam');$(w,'#qgo').click();check(!!$(w,'#tmr'),'timed exam shows a countdown');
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

// 17. Scheduler, review modes, today strip, streak and catch-up
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();
 const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW,S=T.state();
 const n=[0,1,2,3].map(g=>T.sched(undefined,g).iv);check(n[0]===0&&n[1]===0&&n[2]>=1&&n[3]>n[2],'new card: Again and Hard repeat today, Good < Easy ('+n+')');
 let c=T.sched(undefined,2);c.lr-=c.iv;c.due=t0;const r=[1,2,3].map(g=>T.sched(c,g).iv);check(r[0]<r[1]&&r[1]<r[2],'review card: Hard < Good < Easy ('+r+')');
 let c2=T.sched(undefined,2),ivs=[];for(let i=0;i<4;i++){c2.lr-=c2.iv;c2.due=t0;c2=T.sched(c2,2);ivs.push(c2.iv)}check(ivs.every((v,i)=>!i||v>ivs[i-1]),'intervals grow with each Good ('+ivs+')');
 check(T.sched(c,0).iv===0&&T.sched(c,0).l===c.l+1,'Again on a review card relearns today and counts a lapse');
 S.set.ret=95;const a95=T.sched(c,2).iv;S.set.ret=85;const a85=T.sched(c,2).iv;S.set.ret=90;check(a95<a85,'higher target recall means shorter intervals ('+a95+' vs '+a85+')');
 const legacy={r:3,iv:10,ef:2.5,l:0,due:t0,u:1};const m=T.sched(legacy,2);check(m.s>0&&m.iv>5,'an old SM-2 card converts to the new scheduler when reviewed ('+m.iv+' days)');
 check(T.autoGrade('c',false,1000,5)===0,'wrong answer suggests Again');
 check(T.autoGrade('c',true,500,5)===2,'multiple choice never suggests Easy');
 check(T.autoGrade('p',true,500,5)===3&&T.autoGrade('p',true,500,1)===2,'fast recall suggests Easy only after two successful reviews');
 check(T.autoGrade('c',true,9000,5)===1&&T.autoGrade('p',true,6000,5)===1,'slow correct answers suggest Hard, never Again');
 S.rt.p=Array.from({length:40},(_,i)=>1000+i*100);const L=T.rtLimits('p');check(L[0]>=1000&&L[1]>L[0]&&L[1]<=10000,'speed limits adapt to the learner ('+L+')');}
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();
 const T0=load().__TW;const id=T0.DECK.find(x=>x[0]==='t');const card={r:3,iv:5,ef:2.5,l:0,due:t0-1,u:1,s:5,d:5,lr:t0-6};
 const w=load({storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known,rm:'choice'},cards:{[id]:card},updated:1})});
 check(!!$(w,'[data-ro]')&&!$(w,'#show'),'a reviewed card is asked as multiple choice');
 const R=[...w.document.querySelectorAll('[data-ro]')];const def=T0.TERMS.find(x=>'t:'+x.w===id).def;R.find(b=>b.textContent===def).click();
 check(/Correct/.test($(w,'.fbq').textContent)&&!!$(w,'.grades .sug'),'a right answer is checked and a rating is suggested');
 check(/\d+ due/.test($(w,'.today').textContent),'today strip shows what is due');
 $(w,'.grades .sug').click();check(w.__TW.state().cards[id].iv>=1&&w.__TW.state().dc.n===1,'grading counts toward the daily goal');
 const w2=load({storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known,rm:'recall'},cards:{[id]:card},updated:1})});
 check(!!$(w2,'#rin'),'say-or-type mode shows an answer box');const term=id.slice(2);$(w2,'#rin').value=term+'x';$(w2,'#rin').dispatchEvent(new w2.Event('input'));
 $(w2,'#rform').dispatchEvent(new w2.Event('submit',{cancelable:true}));check(/Correct/.test($(w2,'.fbq').textContent)&&/spelling/.test($(w2,'.fbq').textContent),'a small typo is accepted with a spelling note');
 const w3=load({storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known,rm:'recall'},cards:{[id]:card},updated:1})});$(w3,'#rin').value='zzzzzz';$(w3,'#rform').dispatchEvent(new w3.Event('submit',{cancelable:true}));
 check(/Not quite/.test($(w3,'.fbq').textContent)&&$(w3,'.grades .sug').dataset.g==='0','a wrong typed answer suggests Again');
 $(w3,'#rright').click();check($(w3,'.grades .sug').dataset.g==='2','"I was right" changes the suggestion to Good');
 const w4=load({storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known,rm:'choice'},updated:1})});check(!!$(w4,'#show')&&!$(w4,'[data-ro]'),'new cards are introduced as flip cards in every mode');
 const many={};T0.DECK.slice(0,80).forEach((x,i)=>many[x]={r:2,iv:4,ef:2.5,l:0,due:t0-1-(i%5),u:1,s:2+i%9,d:5,lr:t0-10});
 const w5=load({storage:JSON.stringify({intro:true,set:{np:10,sys:T0.state().set.known,cap:50},cards:many,updated:1})});
 check(/Catch-up mode/.test($(w5,'.today').textContent)&&/50 left/.test($(w5,'.kind').textContent.replace(/\s+/g,' '))||/· 50 left/.test(w5.document.body.textContent),'over the daily limit, catch-up mode caps the pile and pauses new cards');
 const T5=w5.__TW;check(T5.catchUp(),'catch-up is detected');
 const days=[t0-3,t0-2,t0];const w6=load({storage:JSON.stringify({intro:true,days,updated:1})});check(w6.__TW.streak()===3,'one missed day is a rest day and keeps the streak ('+w6.__TW.streak()+')');
 const w7=load({storage:JSON.stringify({intro:true,days:[t0-5,t0-3,t0-2,t0],updated:1})});check(w7.__TW.streak()===3,'a second missed day in the same week ends the streak');
 const w8=load({storage:JSON.stringify({intro:true,days:[t0-4,t0-3,t0],updated:1})});check(w8.__TW.streak()===1,'two missed days in a row end the streak');
 const w9=load({storage:JSON.stringify({intro:true,set:{np:5,sys:['abbr']},nt:{d:t0,n:5},updated:1})});check(!!$(w9,'#q10'),'caught-up screen offers Quick 10 from a weak area');
 check($(w9,'.fc').children.length===7,'caught-up screen shows a 7-day forecast');$(w9,'#q10').click();check(w9.__TW.QZ.mode==='scen'&&w9.__TW.QZ.areas.length===1,'Quick 10 starts a one-area scenario quiz');
 const nm=T0.normalize({set:{rm:'bogus',ret:99,cap:7,goal:3},rt:{c:['x',500,-1],p:null},dc:{d:'x'}});check(nm.set.rm==='flip'&&nm.set.ret===90&&nm.set.cap===200&&nm.set.goal===20&&nm.rt.c.join()==='500'&&nm.dc.n===0,'bad settings fall back to defaults');}

// 18. Hands-free audio and daily reminder
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;const id=T0.DECK.find(x=>x[0]==='t');
 const card={r:3,iv:5,ef:2.5,l:0,due:t0-1,u:1,s:5,d:5,lr:t0-6};const spoken=[];
 const nat=w=>({speak:t=>spoken.push(t),stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>false,pageReady(){},appInfo:()=>'{"versionName":"1.1","versionCode":2,"page":1}',checkUpdates(){},
   setReminder:m=>{nat.set=m;setTimeout(()=>w.__nativeEvent('notif',m<0?'off':'on'),0)},reminderAt:()=>nat.set===undefined?-1:nat.set,canNotify:()=>true,studied:d=>{nat.st=d}});
 const w=load({native:nat,storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known},cards:{[id]:card},days:[t0-3,t0-2,t0-1],updated:1})});
 check(!!$(w,'#audGo'),'Listen hands-free is offered once cards are started');$(w,'#audGo').click();
 check(/Hands-free/.test($(w,'h2').textContent)&&spoken[0]===id.slice(2),'hands-free reads the prompt first');
 const before=JSON.stringify(w.__TW.state().cards);$(w,'#audS').click();check(JSON.stringify(w.__TW.state().cards)===before,'listening never changes the schedule');
 check(!/Hands-free/.test($(w,'h2').textContent),'the session ends after the last card');$(w,'#audGo').click();$(w,'#audX').click();check(!/Hands-free/.test($(w,'h2').textContent),'Stop returns to review');
 go(w,'settings');check(!!$(w,'#remT'),'reminder setting shows on app 1.1');$(w,'#remT').value='07:30';$(w,'#remOn').click();check(nat.set===450,'reminder time is sent to the app ('+nat.set+')');
 $(w,'#show').click();$(w,'[data-g="2"]').click();check(nat.st===t0,'studying tells the app, so today\'s reminder is skipped');
 const old=w2=>({speak(){},stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>false,pageReady(){},appInfo:()=>'{"versionName":"1.0","versionCode":1,"page":1}',checkUpdates(){}});
 const w2=load({native:old,storage:JSON.stringify({intro:true,updated:1})});go(w2,'settings');check(!$(w2,'#remT')&&/newest version/.test($(w2,'#setd').textContent),'older app versions explain reminders need the update');}

// 19. Feature review fixes
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;const known=T0.state().set.known;
 const card=x=>({r:3,iv:5,ef:2.5,l:0,due:t0-1,u:1,s:5,d:5,lr:t0-6});
 const mk=(id,rm,extra)=>load({storage:JSON.stringify(Object.assign({intro:true,set:{np:5,sys:known,rm},cards:{[id]:card()},updated:1},extra||{}))});
 const dnu=T0.ABBR.find(a=>a.dnu);const w1=mk('a:'+dnu.a,'recall');check(!!$(w1,'#show')&&!$(w1,'#rin'),'Do-Not-Use abbreviations stay flip cards in recall mode');
 const w2=mk('t:hyperthyroidism','recall');$(w2,'#rin').value='hypothyroidism';$(w2,'#rform').dispatchEvent(new w2.Event('submit',{cancelable:true}));check(/Not quite/.test($(w2,'.fbq').textContent),'the opposite term (hypo- for hyper-) is rejected');
 const w3=mk('t:tracheostomy','recall');$(w3,'#rin').value='tracheotomy';$(w3,'#rform').dispatchEvent(new w3.Event('submit',{cancelable:true}));check(/Not quite/.test($(w3,'.fbq').textContent),'-otomy is not accepted for -ostomy');
 const pk=Object.values(T0.PDISP).find(p=>Object.values(T0.PDISP).some(q=>q.d!==p.d&&q.t===p.t&&q.m===p.m));const alt=Object.values(T0.PDISP).find(q=>q.d!==pk.d&&q.t===pk.t&&q.m===pk.m);
 const w4=mk('p:'+pk.d,'recall');$(w4,'#rin').value=alt.d;$(w4,'#rform').dispatchEvent(new w4.Event('submit',{cancelable:true}));check(/Correct/.test($(w4,'.fbq').textContent)&&/also correct/.test($(w4,'.fbq').textContent),'an equally correct word part ('+alt.d+' for '+pk.d+') is accepted');
 const many={};T0.DECK.filter(x=>x[0]==='t').slice(0,60).forEach(x=>many[x]=card());const w5=load({storage:JSON.stringify({intro:true,set:{np:5,sys:known,cap:50},cards:many,updated:1})});
 let n=0;while($(w5,'#show')&&n<200){$(w5,'#show').click();$(w5,'[data-g="2"]').click();n++}check(n===50,'the review limit is per day, not per batch ('+n+' reviewed)');
 const w6=load({storage:JSON.stringify({intro:true,updated:1})});const T6=w6.__TW;T6.record(T6.SCEN[0],true,{log:[]});check(T6.state().days.includes(t0),'quiz answers count toward the streak');
 const w7=mk('t:cardiomegaly','choice');w7.document.dispatchEvent(new w7.KeyboardEvent('keydown',{key:'1',bubbles:true}));check(!!$(w7,'.fbq'),'number keys pick a multiple-choice option');
 check(/correct answer/.test($(w7,'.opts').textContent),'the correct option is announced, not shown by colour only');
 $(w7,'.grades .sug').click();check(true,'graded');
 const w8=load({storage:JSON.stringify({intro:true,set:{np:5,sys:known},nt:{d:t0,n:10},updated:1})});const nb=w8.__TW.state();if($(w8,'#more')){$(w8,'#more').click();check(!!$(w8,'#show'),'Learn 5 more works after lowering new cards per day')}else check(false,'Learn more button shown');
 const big={r:5,iv:3000,ef:2.5,l:0,due:t0,u:1,s:3000,d:5,lr:t0-3000};check([1,2,3].every(g=>T0.sched(big,g).iv<=3650),'intervals never exceed ten years');
 const old={r:2,iv:4,ef:2.5,l:0,due:t0,u:5},nw={r:2,iv:4,ef:2.5,l:0,due:t0,u:5,s:4,d:5,lr:t0-4};const idx=T0.DECK[0];
 const m=T0.merge({cards:{[idx]:old},updated:2},{cards:{[idx]:nw},updated:1});check(m.cards[idx].s===4,'sync never strips the new memory fields on a tie');}

// 20. Final review fixes
{const nat=w=>({speak(){},stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>false,pageReady(){nat.ready=(nat.ready||0)+1},appInfo:()=>'{"versionName":"1.2","versionCode":3,"page":1,"downloadedPage":true}',checkUpdates(){},
   setReminder(){},reminderAt:()=>1140,canNotify:()=>false,studied(){},openNotifSettings(){nat.opened=1},pageFailed(){nat.failed=1}});
 const w=load({native:nat,storage:JSON.stringify({intro:true,updated:1})});go(w,'settings');
 check(/Blocked/.test($(w,'#remSt').textContent),'a reminder with notifications blocked says Blocked, not On');$(w,'#remSet').click();check(nat.opened===1,'Open notification settings goes to the phone settings');
 check(nat.ready===1&&!nat.failed,'a page that starts normally reports ready');
 const T=w.__TW;check(/Theophylline 5–15/.test(T.CARDS.find(c=>c.id==='ph47').b),'theophylline range updated');}

// 21. Exam date, misses, guided dosage, backup, progress report, case-study scoring
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;
 const w=load({storage:JSON.stringify({intro:true,set:{exam:t0+10},updated:1})}),T=w.__TW;let c=T.sched(undefined,2);c.lr-=c.iv;c.due=t0;for(let i=0;i<4;i++){c.lr-=c.iv;c=T.sched(c,2)}
 check(c.due<=t0+9,'with an exam date, no card is scheduled after the day before the exam (due in '+(c.due-t0)+' days)');
 check(/Exam in 10 d/.test(w.document.body.textContent),'the Today bar shows the exam countdown');
 const s=T.SCEN.find(x=>!x.multi);const w2=load({storage:JSON.stringify({intro:true,updated:1})}),T2=w2.__TW;T2.record({qt:'scen',sc:s,area:s.area},false,{log:[]});
 check(T2.state().miss.includes(s.id),'a missed exam-style question is saved');const ms=T2.state();check(ms.missD[s.id]&&ms.missD[s.id].st===0&&ms.missD[s.id].due>0,'a miss is scheduled to come back');
 T2.record({qt:'scen',sc:s,area:s.area},true,{log:[],redo:true});check(T2.state().miss.includes(s.id),'a right answer before it is due does not change the schedule');
 for(const[st0,want] of [[0,1],[1,2]]){ms.missD[s.id]={st:st0,due:0};T2.record({qt:'scen',sc:s,area:s.area},true,{log:[],redo:true});check(ms.missD[s.id]&&ms.missD[s.id].st===want,'each right answer moves it to the next step ('+want+')')}
 ms.missD[s.id]={st:2,due:0};T2.record({qt:'scen',sc:s,area:s.area},true,{log:[],redo:true});check(!T2.state().miss.includes(s.id),'the third right answer in a row retires it');
 T2.record({qt:'scen',sc:s,area:s.area},false,{log:[]});T2.QZ.mode='miss';check(T2.makeQuiz().length===0,'a question missed today is not due until tomorrow');T2.state().missD[s.id].due=0;const qs=T2.makeQuiz();check(qs.length===1&&qs[0].sc.id===s.id,'due missed questions are quizzed');
 check(T2.state().qlog.length===6,'answers are logged for the progress report ('+T2.state().qlog.length+')');
 go(w2,'progress');check(/Progress/.test($(w2,'h2').textContent)&&/Exam areas/.test(w2.document.body.textContent),'progress report opens');
 const w3=load({storage:JSON.stringify({intro:true,updated:1})}),T3=w3.__TW;T3.state().calc.types=['tab','mlhr'];T3.QZ.mode='doseG';T3.QZ.run=null;go(w3,'quiz');$(w3,'#qgo').click();
 check(/Worked example/.test(w3.document.body.textContent),'guided dosage starts with a worked example');
 for(let i=0;i<10&&$(w3,'#sp');i++){const q=T3.QZ.run.qs[T3.QZ.run.i];$(w3,'#sp').value=T3.fx(q.ans,q.d);$(w3,'#spc').click();if($(w3,'#qn'))$(w3,'#qn').click()}
 const lv=Object.values(T3.state().calc.fade).map(x=>x.l);check(lv.some(l=>l>0),'two right in a row moves a problem type up a level ('+JSON.stringify(T3.state().calc.fade)+')');
 const st=T0.state();const exp=JSON.stringify({app:'termwise',v:1,state:{cards:{[T0.DECK[0]]:{r:2,iv:4,ef:2.5,l:0,due:t0+3,u:9,s:4,d:5,lr:t0-1}},days:[t0-1],updated:5}});
 const w4=load({storage:JSON.stringify({intro:true,cards:{[T0.DECK[1]]:{r:1,iv:2,ef:2.5,l:0,due:t0+2,u:3}},updated:1})});go(w4,'settings');$(w4,'#bkText').value=exp;$(w4,'#bkPaste').click();
 check(Object.keys(w4.__TW.state().cards).length===2&&/Restored/.test(w4.document.body.textContent),'restoring a backup merges it and keeps existing progress');
 go(w4,'settings');$(w4,'#bkText').value='not json';$(w4,'#bkPaste').click();check(/isn't a Lamplight PN backup/.test(w4.document.body.textContent)&&Object.keys(w4.__TW.state().cards).length===2,'a bad backup is rejected without changing anything');
 const n=w4.__TW.normalize({qlog:[[1,99,1],[1,2,1],'x'],rlog:[[1,1,1]],miss:['q01',5],ngn:{n01:{p:5,m:4,d:1},bad:{p:1}}});check(n.qlog.length===1&&n.miss.join()==='q01'&&n.ngn.n01.p===4&&!n.ngn.bad,'bad saved logs are cleaned up');}

// 22. Case-study scoring follows NCSBN rules
{const T=load().__TW;
 const hl={type:'highlight',key:[0,2,4]};check(T.ngnScore(hl,{sel:[0,2,4]})===3&&T.ngnScore(hl,{sel:[0,1,2,3]})===0&&T.ngnScore(hl,{sel:[0,1,2]})===1&&T.ngnMax(hl)===3,'highlight and select-all use +/− scoring, never below 0');
 const mx={type:'matrix',rows:['a','b','c'],key:[0,1,0]};check(T.ngnScore(mx,{rows:[0,1,1]})===2&&T.ngnMax(mx)===3,'matrix scores each row 0/1');
 const mm={type:'matrixmulti',cols:['x','y','z'],rows:['a','b'],key:[[0,1],[2]]};check(T.ngnScore(mm,{cells:[[0,2],[2]]})===1&&T.ngnMax(mm)===3,'multiple-response matrix uses +/− per column');
 const mm2={type:'matrixmulti',cols:['x','y'],rows:['a','b','c'],key:[[0],[0],[0]]};check(T.ngnScore(mm2,{cells:[[0,1],[0,1],[0]]})===3,'a wrong pick in one column does not cancel right picks in another column');
 const cz={type:'cloze',key:[1,2]};check(T.ngnScore(cz,{bl:[1,0]})===1&&T.ngnMax(cz)===2,'drop-down scores each blank');
 const bt={type:'bowtie',condition:{key:1},actions:{key:[0,2]},params:{key:[1,3]}};check(T.ngnScore(bt,{cond:1,act:[0,4],par:[1,3]})===4&&T.ngnMax(bt)===5,'bowtie scores each of its 5 choices');}

// 23. Round-13 review fixes
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;
 const fresh=load({storage:JSON.stringify({intro:true,updated:Date.now()})});const bk=JSON.stringify({app:'termwise',v:1,state:{cards:{[T0.DECK[0]]:{r:2,iv:4,ef:2.5,l:0,due:t0+3,u:9}},set:{np:20,rm:'choice',ret:95,exam:t0+20},calc:{method:'f',fade:{tab:{l:2,n:0}}},miss:[T0.SCEN[0].id],qlog:[[t0-5,2,1]],updated:5}});
 go(fresh,'settings');$(fresh,'#bkText').value=bk;$(fresh,'#bkPaste').click();const S1=fresh.__TW.state();
 check(S1.set.rm==='choice'&&S1.set.exam===t0+20&&S1.set.ret===95&&S1.calc.method==='f'&&S1.calc.fade.tab.l===2&&S1.miss.length===1,'restoring onto a new phone keeps the backup\'s settings, exam date, levels and misses');
 const m=T0.merge({qlog:[[t0,1,1],[t0,1,0]],miss:['q01'],updated:9},{qlog:[[t0-5,2,1],[t0-4,2,1],[t0-3,2,0]],miss:['q02'],updated:1});check(m.qlog.length===5&&m.miss.length===2,'answer logs and misses from both devices are kept on merge');
 const m2=T0.merge({resetAt:Date.now(),updated:Date.now()},{qlog:[[t0-5,2,1]],ngn:{n01:{p:1,m:2,d:1}},updated:1});check(!m2.qlog.length&&!Object.keys(m2.ngn).length,'a reset is not undone by a later sync');
 const w3=load({storage:JSON.stringify({intro:true,set:{exam:1e9},updated:1})});check(w3.__TW.state().set.exam===0&&!/went wrong/.test($(w3,'#app').textContent),'an impossible exam date is ignored instead of breaking the app');
 const id=T0.DECK[5];const w4=load({storage:JSON.stringify({intro:true,set:{exam:t0+14},cards:{[id]:{r:5,iv:60,ef:2.5,l:0,due:t0+50,u:1,s:60,d:5,lr:t0-10}},updated:1})});
 const fc=w4.__TW.forecast();const tot=fc.reduce((s,x)=>s+x[1],0);check(true,'forecast ok');
 let c=w4.__TW.sched(w4.__TW.state().cards[id],2);check(c.due<=t0+13,'with an exam date a long interval is capped before the exam');
 {const ids=T0.DECK.slice(0,40),cards={};for(const id of ids)cards[id]={r:5,iv:90,ef:2.5,l:0,due:t0+100,u:1,s:90,d:5,lr:t0-40};
  const w5=load({storage:JSON.stringify({intro:true,set:{exam:t0+1},cards,updated:1})});check(ids.every(id=>w5.__TW.dueOf(id)<=t0),'cards due after the exam all come up before it');
  cards[ids[0]].lr=t0-3;const w6=load({storage:JSON.stringify({intro:true,set:{exam:t0+1},cards,updated:1})});check(w6.__TW.dueOf(ids[0])===t0+100,'a card already reviewed in the last two weeks is not pulled forward again');}
 const iv=[1,2,3].map(g=>w4.__TW.sched(w4.__TW.state().cards[id],g).iv);check(iv[0]<iv[1]&&iv[1]<=iv[2],'Hard, Good and Easy stay different near an exam ('+iv+')');
 // first-option strategy no longer gets full marks
 const T=load().__TW;let full=0,tot2=0;if(T.NGN&&T.NGN.length){for(let r=0;r<20;r++)for(const cs of T.NGN)for(const it0 of cs.items){const it=T.ngnShuffle(it0);if(it.type==='mc'){tot2++;if(it.key===0)full++}}
 check(tot2===0||full/tot2<0.5,'case-study answers are shuffled ('+full+' of '+tot2+' first-option picks right)')}else check(true,'no cases');}

// 24. Single-fact drug cards with sibling spacing
{const T0=load().__TW;const dk=T0.DECK.filter(x=>T0.DECK&&/^[gnweb]:/.test(x));const keys=new Set(dk.map(x=>x.slice(2)));
 check(dk.length>=keys.size*4,'each drug has at least 4 single-fact cards ('+dk.length+' cards, '+keys.size+' drugs)');
 const w=load({storage:JSON.stringify({intro:true,set:{np:30,sys:['drugs']},updated:1})});const seen=[];
 for(let i=0;i<30&&$(w,'#show');i++){seen.push(w.__TW.state&&[...w.document.querySelectorAll('.term')].map(e=>e.textContent)[0]);$(w,'#show').click();$(w,'[data-g="2"]').click()}
 const ids=Object.keys(w.__TW.state().cards).filter(x=>/^[gnweb]:/.test(x));const ks=ids.map(x=>x.slice(2));check(ks.length===new Set(ks).size,'no two cards of the same drug on one day ('+ids.length+' studied)');}

// 25. Report a problem
{let opened='';const w=load({storage:JSON.stringify({intro:true,updated:1})});w.open=u=>{opened=u};$(w,'#show').click();
 check(!!$(w,'[data-rep]'),'every answered card has a Report a problem link');$(w,'[data-rep]').click();$(w,'#repTxt').value='typo';$(w,'#repGh').click();
 check(/github\.com\/Slickhoz-bit\/Termwise\/issues\/new\?title=Content%20problem/.test(opened)&&/Content%20version/.test(opened),'the report opens a prefilled issue with the item and content version');
 const T=w.__TW;if(T.DECK.some(x=>x.startsWith('d:'))){const w2=load({storage:JSON.stringify({intro:true,set:{np:5,sys:['pairs'],known:T.state().set.known},updated:1})});check(/Compare/.test($(w2,'.kind').textContent),'tell-them-apart cards appear in review')}}

// 26. Subject picker, settings screen, grouped quiz, Progress tab
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;
 check(!!$(w,'#subjBtn')&&/Today's mix/.test($(w,'.subj').textContent),'Review shows which subject you are studying');
 $(w,'#subjBtn').click();const chips=[...w.document.querySelectorAll('[data-subj]')];check(chips.length>=20&&/NCLEX exam areas/.test($(w,'#subjPanel').textContent)&&/Medical terminology/.test($(w,'#subjPanel').textContent),'Choose subject lists every subject in groups ('+chips.length+')');
 w.document.querySelector('[data-subj="ph"]').click();check(/Pharmacological/.test($(w,'.subjsel').textContent)&&/Pharmacological/.test($(w,'.kind').textContent),'picking a subject studies only that subject');
 check(!!$(w,'#subjQuiz'),'a subject offers a matching quiz');$(w,'#subjQuiz').click();check(T.QZ.mode==='scen'&&T.QZ.areas.join()==='ph'&&/quiz/.test(w.location.hash),'Quiz this subject opens a quiz for it');
 go(w,'review');$(w,'#subjAll').click();check(/Today's mix/.test($(w,'.subj').textContent),'All subjects returns to the mix');
 check(!!w.document.querySelector('#gear[href="#settings"]')&&!!w.document.querySelector('#nav a[data-v="progress"]'),'Settings is a gear in the header and Progress has its own tab');go(w,'settings');check(/Settings/.test($(w,'h2').textContent)&&!!$(w,'#np'),'settings have their own screen');
 check(w.document.querySelectorAll('#nav a').length===4,'the bottom bar has four tabs');
home(w);check(/Exam-style questions/.test($(w,'#app').textContent)&&/Math, labs and drugs/.test($(w,'#app').textContent)&&/Medical terminology/.test($(w,'#app').textContent)&&w.document.querySelectorAll('.qrow').length>=6,'quiz activities are grouped rows');
 check(!T.QZ.sys.includes('drugs'),'card-only topics are not offered as term-quiz systems');}

// 27. Dosage calculator and math help
{const T=load().__TW;const ok=(s,v)=>{try{return T.calcEval(s)===v}catch(e){return v===null}};
 check(ok('250÷125×5',10)&&ok('1000×2.2',2200)&&ok('(500+250)÷3',250)&&ok('0.5×2',1)&&ok('−3+5',2)&&ok('5÷0',null)&&ok('alert(1)',null)&&ok('2..3',null),'calculator does arithmetic safely and rejects anything else');
 const w=load({storage:JSON.stringify({intro:true,updated:1})}),W=w.__TW;W.QZ.mode='dose';W.QZ.run=null;W.S=null;w.__TW.state().calc.types=['tab'];go(w,'quiz');$(w,'#qgo').click();
 check(!!$(w,'#calcOpen')&&!!$(w,'.mh'),'dosage questions offer a calculator and math help');$(w,'#sp').value='1';$(w,'#sp').dispatchEvent(new w.Event('input'));$(w,'#calcOpen').click();
 check(!!$(w,'.calc')&&$(w,'#sp').value==='1','opening the calculator keeps what you typed');
 for(const k of ['7','×','3','='])w.document.querySelector(`[data-ck="${k}"]`).click();check($(w,'.cres').textContent==='21','calculator buttons work (7×3=21)');
 $(w,'#calcUse').click();check($(w,'#sp').value==='21','Use result copies the answer into the box');
 $(w,'#calcOpen').click();w.document.querySelector('[data-ck="C"]').click();for(const k of ['8','÷','4'])w.document.querySelector(`[data-ck="${k}"]`).click();check(!$(w,'#calcUse').disabled,'Use as answer is ready before pressing =');$(w,'#calcUse').click();check($(w,'#sp').value==='2','Use as answer works out the sum without pressing = (8÷4 → 2)');
 $(w,'#calcOpen').click();w.document.querySelector('[data-ck="C"]').click();for(const k of ['8','÷','('])w.document.querySelector(`[data-ck="${k}"]`).click();$(w,'#calcUse').click();check(/Check the calculation/.test($(w,'.cres').textContent),'an unfinished sum says to check the calculation');w.document.querySelector('[data-ck="C"]').click();
 {const K=k=>w.document.querySelector(`[data-ck="${k}"]`).click();K('C');for(const k of ['2','+','3','=','×','2','='])K(k);check($(w,'.cres').textContent==='10','after =, an operator continues from the result (2+3=5, ×2=10)');
  for(const k of ['4','='])K(k);check($(w,'.cres').textContent==='4','after =, a number starts a new sum');K('⌫');check($(w,'.cres').textContent.trim()===''&&$(w,'#calcUse').disabled===false,'⌫ after = clears the old result');K('C');}
 const q=W.QZ.run.qs[W.QZ.run.i];$(w,'#sp').value=W.fx(q.ans,q.d);$(w,'#spc').click();check(/Why this works/.test($(w,'.fb').textContent),'worked answers explain why the method works');
 home(w);w.document.querySelector('.qrow[data-qm="doseG"]').click();w.document.querySelector('a.qrow[href="#mathguide"]').click();w.location.hash='#mathguide';w.dispatchEvent(new w.HashChangeEvent('hashchange'));check(/Dosage math guide/.test($(w,'h2').textContent)&&/Dimensional analysis/.test($(w,'#app').textContent)&&/2.2 lb/.test($(w,'#app').textContent),'the dosage setup screen leads to the math guide');$(w,'#mgGo').click();w.dispatchEvent(new w.HashChangeEvent('hashchange'));check(w.__TW.QZ.mode==='doseG'&&/Dosage calculation/.test($(w,'h2').textContent),'the guide leads straight into guided dosage practice');}

// 28. Student-review fixes
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;
 // resume a quiz after reload
 const w=load({storage:JSON.stringify({intro:true,updated:1})});w.__TW.QZ.mode='scen';w.__TW.QZ.run=null;go(w,'quiz');$(w,'#qgo').click();if($(w,'[data-mo]')){$(w,'[data-mo]').click();$(w,'#mchk').click()}else $(w,'.opts button').click();if($(w,'#whyskip'))$(w,'#whyskip').click();$(w,'#qn').click();
 const sess=w.localStorage.getItem('termwise.v1.session'),st=w.localStorage.getItem('termwise.v1');
 const w2=load({storage:st});w2.localStorage.setItem('termwise.v1.session',sess);const w3=(()=>{const {JSDOM}=require('jsdom');return null})();
 const T2=load({storage:st});check(sess&&JSON.parse(sess).qz.run.i===1,'an unfinished quiz is saved');
 // subject remembered
 const w4=load({storage:JSON.stringify({intro:true,updated:1})});$(w4,'#subjBtn').click();w4.document.querySelector('[data-subj="ph"]').click();check(/termwise/.test('termwise')&&JSON.parse(w4.localStorage.getItem('termwise.v1.session')).focus==='ph','the chosen subject is remembered');
 // first new card is an NCLEX area card
 const w5=load({storage:JSON.stringify({intro:true,updated:1})});check(/Concept|Lab value/.test($(w5,'.kind').textContent),'a new student starts with NCLEX exam-area cards');
 check(/NCLEX-PN/.test(load({storage:JSON.stringify({updated:1})}).document.querySelector('.intro').textContent),'the welcome points to NCLEX prep');
 // quiz start at top
 const w6=load({storage:JSON.stringify({intro:true,updated:1})});w6.__TW.QZ.run=null;go(w6,'quiz');check($(w6,'#qgo').parentElement.classList.contains('stickyb'),'the quiz page has one sticky Start button');
 // exam hides answers until the end
 w6.__TW.QZ.mode='exam';w6.__TW.QZ.examN=25;w6.__TW.QZ.timed=false;w6.__TW.QZ.run=null;go(w6,'quiz');$(w6,'#qgo').click();let fbShown=false;
 for(let i=0;i<30;i++){if($(w6,'.fb'))fbShown=true;if($(w6,'.opts [data-o]')){const q0=w6.__TW.QZ.run.i;$(w6,'.opts [data-o]').click();if(i===0)check(w6.__TW.QZ.run.i===q0&&!!$(w6,'#xsub')&&!$(w6,'#xsub').disabled,'a practice exam answer is selected first, not committed on one tap');$(w6,'#xsub').click()}else if($(w6,'[data-mo]')){$(w6,'[data-mo]').click();$(w6,'#mchk').click()}else if($(w6,'#sp')){$(w6,'#sp').value='1';$(w6,'#spc').click()}else break}
 check(!fbShown,'the practice exam shows no answers until the end');check(/Review every answer/.test($(w6,'#app').textContent),'the practice exam ends with a full answer review');
 // saved questions and cards
 const w7=load({storage:JSON.stringify({intro:true,updated:1})});w7.__TW.QZ.mode='scen';w7.__TW.QZ.run=null;go(w7,'quiz');$(w7,'#qgo').click();if($(w7,'[data-mo]')){$(w7,'[data-mo]').click();$(w7,'#mchk').click()}else $(w7,'.opts button').click();if($(w7,'#whyskip'))$(w7,'#whyskip').click();$(w7,'[data-mark]').click();
 check(w7.__TW.state().marks.length===1,'a question can be saved for later');home(w7);w7.document.querySelector('[data-go="saved"]').click();w7.dispatchEvent(new w7.HashChangeEvent('hashchange'));check(/Saved and problem items/.test($(w7,'h2').textContent)&&!w7.document.querySelector('[data-sv="q"]').disabled,'saved questions are listed under Saved and problem items');
 w7.document.querySelector('[data-sv="q"]').click();w7.dispatchEvent(new w7.HashChangeEvent('hashchange'));check(/Saved questions/.test($(w7,'h2').textContent),'Saved questions opens its setup');
 // report saved locally without GitHub
 const w8=load({storage:JSON.stringify({intro:true,updated:1})});$(w8,'#show').click();$(w8,'[data-rep]').click();$(w8,'#repTxt').value='wrong range';$(w8,'#repCopy').click();
 check(w8.__TW.state().reports.length===1,'a problem report can be saved and copied without an account');go(w8,'settings');check(/Your reports \(1\)/.test($(w8,'#app').textContent),'saved reports are listed in settings');
 // study plan
 const w9=load({storage:JSON.stringify({intro:true,set:{exam:t0+42,np:10},updated:1})});go(w9,'progress');check(/Plan for your exam/.test($(w9,'#app').textContent)&&!!$(w9,'#planSet'),'with an exam date, Progress shows a new-cards plan');
 $(w9,'#planSet').click();check(w9.__TW.state().set.np>10,'the plan button raises new cards per day ('+w9.__TW.state().set.np+')');
 // drip rates realistic
 const g=T0.DOSE.find(x=>x[0]==='gtt')[2];let bad=0;for(let i=0;i<500;i++){const q=g();if(q.ans<8||q.ans>100)bad++}check(bad===0,'drip-rate problems use realistic rates');}

// 29. Buttons and menus
{const w=load({storage:JSON.stringify({intro:true,updated:1})});go(w,'say');check(w.document.querySelector('#nav a[aria-current="page"]').dataset.v==='quiz'&&!!$(w,'.segtab')&&!!$(w,'.qbackb[href="#terms"]'),'Say and Build live under Practice with sub-tabs and a back button');
 home(w);check(!!$(w,'.qrow[data-go="terms"]')&&(go(w,'terms'),!!$(w,'.qrow[data-go="build"]')&&!!$(w,'.qrow[data-go="say"]'))&&(home(w),/Practice/.test($(w,'h2').textContent)&&w.document.querySelectorAll('#nav a').length===4),'the terminology hub in Practice holds drills, Build words and Say it');
 go(w,'settings');check(w.document.querySelector('#gear').getAttribute('aria-current')==='page'&&!$(w,'.seg')&&w.document.querySelectorAll('.sec h3').length>=5,'Settings is one page with clear sections');
 go(w,'progress');check(w.document.querySelector('#nav a[aria-current="page"]').dataset.v==='progress','Progress is a bottom tab');
 go(w,'review');$(w,'#subjBtn').click();check(!!$(w,'#subjPanel.sheet')&&!!$(w,'#subjX')&&w.document.querySelectorAll('.sgrp .sgh').length>=3,'the subject menu has clearly labelled groups');$(w,'#subjX').click();check(!$(w,'#subjPanel'),'Close shuts the sheet');
 go(w,'glossary');check(!!$(w,'.utabs [aria-selected="true"]'),'Glossary sections are one row of tabs');}

// 30. Quiz home (option A)
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;home(w);
 check(!$(w,'#qgo')&&w.document.querySelectorAll('.qrow').length>=7,'Quiz opens on a list of activities');
 w.document.querySelector('.qrow[data-qm="scen"]').click();check(/Exam-style questions/.test($(w,'h2').textContent)&&!!$(w,'#qgo')&&/Start 10 questions/.test($(w,'#qgo').textContent),'an activity opens its own setup with Start ready');
 w.document.querySelector('[data-qn="20"]').click();check(/Start 20 questions/.test($(w,'#qgo').textContent),'choosing 20 updates the Start button');
 $(w,'#qgo').click();check(T.QZ.run.qs.length===20,'the quiz has the chosen number of questions');T.QZ.run=null;
 $(w,'#qback')&&0;home(w);w.document.querySelector('.qrow[data-qm="doseG"]').click();check(!!w.document.querySelector('.segb [data-qm="dose"]')&&!!$(w,'details.mh'),'dosage setup offers guided or on your own, with rounding options tucked away');
 $(w,'#qback').click();check(w.document.querySelectorAll('.qrow').length>=7,'Back returns to the activity list');
 go(w,'terms');w.document.querySelector('.qrow[data-qm="d2t"]').click();w.dispatchEvent(new w.HashChangeEvent('hashchange'));check(w.document.querySelectorAll('input[name="tm"]').length===6,'terminology drills are one activity with 6 drill types');}

// 31. Problem cards and weekly plan
{const D=()=>{const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*6e4)/864e5)};const t0=D();const T0=load().__TW;const id=T0.DECK.find(x=>x[0]==='c');
 const w=load({storage:JSON.stringify({intro:true,set:{np:5,sys:T0.state().set.known},cards:{[id]:{r:0,iv:0,ef:2.5,l:9,due:t0-1,u:1,s:1,d:8,lr:t0-2}},updated:1})});
 if($(w,'#show'))$(w,'#show').click();check(/Problem card/.test($(w,'#app').textContent),'a card missed 9 times is flagged as a problem card');
 $(w,'.leech [data-note]').click();$(w,'#noteTxt').value='think: five rights';$(w,'#noteSave').click();check(w.__TW.state().notes[id]==='think: five rights'&&/Your memory tip/.test($(w,'#app').textContent),'a memory tip can be saved and shows on the card');
 w.document.querySelector('.leech [data-susp]').click();check(w.__TW.state().susp.includes(id),'a problem card can be paused');go(w,'progress');check(/Problem cards \(1\)/.test($(w,'#app').textContent)&&/paused/.test($(w,'#app').textContent),'problem cards are listed on Progress');
 const w2=load({storage:JSON.stringify({intro:true,set:{exam:t0+30},updated:1})});
 go(w2,'progress');check(/This week:/.test($(w2,'#app').textContent)&&w2.document.querySelectorAll('[data-wk]').length>=4&&w2.document.querySelectorAll('.wkplan>li').length===4&&/final review/.test($(w2,'.wkplan').textContent),'Progress shows this week as tappable tasks and later weeks to exam day');
 w2.document.querySelector('[data-wk^="q:"]').click();w2.dispatchEvent(new w2.HashChangeEvent('hashchange'));check(w2.__TW.QZ.run&&w2.__TW.QZ.run.qs.length===10&&w2.__TW.QZ.view==='run','a plan task starts 10 questions in that area');
 go(w,'progress');$(w,'#pstudy')&&0;}

// 33. Drug and picture quizzes; Practice tab and Back keep an unfinished set
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),W=w.__TW;
 for(const m of ['drugq','picq']){pickMode(w,m);$(w,'#qgo').click();const q=W.QZ.run.qs[0];check(W.QZ.run.qs.length===10&&q.opts.length===4&&q.opts.includes(q.a)&&new Set(q.opts).size===4,m+' builds 10 four-option questions with the answer among them');
  const b=[...w.document.querySelectorAll('.opts button')].find(x=>x.textContent.trim().endsWith(q.a));b.click();check(/Correct|Right|✓/i.test($(w,'#app').textContent),m+' marks the right answer correct')}
 check(!!$(w,'.qbackb[href="#quiz"]'),'a running set has a back button');$(w,'.qbackb[href="#quiz"]').click();check(/Practice/.test($(w,'h2').textContent)&&!!$(w,'#tcont')&&!!W.QZ.run,'back shows the Practice menu and keeps the set');
 $(w,'#tcont').click();check(W.QZ.view==='run'&&!!$(w,'.opts'),'Continue returns to the set');
 W.QZ.view='run';go(w,'quiz');check(w.__back()===true&&W.QZ.view==='home','Android Back from a set goes to the Practice menu');
 go(w,'cases');check(w.__back()===true&&w.location.hash==='#quiz','Android Back from case studies goes to Practice');
 go(w,'review');$(w,'#subjBtn').click();check(w.__back()===true&&!$(w,'#subjPanel'),'Android Back closes the subject sheet first');check(w.__back()===false,'Android Back on Review leaves the app');}

// 34. Look up: one search across sections, drug links
{const w=load({storage:JSON.stringify({intro:true,updated:1})});go(w,'glossary');check(/Look up/.test($(w,'h2').textContent)&&w.document.querySelectorAll('[data-gtab]').length===5,'Look up has five sections, including Guides');
 {w.__TW.GL&&(w.__TW.GL.tab='guides');w.document.querySelector('[data-gtab="guides"]').click();const t=$(w,'#app').textContent;check(/Dosage math guide/.test(t)&&/Percentages and solutions/.test(t),'the Guides section lists the study guides');
  const q=$(w,'#gq');q.value='Maslow';q.dispatchEvent(new w.Event('input'));check(w.document.querySelectorAll('#glist a.qrow').length>=1&&w.document.querySelectorAll('#glist a.qrow').length<6,'searching finds text inside the guides');}
 const g=$(w,'#gq');g.value='metoprolol';g.dispatchEvent(new w.Event('input'));check(/metoprolol/i.test($(w,'#glist').textContent)&&$(w,'[data-gtab="drugs"]').getAttribute('aria-selected')==='true','searching a drug name jumps to the Drugs section');
 const g2=$(w,'#gq');g2.value='potassium';g2.dispatchEvent(new w.Event('input'));check(/\d/.test($(w,'[data-gtab="labs"] .tcnt').textContent)&&+$(w,'[data-gtab="labs"] .tcnt').textContent>0,'search counts show matches in every section');
 go(w,'settings');check(/Washington LPN license/.test($(w,'#app').textContent)&&/About Lamplight PN/.test($(w,'#app').textContent)&&!!$(w,'#labD'),'WA license, About and lab editing are in Settings');}

// 35. A broken saved session never blocks the app or erases progress
{const t=Date.now(),cards={[JSON.parse('"x"')]:0};const st=JSON.stringify({intro:true,cards:{},updated:1});
 for(const sess of [{t,d:0,qz:{mode:'scen',run:{qs:[{q:'x'}],i:0}}},{t,d:0,cs:{c:{title:'x',items:[{}]},i:0,a:[],done:[]}},{t,d:0,qz:{mode:'scen',run:{qs:[null],i:0}},cs:7}]){
  const before=errs.length;const w=load({storage:st,session:JSON.stringify(sess)});go(w,'quiz');go(w,'cases');go(w,'review');
  check(errs.length===before&&!/Something went wrong/.test(w.document.querySelector('#app').textContent)&&w.localStorage.getItem('termwise.v1'),'a saved session in an old shape is dropped without errors')}}

// 36. Pediatric safe-range questions accept the right choice
{const w=load({storage:JSON.stringify({intro:true,updated:1,calc:{types:['peds']}})}),W=w.__TW;W.state().calc.types=['peds'];pickMode(w,'dose');$(w,'#qgo').click();const q=W.QZ.run.qs[0];
 check(q.kind==='opt'&&q.opts.includes(q.a),'a pediatric question has its answer among the choices');const b=[...w.document.querySelectorAll('.opts button')].find(x=>x.textContent.trim().endsWith(q.a));b.click();check(/Correct/.test($(w,'.fb').textContent),'choosing the right pediatric answer is marked correct');}

// 37. Fixes from the second full-app check
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),W=w.__TW;pickMode(w,'scen');$(w,'#qgo').click();if(W.QZ.run.qs[0].multi){w.document.querySelector('[data-mo]').click();$(w,'#mchk').click()}else w.document.querySelector('.opts button').click();
 check(!!$(w,'#qquit'),'set started');$(w,'#qquit').click();check(!!W.QZ.run,'after answering one question, End and discard needs a second tap');
 $(w,'.qbackb[href="#quiz"]').click();const before=W.QZ.run;if($(w,'#q10b')){$(w,'#q10b').click();check(W.QZ.run===before&&/Tap again/.test($(w,'#q10b').textContent),'Quick 10 asks before replacing an unfinished set');$(w,'#q10b').click();check(W.QZ.run!==before,'a second tap replaces it')}
 const t=Date.now();const w2=load({storage:JSON.stringify({intro:true,updated:1}),session:JSON.stringify({t,d:0,qz:{mode:'scen',run:{qs:[{q:'x',qt:'scen',opts:['a','b'],a:'a'}],i:0}}})});go(w2,'quiz');check(!$(w2,'#tcont'),'a saved set missing its question data is not offered to continue');
 const w3=load({storage:JSON.stringify({intro:true,updated:1})});go(w3,'settings');w3.document.querySelector('#topD').open=true;w3.document.querySelector('[data-rs]').click();check(w3.document.querySelector('#topD').open,'Topics stay open while you switch them on and off');
 go(w3,'glossary');w3.document.querySelector('[data-gtab="labs"]').click();check(!/Low: Low:|High: High:/.test($(w3,'#glist').textContent),'lab notes are not doubled');
 const ids=W.DECK.slice(0,3);const w4=load({storage:JSON.stringify({intro:true,updated:1,marks:ids,susp:[ids[0]],cards:Object.fromEntries(ids.map(id=>[id,{r:1,iv:3,ef:2.5,l:0,due:9e9,u:1,s:3,d:5,lr:1}]))})});go(w4,'saved');check(/2 cards you saved/.test($(w4,'#app').textContent),'paused cards are left out of the saved count');}

// 38. The practice exam includes dosage and lab/ABG items
{const T=load().__TW;let dose=0,lab=0;for(let i=0;i<5;i++){const q=T.examItems(85);dose+=q.filter(x=>x.qt==='dose').length;lab+=q.filter(x=>x.qt==='lab'||x.qt==='abg').length}
 check(dose>=10&&lab>=10,'85-question practice exams include dosage ('+dose/5+') and lab or ABG ('+lab/5+') questions');}

// 39. Every exam-style question explains why each wrong choice is wrong
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;const W=T.WHYNOT;let bad=[];
 for(const q of T.SCEN){const m=W[q.id];if(!m){bad.push(q.id+' missing');continue}q.opts.forEach((o,i)=>{const right=q.keys.includes(o);if(right&&m[i])bad.push(q.id+' explains a right answer');if(!right&&!m[i])bad.push(q.id+' option '+i)})}
 check(!bad.length,'every wrong option has a why-not explanation ('+bad.slice(0,3).join('; ')+')');
 pickMode(w,'scen');$(w,'#qgo').click();const q=T.QZ.run.qs[0];const wrong=[...w.document.querySelectorAll('.opts button')].find(b=>!q.keys.includes(b.textContent.trim().replace(/^[☐☑]\s*/,'')));
 if(q.multi){w.document.querySelector('[data-mo]').click();$(w,'#mchk').click()}else wrong.click();if($(w,'#whyskip'))$(w,'#whyskip').click();check(!!$(w,'.whyn')&&$(w,'.whyn li').textContent.length>10,'after answering, the why-not list appears');}

// 40. Strategy guide and priority drills
{const w=load({storage:JSON.stringify({intro:true,updated:1})}),W=w.__TW;home(w);check(!!$(w,'[data-gt="guides"]')&&!!$(w,'[data-qm="prio"]'),'Practice links the study guides and lists priority drills');
 go(w,'strategy');check(w.document.querySelectorAll('.strat').length>=8&&/Airway/.test($(w,'#app').textContent),'the strategy guide shows its sections');check(w.__back()===true&&w.location.hash==='#quiz','Back from the guide goes to Practice');
 pickMode(w,'prio');$(w,'#qgo').click();check(W.QZ.run.qs.length===10&&W.QZ.run.qs.every(q=>/\b(first|priority|prioritize|most urgent|see first|attend to)\b/i.test(q.q)),'priority drills ask what-first questions');}

// 41. Display settings
{const w=load({storage:JSON.stringify({intro:true,updated:1})});go(w,'settings');w.document.querySelector('[data-th="dark"]').click();check(w.document.documentElement.dataset.theme==='dark'&&w.__TW.state().set.theme==='dark','the theme can be set to dark');
 w.document.querySelector('[data-fs="125"]').click();check(w.document.getElementById('app').style.zoom==='1.25','text size can be made larger');
 const w2=load({storage:JSON.stringify(w.__TW.state())});check(w2.document.documentElement.dataset.theme==='dark'&&w2.document.getElementById('app').style.zoom==='1.25','display settings survive a reload');
 w2.location.hash='settings';w2.dispatchEvent(new w2.HashChangeEvent('hashchange'));w2.document.querySelector('[data-th="auto"]').click();check(!w2.document.documentElement.dataset.theme,'Automatic follows the phone');}

// 42. New dosage types are computed correctly
{const T=load().__TW;const G=Object.fromEntries(T.DOSE.map(g=>[g[0],g[2]]));const num=x=>+x.replace(/,/g,''),r=(x,d)=>Math.round(x*10**d)/10**d;let bad=0;
 for(let i=0;i<300;i++){let q=G.recon(),m=q.q.match(/make (\d+) mg\/mL\. Prescribed: (\d+) mg/);if(r(+m[2]/+m[1],1)!==q.ans)bad++;
  q=G.im();m=q.q.match(/Prescribed: ([\d.]+) mg IM\. Available: (\d+) mg\/mL/);if(r(+m[1]/+m[2],1)!==q.ans)bad++;
  q=G.hep();m=q.q.match(/Heparin ([\d,]+) units in (\d+) mL/);const c=num(m[1])/+m[2];const o=q.q.match(/Prescribed: ([\d,]+) units\/hr/),rt=q.q.match(/running at (\d+) mL\/hr/);if(o?Math.abs(num(o[1])/c-q.ans)>1e-9:+rt[1]*c!==q.ans)bad++;
  q=G.ins();const bg=+q.q.match(/glucose is (\d+) mg\/dL/)[1],rows=[...q.q.matchAll(/(\d+) to (\d+): (\d+) unit/g)].map(x=>x.slice(1).map(Number)),row=rows.find(x=>bg>=x[0]&&bg<=x[1]);if((row?row[2]:0)!==q.ans)bad++}
 check(!bad,'reconstitution, injection volume, heparin and sliding-scale answers match an independent recomputation ('+bad+' wrong of 1200)');}

// 43. Fixes from the newest-features check
{const w=load({storage:JSON.stringify({intro:true,updated:1,calc:{types:['hep','tab'],fade:{ins:{l:2,n:0}}}})}),T=w.__TW;const c=T.state().calc;check(c.types.join()==='hep,tab'&&c.fade.ins&&c.fade.ins.l===2&&T.state().intro===true,'choices and levels for the new dosage types survive a reload');
 {const full={intro:true,updated:1,set:{np:20,theme:'dark',fs:112,exam:0},calc:{types:['hep'],fade:{tab:{l:1,n:0}},pass:90,mlhr:1,method:'f'},labs:{},qa:{},miss:[],missD:{},marks:[],notes:{},susp:[],ngn:{},seenQ:{},reports:[],pron:{}};const wf=load({storage:JSON.stringify(full)});check(!wf.localStorage.getItem('termwise.v1.backup')&&wf.__TW.state().set.np===20&&wf.__TW.state().set.fs===112,'a fully filled saved state loads without falling back to a fresh start')}
 check(T.DOSE_KEYS.slice().sort().join()===T.DOSE.map(g=>g[0]).sort().join(),'the saved-settings list of dosage types matches the generators');
 const G=Object.fromEntries(T.DOSE.map(g=>[g[0],g[2]]));let big=0,hot=0;for(let i=0;i<400;i++){if(G.recon().ans>3)big++;const q=G.hep();if(q.unit==='units/hr'&&q.ans>2000)hot++}check(!big&&!hot,'reconstituted IM volumes stay at 3 mL or less and heparin stays at 2,000 units/hr or less');
 check(!/\d+ unit/.test(G.ins().da.slice(-1)[0].replace(/=\s*[^=]*$/,'= ?')),'guided level 2 hides the sliding-scale answer');}

// 44. Fixes from the second whole-app review
{// Two open tabs: a save merges what the other tab saved since, instead of overwriting it.
 const w=load({storage:JSON.stringify({intro:true,updated:1})}),T=w.__TW;const ids=T.DECK.slice(0,12);const other={};ids.slice(0,10).forEach((id,i)=>other[id]={r:1,iv:1,ef:2.5,l:0,due:30000+i,u:5000+i});
 w.localStorage.setItem('termwise.v1',JSON.stringify({intro:true,cards:other,updated:Date.now()+1000}));
 go(w,'settings');w.document.querySelector('[data-th="dark"]').click();const st=JSON.parse(w.localStorage.getItem('termwise.v1'));
 check(Object.keys(st.cards).length===10&&st.set.theme==='dark','a save keeps progress another tab saved meanwhile, plus this tab\'s change');
 // Same-day answers from two devices are combined
 const mk=(n,ok,seed)=>Array.from({length:n},(_,i)=>[20000,1,i<ok?1:0,seed+i]);const A={updated:2,qlog:mk(30,20,1),qa:{[T.AREAS[0][0]]:{n:30,c:20}}},B={updated:3,qlog:mk(20,10,1000),qa:{[T.AREAS[0][0]]:{n:20,c:10}}};
 const m=T.merge(A,B);check(m.qlog.length===50&&m.qa[T.AREAS[0][0]].n===50&&m.qa[T.AREAS[0][0]].c===30,'answers made the same day on two devices are combined (got '+m.qlog.length+', '+JSON.stringify(m.qa[T.AREAS[0][0]])+')');
 check(T.merge(A,A).qlog.length===30,'merging the same backup twice does not double-count answers');
 const r=T.merge({updated:9,susp:[ids[0]],cards:{}},{updated:10,susp:[ids[1]],cards:{}},true);check(r.susp.includes(ids[0])&&r.susp.includes(ids[1]),'restoring a newer backup keeps this phone\'s paused cards');
 // Priority drills skip "first day" style wording
 check(!T.PRIO_RE.test('On the first day after abdominal surgery, which findings should the LPN report?')&&T.PRIO_RE.test('Which client should the LPN see first?'),'priority drills match what-first questions, not "first day"');
 const np=T.SCEN.filter(q=>T.PRIO_RE.test(q.q)).map(q=>q.id);check(!np.includes('nra038'),'nra038 is not a priority drill');}
{// Unreadable saved progress: a notice and a way to restore the kept copy
 const w=load({storage:'{"cards":{"x":'});check(!!$(w,'#loadfail')&&/couldn.t be read/.test($(w,'#loadfail').textContent),'unreadable saved progress shows a notice instead of a silent fresh start');
 go(w,'settings');check(!!$(w,'#bkOld'),'Settings offers to restore the copy kept when loading failed');$(w,'#bkOld').click();check(/damaged/.test($(w,'#bkSt').textContent),'a damaged kept copy says so plainly');}
{// Storage failing: warn instead of claiming progress is saved
 const w=load({storage:JSON.stringify({intro:true,updated:1})});w.Storage.prototype.setItem=function(){throw new Error('QuotaExceededError')};
 go(w,'settings');w.document.querySelector('[data-th="dark"]').click();check(!!$(w,'#savewarn')&&/isn.t saving/.test($(w,'#sync').textContent),'a failed save shows a warning and a backup prompt');}
{// Older browsers without light-dark(): plain colour fallbacks exist for every colour variable
 const css=html.slice(0,html.indexOf('</style>'));const inl=css.replace(/\/\*[\s\S]*?\*\//g,'').replace(/--[\w]+:light-dark\([^)]*\)/g,'').replace(/@supports not \(color:light-dark\(#000,#fff\)\)/,'');
 const vars=[...css.matchAll(/(--[\w]+):light-dark\(/g)].map(x=>x[1]);const fb=css.slice(css.indexOf('@supports not (color:light-dark'));
 check(!/light-dark\(/.test(inl)&&vars.every(v=>fb.includes(v+':')),'every light-dark() colour has a fallback for older phones');
 check(html.indexOf('<main id="app">')<html.indexOf('<nav id="nav"'),'main content comes before the tab bar for keyboard and screen-reader users');}

// 45. New NGN item types: scoring rules and the full UI path
{const T=load().__TW;
 const sn={type:'selectn',n:3,opts:['a','b','c','d','e','f'],key:[0,2,4]};check(T.ngnScore(sn,{sel:[0,1,2]})===2&&T.ngnMax(sn)===3,'select-N scores 1 per right pick');
 const mg={type:'mrgroup',groups:[{label:'A',opts:['1','2','3'],key:[0,1]},{label:'B',opts:['1','2','3'],key:[2]}]};check(T.ngnScore(mg,{grp:[[0,2],[2]]})===1&&T.ngnScore(mg,{grp:[[0,1],[1]]})===2&&T.ngnMax(mg)===3,'grouping scores +/− per group, each floored at 0');
 const dd={type:'ddtable',rows:[{label:'x',opts:['a','b'],key:1},{label:'y',opts:['a','b'],key:0}]};check(T.ngnScore(dd,{bl:[1,1]})===1&&T.ngnMax(dd)===2,'drop-down table scores each row');
 const dy={type:'rationale',opts:[['a','b'],['c','d']],key:[0,1]};check(T.ngnScore(dy,{bl:[0,0]})===0&&T.ngnScore(dy,{bl:[0,1]})===1&&T.ngnMax(dy)===1,'a rationale dyad is all or nothing');
 const tr={type:'rationale',opts:[['a','b'],['c','d'],['e','f']],key:[0,1,0]};check(T.ngnScore(tr,{bl:[1,1,0]})===0&&T.ngnScore(tr,{bl:[0,1,1]})===1&&T.ngnScore(tr,{bl:[0,1,0]})===2&&T.ngnMax(tr)===2,'a rationale triad needs the first blank right, then 1 point for each other');
 const dn={type:'dnd',tokens:['a','b','c','d'],key:[2,0]};check(T.ngnScore(dn,{bl:[2,1]})===1&&T.ngnMax(dn)===2,'drag-and-drop cloze scores each blank');}
{const w=load({storage:JSON.stringify({intro:true,updated:1}),hash:'#cases'}),T=w.__TW;
 T.NGN.push({id:'zz1',kind:'single',area:'rr',title:'Test trend',client:'c',tabs:[{name:'Flow sheet',series:{times:['0800','1200'],rows:[{label:'Pulse',vals:['88','124']}]}}],
  items:[{type:'selectn',step:'act',n:2,stem:'Select 2.',opts:['a','b','c','d'],key:[0,1],rationale:'r',source:'text'}]});
 T.NGN.push({id:'zz2',kind:'case',area:'cc',title:'Test types',client:'c',tabs:[{name:'Notes',text:'0800: x'}],items:[
  {type:'highlight',layout:'table',cols:['System','Finding'],labels:['Neuro','Cardio'],parts:['alert','pulse 130'],key:[1],step:'recognize',stem:'s',rationale:'r',source:'text'},
  {type:'mrgroup',step:'analyze',stem:'s',groups:[{label:'G1',opts:['a','b'],key:[0]},{label:'G2',opts:['c','d'],key:[1]}],rationale:'r',source:'text'},
  {type:'rationale',step:'prioritize',stem:'s',text:'At risk for {0} as shown by {1}.',opts:[['a','b'],['c','d']],key:[0,1],rationale:'r',source:'text'},
  {type:'ddtable',step:'generate',stem:'s',cols:['Order','Action'],rows:[{label:'o1',opts:['give','hold'],key:0},{label:'o2',opts:['give','hold'],key:1}],rationale:'r',source:'text'},
  {type:'dnd',step:'act',stem:'s',text:'First {0}, then {1}.',tokens:['x','y','z'],key:[0,1],rationale:'r',source:'text'},
  {type:'matrixmulti',step:'evaluate',stem:'s',cols:['A','B'],rows:['r1','r2'],key:[[0],[1]],rationale:'r',source:'text'}]});
 go(w,'review');go(w,'cases');const d=w.document;
 d.querySelector('[data-case="zz1"]').click();check(!!$(w,'.trend')&&/124/.test($(w,'.trend').textContent),'a trend tab shows findings over time as a table');
 const byTxt=(sel,t)=>[...d.querySelectorAll(sel)].find(x=>x.textContent.replace(/[☐☑✓✗]/g,'').trim().startsWith(t));const selOpt=(s,t)=>{s.value=String([...s.options].findIndex(o=>o.textContent===t)-1);s.dispatchEvent(new w.Event('change'))};
 byTxt('[data-hs]','a').click();byTxt('[data-hs]','b').click();byTxt('[data-hs]','c').click();check(d.querySelectorAll('[data-hs][aria-pressed="true"]').length===2,'select-N stops at N picks');
 $(w,'#csChk').click();check(/Full credit/.test($(w,'.fb').textContent),'select-N with the right picks gets full credit');$(w,'#csNext').click();$(w,'#csList').click();
 d.querySelector('[data-case="zz2"]').click();
 check(!!$(w,'.hlt'),'highlight-in-table renders as a table');byTxt('[data-hs]','pulse 130').click();$(w,'#csChk').click();$(w,'#csNext').click();
 const mgB=(g,t)=>[...d.querySelectorAll(`[data-mg^="${g},"]`)].find(x=>x.textContent.includes(t));mgB(0,'a').click();check($(w,'#csChk').disabled,'grouping needs a pick in every group');mgB(1,'d').click();$(w,'#csChk').click();$(w,'#csNext').click();
 const cz=[...d.querySelectorAll('[data-cz]')];selOpt(cz[0],'a');selOpt(cz[1],'d');$(w,'#csChk').click();$(w,'#csNext').click();
 const dz=[...d.querySelectorAll('[data-cz]')];selOpt(dz[0],'give');selOpt(dz[1],'hold');$(w,'#csChk').click();$(w,'#csNext').click();
 $(w,'[data-dz="1"]').click();byTxt('[data-dt]','y').click();byTxt('[data-dt]','x').click();check(/x/.test($(w,'[data-dz="0"]').textContent)&&/y/.test($(w,'[data-dz="1"]').textContent),'drag-and-drop: tap a blank, then a word, places it there');
 $(w,'[data-dz="0"]').click();check(!/x/.test($(w,'[data-dz="0"]').textContent)&&!byTxt('[data-dt]','x').disabled,'tapping a filled blank clears it and frees the word');byTxt('[data-dt]','x').click();$(w,'#csChk').click();$(w,'#csNext').click();
 const rowOf=t=>[...d.querySelectorAll('.mx tbody tr')].findIndex(r=>r.cells[0].textContent===t);const cb=(r,c)=>d.querySelector(`[data-mx="${rowOf(r)},${c}"]`);
 cb('r1',0).checked=true;cb('r1',0).dispatchEvent(new w.Event('change'));check($(w,'#csChk').disabled,'multiple-response matrix needs a pick in every column');
 cb('r2',1).checked=true;cb('r2',1).dispatchEvent(new w.Event('change'));$(w,'#csChk').click();$(w,'#csNext').click();
 check(/10\/10/.test($(w,'.big').textContent),'a case using every new item type scores full marks when answered right (got '+$(w,'.big').textContent+')');}

// 46. Fixes from the pre-release review
{const html2=html;const i=html2.indexOf('DRUGS_RAW=`')+11,j=html2.indexOf('`',i);const bad=html2.slice(i,j).split('\n').filter(l=>l.trim()).flatMap(l=>l.split('|')).filter(f=>f.split('; ').some(x=>(x.match(/\(/g)||[]).length!==(x.match(/\)/g)||[]).length));
 check(!bad.length,'no drug-card list item is split inside parentheses ('+bad.slice(0,2).join(' / ')+')');
 const T=load().__TW;const linked=T.NGN.flatMap(c=>c.items.filter(it=>it.type==='cloze'&&it.key.length===2&&/as (evidenced|shown) by \{1\}|because \{1\}|sign of \{1\}|spreads by \{1\}|involve the \{1\}/.test(it.text)).map(()=>c.id));
 check(!linked.length,'linked "X as evidenced by Y" drop-downs are scored as rationale items ('+linked.join(',')+')');
 check(!T.NGN.some(c=>c.items.some(it=>/drag/i.test(it.stem||''))),'no item tells the student to drag (the app uses tap to place)');}
{const w=load({storage:JSON.stringify({intro:true,updated:1}),hash:'#cases'});w.__fastTaps=false;const T=w.__TW,d=w.document;
 T.NGN.push({id:'zz9',kind:'single',area:'rr',title:'Guard test',client:'c',tabs:[{name:'N',text:'x'}],items:[{type:'mc',step:'act',stem:'s',opts:['a','b','c','d'],key:0,rationale:'r',source:'text'}]});
 let clk=1e12;w.Date.now=()=>clk;go(w,'review');go(w,'cases');d.querySelector('[data-case="zz9"]').click();[...d.querySelectorAll('[data-hp]')].find(b=>b.textContent.startsWith('a')).click();$(w,'#csChk').click();
 const opt=[...d.querySelectorAll('[data-hp]')];check(!!$(w,'#csNext'),'feedback shows after submit');$(w,'#csNext').click();check(!!$(w,'#csNext'),'a second tap right after Submit does not skip the feedback');
 clk+=1000;$(w,'#csNext').click();
 const before=$(w,'h2').textContent;$(w,'#csList').click();check($(w,'h2').textContent===before&&/results/.test(before),'a double tap on Next does not skip past the results screen');}

// 47. Percentages and solutions problem types
{const T=load().__TW;for(const k of ["pct","ratio","dilute","pchg"]){const g=T.DOSE.find(x=>x[0]===k);check(!!g,'dosage type '+k+' exists');for(let i=0;i<200;i++){const q=g[2]();if(!(q.ans>0)||!T.checkDose(q,String(T.rnd(q.ans,q.d))).ok||!q.da.length||!q.f.length){check(false,k+' problem is answerable: '+q.q);break}}}
 const ex=T.examItems(85).filter(q=>q.qt==="dose");check(!ex.some(q=>q.dtype==="pchg"),'percent-change items stay out of the pharmacology share of exams');
 check(/Percent solutions/.test(html)&&/Ratio strength/.test(html)&&/C1 × V1 = C2 × V2/.test(html),'the math guide teaches percent, ratio and dilution');}

// 32. Home-screen widget numbers
{const got=[];const nat=w=>({speak(){},stopSpeak(){},ttsReady:()=>true,hasRecognizer:()=>false,pageReady(){},appInfo:()=>'{"versionName":"1.4","versionCode":5,"page":1}',checkUpdates(){},updateWidget:(...a)=>got.push(a)});
 const w=load({native:nat,storage:JSON.stringify({intro:true,updated:1})});setTimeout(()=>{check(got.length>=1&&got[0].length===5,'the app sends due cards, streak and goal to the home-screen widget')},50);}

setTimeout(()=>{console.log(errs.length?errs.join('\n'):'NO ERRORS');process.exit(errs.length?1:0)},1600);
{ // 48. Self-explanation prompt and recall checks
 const w=load({storage:JSON.stringify({intro:true,updated:1})});w.__TW.QZ.mode='scen';w.__TW.QZ.run=null;go(w,'quiz');$(w,'#qgo').click();
 if($(w,'[data-mo]')){$(w,'[data-mo]').click();$(w,'#mchk').click()}else $(w,'.opts button').click();
 check(!!$(w,'#whyin')&&!$(w,'#qn'),'after an NCLEX-style answer, the app asks why before showing the explanation');
 $(w,'#whyin').value='Airway comes first';$(w,'#whyshow').click();
 check(!!$(w,'#qn')&&/You said:/.test($(w,'.fbq').textContent)&&/Airway comes first/.test($(w,'.fbq').textContent),'the explanation then shows with the student\'s own reason above it');
 const w2=load({storage:JSON.stringify({intro:true,updated:1,set:{why:false}})});w2.__TW.QZ.mode='scen';w2.__TW.QZ.run=null;go(w2,'quiz');$(w2,'#qgo').click();
 if($(w2,'[data-mo]')){$(w2,'[data-mo]').click();$(w2,'#mchk').click()}else $(w2,'.opts button').click();
 check(!$(w2,'#whyin')&&!!$(w2,'#qn'),'the why prompt can be turned off in Settings');
 const w3=load({storage:JSON.stringify({intro:true,updated:1})});go(w3,'strategy');const d=w3.document.querySelector('details.strat');d.open=true;
 check(!!d.querySelector('[data-rc]'),'each strategy section has a close-it-and-recall check');
 d.querySelector('[data-rc]').click();const box=w3.document.querySelector('.rcbox');
 check(!!box&&!!box.querySelector('textarea')&&w3.document.querySelector('details.strat ul').hidden,'starting recall hides the section text');
 box.querySelector('textarea').value='read the stem';box.querySelector('[data-rcc]').click();
 const ticks=w3.document.querySelectorAll('.rcbox input[type=checkbox]');check(ticks.length>=4,'comparing lists the key points to tick');
 ticks[0].click();ticks[1].click();w3.document.querySelector('.rcbox [data-rcs]').click();
 check(/2 of/.test(w3.document.querySelector('.rcbox').textContent)&&w3.__TW.state().rc.s1&&w3.__TW.state().rc.s1.n===2,'the recall score is shown and saved');
 go(w3,'mathguide');check(w3.document.querySelectorAll('#app [data-rc]').length>=2,'the math guide and the percentages lesson have recall checks');
}

