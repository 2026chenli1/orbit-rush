// ===== 数学库（列主序 mat4 + vec3 工具）=====
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function lerp(a,b,t){ return a+(b-a)*t; }
function angNorm(a){ while(a>Math.PI)a-=2*Math.PI; while(a<-Math.PI)a+=2*Math.PI; return a; }
function mat4(){ return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function m4identity(o){ o.set([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); return o; }
function m4mul(a,b,o){
  const t=new Float32Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++)
    t[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  o.set(t); return o;
}
function m4perspective(fovy,aspect,near,far,o){
  const f=1/Math.tan(fovy/2), nf=1/(near-far);
  o.set([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]); return o;
}
function m4lookAt(eye,center,up,o){
  let zx=eye[0]-center[0],zy=eye[1]-center[1],zz=eye[2]-center[2];
  let l=Math.hypot(zx,zy,zz)||1; zx/=l;zy/=l;zz/=l;
  let xx=up[1]*zz-up[2]*zy,xy=up[2]*zx-up[0]*zz,xz=up[0]*zy-up[1]*zx;
  l=Math.hypot(xx,xy,xz)||1; xx/=l;xy/=l;xz/=l;
  const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  o.set([xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0,
    -(xx*eye[0]+xy*eye[1]+xz*eye[2]),-(yx*eye[0]+yy*eye[1]+yz*eye[2]),-(zx*eye[0]+zy*eye[1]+zz*eye[2]),1]);
  return o;
}
// 绕Y轴旋转 + 平移 + 缩放（赛车只需要 heading）
function m4pose(x,y,z,ry,sx,sy,sz,o){
  const c=Math.cos(ry),s=Math.sin(ry);
  o[0]=c*sx;o[1]=0;o[2]=-s*sx;o[3]=0;
  o[4]=0;o[5]=sy;o[6]=0;o[7]=0;
  o[8]=s*sz;o[9]=0;o[10]=c*sz;o[11]=0;
  o[12]=x;o[13]=y;o[14]=z;o[15]=1; return o;
}
function m4full(x,y,z,rx,ry,rz,s,o){
  const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
  const m00=cy*cz+sy*sx*sz,m01=-cy*sz+sy*sx*cz,m02=sy*cx;
  const m10=cx*sz,m11=cx*cz,m12=-sx;
  const m20=-sy*cz+cy*sx*sz,m21=sy*sz+cy*sx*cz,m22=cy*cx;
  o[0]=m00*s;o[1]=m10*s;o[2]=m20*s;o[3]=0;
  o[4]=m01*s;o[5]=m11*s;o[6]=m21*s;o[7]=0;
  o[8]=m02*s;o[9]=m12*s;o[10]=m22*s;o[11]=0;
  o[12]=x;o[13]=y;o[14]=z;o[15]=1; return o;
}
function makeRNG(seed){
  let a=(seed>>>0)||1;
  return function(){ a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);
    t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
}
