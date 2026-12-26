import controls from '../styles/style.css?inline';
import appearance from '../styles/appearance.css?inline';
// Astro includes ordinary CSS imports on the landing page, even for dynamic modules.
// Attach these controls once, before painting a library or a PDF.
const readerStyle=document.createElement('style');
readerStyle.textContent=controls+'\n'+appearance;
document.head.append(readerStyle);
import {track,choices} from './metrics.js';
import {scanVisible,stopScan,setAutoOCR,setBackgroundOCR} from './scan.js';
import {icons} from './icons.js';
import {read,write,removeFromLibrary} from './storage.js';
if(!Promise.withResolvers)Promise.withResolvers=function(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
let pdfjs;
async function loadPDF(){
 if(pdfjs)return;
 pdfjs=await import(/* @vite-ignore */ '/vendor/lib/pdf.min.mjs');
pdfjs.GlobalWorkerOptions.workerSrc=new URL('/vendor/lib/pdf.worker.min.mjs',location.origin).href;
}
const $=id=>document.getElementById(id), book=$('book'), shell=$('viewport'), panel=$('panel');
const sample={id:'elf-lake-post',title:'The Lake Post',author:'Elf Reader',page:1,pages:10,edition:2};
const palette={Honey:'#efd176',Sage:'#a6c797',Rose:'#eaa9b3',Sky:'#9ac6df'};
import {backgrounds,prefs,landing,originalTitle,nightGuide,previewNight,endPreview,applyBackground} from './theme.js';
let doc=null,current=null,marks=[],page=1,zoom=1,loadId=0,drawId=0,captured=null,gesture=null,audio=null,toastTimer,focusMark=null;
// Apply saved turn preferences only in the selected single-page layout.
const turnStyle=()=>prefs.layout==='single' ? prefs.turnStyle||'auto' : 'auto';
const reduced=()=>turnStyle()==='instant'||matchMedia('(prefers-reduced-motion: reduce)').matches;
const spread=()=>innerWidth>=800&&prefs.layout!=='single';
const step=()=>spread()?2:1;
const toast=$('toast'),removeButton=$('remove-mark');
let activeMarkRect=null,refreshHighlights=null;
function notify(message,undo){
 clearTimeout(toastTimer);
 toast.textContent=message;
 if(undo){
   const action=button('Undo',async()=>{
     if(action.disabled)return;
     action.disabled=true;
     await undo();
   });
   enableInkTap(action);toast.append(action);
 }
 toastTimer=setTimeout(()=>{if(!toast.contains(document.activeElement))toast.replaceChildren()},undo?10000:3500);
}
function fail(e){console.error(e);notify(e?.name==='QuotaExceededError'?'Device storage is full. Free some space and try again.':e.message||'This action could not be completed.')}
function el(tag,cls,txt){const x=document.createElement(tag);if(cls)x.className=cls;if(txt)x.textContent=txt;return x}
function button(label,fn){const b=el('button','',label);b.onclick=()=>Promise.resolve().then(fn).catch(fail);return b}
function setting(){
 try{localStorage.setItem('folio.prefs',JSON.stringify(prefs))}catch{notify('Preferences are only available in this tab.')}
 soundLabel()
}
function soundLabel(){const on=prefs.sound!==false;$('sound').querySelector('span').textContent=on?'Sound on':'Sound off';$('sound').setAttribute('aria-pressed',on);$('sound').querySelector('i').dataset.icon=on?'sound':'mute';icons($('sound'))}
function rustle(){if(prefs.sound===false)return;try{audio??=new AudioContext();audio.resume().catch(()=>{});const buf=audio.createBuffer(1,audio.sampleRate*.29,audio.sampleRate),v=buf.getChannelData(0);for(let i=0;i<v.length;i++){let t=i/v.length;v[i]=(Math.random()*2-1)*Math.sin(Math.PI*t)**2*(.35+.65*Math.abs(Math.sin(t*9)))}const s=audio.createBufferSource(),f=audio.createBiquadFilter(),g=audio.createGain();s.buffer=buf;f.type='bandpass';f.frequency.value=2100;f.Q.value=.7;g.gain.value=.18;s.connect(f).connect(g).connect(audio.destination);s.start()}catch{}}
function showPanel(title){dismissMark();refreshHighlights=null;$('paneltitle').textContent=title;$('panelbody').replaceChildren();panel.append(toast);if(!panel.open)panel.showModal();return $('panelbody')}
panel.addEventListener('close',()=>{if(!panel.open){document.body.append(toast);refreshHighlights=null}});
function normalized(n){n=Math.max(1,Math.min(doc.numPages,Math.floor(n)||1));return spread()&&n>1?2*Math.floor(n/2):n}
function neighbor(first,dir){
 const n=dir<0?(spread()&&first===2?1:first-step()):first+(first===1?1:step());
 return n>=1&&n<=doc.numPages?n:null;
}
async function saveProgress(){
 if(!current||$('reader').hidden)return;
 current={...current,page,updated:Date.now()};
 try{localStorage.setItem('folio.last',current.id)}catch{/* Progress is also stored in IndexedDB. */}
 await write([['books',current]]);
}
async function coverPreview(source){
 try{
   const first=await source.getPage(1),original=first.getViewport({scale:1});
   const viewport=first.getViewport({scale:360/Math.max(original.width,original.height)});
   const canvas=el('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   await first.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   return canvas.toDataURL('image/jpeg',.83);
 }catch{return null}
}
function setView(home){
 cancelWheelPreview();
 $('home').hidden=!home;$('reader').hidden=home;
 document.body.classList.toggle('at-home',home);
 const guideActive=home && landing && location.hash!=='#home';
 document.body.classList.toggle('showcasing',Boolean(guideActive));
 if(landing) landing.hidden=!guideActive;
 $('home').setAttribute('aria-labelledby',guideActive?'guide-title':'home-title');
 $('library-view').hidden=Boolean(guideActive);
 document.title=home ? (guideActive || !landing ? originalTitle : 'Elf Reader · Home') : current.title+' · Elf Reader';
}
function changeRoute(hash){if(location.hash!==hash)history.pushState(nightGuide?{previewNight}:null,'',hash)}
async function openBook(meta,file){
 const ticket=++loadId;
 stopScan();stopAuto();
 let data=file?new Uint8Array(await file.arrayBuffer()):meta.id===sample.id?null:(await read('files',meta.id))?.data;
 if(!file&&!data&&meta.id!==sample.id)throw Error('Open the PDF again to restore this book.');
 await loadPDF();
 const task=pdfjs.getDocument({...data?{data:data.slice()}:{url:'/sample/lake-post.pdf'},isEvalSupported:false,cMapUrl:'/vendor/lib/cmaps/',cMapPacked:true,standardFontDataUrl:'/vendor/lib/standard_fonts/'});
 task.onPassword=(update,reason)=>{const password=window.prompt(reason===2?'Incorrect password. Try again.':'Enter the password for this PDF.');if(password===null){task.destroy();notify('Opening cancelled.')}else update(password)};
 const loaded=await task.promise;
 if(ticket!==loadId){await loaded.destroy();return}
 try{
 if(file){
 // A phone opening the local preview over LAN HTTP has no Web Crypto digest.
 const id=crypto.subtle
   ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('')
   : 'preview-'+loaded.fingerprints[0]+'-'+data.length+'-'+file.lastModified;
 const old=await read('books',id);const info=(await loaded.getMetadata().catch(()=>null))?.info;
 meta={...(old||{id,title:info?.Title?.trim()||file.name.replace(/\.pdf$/i,''),author:info?.Author?.trim()||'Personal PDF',page:1}),filename:file.name};
 }
 if(meta.id!==sample.id&&!meta.cover)meta={...meta,cover:await coverPreview(loaded)};
 if(ticket!==loadId){await loaded.destroy();return}
 if(file)await write([['files',{id:meta.id,data}],['books',{...meta,pages:loaded.numPages}]]);
 const savedMarks=(await read('marks')).filter(m=>m.bookId===meta.id);
 if(ticket!==loadId){await loaded.destroy();return}
 if(meta.id===sample.id&&meta.edition!==2){
 for(const m of savedMarks)if(m.edition!==2)m.page++;
 meta={...meta,page:meta.page>1?meta.page+1:1,edition:2};
 }else if(meta.id===sample.id){for(const m of savedMarks)if(m.edition!==2)m.page++}
 clearTimeout(toastTimer);toast.replaceChildren();dismissMark();
 setInk('');const oldDoc=doc;doc=loaded;current={...meta,pages:doc.numPages};marks=savedMarks;zoom=1;sizeMode=prefs.bookSizing==='width'?'width':'page';$('sizing').value=sizeMode;focusMark=null;page=normalized(meta.page);captured=null;
 $('bookname').textContent=current.title;$('metadata').textContent=current.author;$('count').textContent=marks.length;$('page').max=doc.numPages;
 if(panel.open)panel.close();
 changeRoute('#read/'+current.id);setView(false);
 if('requestIdleCallback' in window)requestIdleCallback(warmPaper,{timeout:1800});else setTimeout(warmPaper,700);$('bookname').focus({preventScroll:true});
 try{await Promise.all([saveProgress(),draw()]);if(ticket===loadId)track(meta.id===sample.id?'sample_read':'pdf_open')}finally{if(oldDoc)await oldDoc.destroy()}
 }catch(e){if(doc!==loaded)await loaded.destroy();throw e}
}
function addMarks(sheet){
 sheet.querySelectorAll('.saved').forEach(rect=>rect.remove());
 for(const mark of marks.filter(item=>item.page===Number(sheet.dataset.page))){
   if(mark.kind==="marker"){inkPath(sheet,mark);continue}
   mark.rects.forEach(([x,y,w,h],index)=>{
     const rect=el(index===0?'button':'div','saved'+(focusMark===mark.id?' flash':''));
     rect.dataset.id=mark.id;
     if(index===0){
       rect.type='button';
       rect.setAttribute('aria-label','Edit highlight: '+mark.text);
     }else rect.setAttribute('aria-hidden','true');
     Object.assign(rect.style,{background:mark.color,left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'});
     sheet.append(rect);
   });
 }
}
function dismissMark(returnFocus=false){
 if(returnFocus&&activeMarkRect){
   const first=Array.from(activeMarkRect.parentElement?.querySelectorAll('button.saved')||[]).find(item=>item.dataset.id===activeMarkRect.dataset.id);
   first?.focus({preventScroll:true});
 }
 removeButton.hidden=true;activeMarkRect=null;
}
function showMark(rect,anchorX,anchorY){
 const freehand=rect.classList.contains('ink-line');
 removeButton.textContent=freehand?'Remove marker':'Remove highlight';
 activeMarkRect=rect;
 removeButton.hidden=false;
 const line=freehand?{top:anchorY-7,bottom:anchorY+7}:rect.getBoundingClientRect(),popup=removeButton.getBoundingClientRect();
 const desk=$('desk').getBoundingClientRect(),gap=7;
 const left=Math.max(6,Math.min(anchorX-popup.width/2,innerWidth-popup.width-6));
 const above=line.top-popup.height-gap;
 removeButton.style.left=left+'px';
 removeButton.style.top=Math.max(desk.top+2,Math.min(above>=desk.top?above:line.bottom+gap,desk.bottom-popup.height-2))+'px';
}
removeButton.onclick=()=>{
 const mark=marks.find(item=>item.id===activeMarkRect?.dataset.id);
 dismissMark();
 if(mark)removeHighlights([mark]).catch(fail);
};
document.addEventListener('pointerdown',event=>{if(!removeButton.contains(event.target))dismissMark()},true);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&activeMarkRect){event.preventDefault();dismissMark(document.activeElement===removeButton)}
});
shell.addEventListener('scroll',()=>dismissMark(),{passive:true});
removeButton.addEventListener('blur',()=>dismissMark());
let sizeMode='width',cache=new Map(),cacheKey='',motion=null;
function spreadSheets(first){
 const source=doc,nums=spread()&&first>1&&first<source.numPages?[first,first+1]:[first];
 return (async()=>{
 const pages=await Promise.all(nums.map(n=>source.getPage(n)));
 const base=pages.map(p=>p.getViewport({scale:1})),css=getComputedStyle(shell);
 const availW=shell.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),availH=shell.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
 const virtualWidth=base.reduce((sum,v)=>sum+v.width,0)*(spread()&&base.length===1?2:1);
 const widthScale=availW/virtualWidth;
 const scale=Math.max(.05,(sizeMode==="page"?Math.min((availH-2)/Math.max(...base.map(v=>v.height)),widthScale):widthScale)*zoom);
 const sheets=await Promise.all(pages.map(async(p,i)=>{
 const vp=p.getViewport({scale}),sheet=el('article','sheet');sheet.dataset.page=p.pageNumber;sheet.setAttribute('aria-label','Page '+p.pageNumber);
 Object.assign(sheet.style,{width:vp.width+'px',height:vp.height+'px'});sheet.style.setProperty('--scale-factor',String(scale));
 const canvas=el('canvas'),layer=el('div','textLayer');sheet.append(canvas,layer);const px=Math.min(Math.max(2,devicePixelRatio||1),3,Math.sqrt(10000000/(vp.width*vp.height)));canvas.width=Math.ceil(vp.width*px);canvas.height=Math.ceil(vp.height*px);
 const render=p.render({canvasContext:canvas.getContext('2d'),viewport:vp,transform:[px,0,0,px,0,0]});const textLayer=new pdfjs.TextLayer({textContentSource:p.streamTextContent(),container:layer,viewport:vp});
 await Promise.all([render.promise,textLayer.render()]);addMarks(sheet);
 if(i===0&&first>1)addEdge(sheet,-1);if(i===pages.length-1&&neighbor(first,1)!==null)addEdge(sheet,1);return sheet}));

 return sheets})();
}
function cached(first){
 if(!cache.has(first))cache.set(first,spreadSheets(first));
 return cache.get(first);
}
function layoutKey(){return [current.id,shell.clientWidth,sizeMode==='page'?shell.clientHeight:0,step(),sizeMode,zoom].join('|')}
function cancelMotion(){
 if(motion){
   cancelAnimationFrame(motion.raf);
   if(motion.slide) {
     for(const animation of motion.animations||[])animation.cancel();
     motion.fold?.mask.remove();
     motion.moving.style.removeProperty('clip-path');
     motion.moving.style.removeProperty('transform');
     motion.moving.classList.remove('sliding-page');
     book.classList.remove('sliding');
   }
   motion.canvas.remove();
   book.style.opacity='';
   motion=null;
 }
 gesture=null;
}
async function draw(anchor=null){
 if(!doc||$('reader').hidden)return;
 if(!anchor)cancelWheelPreview();
 cancelStroke();const ticket=++drawId;cancelMotion();dismissMark();captured=null;
 const first=normalized(page);page=first;
 const key=layoutKey();
 if(key!==cacheKey){cache.clear();cacheKey=key}
 for(const n of cache.keys())if(Math.abs(n-first)>step())cache.delete(n);
 const sheets=await cached(first);if(ticket!==drawId||pinch)return;
 book.style.transform="";book.replaceChildren(...sheets);book.classList.toggle('spread',sheets.length===2);
 book.classList.toggle("closed",spread()&&sheets.length===1);sheets.forEach(addMarks);syncZoom();
 book.classList.toggle('swipeable',!spread() && currentWidthFactor()<=1.003);
 const following=neighbor(first,1);
 scanVisible(sheets,doc,current.id,notify,prefs.autoOCR!==false,
   following===null?null:()=>cache.get(following)||[],prefs.backgroundOCR!==false);shell.scrollTop=0;shell.scrollLeft=0;
 if(anchor){const box=book.getBoundingClientRect();shell.scrollBy(box.left+box.width*anchor.u-anchor.x,box.top+box.height*anchor.v-anchor.y)}
 $('prev').disabled=first===1;$('next').disabled=neighbor(first,1)===null;
 $('page').value=first;$('total').textContent=(sheets.length===2?'– '+(first+1)+' ':'')+'of '+doc.numPages;
 if(neighbor(first,1)===null)stopAuto();
 if(focusMark){book.querySelector('.flash')?.scrollIntoView({block:'nearest',inline:'nearest'});focusMark=null}
 for(const n of [neighbor(first,-1),neighbor(first,1)])if(n>=1&&n<=doc.numPages)cached(n).catch(()=>cache.delete(n))
}
function pageImage(sheet){
 const src=sheet.querySelector('canvas'),pageNum=Number(sheet.dataset.page);
 const image=el('canvas');image.width=src.width;image.height=src.height;
 const ctx=image.getContext('2d');ctx.drawImage(src,0,0);
 ctx.globalCompositeOperation='multiply';ctx.globalAlpha=.58;
 for(const mark of marks.filter(m=>m.page===pageNum)){
   if(mark.kind==="marker"){paintInk(ctx,mark,image.width,image.height);continue}
   ctx.fillStyle=mark.color;
   for(const [x,y,w,h] of mark.rects)ctx.fillRect(x*image.width,y*image.height,w*image.width,h*image.height);
 }
 return image;
}
let paperRenderer;
function createPaperRenderer(){
 const canvas=el('canvas','paper-mesh');
 const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:false,powerPreference:'low-power'});
 if(!gl)return null;
 const program=gl.createProgram();
 for(const [kind,source] of [[gl.VERTEX_SHADER,`
 attribute vec4 position;
 attribute vec3 surface;
 varying vec3 uvLight;
 void main(){gl_Position=position;uvLight=surface;}`],[gl.FRAGMENT_SHADER,`
 precision mediump float;
 uniform sampler2D front;
 uniform sampler2D back;
 uniform bool forward;
 varying vec3 uvLight;
 void main(){
   bool recto=gl_FrontFacing==forward;
   vec3 ink=recto?texture2D(front,uvLight.xy).rgb:texture2D(back,vec2(1.0-uvLight.x,uvLight.y)).rgb;
   gl_FragColor=vec4(ink*uvLight.z,1.0);
 }`]]){
   const shader=gl.createShader(kind);gl.shaderSource(shader,source);gl.compileShader(shader);
   gl.attachShader(program,shader);
 }
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
 gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 for(const [name,count,offset] of [['position',4,0],['surface',3,16]]){
   const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,count,gl.FLOAT,false,28,offset)
 }
 const textures=['front','back'].map((name,i)=>{
   gl.uniform1i(gl.getUniformLocation(program,name),i);gl.activeTexture(gl.TEXTURE0+i);
   const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
   for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
   for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
   return tex
 });
 const direction=gl.getUniformLocation(program,'forward');
 return {canvas,gl,load(images,dir){
   images.forEach((img,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img)});
   gl.uniform1i(direction,dir>0?1:0);
 },draw(vertices){
   gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STREAM_DRAW);gl.drawArrays(gl.TRIANGLE_STRIP,0,vertices.length/7);
 }}
}
function mountPaper(m){
 if(paperRenderer===undefined)paperRenderer=createPaperRenderer();
 m.renderer=paperRenderer&&!paperRenderer.gl.isContextLost()?paperRenderer:null;
 const canvas=m.renderer?.canvas||el('canvas','paper-mesh'),scale=Math.min(devicePixelRatio||1,2);
 const area=$('desk');m.stageW=area.clientWidth;m.stageH=area.clientHeight;
 canvas.width=Math.ceil(m.stageW*scale);canvas.height=Math.ceil(m.stageH*scale);
 m.vertices=new Float32Array(2*65*7);
 if(m.renderer)m.renderer.load([m.front.image,m.back.image],m.dir);
 else{m.ctx=canvas.getContext('2d');m.ctx.scale(canvas.width/m.stageW,canvas.height/m.stageH)}
 m.canvas.append(canvas)
}
function drawPaper(m,t,w,h,hinge,top,perspective){
 const {dir,stageW,stageH,ctx,vertices}=m,cy=top+h/2,wave=Math.sin(Math.PI*t);
 let x=hinge,z=0,previous=null;
 if(ctx)ctx.clearRect(0,0,stageW,stageH);
 for(let i=0;i<=64;i++){
   const u=i/64,angle=t*Math.PI+wave*(.49-.90*u),clip=1-z/perspective;
   const sx=hinge+(x-hinge)/clip,half=h/(2*clip),light=1-wave*(.035+.12*(1-u));
   const tx=dir>0?u:1-u;
   for(let side=0;side<2;side++){
     const sy=cy+(side?half:-half),k=(2*i+side)*7;
     vertices[k]=(2*sx/stageW-1)*clip;vertices[k+1]=(1-2*sy/stageH)*clip;
     vertices[k+2]=0;vertices[k+3]=clip;vertices[k+4]=tx;vertices[k+5]=side;vertices[k+6]=light
   }
   if(ctx&&previous){
     const isFront=(sx-previous.sx)*dir>=0,tex=isFront?m.front.image:m.back.image;
     const start=isFront?Math.min(tx,previous.tx):1-Math.max(tx,previous.tx);
     const dx=Math.min(previous.sx,sx),dw=Math.abs(sx-previous.sx)+.85;
     ctx.drawImage(tex,start*tex.width,0,tex.width/64,tex.height,dx,cy-half,dw,2*half);
     ctx.fillStyle='rgba(30,28,22,'+(1-light)+')';ctx.fillRect(dx,cy-half,dw,2*half);
   }
   previous={sx,tx};const mid=angle-wave*.45/64;x+=dir*w/64*Math.cos(mid);z+=w/64*Math.sin(mid);
 }
 if(m.renderer)m.renderer.draw(vertices)
}

