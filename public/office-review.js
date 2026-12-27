// The same work samples appear on a desk, in the agent panel and in the full-size viewer.
// Reviews are explicit reports from the owner. Running tests never implies that they passed.
import {esc} from './ui.js';
import {icon} from './icons.js';
import {fadeIn} from './motion.js';

import {RESULTS,reviewsOf,workSteps,reviewIndex} from './office-review-core.js';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const time=at=>at?new Date(at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
const when=at=>at?`<time datetime="${esc(at)}" title="${esc(new Date(at).toLocaleString())}">${esc(time(at))}</time>`:'';

// Keep one small copy per visible post and reuse its local URL for the larger viewer.
// The server caps each owner's set. Release images immediately on expiry, replay or exit.
export function createReviewImages(env){
  const cache=new Map();
  function load(id){
    if(cache.has(id))return cache.get(id);
    const abort=new AbortController(),entry={abort};
    cache.set(id,entry);
    entry.ready=(async()=>{
      try{
        const res=await fetch(`/api/office/${encodeURIComponent(env)}/review/${encodeURIComponent(id)}`,{signal:abort.signal,cache:'no-store'});
        if(!res.ok)throw Error();
        const blob=await res.blob();
        if(abort.signal.aborted)return;
        const img=new Image();
        img.src=entry.url=URL.createObjectURL(blob);
        await img.decode();
        if(abort.signal.aborted)return;
        const thumb=document.createElement('canvas'),scale=Math.min(1,256/img.width,144/img.height);
        thumb.width=Math.max(1,Math.round(img.width*scale));thumb.height=Math.max(1,Math.round(img.height*scale));
        thumb.getContext('2d').drawImage(img,0,0,thumb.width,thumb.height);
        entry.thumb=thumb;entry.since=performance.now();
      }catch{entry.error=true}
    })();
    return entry;
  }
  function release(id){
    const item=cache.get(id);
    if(!item)return;
    item.abort.abort();if(item.url)URL.revokeObjectURL(item.url);cache.delete(id);
  }
  return {
    load,release,
    retain(agents=[]){
      const keep=new Set(agents.flatMap(reviewsOf).map(r=>r.id));
      for(const id of cache.keys())if(!keep.has(id))release(id);
    },
    image(a){
      const r=reviewsOf(a)[0];
      return r?.image?load(r.id).thumb||null:null;
    },
    opacity(a){
      const item=cache.get(reviewsOf(a)[0]?.id);
      if(!item?.thumb)return 0;
      const elapsed=performance.now()-item.since;
      return elapsed>=180||reduced()?1:elapsed/180;
    },
  };
}

// Only the changing content cross-fades. The controls keep their focus and click target.
function replaceBody(el,html){
  if(el.firstElementChild&&!reduced()&&el.animate){
    const old=el.firstElementChild;
    old.inert=true;old.style.position='absolute';old.style.inset='0 0 auto';
    old.animate([{opacity:1},{opacity:0}],{duration:160,fill:'forwards'}).finished.catch(()=>{}).then(()=>old.remove());
  }else el.replaceChildren();
  el.insertAdjacentHTML('afterbegin',html);
  fadeIn([el.firstElementChild]);
}

export function createDeskPanel(root,images){
  const desk=document.createElement('section');desk.className='of-review';desk.setAttribute('aria-label','Desk activity');
  desk.innerHTML=`<div class="of-review-body"></div>
    <div class="of-review-nav" hidden>
      <button type="button" class="ib" data-review="newer" aria-label="Newer report">${icon('chevL')}</button>
      <span></span>
      <button type="button" class="ib" data-review="older" aria-label="Older report">${icon('chevR')}</button>
    </div>`;
  const body=desk.firstElementChild,nav=desk.lastElementChild;
  let current=null,selected=null,signature='',dialog=null;
  function afterExit(el,cleanup){
    const animations=el?.getAnimations?.()||[];
    if(animations.length)Promise.allSettled(animations.map(x=>x.finished)).then(cleanup);
    else cleanup();
  }
  function close(panel){
    dialog?.close();dialog=null;
    current=null;selected=null;signature='';
    afterExit(panel,()=>{if(!current){desk.remove();body.replaceChildren()}});
  }
  function expand(r){
    const item=images.load(r.id);
    if(!item.thumb)return;
    const viewer=document.createElement('dialog');
    viewer.className='of-review-view';viewer.setAttribute('aria-label','Desk screenshot');
    viewer.innerHTML=`<header><b>${esc(r.title)}</b>${when(r.at)}<button type="button" class="ib" aria-label="Close screenshot">${icon('x')}</button></header><img alt="${esc(r.title)}">`;
    viewer.querySelector('img').src=item.url;
    viewer.querySelector('button').onclick=()=>viewer.close();
    viewer.onclick=e=>{if(e.target===viewer)viewer.close()};
    viewer.onclose=()=>{if(dialog===viewer)dialog=null;afterExit(viewer,()=>viewer.remove())};
    viewer.dataset.reviewId=r.id;
    root.append(viewer);dialog=viewer;viewer.showModal();
  }
  function paint(){
    const items=reviewsOf(current),index=reviewIndex(items,selected),r=items[index];
    if(!index)selected=null; // Follow the latest until the reader deliberately steps back.
    if(dialog&&!items.some(x=>x.id===dialog.dataset.reviewId))dialog.close();
    nav.hidden=items.length<2;
    if(!nav.hidden){
      nav.firstElementChild.disabled=index===0;nav.lastElementChild.disabled=index===items.length-1;
      const counter=nav.querySelector('span'),n=`${index+1} / ${items.length}`;
      if(counter.textContent!==n){counter.textContent=n;fadeIn([counter])}
    }
    const rows=r?[]:workSteps(current);
    desk.hidden=!r&&!rows.length;
    const sig=r?.id||JSON.stringify(rows);
    if(sig===signature)return;
    signature=sig;
    if(!r){
      replaceBody(body,`<div class="of-review-steps"><strong>${icon('terminal',14)} Recent work</strong>
        ${rows.map(s=>`<div><span title="${esc(s.title)}">${esc(s.title)}</span>${when(s.at)}</div>`).join('')}</div>`);
      return;
    }
    const result=RESULTS[r.status];
    replaceBody(body,`<div class="of-report">
      <div class="of-review-meta" title="Reported by your agent. Only you can see this report." style="color:${result.color}">${icon(result.icon,14)}${result.name}${when(r.at)}</div>
      ${r.image?'<div class="of-review-photo"></div>':''}
      <div class="of-review-title" title="${esc(r.title)}">${esc(r.title)}</div>
    </div>`);
    if(!r.image)return;
    const frame=body.firstElementChild.querySelector('.of-review-photo'),item=images.load(r.id);
    const show=()=>{
      if(frame!==body.firstElementChild?.querySelector('.of-review-photo'))return;
      frame.removeAttribute('aria-busy');
      if(item.error){
        frame.innerHTML='<span>Screenshot unavailable</span><button type="button" data-review="retry">Retry</button>';
      }else{
        frame.innerHTML=`<button type="button" data-review="expand" aria-label="Enlarge screenshot"><img alt="${esc(r.title)}">${icon('fit',16)}</button>`;
        frame.querySelector('img').src=item.url;
      }
      fadeIn([frame.firstElementChild]);
    };
    if(item.thumb||item.error)show();
    else{frame.setAttribute('aria-busy','true');item.ready.then(show)}
  }
  desk.onclick=e=>{
    const action=e.target.closest('[data-review]')?.dataset.review;
    if(!action||!current)return;
    const items=reviewsOf(current),i=reviewIndex(items,selected);
    if(action==='expand'){expand(items[i]);return}
    if(action==='retry'){images.release(items[i].id);signature=''}
    else selected=items[i+(action==='older'?1:-1)]?.id;
    paint();
  };
  return {
    close,
    attach(slot,a){
      if(!slot||!a||a.private){close();return}
      if(current&&(a.id!==current.id||a.source!==current.source))close();
      current=a;
      if(desk.parentNode!==slot)slot.append(desk);
      paint();
    },
  };
}
