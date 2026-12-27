export const RESULTS={
  captured:{name:'Captured',icon:'laptop',color:'#8ad5ff'},
  passed:{name:'Passed',icon:'check',color:'#82e3ae'},
  failed:{name:'Failed',icon:'alert',color:'#ff998c'},
  handoff:{name:'Handoff',icon:'arrowR',color:'#cfb6ff'},
};
export const reviewsOf=a=>a?.mine&&!a.private?a.reviews||[]:[];

// A bridge already sends the last few tools. Show actual steps even without a posted review.
// Only the agent's owner sees tool arguments. The server generalizes activity for project viewers.
export function workSteps(a){
  if(!a||a.private)return [];
  if(a.mine){
    const calls=a.live?.steps?.filter(s=>s.kind==='tool');
    const rows=calls?.length?calls:a.transcript?.filter(s=>s.role==='tool');
    if(rows?.length)return rows.slice(-3).reverse().map(s=>({title:s.text,at:s.at}));
  }
  return a.activity?[{title:a.activity}]:[];
}
export function reviewIndex(items,id){
  return Math.max(0,items.findIndex(r=>r.id===id));
}
