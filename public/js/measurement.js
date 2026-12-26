// Keep automatic measurement separate from the reader DOM and its changing document title.
if(parent!==window && location.hostname==='www.elfreader.com'){
 const id='G-JWVJF6C0WH';
 const path=parent.location.pathname;
 const safePath=/^\/(?:pdf-to-flipbook\/|pdf-highlighter\/|pdf-ocr\/|pdf-dark-mode\/|faq\/|android\/|privacy-policy\/|terms-and-conditions\/|about-us\/|contact-us\/)?$/.test(path)?path:'/';
 const page={page_location:location.origin+safePath,page_title:'Elf Reader '+safePath,page_referrer:''};
 history.replaceState(null,'',safePath);
 document.title=page.page_title;
 window.dataLayer=[];
 function gtag(){dataLayer.push(arguments)}
 gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
 gtag('set',page);
 gtag('js',new Date());
 gtag('config',id,{...page,send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,cookie_domain:location.hostname});
 
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin)return;
  const {name,seconds}=e.data||{};
  if(['pdf_open','sample_read','highlight_created','ocr_used','dark_mode_enabled'].includes(name))gtag('event',name,page);
  if(name==='reading_duration'&&Number.isSafeInteger(seconds)&&seconds>0)gtag('event',name,{...page,reading_seconds:seconds,value:seconds});
 });
 const tag=document.createElement('script');
 tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+id;
 document.head.append(tag);
 parent.postMessage('reader-metrics-ready',location.origin);
}
