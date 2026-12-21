// ===== WebGL 初始化 + 着色器 + 几何体 =====
const VS_LIT=`
attribute vec3 aPos; attribute vec3 aNormal; attribute vec4 aColor;
uniform mat4 uProj,uView,uModel;
varying vec4 vColor; varying vec3 vNormal; varying vec3 vWorld;
void main(){ vec4 wp=uModel*vec4(aPos,1.0); vWorld=wp.xyz;
  vNormal=mat3(uModel)*aNormal; vColor=aColor; gl_Position=uProj*uView*wp; }`;
const FS_LIT=`
precision mediump float;
varying vec4 vColor; varying vec3 vNormal; varying vec3 vWorld;
uniform vec3 uLight,uCam,uSky; uniform float uFog;
void main(){
  vec3 n=normalize(vNormal);
  float diff=max(dot(n,normalize(uLight)),0.0);
  // 卡通分级光照：明亮、清爽
  float toon=diff>0.5?1.0:(diff>0.18?0.82:0.62);
  vec3 col=vColor.rgb*(0.62+toon*0.5);
  vec3 v=normalize(uCam-vWorld);
  float rim=pow(1.0-max(dot(n,v),0.0),3.0);
  col+=vColor.rgb*rim*0.18;
  float d=length(uCam-vWorld);
  float fog=clamp((d-uFog)/110.0,0.0,0.78);
  col=mix(col,uSky,fog);
  gl_FragColor=vec4(col,vColor.a);
}`;
const VS_PT=`
attribute vec3 aPos; attribute vec4 aColor; attribute float aSize;
uniform mat4 uProj,uView; varying vec4 vColor;
void main(){ vColor=aColor; gl_Position=uProj*uView*vec4(aPos,1.0); gl_PointSize=aSize; }`;
const FS_PT=`
precision mediump float; varying vec4 vColor;
void main(){ vec2 d=gl_PointCoord-vec2(0.5); float r=length(d);
  if(r>0.5) discard; gl_FragColor=vec4(vColor.rgb,vColor.a*smoothstep(0.5,0.0,r)); }`;

function compile(gl,type,src){ const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error('shader: '+gl.getShaderInfoLog(s)); return s; }
function program(gl,vs,fs){ const p=gl.createProgram();
  gl.attachShader(p,compile(gl,gl.VERTEX_SHADER,vs));gl.attachShader(p,compile(gl,gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error('link: '+gl.getProgramInfoLog(p)); return p; }
function initGL(canvas){
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false})||canvas.getContext('experimental-webgl');
  if(!gl) throw new Error('WebGL unavailable');
  const lit=program(gl,VS_LIT,FS_LIT), pt=program(gl,VS_PT,FS_PT);
  const L={aPos:gl.getAttribLocation(lit,'aPos'),aNormal:gl.getAttribLocation(lit,'aNormal'),aColor:gl.getAttribLocation(lit,'aColor'),
    uProj:gl.getUniformLocation(lit,'uProj'),uView:gl.getUniformLocation(lit,'uView'),uModel:gl.getUniformLocation(lit,'uModel'),
    uLight:gl.getUniformLocation(lit,'uLight'),uCam:gl.getUniformLocation(lit,'uCam'),
    uFog:gl.getUniformLocation(lit,'uFog'),uSky:gl.getUniformLocation(lit,'uSky')};
  const P={aPos:gl.getAttribLocation(pt,'aPos'),aColor:gl.getAttribLocation(pt,'aColor'),aSize:gl.getAttribLocation(pt,'aSize'),
    uProj:gl.getUniformLocation(pt,'uProj'),uView:gl.getUniformLocation(pt,'uView')};
  gl.enable(gl.DEPTH_TEST); return {gl,lit,pt,L,P};
}
function hex(h,a){ a=(a===undefined?1:a); return [((h>>16)&255)/255,((h>>8)&255)/255,(h&255)/255,a]; }
function tint(c,f){ return [c[0]*f,c[1]*f,c[2]*f,c[3]]; }