function measuredPages(sheets,positioned){
 const desk=$('desk').getBoundingClientRect(),area=shell.getBoundingClientRect(),css=getComputedStyle(shell);
 const dimensions=sheets.map(s=>({w:parseFloat(s.style.width),h:parseFloat(s.style.height)}));
 const maxH=Math.max(...dimensions.map(d=>d.h)),width=dimensions.reduce((a,d)=>a+d.w,0);
 let x=area.left-desk.left+shell.clientLeft+Math.max(parseFloat(css.paddingLeft),(shell.clientWidth-width)/2);
 const y=area.top-desk.top+Math.max(parseFloat(css.paddingTop),(shell.clientHeight-maxH+parseFloat(css.paddingTop)-parseFloat(css.paddingBottom))/2);
 return sheets.map((s,i)=>{
   const d=dimensions[i],r=s.getBoundingClientRect();
   const leaf={...d,x:positioned?r.left-desk.left:x,y:positioned?r.top-desk.top:y+(maxH-d.h)/2,image:pageImage(s)};
   x+=d.w;return leaf;
 });
}
// Work in coordinates perpendicular and parallel to the curl. A strip of paper
// stays flat up to the crease, wraps half a cylinder, then lies face down.
function curlTextures(face,verso,corner){
 const {w,h}=face,angle=corner*Math.atan(Math.min(.27,.33*w/h));
 const nx=Math.cos(angle),ny=Math.sin(angle);
 const corners=[[0,0],[w,0],[w,h],[0,h]].map(([x,y])=>[nx*x+ny*y,-ny*x+nx*y]);
 const qs=corners.map(p=>p[0]),vs=corners.map(p=>p[1]);
 const lo=Math.min(...qs),hi=Math.max(...qs),top=Math.min(...vs),bottom=Math.max(...vs);
 const span=hi-lo,height=bottom-top;
 const density=Math.min(2,face.image.width/w,Math.sqrt(2300000/(span*height)),4096/Math.max(span,height));
 const outline=new Path2D();
 corners.forEach(([q,v],i)=>i?outline.lineTo(q,v):outline.moveTo(q,v));outline.closePath();
 function texture(back){
   const c=el('canvas');c.width=Math.ceil(span*density);c.height=Math.ceil(height*density);
   const ctx=c.getContext('2d');
   ctx.setTransform(nx*density,-ny*density,ny*density,nx*density,-lo*density,-top*density);
   if(back&&verso){ctx.translate(w,0);ctx.scale(-1,1);ctx.drawImage(verso.image,0,0,w,h)}
   else{
     ctx.drawImage(face.image,0,0,w,h);
     if(back){ctx.fillStyle='rgba(248,245,232,.93)';ctx.fillRect(0,0,w,h)}
   }
   return c;
 }
 return {w,h,nx,ny,lo,hi,top,height,density,outline,corners,recto:face.image,front:texture(false),back:texture(true)};
}
function mountCurl(m,corner){
 const face=m.dir>0?m.front:m.back,reverse=m.dir>0?m.back:m.front;
 const paper=curlTextures(face,m.single?null:reverse,m.single?corner:0);
 const frame=el('div','curl-window'),surface=el('canvas','curl-surface');
 const width=paper.w*(m.single?1:2),height=paper.h;
 const scale=Math.min(2,Math.max(1,devicePixelRatio),Math.sqrt(2400000/(width*height)),4096/Math.max(width,height));
 surface.width=Math.ceil(width*scale);surface.height=Math.ceil(height*scale);
 frame.append(surface);m.canvas.append(frame);
 m.curl={...paper,frame,surface,ctx:surface.getContext('2d'),width};
}
function castFlapShadow(c,flatBack,crease,wave){
 const width=Math.min(16,c.w*.045)*wave;
 if(flatBack>=c.hi||width<.1)return;
 const ctx=c.ctx,mirror=crease+flatBack;
 ctx.save();ctx.globalCompositeOperation='source-atop';
 // Only the free edges of the lifted flap cast a contact shadow on the flat page.
 for(let i=0;i<c.corners.length;i++){
   let [q1,y1]=c.corners[i],[q2,y2]=c.corners[(i+1)%4];
   if(Math.max(q1,q2)<=flatBack)continue;
   if(Math.min(q1,q2)<flatBack){
     const y=y1+(y2-y1)*(flatBack-q1)/(q2-q1);
     if(q1<flatBack){q1=flatBack;y1=y}else{q2=flatBack;y2=y}
   }
   const x1=mirror-q1,x2=mirror-q2,length=Math.hypot(x2-x1,y2-y1);
   if(length<.1)continue;
   const dx=width*(y1-y2)/length,dy=width*(x2-x1)/length;
   const gradient=ctx.createLinearGradient(x1,y1,x1+dx,y1+dy);
   gradient.addColorStop(0,'rgba(52,43,28,'+(.21*wave)+')');
   gradient.addColorStop(1,'rgba(52,43,28,0)');
   ctx.fillStyle=gradient;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
   ctx.lineTo(x2+dx,y2+dy);ctx.lineTo(x1+dx,y1+dy);ctx.closePath();ctx.fill();
 }
 ctx.restore();
}
function paintCurl(m,t,w,h,origin,top){
 const c=m.curl,ctx=c.ctx,p=m.dir>0?t:1-t;
 const wave=Math.sin(Math.PI*p),radius=c.w*(m.single ? .105 : .23)*wave;
 const crease=c.hi+(c.lo-c.hi)*p,arc=Math.PI*radius;
 const left=m.single?origin:origin-w;
 Object.assign(c.frame.style,{width:(m.single?w:2*w)+'px',height:h+'px',transform:'translate('+left+'px,'+top+'px)'});
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,c.surface.width,c.surface.height);
 // In one-page view the binding clips the turned portion as it leaves the stack.
 if(m.single&&p>=1)return;
 ctx.scale(c.surface.width/c.width,c.surface.height/c.h);
 if(!m.single)ctx.translate(c.w,0);
 ctx.transform(c.nx,c.ny,-c.ny,c.nx,0,0);
 function strip(a,b,x1,x2,back,shade){
   if(b-a<.001||Math.abs(x2-x1)<.001)return;
   const k=(x2-x1)/(b-a);
   ctx.save();ctx.transform(k,0,0,1,x1-k*a,0);
   // Subpixel overlap keeps adjacent strips watertight on fractional display scales.
   const extra=Math.min(c.hi-b,.55/(Math.abs(k)*c.surface.width/c.width));
   const length=b-a+extra,texture=back?c.back:c.front;
   ctx.drawImage(texture,(a-c.lo)*c.density,0,length*c.density,c.height*c.density,a,c.top,length,c.height);
   if(shade>.002){
     ctx.clip(c.outline);ctx.fillStyle='rgba(49,42,32,'+shade+')';ctx.fillRect(a,c.top,length,c.height);
   }
   ctx.restore();
 }
 // Draw the still-flat text directly from the original PDF rendering.
 ctx.save();ctx.beginPath();ctx.rect(c.lo-1,c.top-1,crease-c.lo+1,c.height+2);ctx.clip();
 ctx.transform(c.nx,-c.ny,c.ny,c.nx,0,0);ctx.drawImage(c.recto,0,0,c.w,c.h);ctx.restore();
 if(p===0)return;
 const flatBack=crease+arc;
 castFlapShadow(c,flatBack,crease,wave);
 const curved=Math.min(arc,c.hi-crease);
 if(curved>.001){
   const steps=Math.max(2,Math.ceil(32*curved/arc));
   for(let i=0;i<steps;i++){
     const a=curved*i/steps,b=curved*(i+1)/steps,angle=(a+b)/(2*radius);
     const start=crease+radius*Math.sin(a/radius),end=crease+radius*Math.sin(b/radius);
     const shade=wave*(.22*Math.sin(angle)**2+.08*Math.max(0,-Math.cos(angle)));
     strip(crease+a,crease+b,start,end,angle>Math.PI/2,shade);
   }
 }
 if(flatBack<c.hi)strip(flatBack,c.hi,crease,crease-(c.hi-flatBack),true,.08*wave);
}
function makeFold(dir,n,old,next,corner){
 const front=dir>0?old.at(-1):old[0],back=dir>0?next[0]:next.at(-1);
 const stage=el('div','turn-film');stage.setAttribute('aria-hidden','true');
 const left=dir>0?(old.length===2&&old[0]):(next.length===2&&next[0]);
 const right=dir>0?(next.length===2&&next[1]):(old.length===2&&old[1]);
 const fixed=[];
 for(const [side,leaf] of [[-1,left],[1,right]])if(leaf){
   const base=el('div','resting-leaf');base.append(leaf.image);stage.append(base);fixed.push({side,base,leaf});
 }
 const m={canvas:stage,dir,n,front,back,fixed,fraction:0,raf:0,single:old.length===1&&next.length===1};
 if(m.single){
   m.underlay=el('div','curl-underlay');
   m.underlay.append((dir>0?back:front).image);stage.append(m.underlay);
 }
 if(old.length===1||next.length===1)mountCurl(m,corner);
 else mountPaper(m);
 $('desk').append(stage);book.style.opacity='0';return m;
}
// Keep both rendered pages in their own layers. Only the upper page moves.
function mountSlide(dir,n,old,next,corner){
 const width=book.offsetWidth,height=book.offsetHeight;
 const holder=el('div','slide-page');
 holder.setAttribute('aria-hidden','true');
 holder.append(...next);
 book.classList.add('sliding');
 book.append(holder);
 const moving=dir>0?old[0]:holder;
 moving.classList.add('sliding-page');
 const m={slide:true,dir,n,moving,canvas:holder,fraction:0,raf:0};
 if(corner){
   const mask=el('div','fold-mask'),back=el('div','curl-surface'),shade=el('div','fold-shade');
   mask.setAttribute('aria-hidden','true');
   mask.append(back,shade);
   book.append(mask);
   const angle=corner*Math.atan(Math.min(.28,.34*width/height));
   m.fold={mask,back,shade,width,height,angle,nx:Math.cos(angle),ny:Math.sin(angle)};
 }
 return m;
}
function slideTransform(m,fraction){
 const distance=m.dir>0 ? fraction : 1-fraction;
 const bend=15*Math.sin(Math.PI*distance);
 return 'translate3d('+(-100*distance)+'%,0,0) perspective(900px) rotateY('+bend+'deg)';
}
// Reflect the paper back across a diagonal crease. All dimensions are measured
// once on pointer-down, so dragging only changes the clip and two transforms.
function foldFrame(m,t){
 const {width,height,angle,nx,ny}=m.fold;
 const travel=m.dir>0?t:1-t;
 const start=nx*width+Math.max(0,ny*height);
 const end=Math.min(0,ny*height);
 const crease=start+(end-start)*travel;
 const top=crease/nx,bottom=(crease-ny*height)/nx;
 const clipPath='polygon(0 0,'+top+'px 0,'+bottom+'px 100%,0 100%)';
 const reflection='matrix('+[1-2*nx*nx,-2*nx*ny,-2*nx*ny,1-2*ny*ny,2*nx*crease,2*ny*crease].join(',')+')';
 return {clipPath,reflection,shade:'translate3d('+top+'px,0,0) rotate('+angle+'rad)'};
}
function paint(m,t){
 if(m.fold){
   const frame=foldFrame(m,t);
   m.moving.style.clipPath=m.fold.mask.style.clipPath=frame.clipPath;
   m.fold.back.style.transform=frame.reflection;
   m.fold.shade.style.transform=frame.shade;
   return;
 }
 if(m.slide){
   m.moving.style.transform=slideTransform(m,t);
   return;
 }
 const {front,back,dir}=m,blend=(a,b)=>a+(b-a)*t;
 const hinge=blend(front.x+(dir<0?front.w:0),back.x+(dir>0?back.w:0));
 const w=blend(front.w,back.w),h=blend(front.h,back.h),top=blend(front.y,back.y);
 if(m.single){
   const x=blend(front.x,back.x);
   Object.assign(m.underlay.style,{width:w+'px',height:h+'px',transform:'translate('+x+'px,'+top+'px)'});
   paintCurl(m,t,w,h,x,top);return;
 }
 const wave=Math.sin(Math.PI*t);
 m.canvas.style.perspective=Math.max(720,w*3.9)+'px';
 m.canvas.style.perspectiveOrigin=hinge+'px '+(top+h/2)+'px';
 for(const {side,base,leaf} of m.fixed){
   base.style.width=leaf.w+'px';base.style.height=leaf.h+'px';
   base.style.transform='translate('+ (hinge+(side<0?-leaf.w:0))+'px,'+(top+(h-leaf.h)/2)+'px)';
   base.style.setProperty('--shade',String(.17*wave));
 }
 if(m.curl)paintCurl(m,t,w,h,hinge,top);
 else drawPaper(m,t,w,h,hinge,top,Math.max(720,w*3.9));
}
async function begin(dir,corner=1,owner=null){
 if(!doc)return;
 dismissMark();
 const n=neighbor(page,dir);if(n===null)return;
 if(motion)return motion.dir===dir?motion:null;
 stopScan();
 const ticket=drawId,sheets=await cached(n);
 if(ticket!==drawId||motion||(owner && owner!==gesture))return null;
 const old=[...book.querySelectorAll('.sheet')];if(!old.length)return;
 const style=turnStyle();
 // Spreads always turn about the spine, including transitions to and from the cover.
 if(!spread() && old.length===1 && sheets.length===1 &&
    (style==='slide'||(style==='auto'&&!corner)||currentWidthFactor()<=1.003)){
   const fold=style==='slide'?0:style==='curl'?(corner||1):corner;
   motion=mountSlide(dir,n,old,sheets,fold);
 }else{
   motion=makeFold(dir,n,measuredPages(old,true),measuredPages(sheets,false),corner);
 }
 paint(motion,0);return motion;
}

