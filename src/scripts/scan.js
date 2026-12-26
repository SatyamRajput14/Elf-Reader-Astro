import {track} from './metrics.js';
import {read,write} from './storage.js';

const control = document.getElementById('ocr');
const status = document.getElementById('ocr-status');
const measure = document.createElement('canvas').getContext('2d');
measure.font = '100px sans-serif';
let visible = [];
let active = null;
const engines = [];
let parallel = navigator.hardwareConcurrency>=4 && (navigator.deviceMemory||4)>=4;
let releaseTimer,autoTimer,automatic=true;
const skipped=new Set();
// Only the first sheet of the already rendered next spread is eligible.
let ahead,lookAhead=true,battery,pausedUntil=0;
function allowed(task){
  return task===ahead && automatic && lookAhead && !document.hidden &&
    !active && parallel && !navigator.connection?.saveData &&
    (!battery || battery.charging || battery.level>.25) &&
    task.sheets.some(s=>s.querySelector('.textLayer')?.dataset.ocr==='ready') &&
    !visible.some(p=>p.available);
}
function suspend(task){
  clearTimeout(task.timer);
}
function cancelAhead(){
  const task=ahead;
  ahead=null;
  if(!task)return;
  suspend(task);
  task.render?.cancel();
  if(task.busy && task.engine && task.engine===engines[0]){
    // A page turn must not queue foreground work behind a speculative scan.
    engines[0]=null;
    task.engine.then(w=>w.terminate()).catch(()=>{});
  }
  if(task.engine&&!active){clearTimeout(releaseTimer);releaseTimer=setTimeout(releaseEngine,45000)}
}
function queueAhead(delay=2600){
  const task=ahead;
  if(!task || task.busy || task.done)return;
  suspend(task);
  if(!allowed(task))return;
  task.timer=setTimeout(()=>{
    if(!allowed(task))return;
    if(navigator.scheduling?.isInputPending?.({includeContinuous:true}))queueAhead(500);
    else runAhead(task);
  },Math.max(delay,pausedUntil-performance.now()));
}
function pauseAhead(){
  if(!ahead||ahead.done||!automatic||!lookAhead)return;
  pausedUntil=performance.now()+2400;
  queueAhead();
}
for(const type of ['pointerdown','touchmove','wheel','keydown','scroll'])
  document.addEventListener(type,pauseAhead,{passive:true,capture:true});
function powerChanged(){
  if(!ahead)return;
  if(!allowed(ahead)){
    suspend(ahead);
    if(ahead.busy){
      const {sheets,next,bookId,source}=ahead;
      cancelAhead();
      ahead={sheets,next,bookId,source};
    }
  }else queueAhead();
}
if(navigator.getBattery)navigator.getBattery().then(b=>{
  battery=b;
  b.addEventListener('levelchange',powerChanged);
  b.addEventListener('chargingchange',powerChanged);
  powerChanged();
}).catch(()=>{});
navigator.connection?.addEventListener?.('change',powerChanged);
document.addEventListener('visibilitychange',powerChanged);
export function setBackgroundOCR(on){
  lookAhead=on;
  powerChanged();
}
async function runAhead(task){
  if(!allowed(task)||task.busy)return;
  task.busy=true;
  try{
    if(!task.image){
      const [sheet]=await task.next();
      if(!allowed(task))return;
      if(!sheet || sheet.querySelector('.textLayer').textContent.trim()){
        task.done=true;return;
      }
      task.sheet=sheet;
      task.number=Number(sheet.dataset.page);
      task.id='ocr:'+task.bookId+':eng:'+task.number;
      const saved=await read('files',task.id);
      if(!allowed(task))return;
      if(saved?.words?.length){task.done=true;return}
      task.image=await inputImage(task);
      if(!allowed(task))return;
      task.cuts=pageBands(task.image);
      task.words=[];
      task.part=0;
      return;
    }
    // Yield between strips. Input postpones the next strip without throwing away work.
    task.engine=getEngine(0);
    const worker=await task.engine;
    if(!allowed(task)||performance.now()<pausedUntil)return;
    const i=task.part;
    const words=await recognizePart(worker,task.image,task.cuts[i],task.cuts[i+1]);
    if(!allowed(task))return;
    task.words.push(...words);
    if(++task.part===task.cuts.length-1){
      task.done=true;
      if(task.words.length)await write([['files',{id:task.id,words:task.words}]]);
    }
  }catch{
    // Foreground OCR remains available if the speculative pass fails.
    task.done=true;
  }finally{
    task.busy=false;
    if(task===ahead){
      if(task.done){
        task.image=task.words=task.sheet=null;
        if(task.engine){clearTimeout(releaseTimer);releaseTimer=setTimeout(releaseEngine,45000)}
      }else queueAhead(220);
    }
  }
}

