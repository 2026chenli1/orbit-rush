// ===== 渲染（马里奥卡通风 + 性能优化）=====
function buildMeshes(R){
  const {gl}=R;
  // 预生成各角色配色的卡丁车网格： Lakes: 红/蓝/黄/绿/紫/橙
  const kartColors=[
    [hex(0xff3b4e),hex(0xffd23f),hex(0xffffff)], // 红
    [hex(0x2f7bff),hex(0x8fd0ff),hex(0xffffff)], // 蓝
    [hex(0xffd23f),hex(0xff9ec4),hex(0xffffff)], // 黄
    [hex(0x3ec46d),hex(0xbfe9a0),hex(0xffffff)], // 绿
    [hex(0xa855f7),hex(0xe0c4ff),hex(0xffffff)], // 紫
    [hex(0xff8c3b),hex(0xffd0a0),hex(0xffffff)]  // 橙
  ];
  return {
    karts:kartColors.map(([b,a,g])=>makeMesh(gl,geomKart(b,a,g))),
    box:makeMesh(gl,geomQuestion()),
    cloud:makeMesh(gl,geomCloud()),
    sun:makeMesh(gl,geomOcta(hex(0xffe066),hex(0xffb020))),
    ground:makeMesh(gl,geomGround(180,12))
  };
}
// 按车色选网格：颜色数组索引
const KART_ORDER=[hex(0xff3b4e),hex(0x2f7bff),hex(0xffd23f),hex(0x3ec46d),hex(0xa855f7),hex(0xff8c3b)];
function kartMeshFor(car,MESH){
  let best=0,bd=1e9;
  KART_ORDER.forEach((c,i)=>{ const d=Math.abs(c[0]-car.color[0])+Math.abs(c[1]-car.color[1])+Math.abs(c[2]-car.color[2]);
    if(d<bd){bd=d;best=i;} });
  return MESH.karts[best];
}
const MV={proj:mat4(),view:mat4(),model:mat4(),vp:mat4()};
// 静态 GPU buffer 缓存：只创建一次，之后 bufferData 复用（修复每帧 createBuffer 泄漏）
const CACHE={sky:null,clouds:null,starPos:null,starCol:null,starSize:null,cloudData:null};
function resize(canvas,R){
  const dpr=Math.min(window.devicePixelRatio||1,1.5); // 降低像素比上限，减少片元开销
  const w=Math.floor(canvas.clientWidth*dpr),h=Math.floor(canvas.clientHeight*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  R.gl.viewport(0,0,canvas.width,canvas.height); return canvas.width/canvas.height;
}
function makeStars(rng,n){
  const stars=[];
  for(let i=0;i<n;i++) stars.push({x:(rng()*2-1)*200,y:12+rng()*60,z:(rng()*2-1)*200,
    s:1+rng()*2,c:hex([0xffffff,0xfff4c0,0xffffff,0xdfeaff][(rng()*4)|0])});
  return stars;
}
function makeClouds(rng,n){
  const cs=[];
  for(let i=0;i<n;i++) cs.push({x:(rng()*2-1)*150,y:34+rng()*26,z:(rng()*2-1)*150,s:1+rng()*1.6});
  return cs;
}
function uploadStars(gl,stars){
  const sp=[],sc=[],ss=[];
  for(const st of stars){ sp.push(st.x,st.y,st.z); sc.push(st.c[0],st.c[1],st.c[2],0.9); ss.push(st.s); }
  if(!CACHE.starPos){ CACHE.starPos=gl.createBuffer(); CACHE.starCol=gl.createBuffer(); CACHE.starSize=gl.createBuffer(); }
  gl.bindBuffer(gl.ARRAY_BUFFER,CACHE.starPos); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(sp),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,CACHE.starCol); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(sc),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,CACHE.starSize); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(ss),gl.STATIC_DRAW);
}
function render(R,s,MESH,canvas,clouds,camAngle){
  const {gl,lit,pt,L,P}=R;
  const aspect=resize(canvas,R);
  const SKY=[0.36,0.68,0.95]; // 明亮天空蓝
  gl.clearColor(SKY[0],SKY[1],SKY[2],1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const local=s.cars.find(c=>c.id===s.localId)||s.cars[0];
  const fx=Math.sin(local.heading),fz=Math.cos(local.heading);
  const yaw=local.heading+camAngle, bx=Math.sin(yaw),bz=Math.cos(yaw);
  const dist=9.5,height=4.2;
  const camX=local.x-bx*dist, camZ=local.z-bz*dist, camY=local.y+height;
  m4perspective(0.98,aspect,0.1,400,MV.proj);
  m4lookAt([camX,camY,camZ],[local.x+fx*3,local.y+1,local.z+fz*3],[0,1,0],MV.view);
  m4mul(MV.proj,MV.view,MV.vp);

  // 云 + 太阳（用 lit 程序，网格绘制）
  gl.useProgram(lit);
  gl.uniformMatrix4fv(L.uProj,false,MV.proj); gl.uniformMatrix4fv(L.uView,false,MV.view);
  gl.uniform3f(L.uLight,0.4,0.9,0.3); gl.uniform3f(L.uCam,camX,camY,camZ);
  gl.uniform3f(L.uSky,SKY[0],SKY[1],SKY[2]); gl.uniform1f(L.uFog,90);
  // 太阳（挂在远处天上）
  m4full(camX+40,52,camZ-120,0,0,0,9,MV.model); drawMesh(R,MESH.sun,MV.model);
  // 云朵
  for(const c of clouds){
    m4full(c.x,c.y,c.z,0,0,0,c.s,MV.model); drawMesh(R,MESH.cloud,MV.model);
  }

  // 草地
  m4identity(MV.model); drawMesh(R,MESH.ground,MV.model);
  // 赛道 + 起跑线
  drawMesh(R,s.trackMesh,MV.model);
  if(s.startMesh) drawMesh(R,s.startMesh,MV.model);

  // 道具箱（问号砖块，旋转跳动）
  for(const b of s.boxes){
    if(!b.active) continue;
    m4full(b.x,b.y+1.3+Math.sin(b.spin)*0.18,b.z,0,b.spin,0,0.8,MV.model); drawMesh(R,MESH.box,MV.model);
  }

  // 车辆：每车 1 次 draw call（车轮已合并进车身）
  for(const car of s.cars){
    const spin=car.spin>0?Math.sin(car.spin*22)*0.5:0;
    const bob=Math.sin(s.raceTime*6+car.id)*0.04;
    m4full(car.x,car.y+bob+0.35,car.z,0,car.heading+spin,0,1,MV.model);
    drawMesh(R,kartMeshFor(car,MESH),MV.model);
    // 护盾光环
    if(car.shield>0){
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      m4full(car.x,car.y+1,car.z,s.raceTime*2,car.heading,0,1.7,MV.model);
      drawMesh(R,MESH.box,MV.model); gl.disable(gl.BLEND);
    }
    // 涡轮尾焰
    if(car.boost>0){
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      const tailX=car.x-fx*1.6,tailZ=car.z-fz*1.6;
      m4full(tailX,car.y+0.5,tailZ,s.raceTime*9,car.heading,0,0.8+Math.sin(s.raceTime*30)*0.2,MV.model);
      drawMesh(R,MESH.box,MV.model); gl.disable(gl.BLEND);
    }
  }
  // 命中闪光
  if(s.flash>0){ gl.clearColor(0.9*s.flash,0.7*s.flash,0.3*s.flash,1); gl.clear(gl.COLOR_BUFFER_BIT); }
}
