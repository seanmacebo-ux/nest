// Offline regressions against built assets: real projection and summary renderers.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const text=html=>html.replace(/<[^>]+>/g,'');
const choices={},ticks={},listeners={},clicks={},nodes={};
const element=()=>({innerHTML:'',dataset:{},addEventListener(name,fn){this.handler=fn;},querySelector(selector){
  const tag=selector==='b'?'b':selector==='small'?'small':'span';
  const cls=selector.startsWith('.')?'[^>]*class="'+selector.slice(1)+'"[^>]*':'[^>]*';
  const match=this.innerHTML.match(new RegExp('<'+tag+cls+'>([\\s\\S]*?)</'+tag+'>'));
  return {textContent:text(match?.[1]||'')};
}});
const document={addEventListener:(name,fn)=>clicks[name]=fn,body:{dataset:{overview:'overview'}},activeElement:null,
  createElement:element,getElementById:id=>nodes[id]??=element(),querySelector:()=>null,querySelectorAll:()=>[]};
const NEST={_get:()=>choices,isTicked:id=>!!ticks[id]};
const ctx={setTimeout:()=>0,navigator:{},document,NEST,location:{search:''},URLSearchParams,localStorage:{getItem:()=>null},fetch:async()=>({ok:false}),Event,
  window:{NEST,addEventListener:(name,fn)=>listeners[name]=fn}};
