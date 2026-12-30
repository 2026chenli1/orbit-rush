// ===== 入口：Pointer Lock 隐藏鼠标 + 输入 + UI + 主循环 =====
const $=id=>document.getElementById(id);
let R,MESH,s=null,net=null,menuScene=null,input={fwd:0,strafe:0,jump:false,fire:false};
let overShown=false,locked=false,lastNetSend=0,toastTimer=0,hitTimer=0;
let yawFlip=1; try{ yawFlip=localStorage.getItem('yawFlip')==='-1'?-1:1; }catch(e){}
const keys=Object.create(null);

function fmtTime(t){ const m=Math.floor(t/60),sec=Math.floor(t%60); return m+':'+String(sec).padStart(2,'0'); }
function showScreen(id){
  for(const x of ['menu','roomScreen','over']) $(x).classList.toggle('hide',x!==id);
}
function toast(msg){ const el=$('toast'); el.textContent=msg; el.classList.add('on'); toastTimer=1.6; }
function requestLock(){
  try{ const c=$('game'); if(c.requestPointerLock) c.requestPointerLock(); }catch(e){}
}
function onGameEvent(ev,fromNet){
  if(!ev) return;
  if(ev.t==='shot' && !fromNet && net) net.sendEvent({t:'shot',id:ev.id});
  else if(ev.t==='skill'){
    if(!fromNet && net) net.sendEvent({t:'skill',id:ev.id,skill:ev.skill});
    const me=localActor(s);
    if(me && ev.id===me.id) toast(SKILL_NAMES[ev.skill]||'技能');
  } else if(ev.t==='kill'){
    const me=localActor(s);
    if(me && ev.by===me.id) toast('击杀 '+ev.victimName);
    else if(me && ev.victim===me.id){ $('vignette').classList.add('hit'); hitTimer=0.35; toast('被 '+ev.killerName+' 击杀'); }
    if(!fromNet && net) net.sendEvent(ev);
  } else if(ev.t==='go'){ toast('战斗开始！'); }
  else if(ev.t==='over'){ showOver(); }
}
function showOver(){
  if(overShown||!s) return;
  overShown=true;
  document.exitPointerLock&&document.exitPointerLock();
  const me=localActor(s), list=rankList(s), rank=list.findIndex(a=>a.id===s.localId)+1;
  $('fRank').textContent='第 '+rank+' 名';
  $('fKills').textContent=me?me.kills:0;
  $('fDeaths').textContent=me?me.deaths:0;
  $('fTime').textContent=fmtTime(s.raceTime);
  $('hud').classList.remove('on');
  showScreen('over');
}
function enterGame(doLock){
  showScreen(null);
  $('hud').classList.add('on');
  overShown=false;
  if(doLock!==false) requestLock();
}
function startSolo(doLock){
  s=newSession('solo');
  addLocal(s,'me','YOU',ACTOR_COLORS[0]);
  const q=new URLSearchParams(location.search);
  const n=Number(q.get('bots'))||5;
  for(let i=0;i<Math.min(7,n);i++) addBot(s,i);
  if(q.get('near')==='1'){
    const me=localActor(s);
    s.actors.forEach((a,i)=>{ if(a.id==='me'||!a.bot) return;
      const k=s.actors.indexOf(a)-1;
      a.x=(k-2)*3.2; a.z=me.z-9-k*2.2; a.yaw=Math.PI; a.tx=a.x; a.tz=a.z; });
  }
  s.countdown=(q.get('fast')==='1')?0:(doLock===false?0.35:3);
  enterGame(doLock);
}
function startNetSession(peers,myId,slot,doLock){
  s=newSession('net');
  const myName='P'+(slot+1), myColor=ACTOR_COLORS[(slot+1)%ACTOR_COLORS.length];
  addLocal(s,myId,myName,myColor);
  for(const p of peers||[]) if(p.id!==myId) addRemote(s,p);
  enterGame(doLock);
  net&&net.send({t:'meta',name:myName,color:myColor});
}
function openNet(autoCreate){
  net=NetClient();
  net.onStatus=(msg)=>{ $('roomInfo').textContent=msg; };
  net.onState=(kind,arg)=>{
    if(kind==='peers'&&s){
      const ids=arg;
      for(const a of s.actors.slice()) if(a.remote&&!ids.includes(a.id)) s.actors.splice(s.actors.indexOf(a),1);
    }
    if(kind==='state'&&s) applyNetState(s,arg,net.myId);
  };
  net.onEvent=(ev)=>{
    if(ev.t==='countdown'){
      if(!s && net) startNetSession(Array.from(net.peers.values()).map(p=>p.state),net.myId,net.slot,false);
      if(s) s.countdown=ev.n||3;
    } else if(ev.t==='peers'){ /* handled by onState */ }
    else onGameEvent(ev,true);
  };
  net.start(null,autoCreate);
}

