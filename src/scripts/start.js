import './guide.js';
import { prefs, endPreview, applyBackground } from './theme.js';

const $ = id => document.getElementById(id);
applyBackground();
$('night-preview').onclick=()=>{
  endPreview();
  prefs.background=document.documentElement.dataset.dark==='true'?'linen':'night';
  applyBackground();
  try { localStorage.setItem('folio.prefs',JSON.stringify(prefs)) }
  catch { $('toast').textContent='Preferences are only available in this tab.' }
};

// Only load the PDF library and editing controls when needed.
let reader, action=0;
function getReader(){ return reader ??= import('./reader.js') }
async function open(run){
  const ticket=++action;
  try{
    const api=await getReader();
    if(ticket===action)await run(api);
  }catch(error){
    reader=undefined;
    console.error(error);
    $('toast').textContent='Could not load the reader. Please refresh and try again.';
  }
}
$('show-library').onclick=e=>{
  if(e.metaKey||e.ctrlKey)return;
  e.preventDefault();
  open(api=>api.showLibrary());
};
$('try-demo')?.addEventListener('click',e=>{
  e.preventDefault();
  open(api=>api.showSample());
});
// Keep the file picker in the trusted click, including on mobile Safari.
$('try-file')?.addEventListener('click',()=>$('file').click());
$('file').onchange=e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(file)open(api=>api.loadFile(file));
};
for(const type of ['dragover','drop','dragleave']){
  document.addEventListener(type,e=>{
    e.preventDefault();
    ($('reader').hidden?$('home'):$('desk')).classList.toggle('dragover',type==='dragover');
    const file=type==='drop'&&e.dataTransfer.files[0];
    if(file)open(api=>api.loadFile(file));
  });
}
function route(){
  if(reader||location.hash==='#home'||location.hash.startsWith('#read/'))open(api=>api.route());
}
window.addEventListener('popstate',route);
route();