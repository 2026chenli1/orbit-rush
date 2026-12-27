// ===== AI Bot：巡逻 / 追击 / 瞄准开火 / 用技能 =====
function botThink(g,b,dt,onEvent){
  if(!b.alive) return {fwd:0,strafe:0,jump:false,fire:false};
  // 选最近活着的敌人（优先非 bot）
  let target=null,best=1e9;
  for(const a of g.actors){
    if(a.id===b.id||!a.alive) continue;
    const d=Math.hypot(a.x-b.x,a.z-b.z)+(a.bot?6:0);
    if(d<best){best=d;target=a;}
  }
  if(!target) return {fwd:0,strafe:0,jump:false,fire:false};
  const dx=target.x-b.x, dz=target.z-b.z, dist=Math.hypot(dx,dz)||1;
  const wantYaw=Math.atan2(-dx,-dz);
  const dyaw=angNorm(wantYaw-b.yaw);
  b.yaw+=clamp(dyaw,-3.2*dt,3.2*dt);
  const dy=(target.y+EYE)-(b.y+EYE);
  b.pitch=clamp(Math.atan2(dy,dist),-0.5,0.5);
  // 侧向游走 + 保持中距离
  b.strafePhase=(b.strafePhase||0)+dt;
  const strafe=Math.sin(b.strafePhase*0.9+b.id.length)*0.8;
  const fwd=dist>13?1:(dist<6?-0.6:0.25);
  // 视线通畅才开火
  const los=hasLOS(b.x,b.y+EYE,b.z,target.x,target.y+EYE,target.z);
  b.aimT=(b.aimT||0)+dt;
  const fire=los && dist<34 && Math.abs(dyaw)<0.35 && b.aimT>0.25;
  if(fire) b.aimT=0;
  // 有技能就放
  if(b.skill && (b.skillTimer=(b.skillTimer||0)+dt)>1.2){
    useSkill(g,b,onEvent); b.skillTimer=0;
  }
  return {fwd,strafe,jump:false,fire};
}