vm.createContext(ctx);
vm.runInContext(read('nest.js'),ctx);
ctx.window.NEST._get=NEST._get;ctx.window.NEST.isTicked=NEST.isTicked;ctx.NEST=ctx.window.NEST;
vm.runInContext(read('room-data.js')+read('item-status.js'),ctx);
ctx.NEST_ITEMS=ctx.window.NEST_ITEMS;
const preserve= listeners['nest:choices'], capture=clicks.click;
const M=ctx.NEST_ITEMS,canonical=M.items.filter(x=>!x.ref);
const item=name=>M.items.find(x=>x.name===name);
assert.deepEqual(JSON.parse(JSON.stringify(M.summary('Office + streaming').counts)),{need:5,considering:4,bought:2});
for(const name of ['Gaming keyboard','Gaming mouse']) {
 const it=item(name);assert.equal(M.status(it),'need');assert.equal(it.o.filter(o=>o.pick).length,1);
 assert.ok(it.o.every(o=>o.c==='26 Nov'&&o.n&&o.p&&o.s&&o.u&&o.w&&o.t));
}
assert.equal(item('Gaming keyboard').o.length,6);assert.equal(item('Gaming mouse').o.length,4);
const desk=item('Desk(s) for both of you').o.find(o=>o.pick);
assert.equal(desk.p,'R3,647');assert.equal(desk.img,'img/p/d340c614fc.webp');
assert.match(desk.w,/2 desks \+ corner piece/);assert.match(desk.w,/products\/axa-150cm-desk/);assert.match(desk.w,/products\/desks-axa-desk-connection/);
assert.deepEqual(JSON.parse(JSON.stringify(M.summary().counts)),{need:19,considering:15,bought:13});
assert.equal(M.totals(canonical.filter(x=>x.name==='Coffee table')).total,1609);
assert.equal(M.status(item('Coffee table')),'considering');
assert.deepEqual(JSON.parse(JSON.stringify(M.summary('Bathroom').counts)),{need:0,considering:2,bought:0});
for(const name of ['Fridge','Washing machine'])assert.equal(M.status(item(name)),'bought',name);
for(const name of ['TV','TV stand','Couch','Mattress','Pillows','Duvet inner','Fitted sheet','Bedroom fan','Laptop','Ring light + tripod','Evotel fibre 120/120'])assert.equal(M.status(item(name)),'bought',name);
assert.equal(item('Bedding'),undefined,'Bought bedding is not also an outstanding category');
assert.deepEqual(JSON.parse(JSON.stringify(M.summary('Bedroom').counts)),{need:3,considering:3,bought:5});
for(const name of ['Pillows','Duvet inner','Fitted sheet'])assert.equal(M.forRoom('Bedroom').filter(x=>x.name===name).length,1);
assert.equal(M.summary('Bedroom').spent,6362);
assert.equal(item('Confirm fibre network'),undefined);assert.equal(item('Mini UPS for router'),undefined);
assert.equal(M.price(item('TV stand')),1103.19);
const ref=M.items.find(x=>x.ref);
assert.equal(M.price(ref),M.price(ref.source));assert.equal(M.status(ref),M.status(ref.source));
assert.equal(Object.values(M.summary('Water').counts).reduce((a,b)=>a+b,0),2);
const mic=item('Streaming mic'), key=M.optionKey(mic,mic.o[0]);
choices[key]='consider';assert.equal(M.status(mic),'considering');
choices[key]='reject'; // remaining considered options keep this item Considering
assert.equal(M.optionStatus(mic,mic.o[0]),'reject');delete choices[key];
for(const task of M.forRoom('WiFi').filter(x=>x.tick)) {
 assert.equal(M.status(task),'need');ticks[task.tick]=1;assert.equal(M.status(task),'bought');delete ticks[task.tick];
}
// Legacy local or synced choices retain all fields while projecting into three statuses.
const coffee=item('Coffee table'), coffeeKey=M.optionKey(coffee,coffee.o[0]);
for(const [saved,expected] of [['decided','considering'],[{status:'decided',paid:true,notes:'receipt'},'bought'],[{v:'decided',delivered:true,notes:'delivery'},'bought']]) {
 choices[coffeeKey]=saved;const before=JSON.stringify(choices);
 assert.equal(M.status(coffee),expected);assert.equal(M.optionStatus(coffee,coffee.o[0]),expected);
 assert.equal(JSON.stringify(choices),before);
}
delete choices[coffeeKey];
assert.equal(M.status({fixedStatus:'decided',paid:true}),'bought');
assert.equal(M.status({fixedStatus:'decided',delivered:true}),'bought');
assert.equal(M.status({fixedStatus:'decided',name:'Fridge',o:[{n:'x',pick:1}]}),'considering');
assert.equal(M.status({name:'No options'}),'need');
const recommended={room:'Fixture',name:'Coffee table',o:[{n:'Top',p:'R10',pick:1}]};
assert.equal(M.status(recommended),'considering');
choices[M.optionKey(recommended,recommended.o[0])]='reject';assert.equal(M.status(recommended),'need');
delete choices[M.optionKey(recommended,recommended.o[0])];
recommended.o.push({n:'Paid alternative',p:'R20'});
choices[M.optionKey(recommended,recommended.o[1])]={status:'decided',paid:true};
assert.equal(M.status(recommended),'bought');assert.equal(M.price(recommended),20);
delete choices[M.optionKey(recommended,recommended.o[1])];
assert.equal(new Set(canonical.map(x=>x.id)).size,canonical.length);
assert.equal(Object.values(M.summary().counts).reduce((a,b)=>a+b,0),canonical.length);
vm.runInContext(read('overview.js'),ctx);await new Promise(resolve=>setTimeout(resolve,0));
assert.doesNotMatch(nodes['views-switcher'].innerHTML,/How this works/);
assert.match(nodes['status-legend'].innerHTML,/<details class="status-help"><summary>How this works<\/summary>/);
assert.match(nodes['status-legend'].innerHTML,/Need<\/span> →/);
assert.doesNotMatch(nodes['views-switcher'].innerHTML,/Decided|data-view="decided"/);
assert.equal((nodes['views-switcher'].innerHTML.match(/<button /g)||[]).length,4);
for(const name of ['Coffee table']) {
 const card=nodes.overview.innerHTML.split('<article ').find(html=>html.includes('data-item="'+item(name).id+'"'));
 assert.match(card,/data-status="considering"/);assert.match(card,/class="top-pick">⭐ Top pick/);
}
// Old deep links resolve to Considering, rather than an empty removed view.
ctx.location.search='?view=decided';vm.runInContext(read('overview.js'),ctx);await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(nodes.overview.dataset.activeView,'considering');ctx.location.search='';
for(const view of ['need','considering','bought','all']) {
 // Exercise the actual switch handler and renderer.
 nodes['views-switcher'].handler({target:{closest:()=>({dataset:{view}})}});
 const expected=canonical.filter(x=>view==='all'||M.status(x)===view);
 const ids=Array.from(nodes.overview.innerHTML.matchAll(/class="summary-item" data-item="([^"]+)"/g),m=>m[1]);
 assert.deepEqual(ids.sort(),Array.from(expected,x=>x.id.replace(/&/g,'&amp;')).sort());
 assert.match(nodes.overview.innerHTML,new RegExp('data-view-total="'+M.totals(expected).total+'"'));
}
// Recent-first placement is shared by rooms and the real Overview renderer.
for(const state of ['consider','bought']) {
 const pair=['Gaming mouse','Gaming keyboard'].map(item);
 for(const [i,it] of pair.entries()) {
  choices[M.optionKey(it,it.o[0])]={v:state,changedAt:100+i};
  const status=state==='consider'?'considering':'bought';
  assert.equal(M.ordered(M.forRoom(it.room)).filter(x=>M.status(x)===status)[0].id,it.id,'Room placement is recent first');
  nodes['views-switcher'].handler({target:{closest:()=>({dataset:{view:status}})}});
  const office=nodes.overview.innerHTML.split('data-view-room="Office + streaming"')[1];
  assert.ok(office.indexOf('data-item="'+it.id+'"')<office.indexOf('data-item="'+pair[0].id+'"')||i===0,'Overview placement is recent first within room');
  assert.deepEqual([...nodes['views-switcher'].innerHTML.matchAll(/data-view="([^"]+)"/g)].map(m=>m[1]),['considering','need','bought','all'],'View pill order stays fixed');
 }
}
for(const it of ['Gaming mouse','Gaming keyboard'].map(item))delete choices[M.optionKey(it,it.o[0])];
// Shopping uses the same canonical inventory, grouped by status.
document.body.dataset.overview='shopping';vm.runInContext(read('overview.js'),ctx);await new Promise(resolve=>setTimeout(resolve,0));
assert.equal((nodes.overview.innerHTML.match(/class="summary-item shopping-item"/g)||[]).length,canonical.length);
assert.equal(nodes['status-legend'].innerHTML,'','Shopping headings already explain statuses');
for(const status of ['need','considering','bought'])assert.match(nodes.overview.innerHTML,new RegExp(M.label(status)+' · '+M.summary().counts[status]));
vm.runInContext(read('item-surfaces.js'),ctx);
for(const [status,n] of Object.entries(M.summary().counts))assert.ok(nodes['home-inventory'].innerHTML.includes(n+' '+M.label(status)));
assert.equal((nodes['wifi-inventory'].innerHTML.match(/data-item=/g)||[]).length,4);
assert.match(nodes['wifi-inventory'].innerHTML,/3 Need<\/span> · <span[^>]+>0 Considering<\/span> · <span[^>]+>1 Bought/);
console.log('Inventory regressions passed: legacy choice migration, Top picks, purchased/completed status, exact prices, references, shared choices, checklist transitions, Overview filters/totals, Shopping and Home summaries.');
for(const room of [null,...new Set(canonical.map(x=>x.room))])console.log(JSON.stringify({room:room||'All',...M.summary(room)}));

for(const [key] of M.statuses)console.log(JSON.stringify({status:key,...M.totals(canonical.filter(x=>M.status(x)===key))}));

// Execute the real navigation controller offline with the canonical inventory.
for (const room of [...new Set(M.items.map(it=>it.room))]) {
  const events={}, ids=new Map(), styles={}, roomItems=M.forRoom(room);
  class Node {
    constructor() { this.children=[];this.dataset={};this.attrs={};this.hidden=false;this.offsetHeight=64;this.scrollLeft=0;this.top=200;this.classList={toggle:(k,v)=>{this[k]=v;}}; }
    set innerHTML(html) {
      this.html=html;
      this.children=[...html.matchAll(/data-filter="([^"]+)"/g)].map(m=>{const n=new Node();n.dataset.filter=m[1];return n;});
    }
    get innerHTML() {return this.html;}
    set href(value) {this.hash=value;}
    set id(value) {this._id=value;ids.set(value,this);}
    get id() {return this._id;}
    setAttribute(k,v) {this.attrs[k]=String(v);}
    removeAttribute(k) {delete this.attrs[k];}
    append(...nodes) {for(const n of nodes){this.children=this.children.filter(x=>x!==n);this.children.push(n);}}
    before(n) {this.beforeNode=n;}
    addEventListener(k,fn) {this[k]=fn;}
    querySelectorAll() {return this.children;}
    querySelector(selector) {
      if(selector==='.ic')return {textContent:'📦'};
      if(selector==='.jump-name')return this.children.find(n=>n.className==='jump-name');
      if(selector==='.item-name, .bl b' && this.heading)return {textContent:this.heading};
      return null;
    }
    getBoundingClientRect() {return {top:this.top,left:0,right:390,width:390};}
    scrollTo(args) {this.scrolled=args;}
    scrollIntoView(args) {this.scrolled=args;}
  }
  const jump=new Node(), nav=new Node(), groups=M.statuses.map(([key])=>{const n=new Node();n.dataset.status=key;return n;});
  const cards=roomItems.map((it,i)=>{const n=new Node();n.dataset.item=it.id;n.heading=it.name.split(/[,(]/)[0].trim();n.id=M.slug(it.name);n.top=200+i*500;return n;});
  const doc={body:{dataset:{room}},documentElement:{style:{setProperty:(k,v)=>styles[k]=v}},
    createElement:()=>new Node(),getElementById:id=>id==='jump'?jump:ids.get(id),
    querySelector:()=>nav,querySelectorAll:s=>s==='[data-item]'?cards:groups};
  const sandbox={document:doc,NEST_ITEMS:M,window:{addEventListener:(k,fn)=>events[k]=fn},
    matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>{fn();return 1;},
    ResizeObserver:class {observe(){}},history:{replaceState:(_,__,hash)=>sandbox.location.hash=hash},location:{hash:''}};
  vm.runInNewContext(read('room-jump.js'),sandbox);
  assert.equal(jump.children.length,roomItems.length,room);
  assert.equal(styles['--navh'],'64px');assert.equal(styles['--jumph'],'64px');
  const filters=jump.beforeNode;
  for(const status of ['need','considering','bought','all']) {
    const button=filters.children.find(n=>n.dataset.filter===status);
    filters.click({target:{closest:()=>button}});
    for(const [i,it] of roomItems.entries()) {
      const chip=jump.children[i],expected=M.status(it);
      assert.equal(chip.dataset.status,expected);
      assert.equal(chip.hidden,status!=='all'&&status!==expected);
      assert.equal(cards[i].hidden,chip.hidden);
      assert.ok(ids.has(chip.hash.slice(1)),it.name);
      assert.equal(chip.children[1].textContent,it.name.split(/[,(]/)[0].trim());
      assert.equal(chip.children[2].className,'jump-dot');
    }
  }
  // Simulate section reordering: chips must keep the canonical room order.
  const original=jump.children.map(a=>a.hash);cards.reverse();events['nest:choices']();
  assert.deepEqual(jump.children.map(a=>a.hash),original,'Status DOM order cannot reorder chips');cards.reverse();
  const last=jump.children.at(-1);
  jump.click({target:{closest:()=>last},preventDefault(){}});
  assert.equal(last.attrs['aria-current'],'location');
  assert.equal(ids.get(last.hash.slice(1)).scrolled.behavior,'smooth');
  assert.equal(sandbox.location.hash,last.hash);
  cards[0].top=100;events.scroll();
  assert.equal(jump.children[0].attrs['aria-current'],'location');
  if(room==='WiFi') {
    ticks['w-cancel']=1;events['nest:sync']();
    assert.equal(jump.children.find(a=>a.hash==='#cancel-mweb').dataset.status,'bought');
    delete ticks['w-cancel'];events['nest:sync']();
    assert.equal(jump.children.find(a=>a.hash==='#cancel-mweb').dataset.status,'need');
  }
  if(room==='Water') {
    choices[M.optionKey(ref.source,ref.source.o[0])]={status:'bought',paid:true};events['nest:choices']();
    assert.equal(jump.children.find(a=>a.hash==='#'+M.slug(ref.name)).dataset.status,'bought');
    delete choices[M.optionKey(ref.source,ref.source.o[0])];
  }
}
console.log('Room navigation checks passed: seven rooms, per-item anchors/dots, status filters, bought/reference items, synced WiFi ticks, anchor clicks, offsets, and scroll-spy.');

// Simulated layout verifies the measured viewport correction without a browser.
const query=document.querySelectorAll;
let y=1000, visible=[];
ctx.window.scrollY=y;
ctx.window.scrollBy=({top})=>{y+=top;ctx.window.scrollY=y;};
ctx.window.scrollTo=({top})=>{y=top;ctx.window.scrollY=y;};
function box(dataset,position,parent=null) {
 return {dataset,position,hidden:false,
  getAttribute(k){return this.dataset[k==='data-dk'?'dk':'item'];},
  getBoundingClientRect(){return {top:this.position-y,bottom:this.position-y+400};},
  getClientRects(){return this.hidden?[]:[{}];},
  closest(selector){return selector==='[data-dk]'?(this.dataset.dk?this:null):(parent||this);}};
}
document.querySelectorAll=selector=>visible.filter(n=>selector==='[data-dk]'?n.dataset.dk:n.dataset.item);
for(const mode of ['move','replace','reject','filtered']) {
 y=1000;ctx.window.scrollY=y;
 const card=box({item:'test'},800), opt=box({dk:'test|option'},1250,card), next=box({item:'next'},1700);
 visible=[card,opt,next];capture({target:opt});await Promise.resolve();preserve();
 if(mode==='move') {card.position+=900;opt.position+=900;next.position+=900;}
 if(mode==='replace') {visible=[box({item:'test'},1700),box({dk:'test|option'},2150,card),next];}
 if(mode==='reject') {opt.hidden=true;card.position+=500;}
 if(mode==='filtered') {visible=[next];next.position-=600;}
 await Promise.resolve();
 assert.equal(y,mode==='reject'?1500:mode==='filtered'?400:1900,mode+' preserves the tapped option, item, or next surviving card');
}
document.querySelectorAll=query;
console.log('Viewport correction checks passed: moved nodes, Overview replacement, rejected options and filtered-out items.');

// Exercise the real decision click handler, including Bought and timestamp ties.
const create=document.createElement;
document.createElement=()=>({setAttribute(){}});
ctx.NEST._set=(_,value)=>Object.assign(choices,value);
ctx.window.dispatchEvent=()=>preserve();
vm.runInContext(read('decide.js'),ctx);
const keyboard=item('Gaming keyboard'), keyboardKey=M.optionKey(keyboard,keyboard.o[0]);
const fakeOption={dataset:{dk:keyboardKey,st:''},classList:{contains:c=>c==='opt',toggle(){}},querySelectorAll:()=>[]};
let timestamp=0;
for(const [dv,expected] of [['consider','considering'],['reject','need'],['bought','bought'],['bought','need']]) {
 const button={dataset:{dv},closest:()=>fakeOption};
 clicks.click({target:{closest:s=>s==='[data-dv]'?button:null},preventDefault(){},stopPropagation(){}});
 assert.equal(M.status(keyboard),expected,'Actual '+dv+' click sets/undoes the shared status');
 assert.ok(choices[keyboardKey].changedAt>timestamp,'Each rapid tap has a distinct, increasing order');
 timestamp=choices[keyboardKey].changedAt;
 await Promise.resolve();
}
delete choices[keyboardKey];document.createElement=create;
console.log('Decision handler checks passed: Consider, Reject, Bought, undo and strictly increasing saved timestamps.');
