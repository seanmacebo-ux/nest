// Source-level design constraints. Layout and computed metrics use phone_audit.py.
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
const root=new URL('../public/',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');
const css=read('style.css');
const scale=[...css.matchAll(/--t-[\w-]+:\s*(\d+)px/g)].map(m=>Number(m[1])).sort((a,b)=>a-b);
assert.deepEqual(scale,[13,14,16,18,22,32]);
for(const name of readdirSync(root).filter(n=>/\.(html|css)$/.test(n))) {
  const text=read(name);
  assert.doesNotMatch(text,/font-size\s*:\s*(?:\d|\.\d|clamp\()/,name+' uses type tokens');
  assert.doesNotMatch(text,/font\s*:\s*(?:\d+\s+)?\d+(?:\.\d+)?px/,name+' shorthand uses type tokens');
  if(name.endsWith('.html'))assert.match(text,/fonts.googleapis.com[^"\n]*display=swap/,name+' swaps web fonts');
}
assert.match(css,/button, input, select, textarea, ::file-selector-button \{ font-family: inherit; font-size: inherit/);
assert.match(read('nest.js'),/nin\?\.append\(chip\)/);
assert.doesNotMatch(read('nest.js'),/after\(chip\)/);
assert.match(read('index.html'),/<details class="install-help"><summary>Add to home screen/);
assert.match(read('findings.html'),/<nav class="source-chips"/);
assert.match(read('item-surfaces.js'),/class="wifi-counts"/);
const rgb=hex=>hex.match(/\w\w/g).map(n=>parseInt(n,16)/255);
const luminance=c=>c.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const soft=read('vibrancy.css').match(/--ink-soft: (#\w+); \} \}/)[1].slice(1);
const ratios=[];
for(const bg of ['100E22','211D38','2B2546','342C50','153C35','48233F','16354B','43341F','402831'])ratios.push(contrast(rgb(soft),rgb(bg)));
for(const tone of ['BC9CFF','FFA17D','58E2BA','FF91CE','78D4FF','FFCF70']) {
  // The strongest hero tint is 19%; every point on its gradient is darker.
  const bg=rgb(tone).map((v,i)=>v*.19+rgb('211D38')[i]*.81);
  ratios.push(contrast(rgb(soft),bg));
}
assert.ok(Math.min(...ratios)>=4.5);
console.log('Design source checks passed: six type sizes, swap fonts, inherited controls, compact help/sync, link chips.');
console.log('Dark secondary token minimum contrast on palette surfaces and hero tints: '+Math.min(...ratios).toFixed(2)+':1 (rendered-page contrast still requires a browser).');
