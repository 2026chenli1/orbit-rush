// ===== 渲染层：第一人称相机 + 全缓存网格（渲染循环零分配）=====
const M={proj:mat4(),view:mat4(),vp:mat4(),model:mat4(),eye:[0,0,0],center:[0,0,0]};
const FOG_COL=hex(0x0a1024);
// 把高饱和队色压成柔和的写实色调（与白混合，保留辨识度但不淹没装甲细节）
function softTeam(c){ return [0.72+c[0]*0.28,0.72+c[1]*0.28,0.72+c[2]*0.28]; }
function buildMeshes(R){
  return {
    arena:R.upload(buildArenaMesh()),
    bot:R.upload(geomBot()),
    bolt:R.upload(geomBolt()),
    part:R.upload(geomCubeSmall()),
    pickup:R.upload(geomPickup()),
    shield:R.upload(geomShield()),
    gun:R.upload(geomGun())
  };
}
function render(R,g,MESH,canvas){
  const gl=R.gl;
  const dpr=Math.min(window.devicePixelRatio||1,1.5);
  const w=Math.max(1,Math.floor(canvas.clientWidth*dpr)), h=Math.max(1,Math.floor(canvas.clientHeight*dpr));
  if(canvas.width!==w||canvas.height!==h){ canvas.width=w; canvas.height=h; }
  gl.viewport(0,0,w,h);
  gl.clearColor(FOG_COL[0],FOG_COL[1],FOG_COL[2],1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform3f(R.loc.uCam,M.eye[0],M.eye[1],M.eye[2]);
  gl.uniform3f(R.loc.uFogCol,FOG_COL[0],FOG_COL[1],FOG_COL[2]);
  gl.uniform1f(R.loc.uFogNear,20); gl.uniform1f(R.loc.uFogFar,74);
  m4perspective(1.18,w/h,0.08,120,M.proj);
  const me=localActor(g)||g.actors[0];
  const yaw=me?me.yaw:0, pitch=me?me.pitch:0;
  const px=me?me.x:0, py=me?me.y:0, pz=me?me.z:0;
  M.eye[0]=px; M.eye[1]=py+EYE; M.eye[2]=pz;
  const d=lookDir(yaw,pitch);
  M.center[0]=M.eye[0]+d[0]; M.center[1]=M.eye[1]+d[1]; M.center[2]=M.eye[2]+d[2];
  m4lookAt(M.eye,M.center,[0,1,0],M.view);
  m4mul(M.proj,M.view,M.vp);
  gl.uniformMatrix4fv(R.loc.uVP,false,M.vp);

  // 静态场地（一次绘制）
  m4identity(M.model);
  R.draw(MESH.arena,M.model,null,1);

  // 道具箱
  for(const pk of g.pickups){
    if(pk.cd>0) continue;
    m4pose(pk.x,0.25+Math.sin(g.raceTime*3+pk.x)*0.12,pk.z,g.raceTime*1.6,1,1,1,M.model);
    R.draw(MESH.pickup,M.model,null,1);
  }

  // 其他玩家 / Bot（第一人称不画自己）
  for(const a of g.actors){
    if(a.id===g.localId || !a.alive) continue;
    m4pose(a.x,a.y,a.z,a.yaw+Math.PI,1,1,1,M.model);
    // 柔和队色：保留写实钢灰，仅淡淡染队伍色；受击闪白
    const c=a.hitFlash>0?hex(0xffffff):softTeam(a.color);
    R.draw(MESH.bot,M.model,c,1);
    if(a.shieldT>0){
      m4identity(M.model);
      M.model[12]=a.x; M.model[13]=a.y; M.model[14]=a.z;
      R.draw(MESH.shield,M.model,hex(0x55d8ff),0.28);
    }
  }

  // 弹丸
  for(const b of g.bolts){
    if(!b.active) continue;
    const by=Math.atan2(-b.dx,-b.dz), bp=Math.asin(clamp(b.dy,-1,1));
    m4full(b.x,b.y,b.z,bp,by,0,b.big?2.0:1,M.model);
    const col=b.big?hex(0xff8c3b):hex(0x35f0ff);
    R.draw(MESH.bolt,M.model,col,1);
  }

  // 爆炸粒子
  for(const p of g.parts){
    if(!p.active) continue;
    const s=clamp(p.life/p.max,0.12,1)*0.85;
    m4pose(p.x,p.y,p.z,0,s,s,s,M.model);
    R.draw(MESH.part,M.model,p.color,1);
  }

  // 第一人称武器（跟随相机，放右下角）
  if(me && me.alive){
    const rx=Math.cos(yaw), rz=-Math.sin(yaw);
    const fx=-Math.sin(yaw), fz=-Math.cos(yaw);
    const bob=Math.sin(g.raceTime*3.5)*0.008;
    const gx=M.eye[0]+rx*0.32+fx*0.56;
    const gy=M.eye[1]-0.31+bob;
    const gz=M.eye[2]+rz*0.32+fz*0.56;
    m4full(gx,gy,gz,pitch*0.5,yaw,0,0.70,M.model);
    R.draw(MESH.gun,M.model,null,1);
  }
}
