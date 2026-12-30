// ===== 竞技场：几何布局 + 碰撞 + 射线检测 =====
const ARENA_HALF=28;              // 半边长，场地 56x56
const EYE=1.55;                   // 第一人称眼高
const BOTS=[                      // 掩体柱 {x,z,w,h,d}
  {x:-10,z:-10,w:2.6,h:3.2,d:2.6},{x:10,z:-10,w:2.6,h:3.2,d:2.6},
  {x:-10,z:10,w:2.6,h:3.2,d:2.6}, {x:10,z:10,w:2.6,h:3.2,d:2.6},
  {x:-7,z:-16,w:3,h:2.6,d:1.6},  {x:7,z:16,w:3,h:2.6,d:1.6},
  {x:-16,z:0,w:1.6,h:2.6,d:4},   {x:16,z:0,w:1.6,h:2.6,d:4},
  {x:-5,z:-3,w:2,h:2.2,d:2},     {x:5,z:3,w:2,h:2.2,d:2},
  {x:-5,z:4,w:1.8,h:1.8,d:1.8},  {x:5,z:-4,w:1.8,h:1.8,d:1.8}
];
const SPAWNS=[
  [0,22],[-14,18],[14,18],[-20,-8],[20,-8],[-12,-20],[12,-20],[0,-22]
];
const PICKUP_SPOTS=[[0,0],[-18,-18],[18,-18],[-18,18],[18,18],[0,-24],[0,24]];

// 生成静态竞技场网格（地面棋盘 + 边界墙 + 掩体柱），一次上传
function buildArenaMesh(){
  const p=poly();
  const S=ARENA_HALF, step=4;
  // 地面棋盘格
  for(let x=-S;x<S;x+=step) for(let z=-S;z<S;z+=step){
    const a=((x/step+z/step)&1)===0;
    p.quad([x,0,z+step],[x+step,0,z+step],[x+step,0,z],[x,0,z],[0,1,0],
      a?hex(0x16213e):hex(0x1b2a4d));
  }
  // 四周边界墙（高 4.5，霓虹顶边）
  const H=4.5;
  p.box(0,H/2,-S-0.5, S*2+2,H,1, 0x24335c);
  p.box(0,H/2, S+0.5, S*2+2,H,1, 0x24335c);
  p.box(-S-0.5,H/2,0, 1,H,S*2+2, 0x24335c);
  p.box( S+0.5,H/2,0, 1,H,S*2+2, 0x24335c);
  // 顶部霓虹线
  p.box(0,H+0.08,-S-0.5, S*2+2,0.16,1.1, 0x22e6ff);
  p.box(0,H+0.08, S+0.5, S*2+2,0.16,1.1, 0xff3bd4);
  p.box(-S-0.5,H+0.08,0, 1.1,0.16,S*2+2, 0x22e6ff);
  p.box( S+0.5,H+0.08,0, 1.1,0.16,S*2+2, 0xff3bd4);
  // 掩体柱
  for(const b of BOTS){
    p.box(b.x,b.h/2,b.z,b.w,b.h,b.d, 0x33477a);
    p.box(b.x,b.h+0.08,b.z,b.w+0.2,0.16,b.d+0.2, 0x22e6ff);
    p.box(b.x,0.1,b.z,b.w+0.2,0.2,b.d+0.2, 0x7b4dff);
  }
  return p.build();
}

// 圆形实体与场地边界/掩体碰撞解决（只改 x,z）
// 兼容数组 [x,y,z] 与对象 {x,z}：游戏里传 actor 对象，测试用数组
function resolveArena(pos,r){
  const arr=Array.isArray(pos);
  const gx=()=>arr?pos[0]:pos.x, gz=()=>arr?pos[2]:pos.z;
  const sx=v=>{ if(arr)pos[0]=v; else pos.x=v; };
  const sz=v=>{ if(arr)pos[2]=v; else pos.z=v; };
  const L=ARENA_HALF-r;
  // 多次迭代：推出一个掩体后可能被推进相邻掩体，收敛 3 次
  for(let it=0;it<3;it++){
    let x=gx(), z=gz();
    if(x<-L){x=-L;sx(x);} if(x>L){x=L;sx(x);}
    if(z<-L){z=-L;sz(z);} if(z>L){z=L;sz(z);}
    let moved=false;
    for(const b of BOTS){
      const hx=b.w/2+r, hz=b.d/2+r;
      const dx=x-b.x, dz=z-b.z;
      if(Math.abs(dx)<hx && Math.abs(dz)<hz){
        const ox=hx-Math.abs(dx), oz=hz-Math.abs(dz);
        if(ox<oz) x=b.x+(dx<0?-hx:hx); else z=b.z+(dz<0?-hz:hz);
        sx(x); sz(z); moved=true;
      }
    }
    if(!moved) break;
  }
}
// 射线与轴对齐盒求交，返回最近 t (>=0) 或 -1
function rayBox(ox,oy,oz,dx,dy,dz,minx,miny,minz,maxx,maxy,maxz,maxT){
  let tmin=0,tmax=maxT;
  const ax=[ox,oy,oz],d=[dx,dy,dz],lo=[minx,miny,minz],hi=[maxx,maxy,maxz];
  for(let i=0;i<3;i++){
    if(Math.abs(d[i])<1e-8){ if(ax[i]<lo[i]||ax[i]>hi[i]) return -1; continue; }
    let t1=(lo[i]-ax[i])/d[i], t2=(hi[i]-ax[i])/d[i];
    if(t1>t2){const tmp=t1;t1=t2;t2=tmp;}
    if(t1>tmin)tmin=t1; if(t2<tmax)tmax=t2;
    if(tmin>tmax) return -1;
  }
  return tmin>=0?tmin:-1;
}
// 射线打到场景（地面/掩体）的最近距离
function rayArena(ox,oy,oz,dx,dy,dz,maxT){
  let best=maxT;
  if(dy<-1e-6){ const t=-oy/dy; if(t>0&&t<best) best=t; }
  for(const b of BOTS){
    const t=rayBox(ox,oy,oz,dx,dy,dz,
      b.x-b.w/2,0,b.z-b.d/2, b.x+b.w/2,b.h,b.z+b.d/2, best);
    if(t>=0&&t<best) best=t;
  }
  return best<maxT?best:-1;
}
// 视线是否被掩体挡住（bot AI 用）
function hasLOS(ax,ay,az,bx,by,bz){
  const dx=bx-ax,dy=by-ay,dz=bz-az, len=Math.hypot(dx,dy,dz)||1;
  const t=rayArena(ax,ay,az,dx/len,dy/len,dz/len,len);
  return t<0;
}
