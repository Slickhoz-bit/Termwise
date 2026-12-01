// Drives every case study in a page (default /tmp/scratch.html) to the end, answering with the first options.
const {JSDOM}=require('jsdom');const fs=require('fs');const html=fs.readFileSync(process.argv[2]||'/tmp/scratch.html','utf8');const errs=[];
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://x.test/#cases',pretendToBeVisual:true,beforeParse(w){w.scrollTo=()=>{};w.__fastTaps=true;w.addEventListener('error',e=>errs.push(e.message));w.localStorage.setItem('termwise.v1','{"intro":true}')}});
const w=dom.window,d=w.document,$=s=>d.querySelector(s);
console.log('list cases',d.querySelectorAll('[data-case]').length);
for(const b of [...d.querySelectorAll('[data-case]')].map(b=>b.dataset.case)){d.querySelector(`[data-case="${b}"]`).click();let n=0,stuck=false;
 while($('#csChk')||$('#csNext')){if($('#csNext')){$('#csNext').click();continue}
  const nm=(d.querySelector('#app').textContent.match(/(\d+) of (\d+) chosen/)||[]);const nSel=nm[2]?+nm[2]:2;
  [...d.querySelectorAll('[data-hs]')].slice(0,nSel).forEach(x=>d.querySelector(`[data-hs="${x.dataset.hs}"]`).click());
  [...new Set([...d.querySelectorAll('[data-mg]')].map(x=>x.dataset.mg.split(',')[0]))].forEach(g=>d.querySelector(`[data-mg="${g},0"]`).click());
  while(d.querySelector('[data-dt]:not([disabled])')&&d.querySelector('#csChk')&&d.querySelector('#csChk').disabled)d.querySelector('[data-dt]:not([disabled])').click();
  if($('[data-hp]'))$('[data-hp]').click();
  const rows=new Set(),cols=new Set();d.querySelectorAll('[data-mx]').forEach(x=>{const[r,c]=x.dataset.mx.split(',');if(!rows.has(r)||(x.type==='checkbox'&&!cols.has(c))){rows.add(r);cols.add(c);x.checked=true;x.dispatchEvent(new w.Event('change'))}});
  d.querySelectorAll('[data-cz]').forEach(s=>{s.value='0';s.dispatchEvent(new w.Event('change'))});
  for(const g of ['cond','act','par']){const ks=[...d.querySelectorAll(`[data-bt^="${g},"]`)].map(x=>x.dataset.bt);(g==='cond'?ks.slice(0,1):ks.slice(0,2)).forEach(k=>d.querySelector(`[data-bt="${k}"]`).click())}
  if($('#csChk').disabled){console.log('STUCK',b,$('.kind').textContent);stuck=true;break}
  $('#csChk').click();n++}
 console.log(b,'answered',n,'|',$('h2').textContent,$('.big')&&$('.big').textContent);if($('#csList'))$('#csList').click();else{$('#csQuit').click()}}
const T=w.__TW;console.log('drug cards',T.DECK.filter(x=>x[0]==='g'||x[0]==='n').length,'state ngn',JSON.stringify(T.state().ngn).slice(0,120));
w.location.hash='#glossary';w.dispatchEvent(new w.HashChangeEvent('hashchange'));d.querySelector('[data-gtab="drugs"]').click();console.log('glossary drugs',d.querySelectorAll('#glist li').length,'errors',errs);
