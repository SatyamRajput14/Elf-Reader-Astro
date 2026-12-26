const get = id => document.getElementById(id);
const root = document.querySelector('.faq-wrap');
const query = get('faq-search');
const select = get('faq-topic');
const clear = get('clear-query');
const status = root.querySelector('.faq-status');
const topics = [...root.querySelectorAll('[data-filter]')];
const home = get('home');

const words = text => text.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g,' ').trim();
const common = new Set('a an are can cant do does for how i in is it my of on pdf pdfs the to with why'.split(' '));
const groups = [...root.querySelectorAll('.topic-group')].map(section => ({
  section,
  items: [...section.querySelectorAll('.faq-item')].map(item => ({
    item, text: words([item.querySelector('summary').textContent, item.querySelector('p').textContent,
      item.dataset.terms, section.querySelector('h2').textContent].join(' '))
  }))
}));

function filter() {
  const raw = words(query.value);
  const terms = raw.split(' ').filter(word => !common.has(word));
  if (!terms.length && raw && !['pdf','pdfs'].includes(raw)) terms.push(raw);
  let total = 0;
  for (const {section,items} of groups) {
    const showTopic = select.value==='all' || section.dataset.topic===select.value;
    let matches = 0;
    for (const {item,text} of items) {
      const match = showTopic && terms.every(term=>text.includes(term));
      item.hidden = !match;
      if (match) matches++;
    }
    section.hidden = !matches;
    total+=matches;
  }
  for(const button of topics)button.setAttribute('aria-pressed',String(button.dataset.filter===select.value));
  clear.hidden = !query.value;
  root.querySelector('kbd').hidden = !!query.value;
  get('faq-empty').hidden = total!==0;
  status.textContent = raw ? total+' matching question'+(total===1?'':'s') : '';
}
function resetFragment() {
  if (location.hash && root.querySelector('.faq-item:target')) history.replaceState(history.state,'',location.pathname+location.search);
}
function chooseTopic(value) {
  select.value=value;
  resetFragment();
  filter();
  // Keep the first match in view when switching topics from the sticky rail.
  const top = root.querySelector('.faq-grid').getBoundingClientRect().top;
  if (top < 110) home.scrollTop+=top-110;
}
for (const button of topics) button.onclick=()=>chooseTopic(button.dataset.filter);
select.onchange=()=>chooseTopic(select.value);
query.oninput=()=>{resetFragment();filter()};
clear.onclick=()=>{query.value='';query.focus();filter()};
get('reset-faq').onclick=()=>{query.value='';chooseTopic('all');query.focus()};
document.addEventListener('keydown',event=>{
  if (get('guide').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
  if(event.key==='/' && !event.target.closest('input,select,textarea')){
    event.preventDefault(); query.focus();query.select();
  }
  if(event.key==='Escape' && event.target===query) clear.click();
});

for (const button of root.querySelectorAll('[data-open-file]')){
  button.onclick=()=>get('try-file').click();
}
for (const anchor of root.querySelectorAll('.faq-permalink')) {
  let timer;
  anchor.onclick=async event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    const label=anchor.querySelector('span');
    try {
      await navigator.clipboard.writeText(anchor.href);
      label.textContent='Copied';
    } catch {
      window.prompt('Copy this link',anchor.href);
    }
    clearTimeout(timer);
    timer=setTimeout(()=>label.textContent='Copy link',2000);
  };
}
function showTarget(){
  const target=get(location.hash.slice(1));
  if (!target?.classList.contains('faq-item')) return;
  if(target.hidden || target.parentElement.hidden){
    query.value='';select.value='all';filter();
  }
  target.open=true;
  requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
}
window.addEventListener('hashchange',showTarget);
root.querySelector('.faq-find').hidden=false;
root.querySelector('.faq-filters').hidden=false;
filter();
// The reader resets the scroll position when it initializes the library.
// Open shared answers after the initial route has been handled.
if (document.readyState==='complete') showTarget();
else window.addEventListener('load',showTarget,{once:true});

