'use strict';
// Android places the mini player just above YouTube's own bottom navigation.
// Only geometry and transient UI state cross the bridge, never search text.
(()=>{
  if(TubeLens.watch)return;
  const navigation='ytm-pivot-bar-renderer,ytm-pivot-bar,ytm-bottom-navigation-renderer,.pivot-bar-renderer';
  const dialogs='ytm-engagement-panel,ytm-bottom-sheet-container-renderer,#dialog-container [role=dialog],'+
    'ytm-searchbox [role=listbox],ytm-searchbox input:not([type=hidden]),[aria-modal=true]';
  let current,lastSent='',scheduled=0;
  const resize=new ResizeObserver(schedule);
  const attrs=new MutationObserver(schedule);
  function visible(el){
    const r=el.getBoundingClientRect();
    return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&getComputedStyle(el).visibility==='visible';
  }
  function measure(){
    scheduled=0;
    if(document.hidden||!document.body||!innerHeight||!innerWidth)return;
    const bar=Array.from(document.querySelectorAll(navigation)).find(n=>n.clientWidth>innerWidth*.6&&visible(n));
    if(bar!==current){
      attrs.disconnect();resize.disconnect();current=bar;
      if(bar){
        resize.observe(bar);
        attrs.observe(bar,{attributes:true,attributeFilter:['style','hidden','class']});
      }
    }
    const rect=bar?.getBoundingClientRect();
    const height=rect&&rect.top>=innerHeight-136&&rect.bottom>=innerHeight-8?
      Math.max(0,Math.ceil(innerHeight-rect.top)):0;
    const shorts=/^\/shorts(?:\/|$)/.test(location.pathname);
    const modal=!shorts&&([...document.querySelectorAll(dialogs)].some(visible)||
      !!document.activeElement?.matches('input,textarea,[contenteditable=true],[role=textbox]'));
    const key=[height,shorts,modal].join('/');
    if(key===lastSent)return;
    lastSent=key;
    TubeLens.send('navigation',{height,shorts,modal});
  }
  function schedule(){
    if(!scheduled&&!document.hidden)scheduled=requestAnimationFrame(measure);
  }
  TubeLens.on(m=>{
    if(m.op==='reserve'){
      const root=document.documentElement;
      if(!root)return;
      const amount=Math.max(0,Math.min(110,Number(m.value)||0));
      root.toggleAttribute('data-tl-reserved',!!amount);
      if(amount)root.style.setProperty('--tl-reserve',amount+'px');
      else root.style.removeProperty('--tl-reserve');
    }
    if(m.op==='init'||m.op==='resize'||m.op==='show'){lastSent='';schedule();}
  });
  TubeLens.ready(()=>{schedule();setInterval(schedule,1900)});
  for(const name of ['yt-navigate-finish','yt-page-data-updated','visibilitychange','focusin','focusout','click','transitionend'])
    document.addEventListener(name,schedule,true);
  for(const name of ['resize','pageshow','popstate'])window.addEventListener(name,schedule);
  window.visualViewport?.addEventListener('resize',schedule);
})();