async function finish(m,end){
 if(!m||motion!==m)return;
 cancelAnimationFrame(m.raf);const from=m.fraction,start=performance.now(),duration=reduced()?0:Math.max(100,(m.single?700:860)*Math.abs(end-from));
 if(end)rustle();
 if(m.slide){
   const timing={duration:reduced()?0:Math.max(90,(m.fold?340:255)*Math.abs(end-from)),
     easing:'cubic-bezier(.22,.7,.24,1)',fill:'forwards'};
   if(m.fold){
     const frames=[foldFrame(m,from),foldFrame(m,end)];
     const clips=frames.map(frame=>({clipPath:frame.clipPath}));
     m.animations=[
       m.moving.animate(clips,timing),
       m.fold.mask.animate(clips,timing),
       m.fold.back.animate(frames.map(frame=>({transform:frame.reflection})),timing),
       m.fold.shade.animate(frames.map(frame=>({transform:frame.shade})),timing)
     ];
   }else{
     const frames=Array.from({length:9},(_,i)=>({transform:slideTransform(m,from+(end-from)*i/8)}));
     m.animations=[m.moving.animate(frames,timing)];
   }
   m.animations[0].onfinish=()=>{
     if(motion!==m)return;
     if(!end){cancelMotion();return}
     page=m.n;
     draw().then(saveProgress).catch(fail);
   };
   return;
 }
 function frame(now){
 if(motion!==m)return;const t=duration?Math.min(1,(now-start)/duration):1;
 m.fraction=from+(end-from)*(.5-.5*Math.cos(Math.PI*t));paint(m,m.fraction);
 if(t<1)m.raf=requestAnimationFrame(frame);else if(end){page=m.n;draw().then(saveProgress).catch(fail)}else cancelMotion()
 }m.raf=requestAnimationFrame(frame)
}
async function turn(dir){
 if(!doc)return;
 if(motion){if(!motion.slide && motion.dir!==dir)finish(motion,0);return}
 if(reduced()){const n=neighbor(page,dir);if(n!==null){rustle();page=n;await draw();await saveProgress()}return}
 await finish(await begin(dir,turnStyle()==='slide'?0:1),1)
}
function middleZone(event,sheet){
 if(spread()||!book.classList.contains('swipeable'))return false;
 if(turnStyle()!=='auto'||!event.target.closest('.edge'))return true;
 const bounds=sheet.getBoundingClientRect();
 const height=(event.clientY-bounds.top)/bounds.height;
 return height>=.2 && height<=.8;
}

