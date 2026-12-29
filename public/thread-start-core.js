// Starting a T3 thread from Flow, without the DOM (thread-start.js has the dialog).
//   cardStart(card, {env, id})        {title, text}: a card as a thread's title and first message. id: for a card whose
//                                     number another card may have too (one shared with you)
//   pickProject(list, project, last)  the T3 project a Flow project's card most likely belongs in, or null
//   parseThread(request)              "start a thread to fix the login" -> {text}, or null when it is something else
export const START_MAX=8000,TITLE_MAX=160;
const cut=(s,n)=>s.length<=n?s:s.slice(0,n-1).replace(/[\uD800-\uDBFF]$/,'')+'…';

export function cardStart(card,{env='',id=''}={}){
  const title=cut(`#${card.number} ${card.title}`,TITLE_MAX);
  const head=`Work on Flow card #${card.number}: ${card.title}${env?`\nFlow environment: ${env}`:''}${id?`\nFlow card id: ${id}`:''}`;
  const list=(card.checklist||[]).map(x=>`- [${x.done?'x':' '}] ${x.text}`).join('\n');
  const links=(card.links||[]).map(l=>`- ${l.url}`).join('\n');
  const tail=[list&&'Checklist:\n'+list,links&&'Links:\n'+links].filter(Boolean).join('\n\n');
  // A very long description gives way first; the checklist and links stay whole when they fit.
  const room=START_MAX-head.length-tail.length-4,about=(card.description||'').trim();
  const text=[head,about&&room>80?cut(about,room):'',tail].filter(Boolean).join('\n\n');
  return {title,text:cut(text,START_MAX)};
}

const key=s=>String(s||'').toLowerCase().replace(/\.git$/,'').replace(/[^\p{L}\p{N}]+/gu,'');
const repoKey=r=>key(String(r||'').replace(/[?#].*$/,'').replace(/\/+$/,'').split(/[/:]/).at(-1));
// list: [{source, id, title, folder}], most recently used first, so the first of several equal matches wins.
// last: the {source, id} picked for this Flow project before.
export function pickProject(list,project,last){
  const again=last&&list.find(p=>p.source===last.source&&p.id===last.id);if(again)return again;
  if(!project)return null;
  const repos=new Set((project.repos||[]).map(repoKey).filter(Boolean)),name=key(project.name);
  return list.find(p=>repos.has(key(p.folder)))||(name&&(list.find(p=>key(p.title)===name)||list.find(p=>key(p.folder)===name)))||null;
}

export function parseThread(request){
  const m=/^(?:please\s+)?(?:(?:start|create|open|begin|make)\s+(?:a\s+|an\s+)?(?:new\s+)?|new\s+)(?:t3\s+|agent\s+|coding\s+)?thread(?:\s*[:,–-]\s*|\s+(?:to|for|about|on|that)(?:\s+|$)|\s+|$)([^]*)$/i.exec(String(request||'').trim());
  return m?{text:m[1].trim()}:null;
}