function schedule(){
  clearTimeout(autoTimer);
  if(!automatic||active||document.hidden)return;
  const job=visible.find(item=>item.available&&!skipped.has(item.id));
  if(job)autoTimer=setTimeout(()=>{
    if(automatic&&!active&&visible.includes(job)&&job.available&&!document.hidden)start(job,true);
  },120);
  else queueAhead();
}
export function setAutoOCR(enabled){
  automatic=enabled;
  powerChanged();
  if(!enabled&&active?.automatic)stopScan();
  if(enabled)skipped.clear();
  schedule();
}
document.addEventListener('visibilitychange',schedule);
function clearPartial(layer){
  if(layer.dataset.ocr==='partial'){layer.replaceChildren();delete layer.dataset.ocr}
}

function releaseEngine() {
  clearTimeout(releaseTimer);
  for (const old of engines.splice(0)) old?.then(worker=>worker.terminate()).catch(()=>{});
}

// Tesseract.js, Tesseract.js-core and Tesseract English trained data. Apache License 2.0. See LICENSE.txt and adjacent notices.
// Load recognition code and language data only for pages that need OCR.
let resources;
async function loadResources(){
  const base='/vendor/ocr';
  if(!window.Tesseract) await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=base+'/tesseract.min.js';
    script.onload=resolve;
    script.onerror=()=>reject(new Error('Unable to load OCR. Please retry.'));
    document.head.append(script);
  });
  return {language:'eng',workerPath:location.origin+base+'/worker.min.js',corePath:location.origin+base,langPath:location.origin+base};
}
function getEngine(index) {
  clearTimeout(releaseTimer);
  if (!engines[index]) {
    resources??=loadResources().catch(e=>{resources=null;throw e});
    const engine=engines[index] = resources.then(({language,...paths})=>window.Tesseract.createWorker(language,1,{
      ...paths,
      gzip:false,cacheMethod:'none',workerBlobURL:false,
      logger:message=>{
        if (active && engines[index]===engine && message.status==='recognizing text') {
          if(!active.parts || active.parts[index]===undefined)return;
          active.progress[active.parts[index]] = message.progress;
          const percent = Math.round(100*active.progress.reduce((a,b)=>a+b,0)/active.progress.length);
          if (percent!==active.percent) {
            active.percent=percent;
            status.textContent = 'Page '+active.number+' · '+percent+'%';
          }
        }
      },
      errorHandler:error=>console.warn(error)
    }));
  }
  return engines[index];
}

function refresh() {
  control.hidden = !active && !visible.some(job=>job.available);
  const target=visible.find(job=>job.available);
  control.textContent = active ? 'Stop' : target && visible.length>1 ? 'OCR '+target.number : 'OCR';
  control.title = active?'Stop OCR':target?'Recognize English text on page '+target.number:'OCR';
  control.setAttribute('aria-label',active?'Stop OCR':'OCR · '+control.title);
  status.hidden = !active;
}

export function stopScan() {
  cancelAhead();
  clearTimeout(autoTimer);
  if (!active) return;
  const job = active;
  active = null;
  clearPartial(job.layer);
  job.render?.cancel();
  releaseEngine();
  refresh();
}

