'use strict';
// Flow for the desktop: Flow in its own window, on the fast GPU, with glasses-free 3D for the 3D office on
// Leia SR displays (Samsung Odyssey 3D). The eye-tracking bridge runs in a utility process (sr-host.cjs).
const {app,BrowserWindow,ipcMain,screen,shell,utilityProcess,Menu}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const net=require('node:net');
const dgram=require('node:dgram');

// The 3D office draws two eye views at 4K: always on the discrete GPU of a laptop with two.
app.commandLine.appendSwitch('force_high_performance_gpu');

const DEFAULT_URL='https://flow.flygonlc.com';
const settingsFile=()=>path.join(app.getPath('userData'),'settings.json');
function readSettings(){try{return JSON.parse(fs.readFileSync(settingsFile(),'utf8'))}catch{return {}}}
function writeSettings(s){try{fs.mkdirSync(path.dirname(settingsFile()),{recursive:true});fs.writeFileSync(settingsFile(),JSON.stringify(s,null,2))}catch{}}
// --url=<flow server> (or FLOW_URL) picks another Flow server, and is remembered.
function flowUrl(){
  const arg=process.argv.find(a=>a.startsWith('--url='))?.slice(6)||process.env.FLOW_URL;
  if(arg){try{const u=new URL(arg);writeSettings({...readSettings(),url:u.origin});return u.href}catch{}}
  return readSettings().url||DEFAULT_URL;
}

let win=null,host=null,hostReady=null,lastReady=null,saved=null,active=false,calibWaiters=[];
const logLine=m=>console.log('[flow-desktop]',m);

if(!app.requestSingleInstanceLock())app.quit();
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});

function startHost(){
  if(hostReady)return hostReady;
  hostReady=new Promise(resolve=>{
    host=utilityProcess.fork(path.join(__dirname,'sr-host.cjs'),[],{serviceName:'Flow 3D display',stdio:'pipe'});
    host.stdout?.on('data',d=>process.stdout.write(d));host.stderr?.on('data',d=>process.stderr.write(d));
    host.on('message',m=>{
      if(m.type==='ready'){lastReady=m;resolve(m)}
      else if(m.type==='state'){if(active&&win&&!win.isDestroyed())win.webContents.send('flow3d:state',m.state)}
      else if(m.type==='calibration'){const w=calibWaiters;calibWaiters=[];for(const f of w)f(m.none?null:{width:m.width,height:m.height,data:m.data})}
      else if(m.type==='log')logLine('3D: '+m.message);
    });
    host.on('exit',code=>{logLine('3D bridge exited '+code);const was=active;host=null;hostReady=null;lastReady=null;if(was)end('bridge')});
    // No LeiaSR runtime: say so rather than wait forever.
    setTimeout(()=>resolve(lastReady||{ok:false}),20000);
  });
  return hostReady;
}

// The 3D monitor: the display the runtime describes (its panel size at its scale), preferring an external
// one named like it; otherwise the window's own.
function srDisplay(info){
  const all=screen.getAllDisplays(),w=info?.display?.physResW||3840,h=info?.display?.physResH||2160;
  const px=d=>Math.round(d.size.width*d.scaleFactor)===w&&Math.round(d.size.height*d.scaleFactor)===h;
  return all.find(d=>/odyssey|g90x|leia|sr display/i.test(d.label||''))||all.find(d=>px(d)&&!d.internal)||all.find(px)||screen.getDisplayMatching(win.getBounds());
}

async function begin(){
  const info=await startHost();
  if(!info.ok)return {ok:false,reason:'runtime'};
  const d=srDisplay(info);
  if(!active){saved={bounds:win.getBounds(),maximized:win.isMaximized(),fullScreen:win.isFullScreen()}}
  // Off full screen first (wherever it was), then full screen on the 3D monitor.
  if(win.isFullScreen())await new Promise(r=>{win.once('leave-full-screen',r);win.setFullScreen(false);setTimeout(r,1500)});
  if(win.isMaximized())win.unmaximize();
  active=true;
  win.setBounds(d.bounds);win.setFullScreen(true);win.focus();
  host.postMessage({type:'start'});
  return {ok:true,calibrated:!!info.calibrated,display:info.display,screen:{width:Math.round(d.size.width*d.scaleFactor),height:Math.round(d.size.height*d.scaleFactor),scale:d.scaleFactor}};
}
function end(why){
  if(!active)return;
  active=false;host?.postMessage({type:'stop'});
  if(win&&!win.isDestroyed()){
    win.webContents.send('flow3d:ended',why||'');
    if(saved){const s=saved;saved=null;win.setFullScreen(s.fullScreen);if(!s.fullScreen){win.setBounds(s.bounds);if(s.maximized)win.maximize()}}
  }
}

const fromFlow=e=>{try{return new URL(e.senderFrame.url).origin===origin}catch{return false}};
let origin=DEFAULT_URL;

