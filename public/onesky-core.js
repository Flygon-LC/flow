// OneSky commands are local, deterministic and side-effect free. A request that isn't
// understood stays in the dialog until the user chooses an action or a handoff.
import {NEW_COLUMN,isOpen,dueTone} from './devops-core.js';
import {full} from './agentflow-core.js';
import {envOf} from './combined-core.js';
import {parseThread} from './thread-start-core.js';

export const destinations=[
  ['chart','MindMap','network','mind map|map|chart'],
  ['timeline','Timeline','gantt','timeline|time line'],
  ['devops','DevOps','branch','devops|dev ops|devops board|dev ops board|board|task board|cards'],
  ['agentflow','AgentFlow','bot','agentflow|agent flow|agents|org chart'],
  ['office','Office','isoOffice','office|the office|3d office|isometric office'],
  ['workflows','Workflows','flow','workflows|agent workflows'],
  ['projects','Projects','layers','projects'],
  ['calendar','Calendar','calendar','calendar|timeline calendar'],
  ['gantt','Gantt','gantt','gantt|gantt chart'],
  ['board','Timeline board','board','timeline board|kanban'],
  ['list','Timeline list','list','timeline list|list'],
  ['chat','Chat','send','chat|messages'],
  ['settings','Settings','gear','settings|account'],
  ['environment','Environments','layers','environment|environments|workspace settings'],
  ['sharing','Sharing','users','sharing|shares'],
  ['apikeys','Connect','link','connect|api keys|connections'],
  ['shortcuts','Shortcuts','zap','shortcuts|keyboard shortcuts'],
  ['devlog','DevLog','book','devlog|dev log|release notes'],
].map(([id,label,icon,aliases])=>({id,label,icon,aliases:aliases.split('|')}));
export const kinds={
  card:['DevOps card','branch',200],agent:['agent','bot',120],workflow:['workflow','flow',120],
  person:['person','user',160],area:['project area','area',160],entity:['entity','building',160],note:['note','note',160],
  milestone:['milestone','diamond',200],event:['event','calendar',200],deadline:['deadline','flag',200],
  release:['release','rocket',200],feature:['feature','box',200],
};
const aliases={'devops card':'card','dev ops card':'card',task:'card',node:'entity','project area':'area','timeline item':'milestone','time line item':'milestone',item:'milestone'};
const clean=s=>s.trim().replace(/\s+/g,' ');
const lower=s=>clean(s).toLowerCase();
const dateOf=(word,now)=>{
  if(/^\d/.test(word)){
    const d=new Date(word+'T00:00:00Z');
    return Number.isFinite(+d)&&d.toISOString().slice(0,10)===word?word:'';
  }
  const d=new Date(now);
  if(word==='tomorrow')d.setDate(d.getDate()+1);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};

