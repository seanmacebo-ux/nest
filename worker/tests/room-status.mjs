// Offline DOM checks; JSDOM_MODULE can select an existing jsdom installation.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const {JSDOM}=await import(process.env.JSDOM_MODULE || 'jsdom');
const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
for(const room of ['lounge','bedroom','kitchen','bathroom','office','water']) {
  const html=read(room+'.html');
  assert.doesNotMatch(html,/maybe-wrap|bought-sec|Spent in this room|✅ Bought|TVs, monitors, anything|Towels, mats, anything/);
  const dom=new JSDOM(html,{url:'https://nest.test/'+room+'.html',runScripts:'outside-only'});
  const w=dom.window, d=w.document, errors=[];
  w.addEventListener('error',e=>errors.push(e.error));
  w.fetch=async()=>({ok:false});w.setInterval=()=>0;w.setTimeout=()=>0;
  w.matchMedia=()=>({matches:true});w.requestAnimationFrame=()=>0;
  w.ResizeObserver=class {observe(){}};
  w.HTMLElement.prototype.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
  const style=d.createElement('style');style.textContent=read('rooms.css');d.head.append(style);
  // jsdom has no pseudo-element layout; inspect the CSS override that removes
  // the legacy badge, alongside the live DOM status checks below.
  const badgeRule=[...style.sheet.cssRules].find(rule=>rule.selectorText?.includes('.opt.is-consider::before'));
  assert.equal(badgeRule.style.content,'none');
  assert.equal(badgeRule.style.display,'none');
  const run=script=>vm.runInContext(read(script),dom.getInternalVMContext());
  run('nest.js');
  const choices={};w.NEST._get=()=>choices;w.NEST._set=(_,v)=>Object.assign(choices,v);
  for(const script of ['room-data.js','item-status.js','decide.js','rooms.js','room-jump.js'])run(script);
  w.DECIDE.wire();
  const M=w.NEST_ITEMS, items=M.forRoom(d.body.dataset.room);
  const expected=items.reduce((n,it)=>n+(it.o||[]).length,0);
  function verify() {
    assert.equal(d.querySelectorAll('[data-dk]').length,expected,room+' options conserved');
    assert.equal(new Set([...d.querySelectorAll('[data-dk]')].map(e=>e.dataset.dk)).size,expected);
    assert.equal(d.querySelectorAll('[data-item]').length,items.length,'One canonical item');
    assert.equal(d.querySelectorAll('#jump a').length,items.length,'One navigation link per item');
    assert.equal(d.querySelectorAll('.item-status').length,0,'No repeated item status');
    const ids=[...d.querySelectorAll('[id]')].map(e=>e.id);
    assert.equal(new Set(ids).size,ids.length,'Unique anchors');
    for(const opt of d.querySelectorAll('[data-dk]')) {
      const it=items.find(it=>(it.o||[]).some(o=>M.optionKey(it,o)===opt.dataset.dk));
      const o=it.o.find(o=>M.optionKey(it,o)===opt.dataset.dk), status=M.optionStatus(it,o);
      assert.equal(opt.querySelectorAll('.status-label').length,1,'One option status');
      assert.equal(opt.querySelector('.option-status').textContent,status==='reject'?'✕ Rejected':M.label(status));
      if(status!=='reject')assert.equal(opt.closest('.status-group').dataset.status,status,'Option in matching section');
      assert.equal(opt.classList.contains('is-consider'),status==='considering','Decision paint agrees');
    }
    const bought=d.querySelector('.status-group[data-status=bought]');
    assert.equal(bought.hidden,bought.dataset.empty==='true','Empty Bought hidden');
    assert.deepEqual(errors,[]);
  }
  verify();
  assert.equal(d.querySelector('.addbox summary small'),null,'Compact Add row');
  if(room==='lounge') {
    const card=d.querySelector('[data-item="Lounge|Anti-tip straps"]');
    assert.match(card.textContent,/No options picked yet\./);
    assert.equal(card.querySelector('[data-done]').textContent,'🧾 Mark Bought');
    assert.equal(card.querySelector('[data-more]').textContent,'🔎 Find options');
  }
  if(room==='water') {
    const aqua=[...d.querySelectorAll('[data-dk]')].find(e=>e.dataset.dk.includes('Aquamine'));
    assert.equal(aqua.querySelector('.opr').textContent,'No price listed');
  }
  // Exercise mixed-status categories, all-rejected, paid legacy records, and sync.
  const it=items.find(it=>!it.ref&&it.o?.length>1), options=it.o;
  const change=()=>{w.dispatchEvent(new w.Event('nest:choices'));w.DECIDE.wire();verify();};
  for(const o of options)choices[M.optionKey(it,o)]='';
  choices[M.optionKey(it,options[0])]='consider';change();
  d.querySelector('[data-filter=need]').click();
  const link=[...d.querySelectorAll('#jump a')].find(a=>a.textContent.includes(it.name.split(/[,(]/)[0].trim()));
  assert.equal(link.hidden,false,'Need filter exposes mixed item');
  assert.equal(d.getElementById(link.hash.slice(1)).closest('.status-group').dataset.status,'need');
  d.querySelector('[data-filter=all]').click();
  choices[M.optionKey(it,options[1])]={status:'decided',paid:true};change();
  for(const o of options)choices[M.optionKey(it,o)]='reject';change();
  for(const o of options)choices[M.optionKey(it,o)]='';change();
  // Use actual Consider and undo handlers, rather than just injecting choices.
  const option=[...d.querySelectorAll('[data-dk]')].find(e=>e.dataset.dk===M.optionKey(it,options[0]));
  option.querySelector('[data-dv=consider]').click();verify();
  option.querySelector('[data-dv=consider]').click();verify();
  w.dispatchEvent(new w.Event('nest:sync'));verify();
  dom.window.close();
}
console.log('Offline room status checks passed: six rooms, mixed statuses, unique options/anchors, filters, legacy purchases, reject/undo, sync, compact Add rows and copy.');
