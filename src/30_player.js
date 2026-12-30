// ===== 玩家/实体：移动、射击、技能、命中 =====
const ACTOR_COLORS=[hex(0xff3b6b),hex(0x3be0ff),hex(0xffd23f),hex(0x8b5cff),hex(0x3ec46d),hex(0xff8c3b),hex(0xff5ce0),hex(0x5cffd0)];
const ACTOR_NAMES=['YOU','NOVA','PIXEL','COMET','VEGA','LUNA','BOLT','RICO'];
const SKILL_NAMES={dash:'涡轮冲刺',shield:'能量护盾',rocket:'追踪火箭',emp:'电磁脉冲'};
const MOVE_SPEED=9.2, DASH_SPEED=17.5, JUMP_V=7.2, GRAVITY=19;
const BOLT_SPEED=46, BOLT_LIFE=1.35, FIRE_CD=0.14, MAX_HP=100;

function newActor(id,name,color,spawn,opts){
  opts=opts||{};
  return {
    id,name,color,
    x:spawn[0],y:0,z:spawn[1],vy:0,
    yaw:opts.yaw||0,pitch:0,
    hp:MAX_HP,alive:true,respawnT:0,
    shieldT:0,dashT:0,slowT:0,hitFlash:0,fireCd:0,
    kills:0,deaths:0,skill:null,
    bot:!!opts.bot,remote:!!opts.remote,
    // 远端插值目标
    tx:spawn[0],ty:0,tz:spawn[1],tyaw:0,tpitch:0
  };
}
function lookDir(yaw,pitch){
  const cp=Math.cos(pitch);
  return [-Math.sin(yaw)*cp, Math.sin(pitch), -Math.cos(yaw)*cp];
}
function moveActor(a,inp,dt,onShoot){
  if(!a.alive) return;
  a.shieldT=Math.max(0,a.shieldT-dt); a.dashT=Math.max(0,a.dashT-dt);
  a.slowT=Math.max(0,a.slowT-dt); a.hitFlash=Math.max(0,a.hitFlash-dt*4);
  a.fireCd=Math.max(0,a.fireCd-dt);
  const speed=(a.dashT>0?DASH_SPEED:MOVE_SPEED)*(a.slowT>0?0.55:1);
  const cy=Math.cos(a.yaw),sy=Math.sin(a.yaw);
  const fx=-sy, fz=-cy, rx=cy, rz=-sy;
  let mx=fx*(inp.fwd||0)+rx*(inp.strafe||0);
  let mz=fz*(inp.fwd||0)+rz*(inp.strafe||0);
  const l=Math.hypot(mx,mz);
  if(l>0){
    mx/=l; mz/=l;
    // 拆成 <=0.25m 的小步，杜绝高速冲刺单帧穿墙
    const dist=speed*dt, n=Math.max(1,Math.ceil(dist/0.25)), step=dist/n;
    for(let i=0;i<n;i++){ a.x+=mx*step; a.z+=mz*step; resolveArena(a,0.55); }
  } else resolveArena(a,0.55);
  if(inp.jump && a.y<=0.001) a.vy=JUMP_V;
  a.vy-=GRAVITY*dt; a.y+=a.vy*dt;
  if(a.y<0){ a.y=0; a.vy=0; }
  if(inp.fire && a.fireCd<=0){ a.fireCd=FIRE_CD; onShoot&&onShoot(a); }
}

