'use strict';
// The LeiaSR runtime (Samsung Odyssey 3D and other Leia SR displays), from Node: eye positions, the
// display's geometry and lens optics, the per-corner weave attributes for where the head is, the
// factory lens calibration, and the 3D lens switch. Only the runtime's own signed DLLs are loaded (with
// koffi); the page weaves the two eye views itself (public/office-display3d.js).
// Ported from odyssey3d-starter's sr_bridge.py (MIT, github.com/mazeasdamien/odyssey3d-starter).
const path=require('node:path');
const fs=require('node:fs');
const {execFile}=require('node:child_process');
const {OneEuro,HeadPredictor,classifyEyePair}=require('./sr-filters.cjs');

const BIN=process.env.LEIASR_BIN||'C:\\Program Files\\LeiaSR\\Platform\\bin';
const TRACKING_TIMEOUT_S=0.35;
// Samsung's Odyssey 3D Hub starts this player to convert a full-screen window to 3D by itself (Hub
// setting "Convert to 3D in full screen"). It draws over the window and ruins the weave.
const HUB_CONVERSION_PROCESS='odyssey3dplayer.exe';
// The weave position's filter: 1 Hz when still, + 0.03 Hz per mm/s of head speed.
const WEAVE_MIN_CUTOFF_HZ=1,WEAVE_BETA=0.03;

const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const round=(v,d=3)=>Math.round(v*10**d)/10**d;
const now=()=>Number(process.hrtime.bigint())/1e9;

