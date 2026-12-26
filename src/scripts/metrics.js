const box=document.querySelector('#metrics-choice'), key='elf.analytics.v1';
let frame,ready=false,pending=[],start=null;
function preference(){try{return localStorage.getItem(key)}catch{return null}}
function flush(){
 if(start!==null){
  const seconds=Math.floor((performance.now()-start)/1000);
  start=null;
  if(seconds>0)track('reading_duration',seconds);
 }
}
function resume(){
 if(frame&&!document.hidden&&!document.getElementById('reader').hidden&&start===null)start=performance.now();
}
export function track(name,seconds){
 if(!frame)return;
 if(!ready){if(pending.length<50)pending.push([name,seconds]);return}
 frame.contentWindow?.postMessage({name,seconds},location.origin);
}
window.addEventListener('message',e=>{
 if(frame&&e.origin===location.origin&&e.source===frame.contentWindow&&e.data==='reader-metrics-ready'){
  ready=true;
  for(const values of pending)track(...values);
  pending=[];
 }
});
function apply(value){
 box.hidden=!!value;
 if(value==='yes'){
  if(frame)return;
  frame=document.createElement('iframe');
  frame.hidden=true;
  frame.title='Optional analytics';
  frame.referrerPolicy='no-referrer';
  frame.src='/metrics';
  document.body.append(frame);
  resume();
 }else{
  frame?.remove();frame=null;start=null;ready=false;pending=[];
  if(value==='no')for(const name of ['_ga','_ga_JWVJF6C0WH']){
   for(const domain of ['', '; Domain='+location.hostname,'; Domain=elfreader.com'])
    document.cookie=name+'=; Max-Age=0; Path=/'+domain;
  }
 }
}
export function choices(){box.hidden=false;box.querySelector('button').focus()}
document.querySelector('#metrics-settings').onclick=choices;
for(const b of box.querySelectorAll('button'))b.onclick=()=>{
 try{localStorage.setItem(key,b.value)}catch{}
 apply(b.value);
};
window.addEventListener('storage',e=>{if(e.key===key||e.key===null)apply(preference())});
new MutationObserver(()=>{if(document.getElementById('reader').hidden)flush();else resume()}).observe(document.getElementById('reader'),{attributes:true,attributeFilter:['hidden']});
document.addEventListener('visibilitychange',()=>document.hidden?flush():resume());
window.addEventListener('pagehide',flush);
window.addEventListener('pageshow',resume);
apply(preference());