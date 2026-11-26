// A single projection of room data and saved choices; legacy records stay intact.
(() => {
  const statuses=[['need','🔎 Need'],['considering','🤔 Considering'],['bought','🧾 Bought']];
  const id=(room,name)=>room+'|'+name;
  const slug=t=>t.split(/[,(]/)[0].trim().toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const number=p=>Number((String(p).replace(/,/g,'').match(/\d+(?:\.\d+)?/)||['0'])[0]);
  const money=n=>'R'+n.toLocaleString('en-ZA',{maximumFractionDigits:2}).replace(/\s/g,',');
  const items=[...NEED,...MAYBE].flatMap(g=>g.items.map(it=>({...it,room:g.g,id:id(g.g,it.name)})));
  for(const it of items.filter(it=>it.ref)) {
    const source=items.find(x=>x.name===it.ref);it.o=source.o;it.source=source;
  }
  for(const [room,rows] of Object.entries(BOUGHT)) for(const html of rows) {
    const el=document.createElement('div');el.innerHTML=html;
    const name=el.querySelector('b').textContent.replace(/:$/,'');
    const dateNote=name==='Laptop'?'Paid 2 Nov. Arrived 5 Nov.':name==='Ring light + tripod'?'Already owned; date and price not recorded.':'';
    if(dateNote) { el.querySelector('small').textContent+=' '+dateNote; }
    items.push({room,name,id:id(room,name),boughtHTML:el.innerHTML,price:el.querySelector('.pr').textContent,detail:el.querySelector('.tx').textContent});
  }
  // Historical notes are kept on their current item, not duplicated as extra purchases.
  const noteNames=['Bed base or frame, Queen XL','Mattress','TV','Fridge','Washer','Coffee table','TV stand','Couch','Laptop'];
  DECISION_NOTES.forEach((note,i)=>{const it=items.find(x=>x.name===noteNames[i]);if(it)it.history=note;});
  // WiFi has a service and checklist rather than product alternatives. Historical
  // ISP comparisons stay on its page; they are not additional purchases.
  items.push(...WIFI_ITEMS.map(it=>({...it,room:'WiFi',href:'wifi.html',id:id('WiFi',it.name)})));
  const choices=()=>window.NEST?NEST._get('nest_decide',{}):JSON.parse(localStorage.getItem('nest_decide')||'{}');
  const optionKey=(it,o)=>{const source=it.source||it;return source.room+'|'+source.name+'|'+o.n;};
  const choiceState=(value,evidence)=>NEST.choiceState(value,evidence);
  const optionState=(key,fallback,evidence)=>choiceState(choices()[key]??fallback??'',evidence);
  function status(it) {
    if(it.source)return status(it.source);
    if(it.boughtHTML)return 'bought';
    if(it.paid||it.delivered)return 'bought';
    if(it.tick)return window.NEST?.isTicked(it.tick)?'bought':'need';
    const states=(it.o||[]).map(o=>optionStatus(it,o));
    if(states.includes('bought')||it.fixedStatus==='bought')return 'bought';
    if(states.includes('considering')||choiceState(it.fixedStatus,it)==='consider')return 'considering';
    return 'need';
  }
  function optionStatus(it,o) {
    const state=optionState(optionKey(it,o),o.st??(o.pick&&['Coffee table','Fridge','Washer'].includes(it.name)?'consider':''),{...it,...o});
    return state==='bought'?'bought':state==='reject'?'reject':state==='consider'?'considering':'need';
  }
  const price=it=>it.source?price(it.source):number(it.price || ((it.o||[]).find(o=>optionStatus(it,o)==='bought')||(it.o||[]).find(o=>o.pick)||(it.o||[]).length===1&&it.o[0]||{}).p);
  function totals(list) {
    return {total:list.reduce((n,x)=>n+price(x),0),monthly:list.reduce((n,x)=>n+(x.monthly||0),0),unpriced:list.filter(x=>!price(x)&&!x.monthly&&!x.tick).length};
  }
  function totalText(list) {
    const t=totals(list);
    return (t.total?money(t.total):t.unpriced?'Prices not recorded':'No one-off cost recorded')+(t.monthly?' + '+money(t.monthly)+'/month':'')+(t.unpriced?' · '+t.unpriced+' unpriced':'');
  }
  function summary(room) {
    const mine=items.filter(x=>!x.ref&&(!room||x.room===room)), counts=Object.fromEntries(statuses.map(([key])=>[key,mine.filter(x=>status(x)===key).length]));
    return {counts,toGo:mine.filter(x=>status(x)!=='bought').reduce((n,x)=>n+price(x),0),spent:mine.filter(x=>status(x)==='bought').reduce((n,x)=>n+price(x),0),unpriced:mine.filter(x=>!x.ref&&status(x)!=='bought'&&!price(x)&&!x.tick).length};
  }
  // Transition ranks cover remote/legacy changes; saved timestamps survive reloads.
  const previous=new Map(items.map(it=>[it.id,status(it)])), changed=new Map();
  let sequence=Date.now(), tapped=null;
  const ordered=list=>{
    const saved=choices();
    const rank=it=>{
      const current=status(it);
      if(!['considering','bought'].includes(current))return 0;
      const stamps=(it.o||[]).filter(o=>optionStatus(it,o)===current).map(o=>Number(saved[optionKey(it,o)]?.changedAt)||0);
      return Math.max(0,...stamps)||(changed.get(it.id)||0);
    };
    return list.map(it=>({it,rank:rank(it)})).sort((a,b)=>b.rank-a.rank).map(x=>x.it);
  };
  document.addEventListener('click',e=>{
    tapped=e.target.closest?.('[data-item]') ? e.target : null;
    // A microtask can run between native capture and bubble listeners.
    setTimeout(()=>{tapped=null;},0);
  },true);
  function preserve() {
    const cards=[...document.querySelectorAll('[data-item]')];
    const target=tapped?.closest('[data-dk]')||tapped?.closest('[data-item]')||cards.find(c=>c.getBoundingClientRect().bottom>150&&!c.hidden);
    tapped=null;
    const top=target?.getBoundingClientRect().top, y=window.scrollY;
    const item=target?.closest('[data-item]'), itemTop=item?.getBoundingClientRect().top;
    const next=cards.slice(cards.indexOf(item)+1).find(c=>!c.hidden), nextTop=next?.getBoundingClientRect().top;
    Promise.resolve().then(()=>{
      const find=(key,value)=>[...document.querySelectorAll('['+key+']')].find(c=>c.getAttribute(key)===value&&c.getClientRects().length);
      const anchor=target?.dataset.dk?find('data-dk',target.dataset.dk):null;
      const card=item&&find('data-item',item.dataset.item), fallback=next&&find('data-item',next.dataset.item);
      const node=anchor||card||fallback, before=anchor?top:card?itemTop:nextTop;
      if(node)window.scrollBy({top:node.getBoundingClientRect().top-before,behavior:'instant'});
      else if(target)window.scrollTo({top:y,behavior:'instant'});
    });
    for(const it of items) {
      const current=status(it);
      if(previous.get(it.id)!==current)changed.set(it.id,sequence=Math.max(Date.now(),sequence+1));
      previous.set(it.id,current);
    }
  }
  window.addEventListener('nest:choices',preserve);
  window.addEventListener('nest:sync',preserve);
  window.NEST_ITEMS={ordered,items,statuses,id,slug,number,money,status,price,summary,totals,totalText,choiceState,optionState,optionKey,optionStatus,label:key=>statuses.find(x=>x[0]===key)?.[1],forRoom:room=>items.filter(x=>x.room===room)};
})();
