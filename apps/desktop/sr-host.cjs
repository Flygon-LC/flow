'use strict';
// Runs the LeiaSR bridge in its own process (Electron utilityProcess), so a fault in the runtime's DLLs
// never takes the Flow window down. Talks to main.cjs by messages:
//   in:  {type:'start'} {type:'stop'} {type:'beat'} {type:'calibration'} {type:'lens',on}
//   out: {type:'ready',ok,calibrated,display} {type:'state',state} {type:'calibration',...} {type:'log',message}
const {createBridge}=require('./sr-bridge.cjs');
const port=process.parentPort;
const STREAM_MS=1000/120,LEAD_MS=50,WATCHDOG_MS=3500;
const send=m=>port.postMessage(m),log=message=>send({type:'log',message});
const bridge=createBridge({log});
let ok=false;
(async()=>{
  try{ok=await bridge.init()}catch(e){log('init failed: '+(e&&e.stack||e))}
  send({type:'ready',ok,...(ok?{calibrated:!!bridge.calibration(),display:bridge.state().display}:{})});
})();

let stream=null,beat=0;
function stop(){clearInterval(stream);stream=null;if(ok)bridge.setLens(false).catch(()=>{})}
port.on('message',({data:m})=>{
  if(!ok){if(m.type==='calibration')send({type:'calibration',none:true});return}
  if(m.type==='start'){beat=Date.now();bridge.setLens(true).catch(()=>{});if(!stream)stream=setInterval(()=>{try{send({type:'state',state:bridge.state(LEAD_MS)})}catch(e){log('state: '+e.message)}},STREAM_MS)}
  else if(m.type==='stop')stop();
  else if(m.type==='beat')beat=Date.now();
  else if(m.type==='lens')bridge.setLens(!!m.on).catch(()=>{});
  else if(m.type==='calibration'){const c=bridge.calibration();send(c?{type:'calibration',width:c.width,height:c.height,data:new Uint8Array(c.data)}:{type:'calibration',none:true})}
});
// Never leave the desktop striped: the lens goes off when the office stops asking for 3D.
setInterval(()=>{
  if(!ok)return;
  try{bridge.queryLens()}catch{}
  if(stream&&Date.now()-beat>WATCHDOG_MS){log('watchdog: no word from the office for 3.5 s, 3D lens off');stop()}
},300);
const quit=()=>{try{bridge.dispose()}catch{}process.exit(0)};
process.on('SIGTERM',quit);process.on('exit',()=>{try{bridge.dispose()}catch{}});