// 输入绑定
document.addEventListener('pointerlockchange',()=>{
  locked=document.pointerLockElement===$('game');
  $('locktip').classList.toggle('on',!!(s&&s.state==='play'&&!locked));
});
document.addEventListener('mousemove',(e)=>{
  if(!locked||!s) return;
  const a=localActor(s); if(!a||!a.alive) return;
  const sens=0.0022;
  a.yaw-=yawFlip*e.movementX*sens;
  a.pitch=clamp(a.pitch-e.movementY*sens,-1.25,1.25);
});
$('game').addEventListener('mousedown',(e)=>{
  if(e.button!==0) return;
  if(!locked && s && s.state==='play'){ requestLock(); return; }
  input.fire=true;
});
window.addEventListener('mouseup',()=>{ input.fire=false; });
window.addEventListener('keydown',(e)=>{
  keys[e.code]=true;
  if(e.code==='Space'||e.code.startsWith('Arrow')) e.preventDefault();
  if(e.code==='KeyV' && !e.repeat){ yawFlip=-yawFlip; try{ localStorage.setItem('yawFlip',String(yawFlip)); }catch(err){}
    toast(yawFlip>0?'视角：标准':'视角：已反转'); }
  if((e.code==='KeyE'||e.code==='ShiftLeft'||e.code==='ShiftRight') && s && s.state==='play'){
    const me=localActor(s); if(me&&me.skill) useSkill(s,me,(ev)=>onGameEvent(ev,false));
  }
});
window.addEventListener('keyup',(e)=>{ keys[e.code]=false; });
window.addEventListener('blur',()=>{ for(const k in keys) keys[k]=false; input.fire=false; });

// 按钮
$('btnSolo').onclick=()=>startSolo();
$('btnCreate').onclick=()=>{ openNet(true); $('roomCode').textContent='····'; showScreen('roomScreen'); };
$('btnJoin').onclick=()=>{ const code=$('roomInput').value.trim(); if(!code) return toast('请输入房间码');
  openNet(false); net.pendingRoom=code.toUpperCase(); $('roomCode').textContent=code.toUpperCase(); showScreen('roomScreen'); };
$('btnStartNet').onclick=()=>{ if(!net||!net.room) return toast('尚未连上房间');
  const peers=Array.from(net.peers.values()).map(p=>p.state);
  startNetSession(peers,net.myId,net.slot,true);
  net.send({t:'countdown',n:3});
};
$('btnLeave').onclick=()=>{ if(net){ try{net.ws.close();}catch(e){} net=null; } s=null; showScreen('menu'); };
$('btnAgain').onclick=()=>{ if(s&&s.mode==='net'){ startNetSession(Array.from(net.peers.values()).map(p=>p.state),net.myId,net.slot); net.send({t:'countdown',n:3}); } else startSolo(); };
$('btnMenu').onclick=()=>{ s=null; document.exitPointerLock&&document.exitPointerLock(); $('hud').classList.remove('on'); showScreen('menu'); };

function readInput(){
  input.fwd=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);
  input.strafe=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);
  input.jump=!!keys.Space;
  return input;
}
function updateHUD(){
  if(!s) return;
  const me=localActor(s); if(!me) return;
  $('hHp').textContent=Math.ceil(me.hp);
  $('hpfill').style.width=clamp(me.hp,0,100)+'%';
  $('hpbar').classList.toggle('low',me.hp<35);
  $('hShield').textContent=me.shieldT>0?' · 护盾':'';
  $('hKills').textContent=me.kills;
  $('hDeaths').textContent=me.deaths;
  $('hTime').textContent=fmtTime(s.raceTime);
  $('count').textContent=s.state==='countdown'?Math.ceil(s.countdown):'';
  $('skillName').textContent=me.skill?SKILL_NAMES[me.skill]:'无道具';
  $('skillSlot').classList.toggle('ready',!!me.skill);
  const list=rankList(s).slice(0,8);
  $('board').innerHTML=list.map((a,i)=>'<div class="brow '+(a.id===s.localId?'me':'')+'"><span>'+(i+1)+'. '+a.name+'</span><span>'+a.kills+'</span></div>').join('');
  $('locktip').classList.toggle('on',!!(s.state==='play'&&!locked));
}

let prev=0;
function frame(now){
  const dt=prev?clamp((now-prev)/1000,0,0.05):0.016; prev=now;
  if(toastTimer>0){ toastTimer-=dt; if(toastTimer<=0) $('toast').classList.remove('on'); }
  if(hitTimer>0){ hitTimer-=dt; if(hitTimer<=0) $('vignette').classList.remove('hit'); }
  const active=s||menuScene;
  if(s){
    updateSession(s,dt,readInput(),(ev)=>onGameEvent(ev,false));
    if(net&&net.connected&&s.state==='play'&&now-lastNetSend>50){
      lastNetSend=now; const me=localActor(s); if(me) net.sendState(me);
    }
    updateHUD();
  } else if(menuScene){
    updateSession(menuScene,dt,{fwd:0,strafe:0},null);
  }
  render(R,active,MESH,$('game'));
  requestAnimationFrame(frame);
}

function boot(){
  R=GLInit($('game'));
  MESH=buildMeshes(R);
  menuScene=newSession('solo'); addLocal(menuScene,'me','YOU',ACTOR_COLORS[0]);
  for(let i=0;i<4;i++) addBot(menuScene,i);
  const q=new URLSearchParams(location.search);
  if(q.get('ws')){ /* 自定义服务端地址由 defaultWSURL 读取 */ }
  if(q.get('autostart')==='1') startSolo(false);
  requestAnimationFrame(frame);
}
try{ boot(); }catch(e){ const b=$('err'); b.style.display='block'; b.textContent='BOOT ERR: '+e.message; }