// poly: faces 为顶点索引数组，自动面法线
function poly(verts,faces,colors){
  const pos=[],normal=[],col=[],idx=[];
  faces.forEach((f,fi)=>{
    const a=verts[f[0]],b=verts[f[1]],c=verts[f[2]];
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx; const l=Math.hypot(nx,ny,nz)||1; nx/=l;ny/=l;nz/=l;
    const base=pos.length/3, cc=(colors&&colors[fi])||[1,1,1,1];
    f.forEach(vi=>{ pos.push(verts[vi][0],verts[vi][1],verts[vi][2]); normal.push(nx,ny,nz); col.push(cc[0],cc[1],cc[2],cc[3]); });
    for(let k=1;k<f.length-1;k++) idx.push(base,base+k,base+k+1);
  });
  return {pos,normal,color:col,idx};
}
function geomCube(col){
  const v=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const f=[[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]];
  return poly(v,f,f.map(()=>col));
}
function geomOcta(c1,c2){
  const v=[[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]];
  const f=[[0,4,2],[0,2,5],[0,5,3],[0,3,4],[1,2,4],[1,5,2],[1,3,5],[1,4,3]];
  return poly(v,f,f.map((_,i)=>i%2?c2:c1));
}
// 卡丁车：车身 + 座舱 + 尾翼（朝 +Z 为车头）
function geomKart(body,accent,glow){
  const v=[
    [-0.9,-0.2,-1.4],[0.9,-0.2,-1.4],[0.9,-0.2,1.4],[-0.9,-0.2,1.4], //0-3 底盘
    [-0.72,0.35,-0.9],[0.72,0.35,-0.9],[0.72,0.35,0.5],[-0.72,0.35,0.5], //4-7 车身
    [-0.5,0.85,-0.2],[0.5,0.85,-0.2],[0.5,0.85,0.3],[-0.5,0.85,0.3], //8-11 座舱
    [-1.0,0.9,-1.3],[1.0,0.9,-1.3],[1.0,0.9,-1.0],[-1.0,0.9,-1.0]   //12-15 尾翼
  ];
  const f=[[0,1,2,3],[4,5,6,7],[8,9,10,11],[12,13,14,15],
    [0,4,7,3],[1,2,6,5],[3,7,11,8],[2,5,9,10],[4,5,9,8],[7,6,10,11],
    [0,1,5,4],[3,2,6,7],[12,15,14,13]];
  const c=f.map((_,i)=> i<4?body : (i<8?accent : (i<12?tint(body,0.75):glow)));
  // 把 4 个车轮直接合并进同一网格，避免每车 4 次额外 draw call
  const wheel=hex(0x2b2f3a), hub=hex(0xf2f2f2);
  const wheels=[[-0.95,1.0],[0.95,1.0],[-0.95,-1.0],[0.95,-1.0]];
  for(const [wx,wz] of wheels){
    const base=v.length;
    const s=0.34;
    v.push([wx-s,-0.42,wz-s],[wx+s,-0.42,wz-s],[wx+s,0.02,wz-s],[wx-s,0.02,wz-s],
           [wx-s,-0.42,wz+s],[wx+s,-0.42,wz+s],[wx+s,0.02,wz+s],[wx-s,0.02,wz+s]);
    f.push([base,base+1,base+2,base+3],[base+4,base+5,base+6,base+7],
           [base,base+4,base+7,base+3],[base+1,base+5,base+6,base+2],
           [base+3,base+2,base+6,base+7],[base,base+1,base+5,base+4]);
    for(let k=0;k<6;k++) c.push(k<2?wheel:(k<4?wheel:hub));
  }
  return poly(v,f,c);
}
// 问号砖块（金色立方体，马里奥风道具箱）
function geomQuestion(){
  const gold=hex(0xffc93c),dark=hex(0xe89a1e);
  return poly(
    [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],
    [[0,1,2,3],[4,5,6,7],[0,4,7,3],[1,5,6,2],[3,2,6,7],[0,1,5,4]],
    [gold,dark,gold,gold,dark,gold]);
}
// 云朵（多个立方体团簇）
function geomCloud(){
  const w=hex(0xffffff),sh=hex(0xdfe9ff);
  const v=[],f=[],c=[];
  const blobs=[[-1.6,0,0,1.2],[0,0.4,0,1.7],[1.5,0,0,1.1],[0.4,-0.1,0.6,1.0]];
  for(const [bx,by,bz,r] of blobs){
    const base=v.length;
    v.push([bx-r,by-r,bz-r],[bx+r,by-r,bz-r],[bx+r,by+r,bz-r],[bx-r,by+r,bz-r],
           [bx-r,by-r,bz+r],[bx+r,by-r,bz+r],[bx+r,by+r,bz+r],[bx-r,by+r,bz+r]);
    f.push([base,base+1,base+2,base+3],[base+4,base+5,base+6,base+7],
           [base,base+4,base+7,base+3],[base+1,base+5,base+6,base+2],
           [base+3,base+2,base+6,base+7],[base,base+1,base+5,base+4]);
    for(let k=0;k<6;k++) c.push(k===3?sh:w);
  }
  return poly(v,f,c);
}
// 草地平面（大块绿色，带棋盘深浅）
function geomGround(size,step){
  const pos=[],normal=[],col=[],idx=[];
  const g1=hex(0x74c96a),g2=hex(0x66bd5e);
  let n=0;
  for(let x=-size;x<size;x+=step) for(let z=-size;z<size;z+=step){
    const base=pos.length/3;
    pos.push(x,-0.35,z, x+step,-0.35,z, x+step,-0.35,z+step, x,-0.35,z+step);
    for(let k=0;k<4;k++) normal.push(0,1,0);
    const cc=((x/step+z/step)&1)?g1:g2;
    for(let k=0;k<4;k++) col.push(cc[0],cc[1],cc[2],1);
    idx.push(base,base+1,base+2, base,base+2,base+3); n++;
  }
  return {pos,normal,color:col,idx};
}
// 赛道分段网格：由赛道采样点构建（在 20_track 里生成数据）
function meshFromData(m){ return m; }
function makeMesh(gl,m){
  const b={};
  b.pos=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b.pos);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.pos),gl.STATIC_DRAW);
  b.normal=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b.normal);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.normal),gl.STATIC_DRAW);
  b.color=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b.color);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.color),gl.STATIC_DRAW);
  b.idx=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b.idx);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(m.idx),gl.STATIC_DRAW);
  b.count=m.idx.length; return b;
}
function drawMesh(R,mesh,model){
  const {gl,L}=R;
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.pos);gl.enableVertexAttribArray(L.aPos);gl.vertexAttribPointer(L.aPos,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.normal);gl.enableVertexAttribArray(L.aNormal);gl.vertexAttribPointer(L.aNormal,3,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh.color);gl.enableVertexAttribArray(L.aColor);gl.vertexAttribPointer(L.aColor,4,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.idx);
  gl.uniformMatrix4fv(L.uModel,false,model);
  gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
}