function placeWords(layer,words,partial=false) {
  if (!layer.isConnected || (layer.dataset.ocr!=='partial' && layer.textContent.trim())) return;
  const fragment = document.createDocumentFragment();
  const width = layer.clientWidth, height = layer.clientHeight;
  for (const [text,x,y,w,h] of words) {
    const span = document.createElement('span');
    span.textContent = text;
    const sx = w*width/Math.max(1,measure.measureText(text).width);
    const sy = h*height/100;
    span.style.cssText = 'left:'+x*100+'%;top:'+y*100+'%;font:100px/1 sans-serif;transform:scale('+sx+','+sy+')';
    fragment.append(span,document.createTextNode(' '));
  }
  layer.append(fragment);
  layer.dataset.ocr = partial?'partial':'ready';
}

// OCR reads the original pixels. Keep the visible page and its fonts untouched.
async function inputImage(job) {
  const source = job.sheet.querySelector('canvas');
  const size = Math.max(source.width,source.height);
  if (size>=1250 && size<=1700) return source;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (size>1700) {
    canvas.width = Math.round(source.width*1500/size);
    canvas.height = Math.round(source.height*1500/size);
    context.drawImage(source,0,0,canvas.width,canvas.height);
  } else {
    const page = await job.source.getPage(job.number);
    if (job!==active && job!==ahead) return;
    const raw = page.getViewport({scale:1});
    const viewport = page.getViewport({scale:1500/Math.max(raw.width,raw.height)});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    job.render = page.render({canvasContext:context,viewport});
    await job.render.promise;
    job.render = null;
  }
  return canvas;
}

// Only divide a dense page at a light, uninterrupted gap between lines.
function pageBands(image) {
  const {width,height}=image;
  if(height<850||width>height)return [0,height];
  const pixels=image.getContext('2d').getImageData(0,0,width,height).data;
  const margin=Math.floor(width*.045),noise=Math.max(2,Math.floor(width*.005)),cuts=[0];
  let blank=0,inkRows=0;
  for(let y=0;y<height-125;y++){
    let ink=0;
    for(let x=margin;x<width-margin;x++){
      const i=(y*width+x)*4;
      if(pixels[i]+pixels[i+1]+pixels[i+2]<480 && ++ink>noise)break;
    }
    if(ink>noise){blank=0;inkRows++;continue}
    blank++;
    // Use smaller first strips so the opening lines are selectable early.
    if(blank>=4 && inkRows>=(cuts.length===1?23:48) && y-cuts.at(-1)>=(cuts.length===1?56:220)){
      cuts.push(y-2);inkRows=0;blank=0;
    }
  }
  cuts.push(height);
  return cuts;
}

async function recognizePart(worker,image,top,bottom){
  const {width,height}=image;
  let section=image;
  if(top!==0||bottom!==height){
    section=document.createElement('canvas');
    section.width=width;
    section.height=bottom-top;
    section.getContext('2d').drawImage(image,0,-top);
  }
  const {data}=await worker.recognize(section,{}, {tsv:true,text:false});
  const words=[];
  for(const row of data.tsv.split('\n')){
    const cells=row.split('\t');
    if(cells[0]!=='5'||!cells[11]?.trim()||+cells[10]<15)continue;
    const [x,y,w,h]=cells.slice(6,10).map(Number);
    if(w>0 && h>0)words.push([cells[11].trim(),x/width,(y+top)/height,w/width,h/height]);
  }
  return words;
}

async function recognizePage(job){
  // Let the first worker populate the browser cache before other workers load.
  const [image,primary]=await Promise.all([inputImage(job),getEngine(0)]);
  if(job!==active)return [];
  const cuts=pageBands(image),count=cuts.length-1;
  const capacity=parallel?(navigator.hardwareConcurrency>=8 && (navigator.deviceMemory??(navigator.hardwareConcurrency>=12?6:4))>=6?3:2):1;
  const results=[];
  job.progress=Array(count).fill(0);
  job.parts=[];
  job.words=[];
  let next=0,shown=0;
  async function run(index){
    const worker=await (index===0?primary:getEngine(index));
    while(active===job && next<count){
      const part=next++;
      job.parts[index]=part;
      const words=await recognizePart(worker,image,cuts[part],cuts[part+1]);
      if(job!==active||job.fallback)return;
      results[part]=words;
      job.progress[part]=1;
      while(results[shown]){
        const chunk=results[shown++];
        job.words.push(...chunk);
        if(chunk.length)placeWords(job.layer,chunk,true);
      }
    }
  }
  try{
    await Promise.all(Array.from({length:Math.min(capacity,count)},(_,i)=>run(i)));
    return job.words;
  }catch(error){
    if(job!==active||capacity===1)throw error;
    parallel=false;
    job.fallback=true;
    next=count;
    releaseEngine();
    const worker=await getEngine(0);
    if(job!==active)return [];
    clearPartial(job.layer);
    job.words=[];
    return recognizePart(worker,image,0,image.height);
  }
}

