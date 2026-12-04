// Data validation + click through every tab. Usage: node smoke.js ../index.html
const {JSDOM}=require('jsdom');const fs=require('fs');
const html=fs.readFileSync(process.argv[2]||'../index.html','utf8');
const errs=[];
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://x.test/',pretendToBeVisual:true,beforeParse(w){w.scrollTo=()=>{};w.addEventListener('error',e=>errs.push('page error: '+e.message))}});
const w=dom.window,d=w.document,T=w.__TW;
if(!T){console.log('no test hook');process.exit(1)}
// ---- data ----
const used=new Set(),words=new Set();
for(const t of T.TERMS){
  if(words.has(t.w))errs.push('duplicate term '+t.w);words.add(t.w);
  if(!t.def||!t.pron)errs.push('missing def/pron '+t.w);
  const caps=t.pron.split('-').filter(x=>x===x.toUpperCase());if(caps.length!==1)errs.push('stress must be exactly one capitalised syllable: '+t.pron);
  if(t.whole)continue;
  for(const x of t.segs){if(x.v)continue;if(!T.PART[x.k])errs.push('missing part '+x.k+' in '+t.w);else used.add(x.k)}
}
for(const k in T.PART)if(!used.has(k))errs.push('unused part '+k);
for(const a of T.ABBR)if(!a.a||!a.m)errs.push('bad abbreviation '+JSON.stringify(a));
if(T.ABBR.filter(a=>a.dnu).length!==9)errs.push('Do Not Use list should have 9 entries (6 items, MS split 3 ways)');
for(const p of T.PLUR)if(!p.s||!p.p||!p.r)errs.push('bad plural '+JSON.stringify(p));
const cid=new Set();for(const c of T.CARDS){if(cid.has(c.id))errs.push('duplicate card id '+c.id);cid.add(c.id);if(!c.f||!c.b)errs.push('empty card '+c.id);if(!T.SRC[c.src])errs.push('card '+c.id+' has unknown source '+c.src);if(!T.DECK.includes('c:'+c.id))errs.push('card not in deck '+c.id)}
for(const q of T.SCEN){if(cid.has(q.id))errs.push('duplicate id '+q.id);cid.add(q.id);if(q.opts.length<3)errs.push('too few options '+q.id);if(!q.keys.every(k=>q.opts.includes(k)))errs.push('answer missing '+q.id);if(new Set(q.opts).size!==q.opts.length)errs.push('duplicate options '+q.id);if(!q.why)errs.push('no rationale '+q.id);if(!T.SRC[q.src])errs.push('unknown source '+q.id)}
console.log('concept cards',T.CARDS.length,'scenarios',T.SCEN.length);
console.log('terms',T.TERMS.length,'parts',Object.keys(T.PART).length,'abbr',T.ABBR.length,'plurals',T.PLUR.length,'deck',T.DECK.length);
// ---- UI ----
const click=s=>{const e=d.querySelector(s);if(!e)throw new Error('no element '+s);e.click()};
const go=h=>{w.location.hash=h;w.dispatchEvent(new w.HashChangeEvent('hashchange'))};
try{
  click('#introOk');
  for(let i=0;i<14;i++){if(d.querySelector('#show')){click('#show');click('[data-g="'+(i%4)+'"]')}}
  console.log('review ok, learned',d.querySelector('#stSeen').textContent);
  go('build');click('[data-term]');click('[data-part]');click('[data-bm="make"]');click('[data-pk="0"]');click('#chk');
  go('quiz');for(const m of ['scen','exam','dose','labs','abg','d2t','t2d','part','spell','abbr','plural','drugq','picq','prio']){w.__TW.QZ.mode=m;w.__TW.QZ.view='setup';w.__TW.QZ.run=null;go('review');go('quiz');click('#qgo');
    for(let i=0;i<90;i++){if(d.querySelector('[data-mo]')){click('[data-mo]');click('#mchk')}else if(d.querySelector('[data-o]')){click('[data-o]');if(d.querySelector('#xsub'))click('#xsub')}else if(d.querySelector('#sp')){d.querySelector('#sp').value=d.querySelector('#sp').inputMode==='decimal'?'1':'x';click('#spc')}else break;if(d.querySelector('#whyskip'))click('#whyskip');if(d.querySelector('#qn'))click('#qn');if(d.querySelector('.big'))break}
    const big=d.querySelector('.big');if(!big)errs.push('quiz '+m+' did not finish');console.log(m,big&&big.textContent);if(d.querySelector('#qadd'))click('#qadd');click('#qnew')}
  go('say');click('#sg');click('#sb');click('#sn');
  go('glossary');const g=d.querySelector('#gq');g.value='kidney';g.dispatchEvent(new w.Event('input'));console.log('glossary kidney rows',d.querySelectorAll('#glist li').length);
  for(const t of ['abbr','drugs','labs','terms'])click('[data-gtab="'+t+'"]');
  go('review');if(!d.querySelector('.card'))errs.push('review has no card');
}catch(e){errs.push(e.stack)}
setTimeout(()=>{console.log(errs.length?errs.join('\n'):'NO ERRORS');process.exit(errs.length?1:0)},300);