function startSlide(g,dir){
 g.dir=dir;
 pressStart=null;
 const next=neighbor(page,dir);
 if(next===null){gesture=null;return}
 if(reduced())return;
 const corner=turnStyle()==='curl'||(turnStyle()==='auto'&&g.nearCorner)?dir*g.corner:0;
 begin(dir,corner,g).then(m=>{
   if(gesture!==g)return;
   if(!m){gesture=null;return}
   g.m=m;
   if(g.released)completeSlide(g);
   else followFinger(g);
 }).catch(error=>{
   if(gesture===g)cancelMotion();
   fail(error);
 });
}

function followFinger(g){
 if(!g.m||motion!==g.m)return;
 g.m.fraction=g.fraction;
 paint(g.m,g.fraction);
}
function completeSlide(g){
 const commit=g.tap || g.fraction>=.2 || (g.fraction>.045 && g.velocity>.45);
 if(!g.m && !reduced() && commit)return; // Wait for a page still being rendered.
 gesture=null;
 if(g.m)finish(g.m,commit?1:0);
 else if(commit)turn(g.dir).catch(fail);
}

book.addEventListener('pointerdown',event=>{
 if(!event.isPrimary||gesture||motion||wheelSession||pinch||event.button!==0)return;
 const sheet=event.target.closest('.sheet');
 const edge=event.target.closest('.edge');
 if(!sheet||!middleZone(event,sheet)||(!edge && event.pointerType==='mouse' && event.target.closest('.textLayer span, .saved')))return;
 if(!edge&&!getSelection().isCollapsed)return;
 if(edge)getSelection().removeAllRanges();
 if(edge||event.pointerType==='mouse')event.preventDefault();
 if(edge||event.pointerType==='mouse')event.target.setPointerCapture(event.pointerId);
 const bounds=sheet.getBoundingClientRect();
 gesture={slide:true,id:event.pointerId,x:event.clientX,y:event.clientY,
   nearCorner:Math.min(event.clientY-bounds.top,bounds.bottom-event.clientY)<bounds.height*.20,
   corner:event.clientY<bounds.top+bounds.height/2?-1:1,
   lastX:event.clientX,time:event.timeStamp,startTime:event.timeStamp,
   width:sheet.offsetWidth,edge:edge?(edge.classList.contains('right')?1:-1):0,
   fraction:0,velocity:0};
});
book.addEventListener('pointermove',event=>{
 const g=gesture;
 if(!g?.slide||g.id!==event.pointerId||g.released)return;
 const dx=event.clientX-g.x,dy=event.clientY-g.y;
 if(!g.dir){
   if((Math.abs(dy)>8 && Math.abs(dy)>Math.abs(dx)) || event.timeStamp-g.startTime>350 || !getSelection().isCollapsed){
     gesture=null;
     return;
   }
   if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(dy)*1.2)return;
   book.setPointerCapture(event.pointerId);
   startSlide(g,dx<0?1:-1);
   if(gesture!==g)return;
 }
 const dt=event.timeStamp-g.time;
 if(dt>0)g.velocity=g.dir*(g.lastX-event.clientX)/dt;
 g.lastX=event.clientX;
 g.time=event.timeStamp;
 g.fraction=Math.max(0,Math.min(1,-g.dir*dx/(g.width*.88)));
 followFinger(g);
});
book.addEventListener('pointerup',event=>{
 const g=gesture;
 if(!g?.slide||g.id!==event.pointerId)return;
 if(!g.dir){
   if(!g.edge||event.timeStamp-g.startTime>350){gesture=null;return}
   g.tap=true;
   startSlide(g,g.edge);
   if(gesture!==g)return;
 }
 if(event.timeStamp-g.time>90)g.velocity=0;
 g.released=true;
 completeSlide(g);
});
book.addEventListener('pointercancel',event=>{
 if(gesture?.slide&&gesture.id===event.pointerId)cancelMotion();
});

