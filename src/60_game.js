// ===== 游戏状态机（预分配对象池 + 单人/联机）=====
const SCORE_LIMIT=15, TIME_LIMIT=180;
const MAX_BOLTS=100, MAX_PARTS=180;

function newSession(mode,opts){
  opts=opts||{};
  const g={
    mode,state:'countdown',countdown:3.0,raceTime:0,
    localId:null,actors:[],bolts:[],parts:[],pickups:[],
    scoreLimit:SCORE_LIMIT,timeLimit:TIME_LIMIT,
    myColor:ACTOR_COLORS[0],myName:'YOU'
  };
  // 预分配对象池：运行期零 new
  for(let i=0;i<MAX_BOLTS;i++) g.bolts.push({active:false,x:0,y:0,z:0,dx:0,dy:0,dz:0,speed:0,life:0,dmg:0,owner:null,big:false});
  for(let i=0;i<MAX_PARTS;i++) g.parts.push({active:false,x:0,y:0,z:0,vx:0,vy:0,vz:0,life:0,max:0,color:hex(0xffffff)});
  for(let i=0;i<PICKUP_SPOTS.length;i++) g.pickups.push({x:PICKUP_SPOTS[i][0],z:PICKUP_SPOTS[i][1],cd:i*0.9});
  return g;
}
function spawnYaw(sp){ return Math.atan2(sp[0],sp[1]); } // 面向场地中心 (0,0)
function addLocal(g,id,name,color){
  g.localId=id; g.myName=name; g.myColor=color;
  const sp=SPAWNS[0];
  const a=newActor(id,name,color,sp,{yaw:spawnYaw(sp)});
  g.actors.push(a); return a;
}
function addBot(g,idx){
  const sp=SPAWNS[(idx+1)%SPAWNS.length];
  const a=newActor('bot'+idx,ACTOR_NAMES[(idx+1)%ACTOR_NAMES.length],
    ACTOR_COLORS[(idx+1)%ACTOR_COLORS.length],sp,{bot:true,yaw:spawnYaw(sp)});
  g.actors.push(a); return a;
}
function addRemote(g,peer){
  const idx=Math.max(1,(peer.slot||1)%ACTOR_COLORS.length);
  const sp=SPAWNS[idx%SPAWNS.length];
  const a=newActor(peer.id,peer.name||('P'+idx),peer.color||ACTOR_COLORS[idx],sp,{remote:true,yaw:spawnYaw(sp)});
  a.tyaw=a.yaw;
  g.actors.push(a); return a;
}
function findActor(g,id){ return g.actors.find(a=>a.id===id); }
function localActor(g){ return findActor(g,g.localId); }

function updateSession(g,dt,localInput,onEvent){
  if(g.state==='countdown'){
    g.countdown-=dt;
    if(g.countdown<=0){ g.countdown=0; g.state='play'; onEvent&&onEvent({t:'go'}); }
    return;
  }
  if(g.state!=='play') return;
  g.raceTime+=dt;
  for(const a of g.actors){
    if(a.remote) continue;
    if(!a.alive){
      a.respawnT-=dt;
      if(a.respawnT<=0) respawnActor(g,a);
      continue;
    }
    if(a.bot){
      const inp=botThink(g,a,dt,onEvent);
      moveActor(a,inp,dt,()=>fireBolt(g,a,false));
    } else if(a.id===g.localId){
      moveActor(a,localInput||{},dt,()=>{
        fireBolt(g,a,false);
        onEvent&&onEvent({t:'shot',id:a.id});
      });
    }
  }
  // 远端插值（平滑网络同步，避免瞬移）
  for(const a of g.actors){
    if(!a.remote) continue;
    const k=Math.min(1,dt*14);
    a.x+=(a.tx-a.x)*k; a.y+=(a.ty-a.y)*k; a.z+=(a.tz-a.z)*k;
    a.yaw+=angNorm(a.tyaw-a.yaw)*k; a.pitch+=(a.tpitch-a.pitch)*k;
  }
  stepBolts(g,dt,onEvent);
  stepPickups(g,dt,onEvent);
  const me=localActor(g);
  if(me && (me.kills>=g.scoreLimit || g.raceTime>=g.timeLimit)){
    g.state='over'; onEvent&&onEvent({t:'over'});
  }
}
// 网络状态写入远端 actor
function applyNetState(g,states,myId){
  for(const s of states){
    if(s.id===myId || !s.id) continue;
    let a=findActor(g,s.id);
    if(!a) a=addRemote(g,{id:s.id,name:s.name,color:s.color,slot:g.actors.length});
    if(typeof s.x==='number') a.tx=s.x;
    if(typeof s.y==='number') a.ty=s.y;
    if(typeof s.z==='number') a.tz=s.z;
    if(typeof s.yaw==='number') a.tyaw=s.yaw;
    if(typeof s.pitch==='number') a.tpitch=s.pitch;
    if(typeof s.hp==='number') a.hp=s.hp;
    if(typeof s.alive==='boolean') a.alive=s.alive;
    if(typeof s.kills==='number') a.kills=s.kills;
    if(typeof s.deaths==='number') a.deaths=s.deaths;
    if(typeof s.shieldT==='number') a.shieldT=s.shieldT;
    if(typeof s.dashT==='number') a.dashT=s.dashT;
    if(s.color) a.color=s.color;
    if(s.name) a.name=s.name;
    if(a.alive===false && a.respawnT<=0) a.respawnT=1;
  }
}
// 排行榜（按击杀降序，死亡升序）
function rankList(g){
  return g.actors.slice().sort((a,b)=>b.kills-a.kills || a.deaths-b.deaths);
}