function createWindow(){
  const url=flowUrl();origin=new URL(url).origin;
  Menu.setApplicationMenu(null);
  win=new BrowserWindow({width:1440,height:920,show:false,backgroundColor:'#f6f8f7',title:'Flow',icon:path.join(__dirname,'icon.png'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  win.once('ready-to-show',()=>win.show());
  // Links to other sites open in the browser; Flow's own and sign-in stay here.
  win.webContents.setWindowOpenHandler(({url:u})=>{
    try{if(new URL(u).origin===origin)return {action:'allow'}}catch{}
    if(/^https?:/i.test(u))shell.openExternal(u);
    return {action:'deny'};
  });
  // 3D: the lens stripes everything on that monitor, so it is off while Flow is not in front.
  win.on('blur',()=>{if(active)host?.postMessage({type:'lens',on:false})});
  win.on('focus',()=>{if(active)host?.postMessage({type:'lens',on:true})});
  win.on('minimize',()=>end('minimized'));
  win.on('leave-full-screen',()=>{if(active)end('fullscreen')});
  win.webContents.on('render-process-gone',()=>end('crashed'));
  win.webContents.on('did-start-navigation',(e,_u,inPlace,isMain)=>{if((e.isMainFrame??isMain)&&!(e.isSameDocument??inPlace))end('navigated')});
  win.on('closed',()=>{win=null});
  win.loadURL(url);
}

ipcMain.on('flow:info',e=>{e.returnValue={origin,version:app.getVersion(),platform:process.platform}});
ipcMain.handle('flow3d:available',async e=>{
  if(!fromFlow(e)||process.platform!=='win32')return {ok:false};
  const r=await startHost();return {ok:!!r.ok,calibrated:!!r.calibrated};
});
ipcMain.handle('flow3d:start',e=>fromFlow(e)?begin():{ok:false});
ipcMain.handle('flow3d:stop',e=>{if(fromFlow(e))end('');return {ok:true}});
ipcMain.handle('flow3d:calibration',async e=>{
  if(!fromFlow(e))return null;
  const info=await startHost();if(!info.ok||!host)return null;
  return new Promise(r=>{calibWaiters.push(r);host.postMessage({type:'calibration'})});
});
ipcMain.on('flow3d:beat',e=>{if(fromFlow(e)&&active)host?.postMessage({type:'beat'})});

// Fleet networking IPC (TCP reachability probe, UDP Wake-on-LAN, remote desktop/SSH URL handoff).
function probeTcp(hostName,port,timeoutMs=1800){
  const h=String(hostName||'').trim();
  const p=Number(port);
  if(!h||h.length>200||!Number.isInteger(p)||p<1||p>65535)return Promise.resolve({ok:false});
  return new Promise(resolve=>{
    const start=Date.now();
    let done=false;
    const sock=net.createConnection({host:h,port:p});
    const finish=res=>{if(done)return;done=true;sock.destroy();resolve(res)};
    sock.setTimeout(timeoutMs);
    sock.once('connect',()=>finish({ok:true,ms:Math.max(1,Date.now()-start)}));
    sock.once('timeout',()=>finish({ok:false}));
    sock.once('error',()=>finish({ok:false}));
  });
}
function sendWakeOnLan(macRaw,localHostHint=''){
  const hex=String(macRaw||'').replace(/[^0-9a-fA-F]/g,'');
  if(hex.length!==12)return Promise.resolve({ok:false,error:'Invalid MAC address.'});
  const mac=Buffer.from(hex,'hex');
  const packet=Buffer.alloc(102,0xff);
  for(let i=0;i<16;i++)mac.copy(packet,6+i*6);
  const targets=['255.255.255.255'];
  const parts=String(localHostHint||'').trim().split('.');
  if(parts.length===4&&parts.every(n=>/^\d{1,3}$/.test(n)&&Number(n)<=255)){
    const sub=`${parts[0]}.${parts[1]}.${parts[2]}.255`;
    if(!targets.includes(sub))targets.unshift(sub);
  }
  return new Promise(resolve=>{
    const sock=dgram.createSocket('udp4');
    sock.once('error',err=>{try{sock.close()}catch{}resolve({ok:false,error:err.message})});
    sock.bind(()=>{
      try{sock.setBroadcast(true)}catch(err){sock.close();resolve({ok:false,error:err.message});return}
      let pending=targets.length*2,sentAny=false;
      for(const t of targets){
        for(const port of [9,7]){
          sock.send(packet,0,packet.length,port,t,err=>{
            if(!err)sentAny=true;
            if(--pending===0){sock.close();resolve(sentAny?{ok:true}:{ok:false,error:'Broadcast failed.'})}
          });
        }
      }
    });
  });
}
const FLEET_SCHEMES=/^(vnc|rdp|ssh|screens|jump):/i;
ipcMain.handle('fleet:probe',(_e,h,p)=>fromFlow(_e)?probeTcp(h,p):{ok:false});
ipcMain.handle('fleet:wake',(_e,mac,hint)=>fromFlow(_e)?sendWakeOnLan(mac,hint):{ok:false});
ipcMain.handle('fleet:open',(_e,u)=>{
  if(!fromFlow(_e)||typeof u!=='string'||!FLEET_SCHEMES.test(u))return {ok:false};
  return shell.openExternal(u).then(()=>({ok:true}),err=>({ok:false,error:err.message}));
});

app.whenReady().then(()=>{
  createWindow();
  // Start the 3D bridge early (it takes a second to meet the runtime) on Windows only.
  if(process.platform==='win32')startHost();
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>{try{host?.postMessage({type:'stop'});host?.kill()}catch{}});