export function parseRequest(raw,now=new Date()){
  const s=clean(raw).replace(/^(?:hey\s+)?one\s*sky[,\s]+/i,'').replace(/^please\s+/i,'');
  if(!s)return {type:'home'};
  const target=lower(s).replace(/[.!?]+$/,'').replace(/^(?:go to|take me to|switch to|open|show(?: me)?|launch|visit) (?:(?:the|my) )?/,'');
  const view=destinations.find(d=>d.aliases.includes(target)||lower(d.label)===target);
  if(view)return {type:'view',view};
  const thread=parseThread(s);if(thread)return {type:'thread',text:thread.text};
  const make=/^(?:create|add|make|new|schedule) (?:a |an )?(?:new )?(?:mind ?map )?(dev ?ops card|card|task|agent|workflow|person|project area|area|entity|note|node|time ?line item|item|milestone|event|deadline|release|feature)(?=$|[:\s])[:\s]*(?:(?:called|named|titled) )?(.*)$/i.exec(s);
  if(make){
    const key=lower(make[1]),kind=aliases[key]||key;
    const record=['area','entity','person','note'].includes(kind)?'node':['card','agent','workflow'].includes(kind)?kind:'item';
    let title=make[2],date=record==='item'?dateOf('today',now):'';
    if(record==='item'||record==='card'){
      const match=/ (?:on |due (?:on )?|for )?(today|tomorrow|\d{4}-\d{2}-\d{2})[.!]?$/i.exec(title);
      if(match){
        date=dateOf(lower(match[1]),now);
        if(!date)return {type:'error',message:'Check the date. Use YYYY-MM-DD, today or tomorrow.'};
        title=title.slice(0,match.index).trim();
      }
    }
    title=title.replace(/^["“](.*)["”]$/,'$1');
    return {type:'create',record,kind,title,date};
  }
  const q=s.replace(/^(?:find|search(?: for)?|look up|open|show(?: me)?|list)\s+/i,'').replace(/[.!?]+$/,'');
  const number=/^(?:card\s*(?:number\s*)?)?#?(\d+)$/i.exec(q);
  const filter=/^(?:(?:what['’]s|what is|all) )?(?:cards )?(blocked|overdue|due today|due tomorrow)(?: cards)?$/i.exec(q);
  if(filter)return {type:'search',query:'',cardFilter:lower(filter[1])};
  const scoped=/^(cards?|tasks?|agents?|workflows?|projects?|nodes?|people|notes?|timeline items?) (?:about |named |called |matching )?(.+)$/i.exec(q);
  if(scoped&&!number){
    const scope=lower(scoped[1]).replace(/s$/,'');
    return {type:'search',query:scoped[2],record:({task:'card',people:'node',note:'node','timeline item':'item'})[scope]||scope,
      nodeType:scope==='people'?'person':scope==='note'?'note':null,open:/^open\s/i.test(s)};
  }
  return {type:'search',query:number?'#'+number[1]:q,open:/^open\s/i.test(s)};
}

// Only the loaded workspace is searched. Carry ids, never guesses about which
// environment a card number refers to or which chart a node came from.
export function searchWorkspace(db,query,{record:scope,cardFilter,nodeType}={},now=new Date()){
  const q=lower(query),words=q.split(' '),hits=[],number=/^#\d+$/.test(q);
  if(!q&&!cardFilter)return hits;
  function add(record,x,title,detail,icon,extra='',chartId){
    if(scope&&scope!==record||nodeType&&nodeType!==x.type)return;
    const name=lower(title),fields=name+' '+lower(String(extra||''));
    if(number?(record!=='card'||'#'+x.number!==q):!words.every(w=>fields.includes(w)))return;
    const source=db.combined?.find(m=>m.env===envOf(x))?.name;
    hits.push({record,id:x.id,chartId,title,icon,detail:source?detail+' · '+source:detail,
      rank:name===q?0:name.startsWith(q)?1:name.includes(q)?2:3});
  }
  const day=cardFilter&&dateOf(cardFilter==='due tomorrow'?'tomorrow':'today',now);
  for(const c of db.devops.cards){
    if(cardFilter==='blocked'&&c.column!=='blocked')continue;
    if(cardFilter==='overdue'&&dueTone(c,day)!=='overdue')continue;
    if(cardFilter?.startsWith('due ')&&(!isOpen(c)||c.due!==day))continue;
    add('card',c,c.title,'DevOps · #'+c.number+(c.due?' · Due '+c.due:''),'branch',c.description);
  }
  if(cardFilter||number||scope==='card')return hits.sort((a,b)=>a.rank-b.rank);
  for(const c of db.charts)for(const n of c.nodes)add('node',n,n.name,'MindMap · '+c.name,kinds[n.type][1],n.notes,c.id);
  for(const t of db.timeline)add('item',t,t.title,'Timeline · '+(t.start||'Unscheduled'),'calendar',t.notes);
  for(const p of db.projects)add('project',p,p.name,'Timeline · Project','layers');
  for(const a of db.agentflow.agents)add('agent',a,a.name,'AgentFlow · Agent','bot',a.title);
  for(const w of db.agentflow.workflows)add('workflow',w,w.name,'AgentFlow · Workflow','flow',w.description);
  return hits.sort((a,b)=>a.rank-b.rank);
}

// Mirror Flow's addition rules for previews. The normal save path and server
// still enforce access, scope, limits and the owner's approval policy.
export function creationTarget(db,user,plan){
  const {record}=plan,env=db.environment,chart=db.charts.find(c=>c.id===db.active);
  const agent=record==='agent'||record==='workflow';
  if(!user?.email||!env||(!db.opened&&env.ownerEmail?.toLowerCase()!==user.email.toLowerCase()))
    return {error:'This environment is read-only for your account.'};
  if(record==='node'&&(!chart||chart.nodes.length>=2000))return {error:'Choose a mind map with room for another node.'};
  if(agent){
    if(db.opened)return {error:'Only the owner can add agents and workflows here.'};
    const error=full(db.agentflow,record+'s');if(error)return {error};
  }
  // A placed share's chart can receive additions even inside an owned environment.
  const placed=record==='node'&&!db.opened&&chart.id.startsWith('sh.');
  const share=db.opened||(placed&&db.shares?.find(s=>chart.id==='sh.'+s.id+'.chart'));
  if((share||placed)&&!(share?.permission==='edit'&&['approve','direct'].includes(share.adds)))
    return {error:'This share does not allow additions. Ask the owner to allow them.'};
  const where=record==='card'?'DevOps · '+db.devops.columns.find(c=>c.id===NEW_COLUMN)?.name
    :record==='item'?'Timeline · '+(db.workflow?.statuses?.planned||'Planned'):record==='node'?'MindMap · '+chart.name:'AgentFlow · Draft';
  return {where,chartId:record==='node'?chart.id:null,approval:share?.adds==='approve',shared:!!share};
}

// Don't put credentials in a custom protocol URI (which can be logged by the OS).
// Only the request explicitly reviewed by the user, origin and active id cross over.
const credentials=/\b(?:authorization|password|passcode|secret|api[ _-]?key|access[ _-]?token|token|cookie)\b(?:\s*[:=]|\s+is\s+\S|\s+\S{8,})|\bbearer\s+\S/i;
const keys=/flow_(?:test|live)_|:\/\/[^\s/]+@|-----BEGIN .*PRIVATE KEY-----|\b(?:sk-|gh[pousr]_|github_pat_)[\w-]{10,}/i;
export const looksSensitive=s=>credentials.test(s)||keys.test(s);
export function companionUrl(origin,env,prompt){
  const text=prompt.trim();
  if(!text||text.length>1000||looksSensitive(text)||looksSensitive(env)||!/^[a-z0-9_-]{1,80}$/i.test(env||''))return null;
  try{
    const url=new URL(origin);
    if(!['http:','https:'].includes(url.protocol)||url.origin!==origin)return null;
    return `onesky://flow?origin=${encodeURIComponent(origin)}&env=${encodeURIComponent(env)}&prompt=${encodeURIComponent(text)}`;
  }catch{return null}
}