function addEdge(sheet,dir){
 const edge=el('div','edge '+(dir>0?'right':'left'));sheet.append(edge);
 function track(g){
   if(!g.m)return;
   const travel=g.width*(g.m.single?1.12:1.4);
   g.m.fraction=Math.min(1,Math.max(0,g.start-dir*g.moved/travel));paint(g.m,g.m.fraction);
 }
 edge.onpointerdown=e=>{
   if(!e.isPrimary||middleZone(e,sheet)||motion?.slide||(motion&&motion.dir!==dir))return;
   edge.setPointerCapture(e.pointerId);e.preventDefault();
   const bounds=sheet.getBoundingClientRect(),corner=e.clientY<bounds.top+bounds.height/2?-1:1;
   const g={id:e.pointerId,x:e.clientX,width:bounds.width,moved:0,start:motion?.fraction||0};gesture=g;
   if(reduced())return;
   g.ready=begin(dir,dir*corner,g).then(m=>{
     if(gesture===g&&m){cancelAnimationFrame(m.raf);g.m=m;track(g)}
     return m;
   }).catch(fail);
 };
 edge.onpointermove=e=>{
   const g=gesture;if(g?.slide||g?.id!==e.pointerId||g.released)return;
   g.moved=e.clientX-g.x;track(g);
 };
 const release=async(e,cancel)=>{
   const g=gesture;if(g?.slide||g?.id!==e.pointerId||g.released)return;
   g.released=true;if(!cancel)g.moved=e.clientX-g.x;
   if(!g.ready){gesture=null;if(!cancel)await turn(dir);return}
   await g.ready;if(gesture!==g)return;
   track(g);gesture=null;
   if(g.m)finish(g.m,!cancel&&(g.m.fraction>.16||Math.abs(g.moved)<5)?1:0);
 };
 edge.onpointerup=e=>release(e,false).catch(fail);edge.onpointercancel=e=>release(e,true).catch(fail)
}
function selection(){
 const s=getSelection();if(!s.rangeCount||s.isCollapsed)return null;
 const r=s.getRangeAt(0);const result=[];
 for(const sheet of book.querySelectorAll(".sheet")){const layer=sheet.querySelector('.textLayer');if(!r.intersectsNode(layer))continue;const bounds=sheet.getBoundingClientRect(),rects=[],words=[];
 for(const span of layer.querySelectorAll('span:not(.markedContent)')){const t=span.firstChild;if(t?.nodeType!==3||!r.intersectsNode(t))continue;
 const part=document.createRange();part.selectNodeContents(t);if(r.startContainer===t)part.setStart(t,r.startOffset);if(r.endContainer===t)part.setEnd(t,r.endOffset);
 if(!part.toString().trim())continue;words.push(part.toString());for(const box of part.getClientRects())if(box.width&&box.height)rects.push([(box.left-bounds.left)/bounds.width,(box.top-bounds.top)/bounds.height,box.width/bounds.width,box.height/bounds.height])}
 if(rects.length)result.push({bookId:current.id,page:Number(sheet.dataset.page),text:words.join(' '),rects})}
 return result.length?result:null
}
document.addEventListener('selectionchange',()=>{if(!stroke&&!getSelection().isCollapsed)captured=selection()});
async function updateHighlights(entries,add){
 if(!entries.length||current?.id!==entries[0].bookId)return false;
 await write(entries.map(mark=>add?['marks',{...mark,edition:2}]:['marks',mark.id,true]));
 if(current?.id!==entries[0].bookId)return false;
 const ids=new Set(entries.map(mark=>mark.id));
 marks=marks.filter(mark=>!ids.has(mark.id));
 if(add)marks.push(...entries);
 $('count').textContent=marks.length;
 book.querySelectorAll('.sheet').forEach(addMarks);
 if(panel.open)refreshHighlights?.();
 return true;
}
async function removeHighlights(entries){
 if(await updateHighlights(entries,false)){
   const label=entries.length>1?entries.length+' marks':entries[0].kind==='marker'?'Marker':'Highlight';
   notify(label+' removed',async()=>{
     if(await updateHighlights(entries,true))notify(label+' restored');
   });
 }
}
// Highlighter follows text. Marker follows the pointer on any PDF page.
let annotationMode='', inkColor=palette.Honey, stroke=null;
const inkBar=$('colors').parentElement;
const inkTools=Array.from(inkBar.querySelectorAll('[data-ink]'));
const toolChoice=$('tool-choice'), toolList=$('tool-list');
const customInk=$('custom-ink');
function toggleChoices(open,focus=false){
 toolList.hidden=!open;
 toolChoice.setAttribute('aria-expanded',String(open));
 if(open&&focus)(inkTools.find(b=>annotationMode&&b.dataset.ink===annotationMode)||inkTools[0]).focus({preventScroll:true});
}
toolChoice.onclick=()=>toggleChoices(toolList.hidden,true);
toolChoice.onkeydown=e=>{
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();toggleChoices(true,true)}
};
toolList.onkeydown=e=>{
 if(!['ArrowDown','ArrowUp'].includes(e.key))return;
 e.preventDefault();e.stopPropagation();
 const i=inkTools.indexOf(document.activeElement);
 inkTools[(i+(e.key==='ArrowDown'?1:-1)+inkTools.length)%inkTools.length].focus();
};
document.addEventListener('pointerdown',e=>{if(!toolList.hidden&&!e.target.closest('.tool-choice-wrap'))toggleChoices(false)},true);
document.addEventListener('focusin',e=>{if(!toolList.hidden&&!e.target.closest('.tool-choice-wrap'))toggleChoices(false)});
function paintCustom(){
 const shade=prefs.customInk;
 if(!/^#[0-9a-f]{6}$/i.test(shade))return;
 customInk.dataset.shade=shade;
 customInk.style.setProperty('--color',shade);
 customInk.title='Custom color '+shade;
}
paintCustom();
function inkPicker(){
 const selectionAtOpen=selection()||captured;
 const body=showPanel('Custom color');
 const form=el('form','ink-picker'), sampleChip=el('div','ink-preview');
 const label=el('label','ink-hex','Hex color'), hex=el('input');
 hex.type='text';hex.maxLength=7;hex.autocomplete='off';hex.spellcheck=false;
 label.append(hex);sampleChip.append(label);form.append(sampleChip);
 const apply=el('button','use-color','Use color');apply.type='submit';
 const rgb=['Red','Green','Blue'].map(name=>{
   const row=el('label','ink-channel',name),slider=el('input');
   slider.type='range';slider.min=0;slider.max=255;slider.step=1;
   slider.oninput=()=>paint(true);row.append(slider);form.append(row);return slider;
 });
 function paint(updateHex){
   const levels=rgb.map(s=>Number(s.value));
   const color='#'+levels.map(n=>n.toString(16).padStart(2,'0')).join('');
   if(updateHex)hex.value=color;
   sampleChip.style.setProperty('--new-ink',color);
   rgb.forEach((s,i)=>{
     const stop=v=>'rgb('+levels.map((n,k)=>k===i?v:n).join(',')+')';
     s.style.setProperty('--ramp','linear-gradient(to right,'+stop(0)+','+stop(255)+')');
   });
   hex.removeAttribute('aria-invalid');apply.disabled=false;
   return color;
 }
 function setHex(){
   const match=/^#?([a-f0-9]{6})$/i.exec(hex.value.trim());
   if(!match){hex.setAttribute('aria-invalid','true');apply.disabled=true;return}
   rgb.forEach((s,i)=>s.value=parseInt(match[1].slice(2*i,2*i+2),16));
   paint(false);
 }
 hex.oninput=setHex;hex.value=customInk.dataset.shade||'#b99af5';setHex();
 const cancel=button('Cancel',()=>panel.close());cancel.type='button';
 const actions=el('div','ink-actions');actions.append(cancel,apply);form.append(actions);
 form.onsubmit=e=>{
   e.preventDefault();if(apply.disabled)return;
   const color=paint(true);prefs.customInk=color;setting();paintCustom();
   panel.close();captured=selectionAtOpen;
   if(selectionAtOpen?.length)highlight(color).catch(fail);
   else setInk(annotationMode==='marker'?'marker':'text',color);
 };
 body.append(form);
}
customInk.onpointerdown=e=>{captured=selection()||captured;e.preventDefault()};
customInk.onclick=inkPicker;
enableInkTap(customInk);enableInkTap(toolChoice);

function setInk(mode,color=inkColor){
 cancelStroke();
 annotationMode=mode;
 inkColor=color;
 book.dataset.annotation=mode;
 book.style.setProperty('--ink-choice',color);
 inkBar.style.setProperty('--ink-choice',color);
 toggleChoices(false);
 const active=inkTools.find(b=>mode&&b.dataset.ink===mode)||inkTools[0];
 toolChoice.querySelector('.tool-face').replaceChildren(active.querySelector('svg').cloneNode(true),active.querySelector('span').cloneNode(true));
 if(!mode)toolChoice.querySelector('.tool-face span').textContent='Tools';
 toolChoice.dataset.active=mode||'off';
 toolChoice.setAttribute('aria-label','Choose tool, '+(mode?active.getAttribute('aria-label')+' active':'reading'));
 toolChoice.title=mode?active.getAttribute('aria-label')+' active. Choose a tool or turn it off':'Choose annotation tool';
 customInk.setAttribute('aria-pressed',String(!!mode&&mode!=='eraser'&&customInk.dataset.shade===color));

 inkTools.forEach(b=>b.setAttribute('aria-pressed',String(mode===b.dataset.ink)));
 for(const b of $('colors').children)b.setAttribute('aria-pressed',String(!!mode&&mode!=='eraser'&&b.dataset.shade===color));
}
function inkId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
}
async function saveInk(entries,quiet=false){
 const saved=await updateHighlights(entries,true);
 if(saved&&entries.some(m=>m.kind!=='marker'))track('highlight_created');
 if(saved&&!quiet){
   notify('Highlight saved',async()=>{
     if(await updateHighlights(entries,false))notify('Highlight undone');
   });
 }
}
async function highlight(color){
 const sel=selection()||captured;
 if(!sel?.length){
   setInk(annotationMode==='marker'?'marker':annotationMode==='text'&&inkColor===color?'':'text',color);
   return;
 }
 const entries=sel.map(x=>({...x,id:inkId(),edition:2,color}));
 getSelection().removeAllRanges();captured=null;
 if(annotationMode)setInk('text',color);
 await saveInk(entries);
}
for(const b of inkTools){
 b.onclick=()=>{
   captured=null;getSelection().removeAllRanges();
   setInk(b.dataset.ink);
   toolChoice.focus({preventScroll:true});
 };
}
for(const [name,color] of Object.entries(palette)){
 const b=button('',()=>highlight(color));
 b.className='swatch';b.dataset.shade=color;b.style.setProperty('--color',color);
 b.setAttribute('aria-label','Highlight in '+name);b.title='Highlight in '+name;
 b.onpointerdown=e=>{captured=selection()||captured;e.preventDefault()};
 $('colors').append(b);
}
// Some WebViews suppress the next synthesized click after a text drag.
for(const control of [...inkTools,...$('colors').children])enableInkTap(control);
function enableInkTap(control){
 let finger;
 control.addEventListener('touchstart',e=>{finger=e.touches.length===1?e.touches[0]:null},{passive:true});
 control.addEventListener('touchcancel',()=>{finger=null});
 control.addEventListener('touchend',e=>{
   const end=e.changedTouches[0],start=finger;finger=null;
   if(!start||!end||!e.cancelable||e.touches.length||Math.hypot(end.clientX-start.clientX,end.clientY-start.clientY)>12)return;
   e.preventDefault();control.click();
 },{passive:false});
}
setInk('');
function inkPath(sheet,mark,draft=false){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('class','ink-line '+(draft?'ink-draft':'saved')+(focusMark===mark.id?' flash':''));
 svg.dataset.id=mark.id;
 svg.setAttribute('viewBox','0 0 1000 '+mark.height);
 svg.setAttribute('preserveAspectRatio','none');
 svg.setAttribute('aria-hidden','true');
 const path=document.createElementNS(svg.namespaceURI,'path');
 path.setAttribute('stroke',mark.color);
 path.setAttribute('stroke-width',mark.thickness);
 path.setAttribute('d','M'+mark.points.join(' '));
 svg.append(path);sheet.append(svg);
 return svg;
}
function paintInk(ctx,mark,width,height){
 ctx.save();
 ctx.scale(width/1000,height/mark.height);
 ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=mark.thickness;ctx.strokeStyle=mark.color;
 ctx.beginPath();
 for(const [x,y] of mark.points)ctx.lineTo(x,y);
 ctx.stroke();ctx.restore();
}
function findInk(sheet,x,y){
 return Array.from(sheet.querySelectorAll('.saved')).reverse().find(node=>{
   const box=node.getBoundingClientRect();
   if(!node.classList.contains('ink-line'))return x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom;
   const path=node.firstElementChild,pt=node.createSVGPoint();
   pt.x=x;pt.y=y;
   const matrix=path.getScreenCTM();
   return matrix&&path.isPointInStroke(pt.matrixTransform(matrix.inverse()));
 });
}
// Clamp the caret to real text nodes, including OCR words. Blank margins never
// start a selection on a different page.
function inkCaret(sheet,x,y){
 const pos=document.caretPositionFromPoint?.(x,y);
 const range=pos?null:document.caretRangeFromPoint?.(x,y);
 const node=pos?.offsetNode||range?.startContainer;
 if(node?.nodeType!==3||!sheet.contains(node)||!node.parentElement.closest('.textLayer span'))return null;
 const rect=node.parentElement.getBoundingClientRect();
 if(x<rect.left-5||x>rect.right+5||y<rect.top-5||y>rect.bottom+5)return null;
 return [node,pos?.offset??range.startOffset];
}
// Cache page geometry once per gesture. Only commit on release, so a
// cancelled gesture (including pinch zoom) cannot remove annotations.
function startErase(s){
 s.erased=new Map();
 s.nodes=new Map();
 s.lastX=s.x;s.lastY=s.y;
 s.targets=Array.from(book.querySelectorAll('.sheet .saved')).reverse().map(node=>{
   const id=node.dataset.id;
   if(!s.nodes.has(id))s.nodes.set(id,[]);
   s.nodes.get(id).push(node);
   if(!node.classList.contains('ink-line'))return {id,box:node.getBoundingClientRect()};
   const path=node.firstElementChild;
   const matrix=path.getScreenCTM();
   if(!matrix)return null;
   const pad=Number(path.getAttribute('stroke-width'))*Math.max(Math.abs(matrix.a),Math.abs(matrix.d))/2;
   const b=path.getBoundingClientRect();
   return {id,path,point:node.createSVGPoint(),inverse:matrix.inverse(),
     box:{left:b.left-pad,top:b.top-pad,right:b.right+pad,bottom:b.bottom+pad}};
 }).filter(Boolean);
}
function eraseTo(s,x,y){
 const dx=x-s.lastX,dy=y-s.lastY;
 const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/2));
 // Sample between events to catch thin strokes even on a fast swipe.
 for(let i=1;i<=n;i++){
   const px=s.lastX+dx*i/n,py=s.lastY+dy*i/n;
   for(const target of s.targets){
     const {id,box,path,point,inverse}=target;
     if(px<box.left||px>box.right||py<box.top||py>box.bottom)continue;
     if(path){
       point.x=px;point.y=py;
       if(!path.isPointInStroke(point.matrixTransform(inverse)))continue;
     }
     if(!s.erased.has(id)){
       const mark=marks.find(m=>m.id===id);
       if(mark){
         s.erased.set(id,mark);
         for(const node of s.nodes.get(id))node.classList.add('erasing');
       }
     }
     if(!s.moved)break;
   }
 }
 s.lastX=x;s.lastY=y;
}
function restoreErasePreview(s){
 for(const group of s.nodes.values())for(const node of group)node.classList.remove('erasing');
}
function cancelStroke(){
 const s=stroke;stroke=null;
 if(!s)return;
 if(s.erased&&!s.committed)restoreErasePreview(s);
 if(s.frame)cancelAnimationFrame(s.frame);
 s.svg?.remove();
 if(s.sheet.hasPointerCapture(s.id))s.sheet.releasePointerCapture(s.id);
 if(s.mode==='text'){getSelection().removeAllRanges();captured=null}
}
function extendInk(s,e){
 const x=e.clientX,y=e.clientY;
 if(Math.hypot(x-s.x,y-s.y)>4)s.moved=true;
 if(s.mode==='eraser'){eraseTo(s,x,y);return}
 if(s.mode==='text'){
   if(!s.start||!s.moved)return;
   const end=inkCaret(s.sheet,x,y);
   if(end)getSelection().setBaseAndExtent(...s.start,...end);
   return;
 }
 const {left,top,width}=s.box;
 const point=[Math.max(0,Math.min(1000,Math.round((x-left)*1000/width))),Math.max(0,Math.min(s.mark.height,Math.round((y-top)*1000/width)))];
 const pts=s.mark.points,prev=pts[pts.length-1];
 if(prev&&Math.hypot(prev[0]-point[0],prev[1]-point[1])<1.8)return;
 pts.push(point);
 if(!s.svg)s.svg=inkPath(s.sheet,s.mark,true);
 if(!s.frame)s.frame=requestAnimationFrame(()=>{
   s.frame=0;
   s.svg.firstElementChild.setAttribute('d','M'+pts.join(' '));
 });
}
book.addEventListener('pointerdown',e=>{
 if(!annotationMode||!doc||motion||e.button!==0)return;
 if(!e.isPrimary||stroke){cancelStroke();return}
 const sheet=e.target.closest('.sheet');
 if(!sheet||e.target.closest('.edge'))return;
 e.stopImmediatePropagation();e.preventDefault();
 pressStart=null;captured=null;getSelection().removeAllRanges();
 const x=e.clientX,y=e.clientY,box=sheet.getBoundingClientRect();
 const s=stroke={id:e.pointerId,x,y,box,sheet,mode:annotationMode,draw:drawId};
 if(s.mode==='eraser')startErase(s);
 else if(s.mode==='text')s.start=inkCaret(sheet,x,y);
 else s.mark={id:inkId(),bookId:current.id,page:Number(sheet.dataset.page),edition:2,
    kind:'marker',text:'Freehand marker',rects:[],points:[],height:Math.round(1000*box.height/box.width),thickness:18,color:inkColor};
 sheet.setPointerCapture(e.pointerId);
 extendInk(s,e);
},true);
book.addEventListener('pointermove',e=>{
 if(!stroke||stroke.id!==e.pointerId)return;
 e.stopImmediatePropagation();e.preventDefault();
 if(stroke.draw!==drawId){cancelStroke();return}
 extendInk(stroke,e);
},true);
book.addEventListener('pointerup',e=>{
 const s=stroke;
 if(!s||s.id!==e.pointerId)return;
 e.stopImmediatePropagation();e.preventDefault();
 if(s.draw!==drawId){cancelStroke();return}
 extendInk(s,e);
 if(s.mode==='eraser'){
   const entries=Array.from(s.erased.values());
   s.committed=true;cancelStroke();
   if(entries.length)removeHighlights(entries).catch(fail).finally(()=>restoreErasePreview(s));
   return;
 }
 const hit=!s.moved&&findInk(s.sheet,s.x,s.y);
 if(hit){cancelStroke();showMark(hit,s.x,s.y);return}
 if(s.mode==='marker'){
   if(s.mark.points.length===1)s.mark.points.push(s.mark.points[0]);
   s.svg.firstElementChild.setAttribute('d','M'+s.mark.points.join(' '));
   const pending=s.svg;s.svg=null;cancelStroke();
   saveInk([s.mark],true).catch(fail).finally(()=>pending.remove());
   return;
 }
 if(s.start&&!s.moved){
   const [node,index]=s.start,text=node.data;
   let a=index,b=index;
   while(a>0&&!/\s/.test(text[a-1]))a--;
   while(b<text.length&&!/\s/.test(text[b]))b++;
   if(a<b)getSelection().setBaseAndExtent(node,a,node,b);
 }
 const entries=(selection()||[]).map(m=>({...m,id:inkId(),edition:2,color:inkColor}));
 cancelStroke();
 if(entries.length)saveInk(entries,true).catch(fail);
},true);
for(const type of ['pointercancel','lostpointercapture'])book.addEventListener(type,e=>{
 if(stroke?.id===e.pointerId)cancelStroke();
},true);
book.addEventListener('contextmenu',e=>{if(annotationMode)e.preventDefault()});
document.addEventListener('pointerdown',e=>{if(stroke&&stroke.id!==e.pointerId)cancelStroke()},true);
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||panel.open)return;if(!toolList.hidden){toggleChoices(false);toolChoice.focus()}else if(annotationMode)setInk('')});
window.addEventListener('blur',cancelStroke);
let pressStart=null;
book.onpointerdown=e=>{pressStart={x:e.clientX,y:e.clientY};if(!e.target.closest('.edge'))captured=null};
book.addEventListener('pointercancel',()=>{pressStart=null});
function makeCover(entry){
 const cover=el('span','book-cover');
 cover.setAttribute('aria-hidden','true');
 const src=entry.id===sample.id?'/sample/lake-post-cover.jpg':entry.cover;
 if(src){
   const img=el('img');img.alt='';img.src=src;img.loading='lazy';cover.append(img);
 }else cover.append(el('span','cover-type',entry.title));
 return cover;
}
function pageInfo(entry){
 const legacy=entry.id===sample.id&&entry.edition!==2;
 const position=(entry.page||1)+(legacy&&entry.page>1?1:0);
 return {position,total:legacy?sample.pages:entry.pages};
}
function recentDate(timestamp){
 if(!timestamp)return '';
 const date=new Date(timestamp),today=new Date();
 if(date.toDateString()===today.toDateString())return 'Today';
 today.setDate(today.getDate()-1);
 if(date.toDateString()===today.toDateString())return 'Yesterday';
 return date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
}
function confirmRemoval(entry){
 const body=showPanel('Remove from library?');
 const title=el('p','removal-title',entry.title);
 const message=entry.id===sample.id
   ? 'The sample will still be available from Home.'
   : 'This removes the saved copy and its OCR data from this browser. Your original PDF stays on your device. Open the same file again to see your highlights.';
 const actions=el('div','removal-actions');
 const cancel=button('Cancel',()=>panel.close());
 const remove=button('Remove',async()=>{
   if(remove.disabled)return;
   remove.disabled=true;
   cancel.disabled=true;
   const ticket=++loadId;
   try{
     await removeFromLibrary(entry.id);
     try{if(localStorage.getItem('folio.last')===entry.id)localStorage.removeItem('folio.last')}catch{/* Optional cache. */}
     if(current?.id===entry.id && $('reader').hidden){
       const previous=doc;
       current=null;
       doc=null;
       marks=[];
       previous?.destroy().catch(()=>{});
     }
     const books=await read('books');
     if(ticket!==loadId)return;
     renderHome(books);
     if(body.contains(remove)){
       panel.close();
       ($('recents').querySelector('.recent-book')||$('resume')).focus({preventScroll:true});
     }
     notify('Removed from library');
   }finally{
     remove.disabled=false;
     cancel.disabled=false;
   }
 });
 remove.className='confirm-remove';
 actions.append(cancel,remove);
 body.append(title,el('p','help',message),actions);
 cancel.focus();
}
let activeBookMenu=null;
function closeBookMenu(focus=false){
 const menu=activeBookMenu;
 if(!menu)return;
 activeBookMenu=null;
 menu.node.remove();
 if(focus)menu.trigger.focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{
 if(activeBookMenu&&!activeBookMenu.node.contains(e.target))closeBookMenu();
},true);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&activeBookMenu){e.preventDefault();closeBookMenu(true)}
});
$('home').addEventListener('scroll',()=>closeBookMenu(),{passive:true});
window.addEventListener('resize',()=>closeBookMenu());
window.addEventListener('popstate',()=>closeBookMenu());
function renameBook(entry){
 const body=showPanel('Rename book');
 const form=el('form','rename-form');
 const input=el('input','search');
 input.type='text';input.value=entry.title;input.required=true;
 input.setAttribute('aria-label','Book title');
 const actions=el('div','removal-actions');
 const cancel=button('Cancel',()=>panel.close());cancel.type='button';
 const save=el('button','rename-save','Save');save.type='submit';
 input.oninput=()=>{save.disabled=!input.value.trim()};
 form.onsubmit=async e=>{
   e.preventDefault();
   const title=input.value.trim();
   if(!title||save.disabled)return;
   if(title===entry.title){panel.close();return}
   save.disabled=cancel.disabled=true;
   try{
     const latest=await read('books',entry.id);
     if(!latest)throw Error('This book is no longer in your library.');
     await write([['books',{...latest,title}]]);
     if(current?.id===entry.id){
       current.title=title;
       $('bookname').textContent=title;
     }
     const books=await read('books');
     if(!form.isConnected)return;
     renderHome(books);
     panel.close();
     $('recents').querySelectorAll('.recent-book')[books.findIndex(b=>b.id===entry.id)]?.focus({preventScroll:true});
   }catch(err){fail(err);save.disabled=cancel.disabled=false}
 };
 actions.append(cancel,save);
 form.append(input,el('p','help','Only the title in your library will change.'),actions);
 body.append(form);input.focus();input.select();
}
function bookOptions(entry,trigger,x,y){
 closeBookMenu();
 const node=el('div','book-options');
 node.setAttribute('role','menu');node.setAttribute('aria-label','Book options');
 const make=(label,fn)=>{
   const action=button(label,()=>{closeBookMenu(true);fn(entry)});
   action.setAttribute('role','menuitem');
   return action;
 };
 const rename=make('Rename',renameBook),del=make('Delete',confirmRemoval);
 rename.insertAdjacentHTML('afterbegin','<i data-icon="pen"></i>');
 del.insertAdjacentHTML('afterbegin','<i data-icon="trash"></i>');
 node.append(rename,del);icons(node);
 document.body.append(node);
 const rect=trigger.getBoundingClientRect();
 node.style.left=Math.max(8,Math.min((x||rect.left+20),innerWidth-node.offsetWidth-8))+'px';
 node.style.top=Math.max(8,Math.min((y||rect.top+20),innerHeight-node.offsetHeight-8))+'px';
 activeBookMenu={node,trigger};
 node.onkeydown=e=>{
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
     e.preventDefault();(document.activeElement===rename?del:rename).focus();
   }
   if(e.key==='Tab')closeBookMenu(true);
 };
 rename.focus({preventScroll:true});
}
function wireBookOptions(item,open,entry){
 let timer,down,held=false;
 const stop=()=>{clearTimeout(timer);down=null};
 open.setAttribute('aria-haspopup','menu');
 item.addEventListener('contextmenu',e=>{
   e.preventDefault();stop();
   if(activeBookMenu?.trigger!==open)bookOptions(entry,open,e.clientX,e.clientY);
 });
 open.addEventListener('keydown',e=>{
   if(e.key==='F2'){e.preventDefault();renameBook(entry)}
   if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();bookOptions(entry,open)}
 });
 open.addEventListener('pointerdown',e=>{
   stop();held=false;
   if(e.pointerType==='mouse'||!e.isPrimary)return;
   down={x:e.clientX,y:e.clientY};
   timer=setTimeout(()=>{
     if(!down||!open.isConnected)return;
     held=true;bookOptions(entry,open,down.x,down.y);stop();
   },500);
 });
 open.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>9)stop()});
 for(const type of ['pointercancel','pointerup','lostpointercapture'])open.addEventListener(type,stop);
 open.addEventListener('click',e=>{
   if(held||activeBookMenu?.trigger===open){held=false;e.preventDefault();e.stopImmediatePropagation()}
 },true);
}
function recentRow(entry){
 const item=el('li'),open=button('',()=>openBook(entry));
 const name=el('span','recent-name'),position=el('span','recent-position');
 const {position:at,total}=pageInfo(entry);
 name.append(el('strong','',entry.title));
 position.append(el('span','','Page '+at+(total?' of '+total:'')));
 if(total){const bar=el('progress');bar.max=total;bar.value=at;bar.setAttribute('aria-hidden','true');position.append(bar)}
 const date=el('span','recent-date',recentDate(entry.updated));
 if(entry.updated)date.title=new Date(entry.updated).toLocaleString();
 const remove=button('',()=>confirmRemoval(entry));
 remove.className='remove-book';
 remove.title='Remove from library';
 remove.setAttribute('aria-label','Remove '+entry.title+' from library');
 remove.setAttribute('aria-haspopup','dialog');
 remove.innerHTML='<i data-icon="trash"></i>';
 icons(remove);
 open.className='recent-book';
 open.append(makeCover(entry),name,position,date);item.append(open,remove);wireBookOptions(item,open,entry);
 return item;
}
function renderHome(books){
 // The retired sample keeps its own marks and reading position in local storage.
 books=books.filter(entry=>entry.id!=='folio-quiet-hours');
 closeBookMenu();
 books.sort((a,b)=>(b.updated||0)-(a.updated||0)||a.title.localeCompare(b.title));
 const latest=books[0]||sample;
 $('featured-label').textContent=books.length?'Last opened':'Sample book';
 $('featured-title').textContent=latest.title;
 $('featured-art').replaceChildren(makeCover(latest));
 $('resume').querySelector('span').textContent=books.length?'Continue reading':'Read sample';
 $('resume').onclick=()=>openBook(latest).catch(fail);
 document.querySelector('.featured').hidden=false;
 $('recent-count').textContent=books.length?books.length+(books.length===1?' book':' books'):'';
 $('empty-recents').hidden=books.length>0;
 $('sample-link').hidden=!books.length||books.some(entry=>entry.id===sample.id);
 $('recents').replaceChildren(...books.map(recentRow));
}
$('sample-link').onclick=()=>openBook(sample).catch(fail);
async function home(navigate=true){
 setInk('');
 const ticket=++loadId;
 const reading=!$('reader').hidden;
 const progress=reading?saveProgress():Promise.resolve();
 ++drawId;scanVisible([],null,null,notify);stopAuto();cancelMotion();dismissMark();captured=null;
 if(panel.open)panel.close();
 clearTimeout(toastTimer);toast.replaceChildren();getSelection().removeAllRanges();
 if(navigate)changeRoute('#home');
 setView(true);book.replaceChildren();cache.clear();
 $('home').scrollTop=0;
 if(reading&&!$('library-view').hidden)$('home-title').focus({preventScroll:true});
 await progress;
 if(!$('library-view').hidden && ticket===loadId){
   const books=await read('books');
   if(ticket===loadId)renderHome(books);
 }
}
async function followLocation(){
 const id=location.hash==='#read/folio-quiet-hours'?sample.id:location.hash.match(/^#read\/(elf-lake-post|[a-f0-9]{64}|preview-[a-f0-9]+-\d+-\d+)$/)?.[1];
 if(!id){await home(false);return}
 const ticket=++loadId,entry=await read('books',id);
 if(ticket!==loadId)return;
 if(entry||id===sample.id){await openBook(entry||sample);return}
 history.replaceState(null,'','#home');await home(false);notify('Open this PDF to add it to this library.');
}
function markPanel(){const body=showPanel('Highlights');body.append(el('p','help',current?.title||''));const input=el('input','search');input.type='search';input.placeholder='Search saved text';input.setAttribute('aria-label',input.placeholder);const list=el('div');body.append(input,list);
 function fill(){list.replaceChildren();const found=marks.filter(m=>m.text.toLowerCase().includes(input.value.toLowerCase())).sort((a,b)=>a.page-b.page);
 if(!found.length)list.append(el('p','help',marks.length?'No matching highlights.':'Choose a colour and drag across text, or use Marker to draw on a page.'));
 for(const m of found){const row=el('div','row'),go=button('',async()=>{panel.close();focusMark=m.id;page=normalized(m.page);await draw();await saveProgress()}),quote=el('span','quote',m.text);quote.style.setProperty('--color',m.color);quote.append(el('small','','Page '+m.page));go.append(quote);
 const del=button('',()=>removeHighlights([m]));del.setAttribute('aria-label','Delete highlight');del.innerHTML='<i data-icon="trash"></i>';icons(del);row.append(go,del);list.append(row)}}input.oninput=fill;refreshHighlights=fill;fill()}
function backgroundPicker(){
 const field=el('fieldset','backgrounds'),grid=el('div','background-grid');
 const custom=el('label','custom-color','Custom colour'),picker=el('input');
 picker.type='color';picker.value=prefs.customBackground||backgrounds.custom[1];custom.append(picker);
 const active=$('desk').dataset.background;
 custom.hidden=active!=='custom';
 for(const [value,[name,colour]] of Object.entries(backgrounds)){
   const label=el('label','background-option'),input=el('input'),chip=el('span','background-chip');
   input.type='radio';input.name='desk-theme';input.value=value;input.checked=active===value;
   chip.style.setProperty('--swatch',value==='custom'?picker.value:colour);
   input.onchange=()=>{endPreview();prefs.background=value;custom.hidden=value!=='custom';applyBackground();setting()};
   if(value==='custom')picker.oninput=()=>{
     prefs.customBackground=picker.value;chip.style.setProperty('--swatch',picker.value);applyBackground();setting();
   };
   label.append(input,chip,el('span','',name));grid.append(label);
 }
 field.append(el('legend','','Colour theme'),grid,custom);
 return field;
}
function choiceRow(label,options,value,onChange){
 const row=el('label','row',label);
 const select=el('select');
 select.setAttribute('aria-label',label);
 for(const [key,name] of options)select.add(new Option(name,key));
 select.value=value;
 select.onchange=()=>onChange(select.value);
 row.append(select);
 return row;
}
function settings(){
 const body=showPanel('Reading settings');
 body.append(button('Cookie settings',()=>{panel.close();choices()}));
 const animation=choiceRow('Page turn',[
   ['slide','Center slide'],['curl','Corner curl'],['auto','By touch position'],['instant','Instant']
 ],prefs.turnStyle||'auto',value=>{
   cancelMotion();
   prefs.turnStyle=value;
   setting();
 });
 const help=el('p','help','Choose Instant to skip animation. By touch position uses a slide in the middle and a curl at the corners.');
 function showAnimationOptions(){
   animation.hidden=help.hidden=prefs.layout!=='single';
   animation.querySelector('select').disabled=animation.hidden;
 }
 const layout=choiceRow('Page layout',[['auto','Automatic'],['single','Single page']],prefs.layout||'auto',value=>{
   prefs.layout=value;
   showAnimationOptions();
   setting();
   draw().catch(fail);
 });
 showAnimationOptions();
 const background=choiceRow('Background OCR',[['on','On'],['off','Off']],prefs.backgroundOCR===false?'off':'on',value=>{
   prefs.backgroundOCR=value==='on';setting();setBackgroundOCR(prefs.backgroundOCR);
 });
 const explainBackground=el('p','help','Prepare one scanned page ahead while you read. Pauses when the tab is hidden or low battery is detected.');
 const syncBackground=()=>{background.hidden=explainBackground.hidden=prefs.autoOCR===false};
 syncBackground();
 body.append(layout,animation,help,
   choiceRow('Auto OCR',[['on','On'],['off','Off']],prefs.autoOCR===false?'off':'on',value=>{
     prefs.autoOCR=value==='on';setting();setAutoOCR(prefs.autoOCR);syncBackground();
   }),
   el('p','help','Recognize English on scanned pages automatically on this device. Turn off to use the OCR button instead.'),background,explainBackground,backgroundPicker(),
   el('p','help','Drag the outer edge or use the arrow keys to turn pages. Pinch or Ctrl + scroll to zoom.'));
}
$('theme').onclick=()=>showPanel('Appearance').append(backgroundPicker());
$('brand').onclick=()=>{if($('reader').hidden)location.assign('/');else home().catch(fail)};
$('library').onclick=()=>home().catch(fail);$('marks').onclick=markPanel;$('settings').onclick=settings;$('close').onclick=()=>panel.close();panel.onclick=e=>{if(e.target===panel&&!e.target.closest('.panelhead')&&(e.clientX<panel.getBoundingClientRect().left||e.clientX>panel.getBoundingClientRect().right||e.clientY<panel.getBoundingClientRect().top||e.clientY>panel.getBoundingClientRect().bottom))panel.close()};
$('import').onclick=()=>$('file').click();
$('next').onclick=()=>turn(1).catch(fail);$('prev').onclick=()=>turn(-1).catch(fail);
for(const control of [$('settings'),$('ocr'),$('next'),$('prev'),$('toggle-tools')]){
 let down=null;

 control.addEventListener('touchstart',event=>{
   down=event.touches.length===1 ? event.touches[0] : null;
 },{passive:true});
 control.addEventListener('touchcancel',()=>{down=null});
 control.addEventListener('touchend',event=>{
   const start=down, end=event.changedTouches[0];
   down=null;
   if(!start||event.touches.length||control.disabled||!event.cancelable)return;
   if(Math.hypot(start.clientX-end.clientX,start.clientY-end.clientY)>12)return;
   event.preventDefault();
   control.click();
 },{passive:false});
}
let autoTimer=null;
function stopAuto(){clearTimeout(autoTimer);autoTimer=null;$('play').setAttribute('aria-pressed','false');$('play').title='Auto-turn pages'}
function autoPlay(){
 if(autoTimer){stopAuto();return}
 if(!doc||neighbor(page,1)===null)return;
 const tick=()=>{if(!doc||panel.open||document.hidden||neighbor(page,1)===null){stopAuto();return}if(!gesture&&!motion)turn(1).catch(fail);autoTimer=setTimeout(tick,5500)};
 $('play').setAttribute('aria-pressed','true');$('play').title='Pause auto-turn';autoTimer=setTimeout(tick,5500)
}
$('play').onclick=autoPlay;
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAuto()});
document.addEventListener('pointerdown',e=>{if(autoTimer&&!e.target.closest('#play'))stopAuto()},true);
book.addEventListener('click',e=>{
 const sheet=e.target.closest('.sheet');
 if(!sheet||!doc||motion||e.target.closest('.edge')||(annotationMode&&e.detail!==0))return;
 if(e.detail===0&&e.target.matches('button.saved')){
   const bounds=e.target.getBoundingClientRect();
   showMark(e.target,bounds.left+bounds.width/2);removeButton.focus({preventScroll:true});return;
 }
 if(!pressStart||e.detail!==1||!getSelection().isCollapsed||Math.hypot(e.clientX-pressStart.x,e.clientY-pressStart.y)>8)return;
 // The PDF text layer keeps pointer events so dragging across a highlight still selects text.
 const hit=findInk(sheet,e.clientX,e.clientY);
 if(hit){showMark(hit,e.clientX,e.clientY);return}
 if(spread()&&page===1)turn(1).catch(fail)
});
function updateToolbar(){
 const hidden=!!prefs.toolsHidden;
 const toggle=$('toggle-tools');
 $('reading-tools').hidden=hidden;
 document.documentElement.classList.toggle('tools-hidden',hidden);
 toggle.setAttribute('aria-expanded',String(!hidden));
 toggle.title=hidden?'Show reading tools':'Hide reading tools';
 toggle.setAttribute('aria-label',toggle.title);
}
$('toggle-tools').onclick=()=>{
 if(!prefs.toolsHidden)setInk('');
 prefs.toolsHidden=!prefs.toolsHidden;
 updateToolbar();
 setting();
 wakeControls();
};
updateToolbar();
new ResizeObserver(()=>{
 const tools=$('reading-tools');
 $('desk').style.setProperty('--tools-height',tools.offsetHeight+'px');
}).observe($('reading-tools'));
let idleTimer;
function wakeControls(){
 document.documentElement.classList.remove('idle');clearTimeout(idleTimer);
 if(document.fullscreenElement)idleTimer=setTimeout(()=>{if(toolList.hidden&&!panel.open)document.documentElement.classList.add('idle')},2300)
}
for(const event of ['pointermove','pointerdown','keydown','fullscreenchange'])document.addEventListener(event,wakeControls);
const sizeSelect=$('sizing');
function resizeBook(mode,factor=1,anchor=null){
 sizeMode=mode;zoom=factor;sizeSelect.value=mode==='custom'?'custom':mode;
 sizeSelect.options[2].textContent=Math.round(factor*100)+'% width';
 if(mode!=='custom'){prefs.bookSizing=mode;setting()}
 return draw(anchor).catch(fail)
}
sizeSelect.onchange=()=>resizeBook(sizeSelect.value);
function currentWidthFactor(){
 return book.offsetWidth*(spread()&&book.querySelectorAll('.sheet').length===1?2:1)/(shell.clientWidth-parseFloat(getComputedStyle(shell).paddingLeft)-parseFloat(getComputedStyle(shell).paddingRight));
}
let wheelSession=null,wheelTimer,pinch=null;
function touchPair([a,b]){
 return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
   gap:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
}
// Keep the PDF point between the fingertips. Only rasterize once on release.
shell.addEventListener('touchstart',event=>{
 if(event.touches.length!==2 || !book.offsetWidth || panel.open)return;
 if(!Array.from(event.touches).every(t=>shell.contains(t.target)))return;
 if(event.cancelable)event.preventDefault();
 cancelMotion();cancelStroke();stopAuto();pressStart=null;
 clearTimeout(wheelTimer);wheelSession=null;
 const pair=touchPair(event.touches),rect=book.getBoundingClientRect();
 const initial=currentWidthFactor();
 const base=initial*rect.width/book.offsetWidth;
 book.style.transform='';
 const layout=book.getBoundingClientRect();
 book.style.transformOrigin='0 0';
 book.style.willChange='transform';
 pinch={pair,layout,initial,base,ticket:drawId,
   u:(pair.x-rect.left)/rect.width,v:(pair.y-rect.top)/rect.height};
 previewPinch(pair);
},{passive:false});
function previewPinch(pair){
 const {layout,initial,base,u,v}=pinch;
 const factor=Math.max(.35,Math.min(3,base*pair.gap/pinch.pair.gap));
 const ratio=factor/initial;
 const dx=pair.x-layout.left-u*layout.width*ratio;
 const dy=pair.y-layout.top-v*layout.height*ratio;
 pinch.factor=factor;
 pinch.anchor={x:pair.x,y:pair.y,u,v};
 book.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+ratio+')';
}
shell.addEventListener('touchmove',event=>{
 if(!pinch||event.touches.length!==2||pinch.ticket!==drawId)return;
 if(event.cancelable)event.preventDefault();
 previewPinch(touchPair(event.touches));
},{passive:false});
shell.addEventListener('touchend',event=>{
 if(!pinch||event.touches.length>=2)return;
 const session=pinch;pinch=null;book.style.willChange='';
 if(session.ticket===drawId)resizeBook('custom',session.factor,session.anchor);
 else book.style.transform='';
});
shell.addEventListener('touchcancel',()=>{if(pinch)cancelWheelPreview()});
shell.addEventListener('wheel',event=>{
 if(!(event.ctrlKey||event.metaKey)||!book.offsetWidth||panel.open||motion||pinch)return;
 event.preventDefault();
 const rect=book.getBoundingClientRect();
 const base=currentWidthFactor();
 const x=Math.max(rect.left,Math.min(event.clientX,rect.right));
 const y=Math.max(rect.top,Math.min(event.clientY,rect.bottom));
 const u=(x-rect.left)/rect.width,v=(y-rect.top)/rect.height;
 const units=event.deltaMode===1?16:event.deltaMode===2?shell.clientHeight:1;
 const delta=Math.max(-160,Math.min(160,event.deltaY*units));
 const factor=Math.max(.35,Math.min(3,base*rect.width/book.offsetWidth*Math.exp(-delta*.006)));
 const ratio=factor/base;
 // Keep the point under the cursor stationary in the live preview.
 book.style.transform='none';
 const layout=book.getBoundingClientRect();
 book.style.transformOrigin='0 0';
 book.style.transform='translate('+(x-layout.left-u*layout.width*ratio)+'px,'+(y-layout.top-v*layout.height*ratio)+'px) scale('+ratio+')';


 wheelSession={factor,anchor:{x,y,u,v}};
 clearTimeout(wheelTimer);
 wheelTimer=setTimeout(()=>{
   const session=wheelSession;wheelSession=null;
   if(session)resizeBook('custom',session.factor,session.anchor);
 },130);
},{passive:false});
function cancelWheelPreview(){
 pinch=null;book.style.willChange='';
 clearTimeout(wheelTimer);wheelSession=null;
 book.style.transform='';
}
function syncZoom(){
 $('smaller').disabled=currentWidthFactor()<=.35;
 $('zoom').disabled=currentWidthFactor()>=3;
}
function zoomBy(mult){
 resizeBook('custom',Math.min(3,Math.max(.35,currentWidthFactor()*mult)))
}
$('zoom').onclick=()=>zoomBy(1.25);$('smaller').onclick=()=>zoomBy(1/1.25);
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify('Full screen is unavailable in this browser window.')}};

