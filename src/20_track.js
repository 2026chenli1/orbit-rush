// ===== 赛道：闭合参数曲线 + 采样 =====
// 中心线由控制点构成的闭合 Catmull-Rom 样条定义，带高度起伏
const TRACK_CTRL=[
  [0,0,0],[26,0,-6],[46,2,-34],[40,4,-66],[8,6,-78],
  [-24,5,-70],[-46,2,-44],[-50,0,-14],[-36,0,10],[-14,0,12]
];
function catmull(p0,p1,p2,p3,t){
  const t2=t*t,t3=t2*t, r=[0,0,0];
  for(let k=0;k<3;k++) r[k]=0.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3);
  return r;
}
function buildTrack(segPer=14,width=9){
  const pts=[], ctrl=TRACK_CTRL, n=ctrl.length;
  for(let i=0;i<n;i++){
    const p0=ctrl[(i-1+n)%n],p1=ctrl[i],p2=ctrl[(i+1)%n],p3=ctrl[(i+2)%n];
    for(let s=0;s<segPer;s++) pts.push(catmull(p0,p1,p2,p3,s/segPer));
  }
  const N=pts.length;
  // 累积弧长
  const cum=[0];
  for(let i=1;i<=N;i++){ const a=pts[i-1],b=pts[i%N]; cum.push(cum[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])); }
  const total=cum[N];
  // 每点切线/横向（水平面法线）
  const tan=[],side=[];
  for(let i=0;i<N;i++){
    const a=pts[(i-1+N)%N],b=pts[(i+1)%N];
    let dx=b[0]-a[0],dz=b[2]-a[2]; const l=Math.hypot(dx,dz)||1; dx/=l;dz/=l;
    tan.push([dx,0,dz]); side.push([-dz,0,dx]); // 横向指向左侧
  }
  return {pts,tan,side,cum,total,width,N};
}
// 按归一化弧长 u(0..1) 取中心点与朝向
function trackAt(tr,u){
  u=((u%1)+1)%1;
  const target=u*tr.total;
  // 二分找段
  let lo=0,hi=tr.N;
  while(lo<hi){ const m=(lo+hi)>>1; if(tr.cum[m]<target) lo=m+1; else hi=m; }
  const i=Math.max(0,Math.min(tr.N-1,lo-1));
  const seg=tr.cum[i+1]-tr.cum[i]||1, f=(target-tr.cum[i])/seg;
  const a=tr.pts[i],b=tr.pts[(i+1)%tr.N];
  const x=lerp(a[0],b[0],f),y=lerp(a[1],b[1],f),z=lerp(a[2],b[2],f);
  const t=tr.tan[i], heading=Math.atan2(t[0],t[2]); // 朝向（+Z 为 0）
  return {x,y,z,heading,side:tr.side[i],i};
}
// 世界坐标 -> 最近赛道点 {u, lateral}
function projectToTrack(tr,x,z){
  let best=1e9,bi=0;
  for(let i=0;i<tr.N;i++){
    const p=tr.pts[i], dx=x-p[0],dz=z-p[2],d=dx*dx+dz*dz;
    if(d<best){ best=d;bi=i; }
  }
  const p=tr.pts[bi],s=tr.side[bi];
  const lateral=(x-p[0])*s[0]+(z-p[2])*s[2];
  return {u:tr.cum[bi]/tr.total,lateral,i:bi};
}
// 生成路面 + 护栏网格（顶点色）
function buildTrackMesh(tr){
  const pos=[],normal=[],col=[],idx=[],N=tr.N,W=tr.width;
  // 马里奥风：浅灰柏油路 + 红白路缘
  const roadA=hex(0x9aa3b2),roadB=hex(0x8d96a6),edge=hex(0xff4d5e),glow=hex(0xffffff);
  // 路面：每段两个三角形（quad）
  for(let i=0;i<N;i++){
    const p=tr.pts[i],s=tr.side[i];
    const l=[p[0]+s[0]*W,p[1],p[2]+s[2]*W], r=[p[0]-s[0]*W,p[1],p[2]-s[2]*W];
    const c=(i%2)?roadA:roadB;
    const base=pos.length/3;
    pos.push(l[0],l[1],l[2], r[0],r[1],r[2]);
    normal.push(0,1,0, 0,1,0); col.push(c[0],c[1],c[2],1, c[0],c[1],c[2],1);
    idx.push(base,base+1,base+2);
  }
  // 用带状四边形连接相邻段
  pos.length=0;normal.length=0;col.length=0;idx.length=0;
  for(let i=0;i<N;i++){
    const p=tr.pts[i],s=tr.side[i],pn=tr.pts[(i+1)%N],sn=tr.side[(i+1)%N];
    const l =[p[0]+s[0]*W,p[1]+0.02,p[2]+s[2]*W], r =[p[0]-s[0]*W,p[1]+0.02,p[2]-s[2]*W];
    const ln=[pn[0]+sn[0]*W,pn[1]+0.02,pn[2]+sn[2]*W], rn=[pn[0]-sn[0]*W,pn[1]+0.02,pn[2]-sn[2]*W];
    const c=(i%2)?roadA:roadB;
    const base=pos.length/3;
    [l,r,ln,rn].forEach(v=>{ pos.push(v[0],v[1],v[2]); normal.push(0,1,0); col.push(c[0],c[1],c[2],1); });
    idx.push(base,base+2,base+1, base+1,base+2,base+3);
  }
  // 左右护栏（立起来的细带）
  const buildRail=(sign)=>{
    for(let i=0;i<N;i++){
      const p=tr.pts[i],s=tr.side[i],pn=tr.pts[(i+1)%N],sn=tr.side[(i+1)%N];
      const bx=p[0]+sign*s[0]*W, bz=p[2]+sign*s[2]*W;
      const bxn=pn[0]+sign*sn[0]*W, bzn=pn[2]+sign*sn[2]*W;
      const c=(i>>1)%2?edge:glow; // 红白交替条纹
      const base=pos.length/3;
      [ [bx,p[1],bz],[bx,p[1]+1.1,bz],[bxn,pn[1],bzn],[bxn,pn[1]+1.1,bzn] ].forEach((v)=>{
        pos.push(v[0],v[1],v[2]); normal.push(-sign*s[0]*0.6,0.4,-sign*s[2]*0.6);
        col.push(c[0],c[1],c[2],1);
      });
      idx.push(base,base+1,base+2, base+1,base+3,base+2);
    }
  };
  buildRail(1); buildRail(-1);
  return {pos,normal,color:col,idx};
}
// 起跑线格子（单独网格）
function buildStartLine(tr){
  const pos=[],normal=[],col=[],idx=[];
  const p=tr.pts[0],s=tr.side[0],t=tr.tan[0],W=tr.width;
  const a=hex(0xffffff),b=hex(0x1a2040);
  for(let r=0;r<2;r++) for(let c=0;c<8;c++){
    const off=-W+ c*(2*W/8), zoff=r*1.5-1.5;
    const x=p[0]+s[0]*off+t[0]*zoff, y=p[1]+0.04, z=p[2]+s[2]*off+t[2]*zoff;
    const colr=(r+c)%2?a:b;
    const base=pos.length/3;
    const w=2*W/8*0.5, d=0.75;
    [[-w,-d],[w,-d],[-w,d],[w,d]].forEach(([ox,oz])=>{
      pos.push(x+s[0]*ox+t[0]*oz, y, z+s[2]*ox+t[2]*oz); normal.push(0,1,0); col.push(colr[0],colr[1],colr[2],1);
    });
    idx.push(base,base+2,base+1, base+1,base+2,base+3);
  }
  return {pos,normal,color:col,idx};
}