function createBridge({log=()=>{}}={}){
  const b={
    connected:false,calibrated:false,lensRequested:false,lensState:false,hubConversion:false,
    display:{model:'Samsung Odyssey 3D (G90XF)',resW:3840,resH:2160,physResW:3840,physResH:2160,widthCm:59.6736,heightCm:33.5664,dotPitchCm:0.01554,recViewW:1920,recViewH:1080},
    optics:{px:0,slant:0,doN:0,n:0,pattern:0,viewFilterSlope:10,xtalkFactor:0.012854},
    calibW:480,calibH:270,calib:null,
    frameId:0,timeUs:0,lastTracked:0,left:[-31.5,100,600],right:[31.5,100,600],weaver:[0,100,600],ipd:63,
  };
  const head=new HeadPredictor(),filters=new Map();
  let k=null,fns={},keep=[],hubTimer=null;

  async function init(){
    if(process.platform!=='win32'){log('LeiaSR needs Windows');return false}
    if(!fs.existsSync(BIN)){log(`LeiaSR runtime not found in ${BIN}`);return false}
    k=require('koffi');
    process.env.PATH=BIN+';'+process.env.PATH;
    const kernel32=k.load('kernel32.dll'),user32=k.load('user32.dll'),gdi32=k.load('gdi32.dll'),opengl32=k.load('opengl32.dll');
    kernel32.func('bool __stdcall SetDllDirectoryW(str16 path)')(BIN);
    let core,displays,trackers,weaving,srgl;
    try{
      const load=n=>k.load(path.join(BIN,n));
      core=load('SimulatedRealityCore.dll');displays=load('SimulatedRealityDisplays.dll');trackers=load('SimulatedRealityFaceTrackers.dll');
      weaving=load('DimencoWeaving.dll');srgl=load('SimulatedRealityOpenGL.dll');
    }catch(e){log('cannot load the LeiaSR runtime: '+e.message);return false}

    const Point3d=k.struct('Point3d',{x:'double',y:'double',z:'double'});
    const EyePair=k.struct('EyePair',{frameId:'uint64',timeUs:'uint64',left:Point3d,right:Point3d});
    const FLOAT2=k.struct('FLOAT2',{x:'float',y:'float'}),FLOAT3=k.struct('FLOAT3',{x:'float',y:'float',z:'float'}),FLOAT4=k.struct('FLOAT4',{x:'float',y:'float',z:'float',w:'float'});
    const PFD=k.struct('PIXELFORMATDESCRIPTOR',{nSize:'uint16',nVersion:'uint16',dwFlags:'uint32',iPixelType:'uint8',cColorBits:'uint8',rest:k.array('uint8',30)});
    // A 64-byte struct passed by value is passed as a pointer to a copy in the Windows x64 ABI.
    const EyeCallback=k.proto('void SrEyeCallback(EyePair *pair)');

    log('connecting to the LeiaSR service');
    const ctx=core.func('newSRContext','void *',[])();
    if(!ctx){log('newSRContext() returned NULL (is the SR Service running?)');return false}
    const initCtx=core.func('initializeSRContext','void',['void *']);

    const screen=displays.func('createScreen','void *',['void *'])(ctx);
    if(screen){
      const gi=n=>displays.func(n,'int',['void *'])(screen),gf=n=>finite(displays.func(n,'float',['void *'])(screen));
      Object.assign(b.display,{resW:gi('getResolutionWidth'),resH:gi('getResolutionHeight'),physResW:gi('getPhysicalResolutionWidth'),physResH:gi('getPhysicalResolutionHeight'),
        widthCm:gf('getPhysicalSizeWidth'),heightCm:gf('getPhysicalSizeHeight'),dotPitchCm:gf('getDotPitch'),recViewW:gi('getRecommendedViewsTextureWidth'),recViewH:gi('getRecommendedViewsTextureHeight')});
    }
    fns.lens=displays.func('createSwitchableLensHint','void *',['void *'])(ctx);
    fns.lensOn=displays.func('lensEnableHint','void',['void *']);
    fns.lensOff=displays.func('lensDisableHint','void',['void *']);
    fns.lensIsOn=displays.func('isLensEnabled','bool',['void *']);
    fns.lensIsOnPref=displays.func('isLensEnabledByPreference','bool',['void *']);

    const tracker=trackers.func('createEyeTracker','void *',['void *'])(ctx);
    if(tracker){
      const cb=k.register(ptr=>{try{onEyePair(ptr&&ptr.left?ptr:k.decode(ptr,EyePair))}catch(e){log('eye pair: '+e.message)}},k.pointer(EyeCallback));
      keep.push(cb);
      trackers.func('createEyePairListener','void *',['void *',k.pointer(EyeCallback)])(tracker,cb);
    }
    initCtx(ctx);await delay(120);

    // Building the official GL weaver once (on a hidden window) makes the runtime configure
    // DimencoWeaving.dll for this monitor: serial number, lens parameters, correction maps.
    const CreateWindowExA=user32.func('void * __stdcall CreateWindowExA(uint32 ex, str cls, str name, uint32 style, int x, int y, int w, int h, void *parent, void *menu, void *inst, void *param)');
    const GetDC=user32.func('void * __stdcall GetDC(void *hwnd)');
    const ChoosePixelFormat=gdi32.func('int __stdcall ChoosePixelFormat(void *hdc, PIXELFORMATDESCRIPTOR *pfd)');
    const SetPixelFormat=gdi32.func('bool __stdcall SetPixelFormat(void *hdc, int fmt, PIXELFORMATDESCRIPTOR *pfd)');
    const wglCreateContext=opengl32.func('void * __stdcall wglCreateContext(void *hdc)');
    const wglMakeCurrent=opengl32.func('bool __stdcall wglMakeCurrent(void *hdc, void *glrc)');
    const VirtualAlloc=kernel32.func('void * __stdcall VirtualAlloc(void *addr, size_t size, uint32 type, uint32 protect)');
    const w=b.display.physResW,h=b.display.physResH;
    const hwnd=CreateWindowExA(0,'STATIC','FlowSRHiddenGL',0x80000000,0,0,w,h,null,null,null,null);
    const hdc=GetDC(hwnd);
    const pfd={nSize:40,nVersion:1,dwFlags:0x4|0x20|0x1,iPixelType:0,cColorBits:32,rest:new Array(30).fill(0)};
    SetPixelFormat(hdc,ChoosePixelFormat(hdc,pfd),pfd);
    const glrc=wglCreateContext(hdc);
    if(glrc&&wglMakeCurrent(hdc,glrc)){
      const ctor=srgl.func('??0PredictingGLWeaver@SR@@QEAA@AEAVSRContext@1@IIPEAUHWND__@@@Z','void *',['void *','void *','uint32','uint32','void *']);
      const weave=srgl.func('?weave@GLWeaverBase@SR@@QEAAXII@Z','void',['void *','uint32','uint32']);
      const weaver=VirtualAlloc(null,65536,0x3000,0x04);
      ctor(weaver,ctx,w,h,hwnd);initCtx(ctx);await delay(120);weave(weaver,w,h);
      loadCalibration(weaving);
    }
    await setLens(false); // the desktop stays in crisp 2D until the office asks for 3D

    const g=n=>finite(weaving.func(n,'float',[])());
    b.optics={px:g('GetPx'),slant:g('GetSlant'),doN:g('GetDoN'),n:g('GetN'),pattern:g('GetPattern'),viewFilterSlope:g('GetViewfilterSlope'),xtalkFactor:g('GetXTalkFactor')};
    fns.setEye=weaving.func('?SetGlobalParameters@Weaver@Dimenco@@SAXUFLOAT3@@@Z','void',[FLOAT3]);
    fns.fill=weaving.func('?FillAttributes@Weaver@Dimenco@@SAXAEBUFLOAT2@@0AEBUFLOAT4@@AEAU4@2AEAU3@3@Z','void',
      [k.pointer(FLOAT2),k.pointer(FLOAT2),k.pointer(FLOAT4),k.inout(k.pointer(FLOAT4)),k.inout(k.pointer(FLOAT4)),k.inout(k.pointer(FLOAT2)),k.inout(k.pointer(FLOAT2))]);
    b.connected=true;
    log(`connected: ${b.display.physResW}x${b.display.physResH}, ${b.display.widthCm.toFixed(2)} x ${b.display.heightCm.toFixed(2)} cm${b.calibrated?'':' (no factory lens calibration: is the monitor\'s USB cable connected?)'}`);
    checkHub();hubTimer=setInterval(checkHub,1500);hubTimer.unref?.();
    return true;
  }

  function loadCalibration(weaving){
    const load=weaving.func('?LoadTexture@Weaver@Dimenco@@SA?AW4WeaverErrorCode@@W4WeaverTextureType@@PEAPEAEPEAH222_N@Z','int',
      ['int',k.out(k.pointer('void *')),k.out(k.pointer('int')),k.out(k.pointer('int')),k.out(k.pointer('int')),k.out(k.pointer('int')),'bool']);
    const planes=[];let size=null;
    for(const type of [0,1]){
      const data=[null],w=[0],h=[0],ch=[0],bpp=[0];
      // flip = true: the first row is the bottom of the panel, as the official GL weaver uploads it
      const err=load(type,data,w,h,ch,bpp,true);
      if(err!==0||!data[0]||w[0]<=0||h[0]<=0)return;
      if(size&&(size[0]!==w[0]||size[1]!==h[0]))return;
      size=[w[0],h[0]];
      planes.push(Buffer.from(k.decode(data[0],'uint8',w[0]*h[0])));
    }
    b.calibW=size[0];b.calibH=size[1];b.calib=Buffer.concat(planes);b.calibrated=true;
    log(`factory lens calibration: ${size[0]}x${size[1]}`);
  }

  function onEyePair(p){
    const l=[p.left.x,p.left.y,p.left.z],r=[p.right.x,p.right.y,p.right.z],c=classifyEyePair(l,r),t=now();
    b.frameId=Number(p.frameId);b.timeUs=Number(p.timeUs);
    if(c.kind==='face'){
      b.lastTracked=t;b.left=l;b.right=r;b.weaver=l.map((v,i)=>(v+r[i])/2);b.ipd=c.ipd;
      head.add(b.timeUs*1e-6,b.weaver,t);
    }else if(c.kind==='nobody'&&(b.lastTracked===0||t-b.lastTracked>0.4)){
      b.weaver=[...l];b.left=[l[0]-31.5,l[1],l[2]];b.right=[r[0]+31.5,r[1],r[2]];b.ipd=63;
    }
  }

  function queryLens(){if(!fns.lens)return false;b.lensState=!!fns.lensIsOn(fns.lens)||!!fns.lensIsOnPref(fns.lens);return b.lensState}
  async function setLens(on){
    b.lensRequested=on;if(!fns.lens)return;
    (on?fns.lensOn:fns.lensOff)(fns.lens);
    for(let i=0;i<8;i++){if(queryLens()===on)break;await delay(20)}
  }
  function checkHub(){
    execFile('tasklist',['/FI',`IMAGENAME eq ${HUB_CONVERSION_PROCESS}`,'/NH','/FO','CSV'],{windowsHide:true},(err,out)=>{b.hubConversion=!err&&String(out).toLowerCase().includes(HUB_CONVERSION_PROCESS)});
  }

  function weaveCorners(eyeCm){
    const c={valid:false,calibW:b.calibW,calibH:b.calibH,tl:[0,0,0,0,0],tr:[0,0,0,0,0],bl:[0,0,0,0,0],br:[0,0,0,0,0]};
    if(!b.calibrated||!fns.fill)return c;
    // SetGlobalParameters takes the eye position in CENTIMETRES; the tracker reports millimetres.
    fns.setEye({x:eyeCm[0],y:eyeCm[1],z:eyeCm[2]});
    const size={x:b.display.physResW,y:b.display.physResH},offset={x:0,y:0};
    for(const [name,nx,ny] of [['tl',-1,1],['tr',1,1],['bl',-1,-1],['br',1,-1]]){
      const a2={x:0,y:0,z:0,w:0},a3={x:0,y:0,z:0,w:0},a4={x:0,y:0},a5={x:0,y:0};
      fns.fill(size,offset,{x:nx,y:ny,z:0,w:1},a2,a3,a4,a5);
      c[name]=[a2.x,a3.z,a3.w,a5.x,a5.y].map(v=>round(finite(v),6));
    }
    c.valid=c.tl[0]!==0;
    return c;
  }

  // The state the page draws with; leadMs > 0 predicts where the head will be that far ahead.
  function state(leadMs=0){
    const t=now(),tracking=b.lastTracked>0&&t-b.lastTracked<TRACKING_TIMEOUT_S;
    const ahead=leadMs>0?head.predict(t,leadMs/1000):null;
    const predicted=tracking&&ahead;
    let weave=predicted?ahead:[...b.weaver];
    const key=predicted?Math.round(leadMs):-1;
    let f=filters.get(key);if(!f){f=new OneEuro(WEAVE_MIN_CUTOFF_HZ,WEAVE_BETA);filters.set(key,f)}
    if(tracking)weave=f.filter(t,weave);else f.reset();
    return {
      connected:b.connected,lensEnabled:b.lensState,lensRequested:b.lensRequested,tracking,hubConversion:b.hubConversion,calibrated:b.calibrated,
      frameId:b.frameId,ipdMm:round(b.ipd,2),leftEyeMm:b.left.map(v=>round(v)),rightEyeMm:b.right.map(v=>round(v)),weaverPosMm:b.weaver.map(v=>round(v)),
      leadMs:predicted?leadMs:0,weavePosMm:weave.map(v=>round(v)),display:b.display,optics:b.optics,weaveCorners:weaveCorners(weave.map(v=>v*0.1)),
    };
  }

  return {init,state,setLens,queryLens,
    calibration:()=>b.calibrated?{width:b.calibW,height:b.calibH,data:b.calib}:null,
    get connected(){return b.connected},get lensRequested(){return b.lensRequested},
    dispose(){clearInterval(hubTimer);try{if(fns.lens)fns.lensOff(fns.lens)}catch{}}};
}

const delay=ms=>new Promise(r=>setTimeout(r,ms));

module.exports={createBridge};