$('sound').onclick=()=>{prefs.sound=prefs.sound===false;setting();if(prefs.sound)rustle()};
$('page').onchange=async()=>{if(!doc)return;page=normalized(Number($('page').value));await draw();await saveProgress()};
document.onkeydown=e=>{if($('reader').hidden||panel.open||e.target.matches('input,textarea,select')||e.ctrlKey||e.altKey||e.metaKey)return;if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();turn(e.key==='ArrowRight'?1:-1).catch(fail)}};

let resizeTimer;new ResizeObserver(()=>{
 clearTimeout(resizeTimer);
 resizeTimer=setTimeout(()=>{if(doc&&!$('reader').hidden&&layoutKey()!==cacheKey)draw().catch(fail)},140);
}).observe(shell);
icons();soundLabel();
export function showLibrary(){return home().catch(fail)}
export function loadFile(file){return openBook(null,file).catch(fail)}
export async function showSample(){
 try{await openBook(await read('books',sample.id)||sample)}catch(error){fail(error)}
}
const warmPaper=()=>{if(!$('reader').hidden&&spread()&&!reduced()&&paperRenderer===undefined)paperRenderer=createPaperRenderer()};
async function route(){
 try{await followLocation()}catch(e){
   if(location.hash.startsWith('#read/')){history.replaceState(null,'','#home');await home(false).catch(()=>renderHome([]))}
   fail(e);
 }
}
export {route};




// Show native scrollbar thumbs briefly after a scroll, zoom or approach to an edge.
let scrollTimer;
function revealScroll(){
 if($('reader').hidden)return;
 shell.classList.add('scrolling');
 clearTimeout(scrollTimer);
 scrollTimer=setTimeout(()=>shell.classList.remove('scrolling'),1100);
}
shell.addEventListener('scroll',revealScroll,{passive:true});
shell.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||e.buttons)return;
 const r=shell.getBoundingClientRect();
 if(r.right-e.clientX<18||r.bottom-e.clientY<18)revealScroll();
},{passive:true});
new ResizeObserver(revealScroll).observe(book);
