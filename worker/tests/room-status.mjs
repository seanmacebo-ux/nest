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
    assert.equal(d.querySelectorAll('.room-item').length,items.length,'One section per item, including mixed statuses');
    assert.equal(d.querySelectorAll('[data-fragment]').length,0,'No split item sections');
    const rendered=[...d.querySelectorAll('[data-item]')];
    assert.deepEqual(rendered.map(c=>c.dataset.item).sort(),Array.from(items,it=>it.id).sort(),'Each item id appears exactly once');
    const counts=M.summary(d.body.dataset.room).counts;
    for(const [status] of M.statuses) {
      const group=d.querySelector('.status-group[data-status='+status+']');
      assert.equal(group.querySelector('.status-count').textContent,'· '+counts[status],'Header count matches shared room summary');
      assert.equal([...group.querySelectorAll('[data-item]')].filter(c=>!items.find(it=>it.id===c.dataset.item).ref).length,counts[status],'Section counts owned items; references are counted in their source room');
    }
    for(const card of rendered) {
      const it=items.find(it=>it.id===card.dataset.item), status=M.status(it);
      assert.equal(card.closest('.status-group').dataset.status,status,'Item in its projected status section');
      const chip=[...d.querySelectorAll('#jump a')].find(a=>a.hash.slice(1)===M.slug(it.name));
      assert.equal(chip.dataset.status,status,'Chip dot uses item status');
      assert.equal(chip.querySelector('.jump-name').textContent,card.querySelector('.item-name, .bl b').textContent.replace(/:$/,''),'Chip and heading share a name');
      if(!it.o?.length)continue;
      const active=Array.from(it.o).filter(o=>M.optionStatus(it,o)!=='reject');
      active.sort((a,b)=>(a.pick?0:M.optionStatus(it,a)==='considering'?1:2)-(b.pick?0:M.optionStatus(it,b)==='considering'?1:2));
      assert.deepEqual([...card.querySelectorAll(':scope > .opts > [data-dk]')].map(o=>o.dataset.dk),active.map(o=>M.optionKey(it,o)),'Top pick, considering, then remaining options');
      assert.equal(!!card.querySelector('[data-cmp]:not([hidden])'),active.length>=2,'Compare requires two non-rejected options');
      const toggle=card.querySelector('.option-toggle'), opts=card.querySelector(':scope > .opts');
      assert.equal(toggle.hidden,active.length<=3);
      if(active.length>3&&toggle.getAttribute('aria-expanded')!=='true')assert.equal(toggle.textContent,'Show '+(active.length-3)+' more options');
      assert.equal(toggle.getAttribute('aria-controls'),opts.id);
      const shown=[...opts.children].filter(o=>!o.hidden);
      assert.equal(shown.length,toggle.getAttribute('aria-expanded')==='true'?active.length:Math.min(3,active.length));
      if(active.length>3) {
        const before=toggle.getAttribute('aria-expanded');
        toggle.click();
        assert.notEqual(toggle.getAttribute('aria-expanded'),before);
        assert.equal([...opts.children].filter(o=>!o.hidden).length,before==='true'?3:active.length);
        w.dispatchEvent(new w.Event('nest:sync'));
        assert.equal(toggle.getAttribute('aria-expanded'),before==='true'?'false':'true','Sync preserves expansion');
        toggle.click();
      }
    }
    assert.equal(d.querySelectorAll('#jump a').length,items.length,'One navigation link per item');
    assert.deepEqual([...d.querySelectorAll('#jump a')].map(a=>a.hash.slice(1)),Array.from(items,it=>M.slug(it.name)),'Chip order stays in canonical data order after status changes');
    assert.equal(d.querySelectorAll('.item-status').length,0,'No repeated item status');
    const ids=[...d.querySelectorAll('[id]')].map(e=>e.id);
    assert.equal(new Set(ids).size,ids.length,'Unique anchors');
    for(const opt of d.querySelectorAll('[data-dk]')) {
      const it=items.find(it=>(it.o||[]).some(o=>M.optionKey(it,o)===opt.dataset.dk));
      const o=it.o.find(o=>M.optionKey(it,o)===opt.dataset.dk), status=M.optionStatus(it,o);
      assert.equal(opt.querySelectorAll('.status-label').length,1,'One option status');
      assert.equal(opt.querySelector('.option-status').textContent,status==='reject'?'✕ Rejected':M.label(status));
      assert.equal(opt.closest('[data-item]').dataset.item,it.id,'Option stays with its item');
      assert.equal(!!opt.closest('.rejected'),status==='reject','Only rejected options tucked away');
      if(status==='reject')assert.equal(opt.hidden,false,'Rejected options remain reachable inside their disclosure');
      assert.equal(opt.classList.contains('is-consider'),status==='considering','Decision paint agrees');
    }
    for(const filter of ['need','considering','bought','all']) {
      d.querySelector('[data-filter='+filter+']').click();
      for(const card of rendered) {
        const it=items.find(it=>it.id===card.dataset.item), hidden=filter!=='all'&&M.status(it)!==filter;
        assert.equal(card.hidden,hidden,'Filter uses item status');
        const chip=[...d.querySelectorAll('#jump a')].find(a=>a.hash.slice(1)===M.slug(it.name));
        assert.equal(chip.hidden,hidden,'Chip filter agrees with item');
      }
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
  assert.equal(link.hidden,true,'Need filter hides a considering item, including its Need options');
  assert.equal(d.getElementById(link.hash.slice(1)).closest('.status-group').dataset.status,'considering');
  d.querySelector('[data-filter=considering]').click();
  assert.equal(link.hidden,false,'Considering filter exposes the whole item');
  d.querySelector('[data-filter=all]').click();
  choices[M.optionKey(it,options[1])]={status:'decided',paid:true};change();
  for(const o of options)choices[M.optionKey(it,o)]='reject';change();
  choices[M.optionKey(it,options[0])]='';change();
  for(const o of options)choices[M.optionKey(it,o)]='';change();
  // Use actual Consider and undo handlers, rather than just injecting choices.
  const option=[...d.querySelectorAll('[data-dk]')].find(e=>e.dataset.dk===M.optionKey(it,options[0]));
  option.querySelector('[data-dv=consider]').click();verify();
  assert.equal(option.querySelector('[data-dv=consider]').textContent,'Considering ✓ (tap to undo)');
  option.querySelector('[data-dv=consider]').click();verify();
  w.dispatchEvent(new w.Event('nest:sync'));verify();
  // Mark two initially-Need items in reverse data order, then buy both.
  const pair=Array.from(items).filter(x=>!x.ref&&x.o?.length&&M.status(x)==='need').slice(0,2).reverse();
  for(const status of ['considering','bought'])for(const target of pair) {
    const opt=[...d.querySelectorAll('[data-dk]')].find(e=>e.dataset.dk===M.optionKey(target,target.o[0]));
    opt.querySelector('[data-dv='+ (status==='considering'?'consider':'bought') +']').click();
    assert.equal(d.querySelector('.status-group[data-status='+status+'] [data-item]').dataset.item,target.id,'Most recently changed item is first');
    verify();
  }
  await Promise.resolve();
  dom.window.close();
}
console.log('Offline room status checks passed: six rooms, mixed statuses, unique options/anchors, filters, legacy purchases, reject/undo, sync, compact Add rows and copy.');
