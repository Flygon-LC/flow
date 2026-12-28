'use strict';
// What Flow's own pages may use of the desktop app (window.flowDesktop). Other sites get nothing.
const {contextBridge,ipcRenderer}=require('electron');
const info=ipcRenderer.sendSync('flow:info');
if(info&&location.origin===info.origin){
  const on=(channel,cb)=>{const h=(_e,v)=>cb(v);ipcRenderer.on(channel,h);return ()=>ipcRenderer.off(channel,h)};
  contextBridge.exposeInMainWorld('flowDesktop',{
    version:info.version,platform:info.platform,
    // Glasses-free 3D (Leia SR displays such as the Samsung Odyssey 3D): see public/office-display3d.js.
    display3d:{
      available:()=>ipcRenderer.invoke('flow3d:available'),
      start:()=>ipcRenderer.invoke('flow3d:start'),
      stop:()=>ipcRenderer.invoke('flow3d:stop'),
      calibration:()=>ipcRenderer.invoke('flow3d:calibration'),
      beat:()=>ipcRenderer.send('flow3d:beat'),
      onState:cb=>on('flow3d:state',cb),
      onEnded:cb=>on('flow3d:ended',cb),
    },
    fleet:{
      probe:(host,port)=>ipcRenderer.invoke('fleet:probe',host,port),
      wake:(mac,localHost)=>ipcRenderer.invoke('fleet:wake',mac,localHost),
      openExternal:url=>ipcRenderer.invoke('fleet:open',url),
    },
  });
}
