const {JSDOM}=require('jsdom');
const fs=require('fs');const html=fs.readFileSync(process.argv[2],'utf8');
const errs=[];
const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://x.test/',beforeParse(w){w.scrollTo=()=>{};w.addEventListener('error',e=>errs.push(e.message))}});
const w=dom.window,d=w.document;
// data validation
const src=html.match(/const PARTS_RAW=`([\s\S]*?)`;/)[1];const P={};src.split('\n').forEach(l=>{const a=l.split('|');if(a.length!==4)errs.push('bad part '+l);P[a[0]]=a});
const T=html.match(/const TERMS_RAW=`([\s\S]*?)`;/)[1].split('\n');
T.forEach(l=>{const a=l.split('|');if(a.length!==4)errs.push('bad term '+l);a[1].split('.').forEach(s=>{if(!['o','e','i'].includes(s)&&!P[s])errs.push('missing part '+s+' in '+a[1])});
 const syl=a[3].split('-').filter(x=>x===x.toUpperCase());if(syl.length!==1)errs.push('stress '+a[3])});
const used=new Set(T.flatMap(l=>l.split('|')[1].split('.')));Object.keys(P).forEach(k=>{if(!used.has(k))errs.push('unused part '+k)});
console.log('terms',T.length,'parts',Object.keys(P).length);
const click=s=>{const e=d.querySelector(s);if(!e)throw new Error('no '+s);e.click()};
const go=h=>{w.location.hash=h;w.dispatchEvent(new w.HashChangeEvent('hashchange'))};
try{
 click('#show');click('[data-g="2"]');for(let i=0;i<12;i++){if(d.querySelector('#show')){click('#show');click('[data-g="'+(i%4)+'"]')}}
 console.log('review ok, due',d.querySelector('#stSeen').textContent,'learned');
 go('build');click('[data-term]');click('[data-part]');click('[data-bm="make"]');click('[data-pk="0"]');click('#chk');console.log('build:',d.querySelector('#bfb').textContent.slice(0,60));
 go('quiz');for(const m of ['d2t','t2d','part','spell']){click('[data-qm="'+m+'"]');click('#qgo');for(let i=0;i<10;i++){if(d.querySelector('[data-o]'))click('[data-o]');else if(d.querySelector('#sp')){d.querySelector('#sp').value='x';click('#spc')}else break;click('#qn')}console.log(m,d.querySelector('.big')&&d.querySelector('.big').textContent);if(d.querySelector('#qadd'))click('#qadd');click('#qnew')}
 go('say');click('#sg');click('#sb');click('#sn');console.log('say ok');
 go('glossary');const g=d.querySelector('#gq');g.value='kidney';g.dispatchEvent(new w.Event('input'));console.log('gloss rows',d.querySelectorAll('.list li').length);
 go('review');console.log('review again', !!d.querySelector('.card'));
}catch(e){errs.push(e.stack)}
setTimeout(()=>{console.log(errs.length?errs.join('\n'):'NO ERRORS');process.exit()},300);
