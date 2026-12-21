// ===== 主入口：输入 / UI / 联机 / 主循环 =====
const $=id=>document.getElementById(id);
const canvas=$('game');
let R,MESH,tr,trackMesh,startMesh,clouds,s,MVnet;
const keys={}; let camAngle=0, firingSkill=false, maxSpeedSeen=0;
const params=new URLSearchParams(location.search);
const TEST=params.has('autostart');

function fmtTime(t){ const m=Math.floor(t/60),sec=Math.floor(t%60),ms=Math.floor((t%1)*100);
  return m+':'+String(sec).padStart(2,'0')+'.'+String(ms).padStart(2,'0'); }
function ordinal(n){ return n===1?'1st':n===2?'2nd':n===3?'3rd':n+'th'; }

function initWorld(){
  R=initGL(canvas); MESH=buildMeshes(R);
  tr=buildTrack(14,9);
  trackMesh=makeMesh(R.gl,buildTrackMesh(tr));
  startMesh=makeMesh(R.gl,buildStartLine(tr));
  const srng=makeRNG(777); clouds=makeClouds(srng,22);
}

// ---------- 输入 ----------
window.addEventListener('keydown',e=>{
  keys[e.code]=true;
  if(e.code==='ShiftLeft'||e.code==='ShiftRight'||e.code==='KeyE') firingSkill=true;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup',e=>{ keys[e.code]=false; });
// Pointer Lock：点击游戏画布锁定鼠标（隐藏光标），移动鼠标环视
canvas.addEventListener('click',()=>{ if(s&&s.state!=='countdown'||(s&&s.state==='race')){ if(document.pointerLockElement!==canvas) canvas.requestPointerLock&&canvas.requestPointerLock(); } });
document.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===canvas){ camAngle=clamp(camAngle+e.movementX*0.004,-1.2,1.2); }
});
function readInput(){
  const th=(keys['KeyW']||keys['ArrowUp']?1:0)-(keys['KeyS']||keys['ArrowDown']?1:0);
  const st=(keys['KeyD']||keys['ArrowRight']?1:0)-(keys['KeyA']||keys['ArrowLeft']?1:0);
  const drift=!!keys['Space'];
  const use=firingSkill; firingSkill=false;
  return {throttle:th,steer:st,drift,use};
}

// ---------- 会话启动 ----------
function startSolo(){
  s=newSession('solo',Number(params.get('seed')||0)||Date.now()%1e6);
  setupSolo(s,tr,Number(params.get('ai')||5));
  s.trackMesh=trackMesh; s.startMesh=startMesh;
  s.onPickup=(idx)=>toast('获得 '+SKILLS[idx].name);
  s.onUseSkill=(id)=>{ const sk=SKILLS.find(x=>x.id===id); if(sk) toast('释放 '+sk.name); };
  enterRace();
}
function startNetSession(peers,myId,mySlot){
  s=newSession('net',Date.now()%1e6);
  setupNet(s,tr,peers,myId,mySlot);
  s.trackMesh=trackMesh; s.startMesh=startMesh;
  s.onPickup=(idx)=>toast('获得 '+SKILLS[idx].name);
  s.onUseSkill=(id)=>{ const sk=SKILLS.find(x=>x.id===id); if(sk) toast('释放 '+sk.name); };
  enterRace();
}
function enterRace(){
  $('menu').classList.add('hide'); $('roomScreen').classList.add('hide'); $('over').classList.add('hide');
  $('hud').classList.add('on'); camAngle=0; maxSpeedSeen=0;
  last=performance.now();
}

// ---------- 联机 ----------
let net=null, pendingPeers=[];
function openNet(autoCreate){
  net=NetClient();
  net.onStatus=(msg)=>toast(msg);
  net.onState=(kind,a,b)=>{
    if(kind==='peers'){
      $('roomCode').textContent=net.room||'----';
      $('roomInfo').textContent='已连接 '+a.length+' 位车手 · 分享房间码给好友';
    } else if(kind==='state'){
      if(s&&s.mode==='net') applyNetState(s,a,b);
    }
  };
  net.onEvent=(m)=>{
    if(m.t==='countdown'){ toast('倒计时 '+m.n);
      if(s&&s.mode==='net'){ s.countdown=m.n; s.state='countdown'; } }
    else if(m.t==='skill'&&s&&s.mode==='net'){
      const to=s.cars.find(c=>c.id===m.to);
      if(m.skill==='missile'&&to){ if(to.shield>0)to.shield=0; else{to.spin=1.2;to.speed*=0.4;to.hitFlash=0.6;} }
      if(m.skill==='emp'){ for(const c of s.cars) if(c.id!==m.from){ if(c.shield>0)c.shield=0; else{c.slow=2.5;c.hitFlash=0.4;} } }
    }
  };
  net.start(()=>{},autoCreate!==false);
}
function hostStartCountdown(){
  if(!net||!net.connected) return;
  let n=3;
  const tick=()=>{ net.send({t:'countdown',n:n});
    if(n<=0){ startNetSession(net.peers.size?Array.from(net.peers.entries()):[],net.myId,net.slot); return; }
    n--; setTimeout(tick,1000); };
  tick();
}

// ---------- UI 绑定 ----------
$('btnSolo').onclick=()=>startSolo();
$('btnCreate').onclick=()=>{ openNet(); setTimeout(()=>{ $('menu').classList.add('hide'); $('roomScreen').classList.remove('hide'); },300); };
$('btnJoin').onclick=()=>{ const code=$('roomInput').value.trim().toUpperCase(); if(!code) return toast('请输入房间码');
  openNet(false);
  // 连上后由 start() 自动 join pendingRoom
  const waitJoin=()=>{ if(net&&net.connected && net.pendingRoom){ /* 已在 onopen 处理 */ }
    else setTimeout(waitJoin,100); };
  // 设置 pendingRoom 供 start 的 onOpen 使用
  net.pendingRoom=code;
  $('menu').classList.add('hide'); $('roomScreen').classList.remove('hide'); $('roomCode').textContent=code;
  $('roomInfo').textContent='正在连接房间 '+code+'…';
  waitJoin(); };