// In a spread the user may want the right page first.
document.getElementById('book').addEventListener('pointerdown',event=>{
  if(active||visible.length<2)return;
  const index=visible.findIndex(job=>job.available&&job.sheet.contains(event.target));
  if(index>0){visible.unshift(visible.splice(index,1)[0]);refresh()}
});

control.onclick = () => {
  if(active){for(const item of visible)skipped.add(item.id);stopScan();return}
  start(visible.find(item=>item.available),false);
};
async function start(candidate,auto){
  clearTimeout(autoTimer);
  if(ahead)suspend(ahead);
  const index=visible.indexOf(candidate);
  if (index<0) return;
  const job = {...visible[index],automatic:auto,words:[],parts:null,fallback:false,percent:-1};
  skipped.add(job.id);
  visible[index] = job;
  active = job;
  if(!auto)track('ocr_used');
  status.textContent = 'Reading page '+job.number+'…';
  refresh();
  try {
    const words = await recognizePage(job);
    if (job!==active) return;
    if (!words.length) {
      if(visible.length>1)visible.push(visible.splice(visible.indexOf(job),1)[0]);
      if(!auto)job.notify('No readable English text found on page '+job.number+'.');
      return;
    }
    if(job.words.length)job.layer.dataset.ocr='ready';
    else placeWords(job.layer,words);
    job.available = false;
    if(!auto)job.notify('Page '+job.number+' ready. Select text to highlight it.');
    write([['files',{id:job.id,words}]]).catch(()=>{});
  } catch (error) {
    if (job!==active) return;
    releaseEngine();
    clearPartial(job.layer);
    job.notify('Could not read this page. Tap OCR to try again.');
  } finally {
    if (active===job) {
      active = null;
      refresh();
      releaseTimer = setTimeout(releaseEngine,60000);
      schedule();
    }
  }
};

export function scanVisible(sheets,source,bookId,notify,enabled=true,next=null,background=true) {
  cancelAhead();
  lookAhead=background;
  automatic=enabled;
  clearTimeout(autoTimer);
  const pages = [];
  for (const sheet of sheets) {
    const layer = sheet.querySelector('.textLayer');
    const text=layer.textContent.trim();
    if(layer.dataset.ocr!=='partial' && text){
      // Some scans have only invisible control codes or replacement glyphs.
      if(/[^\s\p{Cf}\p{Cc}\uFFFD]/u.test(text))continue;
      layer.replaceChildren();
    }
    const number = Number(sheet.dataset.page);
    // Use a distinct key namespace so old tabs can keep the same library open.
    const id = 'ocr:'+bookId+':eng:'+number;
    pages.push({id,number,source,sheet,layer,notify});
  }
  for(const id of skipped)if(!pages.some(p=>p.id===id))skipped.delete(id);
  visible = pages;
  const samePage = active && pages.find(job=>job.id===active.id);
  if (samePage) {
    // A zoom or fullscreen resize can replace the layer while recognition runs.
    if(active.layer!==samePage.layer){
      clearPartial(active.layer);
      if(active.words.length)placeWords(samePage.layer,active.words,true);
    }
    Object.assign(active,samePage);
    pages[pages.indexOf(samePage)] = active;
  } else stopScan();
  if(next){ahead={sheets,next,bookId,source};queueAhead()}
  refresh();
  for (const job of pages) {
    if (job===active) continue;
    read('files',job.id).catch(()=>null).then(record=>{
      if (pages!==visible) return;
      if (record?.words?.length) placeWords(job.layer,record.words);
      else job.available = true;
      schedule();
      refresh();
    });
  }
}
