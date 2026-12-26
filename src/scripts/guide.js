// The sample spread is independent of PDF.js. Only opening a book starts that engine.
const zone = document.querySelector('.volume');
if(zone){
const pens = [...document.querySelectorAll('.preview-pens button')];
pens.forEach((pen,i)=>pen.onclick=()=>{
  pens.forEach(item=>item.setAttribute('aria-pressed',String(pen===item)));
  zone.style.setProperty('--marker',['#ffdf73','#b3d6ad','#efb1b8','#a9d8f5'][i]);
});
const pages = [...zone.querySelectorAll('.recto')];
const dots = [...document.querySelectorAll('.indicators button')];
const prev = document.querySelector('#older'), next = document.querySelector('#newer');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const last = pages.length - 1;
let position=0, goal=0, speed=0, drag, frame, time;
const clamp=(x,max)=>Math.min(max,Math.max(0,x));
function paint(){
  pages.forEach((page,i)=>{
    const t=clamp(position-i,1);
    page.style.transform='rotateY('+(-180*t)+'deg)';
    page.style.zIndex=t<.5?pages.length-i:i+1;
    page.setAttribute('aria-hidden',String(i!==goal));
    page.inert=i!==goal;
    page.querySelector('.leaf-back')?.setAttribute('aria-hidden','true');
  });
  zone.style.translate=(position<0||position>last)?(clamp(position,last)-position)*25+'%':'';
}
function animate(now){
  let dt=Math.min(.04,(now-time)/1000);
  time=now;
  // Solve a critically damped spring directly for variable refresh rates.
  const k=15, diff=position-goal, exp=Math.exp(-k*dt), carry=speed+k*diff;
  position=goal+(diff+carry*dt)*exp;
  speed=(speed-k*carry*dt)*exp;
  if(Math.abs(position-goal)<.0008&&Math.abs(speed)<.025){
    position=goal; speed=0; frame=0;
  }else frame=requestAnimationFrame(animate);
  paint();
}
function turn(to){
  goal=clamp(to,last);
  prev.disabled=goal===0;
  next.disabled=goal===last;
  dots.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===goal)));
  if(reduced.matches){
    cancelAnimationFrame(frame);frame=speed=0;position=goal;paint();
  }else if(!frame){
    time=performance.now();frame=requestAnimationFrame(animate);
  }
}
prev.onclick=()=>turn(goal-1);
next.onclick=()=>turn(goal+1);
dots.forEach((button,i)=>button.onclick=()=>turn(i));
zone.onkeydown=e=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();turn(goal+(e.key==='ArrowLeft'?-1:1));
  }
};
zone.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary)return;
  cancelAnimationFrame(frame);frame=0;
  zone.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,start:e.clientX,x:e.clientX,t:e.timeStamp,from:position,width:zone.clientWidth,moved:false};
};
zone.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const delta=drag.start-e.clientX;
  if(!drag.moved&&Math.abs(delta)<6)return;
  drag.moved=true;
  const dt=e.timeStamp-drag.t;
  if(dt>0)speed=.4*speed+.6*1000*(drag.x-e.clientX)/drag.width/dt;
  drag.x=e.clientX;drag.t=e.timeStamp;
  const raw=drag.from+delta/drag.width;
  position=clamp(raw,last)+.23*(raw-clamp(raw,last));
  if(!reduced.matches)paint();
};
zone.onlostpointercapture=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(e.timeStamp-drag.t>75)speed=0;
  const projected=position+clamp(.2*speed+.42,.84)-.42;
  const step=projected-drag.from;
  const target=drag.moved
    ? (Math.abs(step)>.22? Math.round(drag.from)+Math.sign(step):Math.round(position))
    : goal+(drag.start<zone.getBoundingClientRect().left+drag.width/2?-1:1);
  drag=null;
  turn(target);
};
zone.onpointercancel=()=>{drag=null;speed=0;turn(goal)};
turn(0);
}
const menus=[...document.querySelectorAll('.tools-menu')];
document.addEventListener('click',event=>menus.forEach(menu=>{if(!menu.contains(event.target))menu.open=false}));
document.addEventListener('keydown',event=>{
  if(event.key==='Escape')for(const menu of menus)if(menu.open){menu.open=false;menu.querySelector('summary').focus()}
});