$('btnStartNet').onclick=()=>hostStartCountdown();
$('btnLeave').onclick=()=>{ if(net&&net.ws)net.ws.close(); net=null; $('roomScreen').classList.add('hide'); $('menu').classList.remove('hide'); };
$('btnAgain').onclick=()=>{ overShown=false; if(s&&s.mode==='net'){ startNetSession(net?Array.from(net.peers.entries()):[],net?net.myId:0,net?net.slot:0); } else startSolo(); };
$('btnMenu').onclick=()=>{ s=null; overShown=false; $('hud').classList.remove('on'); $('over').classList.add('hide'); $('menu').classList.remove('hide'); document.exitPointerLock&&document.exitPointerLock(); };

let toastTimer=0;
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.add('on'); clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.classList.remove('on'),1400); }

// ---------- HUD ----------
function updateHUD(){
  if(!s) return;
  const c=s.cars.find(x=>x.id===s.localId)||s.cars[0];
  $('hLap').textContent=Math.min(c.lap+1,CAR_CFG.lapCount)+'/'+CAR_CFG.lapCount;
  $('hRank').textContent=ordinal(c.rank||1);
  $('hTime').textContent=fmtTime(s.raceTime);
  $('hSpeed').textContent=Math.round(Math.abs(c.speed)*3.2);
  maxSpeedSeen=Math.max(maxSpeedSeen,Math.abs(c.speed)*3.2);
  const cnt=$('count');
  if(s.state==='countdown'){ cnt.textContent=Math.ceil(s.countdown)>0?Math.ceil(s.countdown):'GO!'; }
  else cnt.textContent='';
  const slot=$('itemSlot'),icon=$('itemIcon'),hint=$('itemHint');
  if(c.item!==null){ const sk=SKILLS[c.item]; icon.textContent=sk.icon; icon.style.color=sk.id==='boost'?'#8fe3c4':sk.id==='shield'?'#8fc6ff':sk.id==='missile'?'#ff9ec4':'#c3a6ff';
    slot.classList.add('ready'); hint.textContent=sk.name+' · Shift/E'; }
  else { icon.textContent='·'; icon.style.color=''; slot.classList.remove('ready'); hint.textContent='拾取道具'; }
  const board=$('board');
  const rank=s.cars.slice().sort((a,b)=>a.rank-b.rank);
  board.innerHTML=rank.map((x,i)=>'<div class="'+(x.id===s.localId?'me':'')+'">'+(i+1)+'. '+x.name+' · '+Math.min(x.lap+1,CAR_CFG.lapCount)+'圈</div>').join('');
}
function showOver(){
  const c=s.cars.find(x=>x.id===s.localId)||s.cars[0];
  $('fRank').textContent='第 '+(c.rank||1)+' 名';
  $('fTime').textContent=fmtTime(c.finishTime||s.raceTime);
  $('fSpeed').textContent=Math.round(maxSpeedSeen)+' km/h';
  $('over').classList.remove('hide');
  document.exitPointerLock&&document.exitPointerLock();
}

// ---------- 主循环 ----------
let last=0, overShown=false;
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  let input={throttle:0,steer:0,drift:false,use:false};
  if(s){
    input=readInput();
    if(input.use){ const c=s.cars.find(x=>x.id===s.localId); if(c&&c.item!==null) useSkill(c,s); }
    const prevOver=s.finished;
    updateSession(s,dt,input);
    if(s.mode==='net'&&net&&net.connected&&s.state==='race'){
      const c=s.cars.find(x=>x.id===s.localId); if(c) net.sendState(c);
    }
    if(prevOver&&!overShown){ overShown=true; showOver(); }
    updateHUD();
    render(R,s,MESH,canvas,clouds,camAngle);
  } else {
    // 菜单背景：AI 车自动跑动的演示场景
    if(menuScene){ updateSession(menuScene,dt,{throttle:0,steer:0,drift:false,use:false});
      menuScene.raceTime=0; for(const c of menuScene.cars){ c.lap=0; } }
    render(R,menuScene,MESH,canvas,clouds,Math.sin(now*0.0003)*0.4);
  }
  requestAnimationFrame(frame);
}
// 菜单演示场景
let menuScene=null;
function boot(){
  try{
    initWorld();
    menuScene=newSession('solo',1);
    setupSolo(menuScene,tr,3);
    menuScene.trackMesh=trackMesh; menuScene.startMesh=startMesh;
    menuScene.state='race'; menuScene.countdown=0;
    // 让 AI 在菜单里跑起来
    menuScene._demo=true;
    last=performance.now();
    if(TEST){
      const seed=Number(params.get('seed')||0)||1;
      s=newSession('solo',seed); setupSolo(s,tr,Number(params.get('ai')||5));
      s.trackMesh=trackMesh; s.startMesh=startMesh;
      if(params.has('autostart')){ s.state='race'; s.countdown=0; }
      if(params.has('pos')){ const a=params.get('pos').split(',').map(Number); const c=s.cars.find(x=>x.id===s.localId); if(c){c.u=a[0]||0;c.lateral=a[1]||0;syncCarWorld(c,tr);} }
      enterRace();
    }
    requestAnimationFrame(frame);
  }catch(e){ const b=$('err'); b.style.display='block'; b.textContent='BOOT ERR: '+e.message; console.error(e); }
}
boot();