// 发射弹丸（push 到预分配池）
function fireBolt(g,a,big){
  const b=g.bolts.find(x=>!x.active);
  if(!b) return;
  const d=lookDir(a.yaw,a.pitch);
  const jitter=big?0:(a.bot?0.055:0.012);
  if(jitter){ d[0]+=(Math.random()-0.5)*jitter; d[1]+=(Math.random()-0.5)*jitter; d[2]+=(Math.random()-0.5)*jitter;
    const dl=Math.hypot(d[0],d[1],d[2]); d[0]/=dl;d[1]/=dl;d[2]/=dl; }
  b.active=true; b.owner=a.id; b.big=!!big; b.life=big?1.8:BOLT_LIFE;
  b.x=a.x+d[0]*0.7; b.y=a.y+EYE+d[1]*0.7; b.z=a.z+d[2]*0.7;
  b.dx=d[0]; b.dy=d[1]; b.dz=d[2];
  b.speed=big?30:BOLT_SPEED; b.dmg=big?65:22;
}
function spawnBurst(g,x,y,z,color,n){
  for(let i=0;i<(n||8);i++){
    const p=g.parts.find(q=>!q.active); if(!p) return;
    p.active=true; p.x=x;p.y=y;p.z=z; p.color=color; p.life=0.35+Math.random()*0.35; p.max=p.life;
    const a=Math.random()*6.283, e=(Math.random()-0.3)*2.2, s=2+Math.random()*5;
    p.vx=Math.cos(a)*s; p.vy=e; p.vz=Math.sin(a)*s;
  }
}
function damageActor(g,a,dmg,ownerId,onEvent){
  if(!a.alive || a.dashT>0) return false;
  if(a.shieldT>0) dmg*=0.25;
  a.hp-=dmg; a.hitFlash=1;
  if(a.hp<=0){
    a.hp=0; a.alive=false; a.respawnT=2.4; a.deaths++;
    spawnBurst(g,a.x,a.y+0.9,a.z,a.color,16);
    const killer=g.actors.find(x=>x.id===ownerId);
    if(killer && killer.id!==a.id) killer.kills++;
    onEvent&&onEvent({t:'kill',by:ownerId,victim:a.id,killerName:killer?killer.name:'?',victimName:a.name});
  }
  return true;
}
function respawnActor(g,a){
  const sp=SPAWNS.reduce((best,s)=>{
    const d=Math.hypot(s[0]-a.x,s[1]-a.z);
    return d>best.d?{s,d}:best;
  },{s:SPAWNS[0],d:-1}).s;
  a.x=sp[0]; a.y=0; a.z=sp[1]; a.vy=0; a.hp=MAX_HP; a.alive=true;
  a.shieldT=1.2; a.dashT=0; a.slowT=0; a.hitFlash=0;
}
function useSkill(g,a,onEvent){
  if(!a.alive || !a.skill) return;
  const sk=a.skill; a.skill=null;
  if(sk==='dash'){ a.dashT=0.45; }
  else if(sk==='shield'){ a.shieldT=5.5; }
  else if(sk==='rocket'){ fireBolt(g,a,true); }
  else if(sk==='emp'){
    spawnBurst(g,a.x,a.y+1,a.z,hex(0x8be9ff),20);
    for(const o of g.actors){ if(o.id===a.id||!o.alive) continue;
      if(Math.hypot(o.x-a.x,o.z-a.z)<13){ o.slowT=2.8; damageActor(g,o,26,a.id,onEvent); }
    }
  }
  onEvent&&onEvent({t:'skill',id:a.id,skill:sk});
}
// 弹丸推进与命中检测
function stepBolts(g,dt,onEvent){
  for(const b of g.bolts){
    if(!b.active) continue;
    b.life-=dt;
    if(b.life<=0){ b.active=false; continue; }
    const step=b.speed*dt;
    const nx=b.x+b.dx*step, ny=b.y+b.dy*step, nz=b.z+b.dz*step;
    // 场景遮挡
    const wallT=rayArena(b.x,b.y,b.z,b.dx,b.dy,b.dz,step);
    if(wallT>=0){
      b.active=false;
      spawnBurst(g,b.x+b.dx*wallT,b.y+b.dy*wallT,b.z+b.dz*wallT,b.big?hex(0xff8c3b):hex(0x22e6ff),b.big?14:5);
      continue;
    }
    b.x=nx;b.y=ny;b.z=nz;
    // 命中实体（胶囊近似：水平半径 0.62，高度 0..1.75）
    let hit=null;
    for(const a of g.actors){
      if(!a.alive || a.id===b.owner) continue;
      const dx=b.x-a.x, dz=b.z-a.z;
      if(dx*dx+dz*dz<0.62*0.62 && b.y>a.y-0.1 && b.y<a.y+1.8){ hit=a; break; }
    }
    if(hit){
      b.active=false;
      const head=b.y>hit.y+1.2;
      const dmg=b.big? b.dmg : (head?b.dmg*1.5:b.dmg);
      damageActor(g,hit,dmg,b.owner,onEvent);
      spawnBurst(g,b.x,b.y,b.z,hit.color,head?10:6);
    }
  }
  for(const p of g.parts){
    if(!p.active) continue;
    p.life-=dt; if(p.life<=0){ p.active=false; continue; }
    p.x+=p.vx*dt; p.y+=p.vy*dt; p.z+=p.vz*dt; p.vy-=12*dt;
    if(p.y<0.05){ p.y=0.05; p.vy*=-0.35; p.vx*=0.7; p.vz*=0.7; }
  }
}
// 道具箱拾取与重生
function stepPickups(g,dt,onPick){
  for(const pk of g.pickups){
    pk.cd=Math.max(0,pk.cd-dt);
    if(pk.cd>0) continue;
    for(const a of g.actors){
      if(!a.alive||a.remote) continue;
      if(Math.hypot(a.x-pk.x,a.z-pk.z)<1.35 && a.y<1.5){
        a.skill=SKILL_KEYS[Math.floor(Math.random()*SKILL_KEYS.length)];
        pk.cd=8; onPick&&onPick(a); break;
      }
    }
  }
}
const SKILL_KEYS=['dash','shield','rocket','emp'];
