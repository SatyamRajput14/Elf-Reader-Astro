import {track} from './metrics.js';
const $=id=>document.getElementById(id);
const backgrounds={forest:['Forest','#394640'],linen:['Linen','#e6d8bd'],mist:['Mist','#c7d8d9'],night:['Night','#222632'],custom:['Custom','#707b72']};
function loadPreferences(){
 try{
   const value=JSON.parse(localStorage.getItem('folio.prefs'));
   if(value && typeof value==='object' && !Array.isArray(value))return value;
 }catch{/* A malformed preference must not disable the reader. */}
 return {};
}
const prefs=loadPreferences();
const landing = document.getElementById('guide');
const originalTitle = document.title;
const nightGuide=landing?.dataset.slug==='pdf-dark-mode';
let previewNight=nightGuide && (history.state?.previewNight ?? location.hash!=='#home');
function applyBackground(){
 const theme=previewNight?'night':Object.hasOwn(backgrounds,prefs.background)?prefs.background:'linen';
 const custom=/^#[0-9a-f]{6}$/i.test(prefs.customBackground)?prefs.customBackground:backgrounds.custom[1];
 const root=document.documentElement;
 root.dataset.theme=theme;
 root.style.setProperty('--custom-bg',custom);
 const [r,g,b]=custom.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const wasLight=root.dataset.dark==='false';
 root.dataset.dark=String(theme==='night'||(theme==='custom'&&.2126*r+.7152*g+.0722*b<.18));
 if(wasLight&&root.dataset.dark==='true')track('dark_mode_enabled');
 $('desk').dataset.background=theme;
 $('night-preview')?.setAttribute('aria-label',root.dataset.dark==='true'?'Switch to light mode':'Switch to dark mode');
 if(nightGuide && history.state?.previewNight!==previewNight){
   history.replaceState({...history.state,previewNight},'');
 }
 document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.querySelector('header')).backgroundColor;
}

function endPreview(){previewNight=false}
export {backgrounds, prefs, landing, originalTitle, nightGuide, previewNight, endPreview, applyBackground};
