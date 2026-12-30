// ===== WebGL 内核：着色器 + 一次性上传的网格缓存（零每帧分配）=====
const VS = `
attribute vec3 aPos,aNor,aCol;
uniform mat4 uVP,uModel;
varying vec3 vCol,vNor,vWorld;
void main(){
  vec4 w=uModel*vec4(aPos,1.0);
  vWorld=w.xyz;
  vNor=mat3(uModel)*aNor;
  vCol=aCol;
  gl_Position=uVP*w;
}`;
const FS = `
precision mediump float;
varying vec3 vCol,vNor,vWorld;
uniform vec3 uLight,uCam,uFogCol,uTint;
uniform float uFogNear,uFogFar,uAlpha;
void main(){
  vec3 n=normalize(vNor);
  vec3 L=normalize(uLight);
  vec3 V=normalize(uCam-vWorld);
  vec3 H=normalize(L+V);
  float diff=max(dot(n,L),0.0);
  // 半球环境光：天空冷蓝 + 地面暖灰，让金属/装甲有体积层次
  float hemi=0.5+0.5*n.y;
  vec3 amb=mix(vec3(0.20,0.21,0.26),vec3(0.36,0.42,0.52),hemi);
  // Blinn-Phong 高光：金属、护目镜、枪械的镜面反光
  float spec=pow(max(dot(n,H),0.0),26.0)*0.58;
  // 菲涅尔边缘光
  float rim=pow(1.0-max(dot(n,V),0.0),3.0)*0.28;
  vec3 base=vCol*uTint;
  vec3 col=base*(amb+diff*0.82)+vec3(1.0,0.97,0.92)*spec+base*rim;
  float d=length(uCam-vWorld);
  float fog=clamp((d-uFogNear)/(uFogFar-uFogNear),0.0,0.85);
  col=mix(col,uFogCol,fog);
  col=pow(max(col,vec3(0.0)),vec3(0.92));
  gl_FragColor=vec4(col,uAlpha);
}`;

function hex(h){ return [((h>>16)&255)/255,((h>>8)&255)/255,(h&255)/255]; }
function tint(c,f){ return [c[0]*f,c[1]*f,c[2]*f]; }

function GLInit(canvas){
  const gl=canvas.getContext('webgl',{antialias:true,alpha:false,powerPreference:'high-performance',desynchronized:true})
          ||canvas.getContext('experimental-webgl');
  if(!gl) throw new Error('WebGL 不可用');
  const sh=(type,src)=>{ const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog=gl.createProgram();
  gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS)); gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const loc={
    aPos:gl.getAttribLocation(prog,'aPos'),aNor:gl.getAttribLocation(prog,'aNor'),aCol:gl.getAttribLocation(prog,'aCol'),
    uVP:gl.getUniformLocation(prog,'uVP'),uModel:gl.getUniformLocation(prog,'uModel'),
    uLight:gl.getUniformLocation(prog,'uLight'),uCam:gl.getUniformLocation(prog,'uCam'),
    uFogCol:gl.getUniformLocation(prog,'uFogCol'),uTint:gl.getUniformLocation(prog,'uTint'),
    uFogNear:gl.getUniformLocation(prog,'uFogNear'),uFogFar:gl.getUniformLocation(prog,'uFogFar'),
    uAlpha:gl.getUniformLocation(prog,'uAlpha')
  };
  gl.enableVertexAttribArray(loc.aPos); gl.enableVertexAttribArray(loc.aNor); gl.enableVertexAttribArray(loc.aCol);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
  gl.uniform3f(loc.uLight,0.45,0.85,0.3);
  return {
    gl,prog,loc,
    // 网格只上传一次，之后只换 uniform 和绑定
    upload(data){
      const mk=(arr,target)=>{ const b=gl.createBuffer(); gl.bindBuffer(target,b); gl.bufferData(target,arr,gl.STATIC_DRAW); return b; };
      return {
        pos:mk(data.pos,gl.ARRAY_BUFFER),
        nor:mk(data.normal,gl.ARRAY_BUFFER),
        col:mk(data.color,gl.ARRAY_BUFFER),
        idx:mk(data.idx,gl.ELEMENT_ARRAY_BUFFER),
        count:data.idx.length
      };
    },
    draw(mesh,model,tintCol,alpha){
      const g=gl;
      g.bindBuffer(g.ARRAY_BUFFER,mesh.pos); g.vertexAttribPointer(loc.aPos,3,g.FLOAT,false,0,0);
      g.bindBuffer(g.ARRAY_BUFFER,mesh.nor); g.vertexAttribPointer(loc.aNor,3,g.FLOAT,false,0,0);
      g.bindBuffer(g.ARRAY_BUFFER,mesh.col); g.vertexAttribPointer(loc.aCol,3,g.FLOAT,false,0,0);
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,mesh.idx);
      g.uniformMatrix4fv(loc.uModel,false,model);
      g.uniform3f(loc.uTint,tintCol?tintCol[0]:1,tintCol?tintCol[1]:1,tintCol?tintCol[2]:1);
      g.uniform1f(loc.uAlpha,alpha===undefined?1:alpha);
      g.drawElements(g.TRIANGLES,mesh.count,g.UNSIGNED_SHORT,0);
    }
  };
}

// 几何构造器：收集三角面，输出 TypedArray
function poly(){
  const pos=[],nor=[],col=[],idx=[];
  return {
    quad(a,b,c,d,n,color){
      const base=pos.length/3;
      for(const v of [a,b,c,d]){ pos.push(v[0],v[1],v[2]); nor.push(n[0],n[1],n[2]); col.push(color[0],color[1],color[2]); }
      idx.push(base,base+1,base+2, base,base+2,base+3);
    },
    box(cx,cy,cz,w,h,d,color){
      const x=cx-w/2,y=cy-h/2,z=cz-d/2, X=cx+w/2,Y=cy+h/2,Z=cz+d/2;
      const C=Array.isArray(color)?color:hex(color);
      this.quad([x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],[0,0,1],C);
      this.quad([X,y,z],[x,y,z],[x,Y,z],[X,Y,z],[0,0,-1],tint(C,0.82));
      this.quad([X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],[1,0,0],tint(C,0.9));
      this.quad([x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],[-1,0,0],tint(C,0.9));
      this.quad([x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],[0,1,0],tint(C,1.08));
      this.quad([x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[0,-1,0],tint(C,0.65));
    },
    // 圆柱：axis 'x'|'y'|'z'，seg 段，带端盖
    cyl(cx,cy,cz,r,len,seg,color,axis){
      const C=Array.isArray(color)?color:hex(color);
      axis=axis||'y'; seg=seg||8;
      const half=len/2, base=pos.length/3;
      // 把局部 (u,v,w) 映射到世界：u、v 为截面，w 为轴向
      const map=(u,v,w)=> axis==='z'?[cx+u,cy+v,cz+w]
                        : axis==='x'?[cx+w,cy+u,cz+v]
                        : [cx+u,cy+w,cz+v];
      for(let i=0;i<=seg;i++){
        const a=i/seg*Math.PI*2, ca=Math.cos(a), sa=Math.sin(a);
        const nrm=map(ca,0,sa);
        pos.push(...map(ca*r,sa*r,-half),...map(ca*r,sa*r,half));
        nor.push(...nrm,...nrm); col.push(...C,...C);
      }
      for(let i=0;i<seg;i++){ const b=base+i*2; idx.push(b,b+1,b+2, b+1,b+3,b+2); }
      // 两端盖
      for(const s of [-1,1]){
        const cb=pos.length/3, nrm=map(0,0,s);
        pos.push(...map(0,0,s*half)); nor.push(...nrm); col.push(...C);
        for(let i=0;i<=seg;i++){ const a=i/seg*Math.PI*2;
          pos.push(...map(Math.cos(a)*r,Math.sin(a)*r,s*half)); nor.push(...nrm); col.push(...C); }
        for(let i=0;i<seg;i++){ if(s>0) idx.push(cb,cb+1+i,cb+2+i); else idx.push(cb,cb+2+i,cb+1+i); }
      }
    },
    // 椭球（头盔/关节/护目镜）
    sphere(cx,cy,cz,rx,ry,rz,lat,lon,color){
      const C=Array.isArray(color)?color:hex(color);
      lat=lat||6; lon=lon||10; const base=pos.length/3;
      for(let i=0;i<=lat;i++){
        const phi=i/lat*Math.PI, sp=Math.sin(phi), cp=Math.cos(phi);
        for(let j=0;j<=lon;j++){
          const th=j/lon*Math.PI*2, nx=sp*Math.cos(th), ny=cp, nz=sp*Math.sin(th);
          pos.push(cx+nx*rx,cy+ny*ry,cz+nz*rz);
          const nl=Math.hypot(nx/rx,ny/ry,nz/rz)||1;
          nor.push(nx/rx/nl,ny/ry/nl,nz/rz/nl); col.push(...C);
        }
      }
      for(let i=0;i<lat;i++) for(let j=0;j<lon;j++){
        const a=base+i*(lon+1)+j, b=a+lon+1;
        idx.push(a,a+1,b, b,a+1,b+1);
      }
    },
    build(){ return {pos:new Float32Array(pos),normal:new Float32Array(nor),
      color:new Float32Array(col),idx:new Uint16Array(idx)}; }
  };
}

// 写实战术士兵模型（局部 +Z 为面朝方向；浅钢灰主色靠 uTint 染淡淡队色）
function geomBot(){
  const p=poly();
  const armor=0xd6dee8, plate=0xeaf0f7, dark=0x4a5361, rubber=0x2b3038,
        metal=0x9aa6b8, visor=0x1fd8ff, strap=0x6b7585;
  // 靴子 + 小腿 + 护膝 + 大腿
  for(const s of [-1,1]){
    p.box(s*0.16,0.10,0.04, 0.20,0.20,0.34, rubber);          // 战术靴
    p.box(s*0.16,0.11,0.19, 0.19,0.12,0.06, dark);            // 靴头护片
    p.cyl(s*0.16,0.36,0, 0.095,0.40,8, armor,'y');            // 小腿
    p.box(s*0.16,0.46,0.09, 0.17,0.16,0.08, plate);           // 护膝
    p.cyl(s*0.16,0.72,0, 0.115,0.38,8, armor,'y');            // 大腿
    p.box(s*0.16,0.72,0.10, 0.16,0.26,0.04, strap);           // 腿部绑带
  }
  // 骨盆 + 腰带
  p.box(0,0.94,0, 0.50,0.20,0.30, dark);
  p.box(0,0.94,0.16, 0.12,0.09,0.04, metal);                  // 腰带扣
  // 躯干：战术背心 + 胸甲 + 腹部
  p.box(0,1.22,0, 0.56,0.46,0.32, armor);
  p.box(0,1.28,0.16, 0.48,0.28,0.08, plate);                  // 胸甲板
  p.box(0,1.24,0.205, 0.36,0.06,0.02, 0xffffff);              // 队色识别条
  p.box(-0.14,1.10,0.17, 0.14,0.16,0.04, strap);              // 弹匣袋
  p.box( 0.14,1.10,0.17, 0.14,0.16,0.04, strap);
  // 战术背包
  p.box(0,1.20,-0.24, 0.42,0.42,0.18, dark);
  p.box(0,1.20,-0.34, 0.30,0.28,0.04, metal);
  p.cyl(-0.50,1.12,-0.22, 0.05,0.34,8, rubber,'y');           // 侧挂水壶
  // 肩甲 + 手臂 + 护肘 + 手套
  for(const s of [-1,1]){
    p.sphere(s*0.40,1.40,0, 0.18,0.14,0.17,5,8, plate);        // 肩甲
    p.box(s*0.40,1.40,0.15, 0.10,0.06,0.05, 0xffffff);         // 肩章（队色）
    p.cyl(s*0.42,1.20,0.02, 0.085,0.32,8, armor,'y');          // 上臂
    p.cyl(s*0.44,0.96,0.10, 0.075,0.30,8, armor,'y');          // 前臂
    p.box(s*0.44,0.98,0.17, 0.14,0.12,0.06, dark);             // 护肘
    p.box(s*0.44,0.80,0.14, 0.13,0.12,0.14, rubber);           // 战术手套
  }
  // 脖子 + 头盔 + 护目镜 + 呼吸面罩
  p.cyl(0,1.49,0, 0.085,0.10,8, dark,'y');
  p.sphere(0,1.63,0, 0.19,0.20,0.20,7,10, plate);              // 头盔
  p.box(0,1.78,0, 0.12,0.03,0.22, 0xffffff);                   // 头盔顶队色条
  p.box(0,1.64,0.17, 0.30,0.09,0.07, visor);                   // 发光护目镜
  p.box(0,1.64,0.205, 0.30,0.025,0.02, 0xdff8ff);             // 镜片高光
  p.box(0,1.53,0.15, 0.20,0.10,0.10, rubber);                  // 呼吸面罩
  p.cyl(0,1.53,0.21, 0.035,0.04,8, metal,'z');                 // 滤毒罐
  // 胸前斜挎步枪（简化轮廓，细节在第一人称枪）
  p.box(0.16,1.12,0.26, 0.08,0.10,0.52, dark);
  p.cyl(0.16,1.12,0.56, 0.022,0.24,8, metal,'z');
  return p.build();
}
// 第一人称写实突击步枪（枪口朝 -Z，含双手与瞄准镜）
function geomGun(){
  const p=poly();
  const body=0x2f3540, rail=0x454e5d, metal=0x8c99ad, rubber=0x20242c,
        optic=0x1fd8ff, glove=0x2c323c, sleeve=0x5b6678;
  // 机匣 + 上导轨
  p.box(0,0,0, 0.09,0.11,0.44, body);
  p.box(0,0.065,-0.04, 0.06,0.025,0.34, rail);
  for(let i=0;i<6;i++) p.box(0,0.082,-0.18+i*0.055, 0.055,0.012,0.02, metal); // 导轨齿
  // 护木 + 枪管 + 消焰器
  p.box(0,-0.005,-0.34, 0.075,0.085,0.26, rail);
  p.cyl(0,0.005,-0.56, 0.022,0.24,10, metal,'z');
  p.cyl(0,0.005,-0.69, 0.030,0.075,10, rubber,'z');            // 消焰器
  p.cyl(0,0.005,-0.73, 0.016,0.02,10, body,'z');
  // 弹匣（双段倾斜）+ 握把 + 扳机护圈
  p.box(0,-0.15,-0.05, 0.06,0.20,0.09, rubber);
  p.box(0,-0.25,-0.02, 0.055,0.10,0.08, body);
  p.box(0,-0.14,0.14, 0.055,0.17,0.07, rubber);
  p.box(0,-0.09,0.07, 0.03,0.02,0.09, metal);                  // 扳机
  // 枪托 + 托腮板
  p.box(0,-0.01,0.30, 0.065,0.095,0.20, body);
  p.box(0,0.045,0.30, 0.06,0.02,0.16, rubber);
  p.box(0,-0.06,0.40, 0.07,0.13,0.04, rubber);
  // 红点瞄准镜 + 深色玻璃镜片
  p.cyl(0,0.13,-0.04, 0.028,0.13,10, body,'z');
  p.box(0,0.095,-0.04, 0.04,0.03,0.04, rail);                  // 镜座
  p.cyl(0,0.13,0.026, 0.024,0.012,10, metal,'z');              // 目镜金属圈
  p.cyl(0,0.13,0.032, 0.017,0.006,10, 0x0d3b4c,'z');           // 目镜深色玻璃
  p.cyl(0,0.13,-0.106, 0.024,0.012,10, metal,'z');             // 物镜金属圈
  p.cyl(0,0.13,-0.112, 0.017,0.006,10, 0x0d3b4c,'z');          // 物镜深色玻璃
  // 战术激光（侧面）
  p.cyl(0.055,0.02,-0.30, 0.014,0.09,8, rubber,'z');
  // 握枪的双手 + 前臂
  p.box(0,-0.16,0.14, 0.10,0.10,0.11, glove);                  // 右手握把
  p.box(0.06,-0.26,0.22, 0.10,0.10,0.26, sleeve);              // 右前臂
  p.box(0,-0.06,-0.34, 0.11,0.09,0.12, glove);                 // 左手护木
  p.box(-0.08,-0.14,-0.50, 0.10,0.10,0.30, sleeve);            // 左前臂
  return p.build();
}
// 子弹（细长发光体）
function geomBolt(){ const p=poly(); p.box(0,0,0, 0.12,0.12,0.5, 0xffffff); return p.build(); }
// 爆炸粒子（小立方体）
function geomCubeSmall(){ const p=poly(); p.box(0,0,0, 0.24,0.24,0.24, 0xffffff); return p.build(); }
// 掩体柱（带条纹感：主体 + 顶帽）
function geomPillar(){ const p=poly();
  p.box(0,1.5,0, 2,3,2, 0x3a4a72);
  p.box(0,3.08,0, 2.2,0.22,2.2, 0x22e6ff);
  p.box(0,0.1,0, 2.2,0.2,2.2, 0x6a4cff);
  return p.build();
}
// 道具箱（旋转八面体近似：两个错开的方盒）
function geomPickup(){ const p=poly();
  p.box(0,0.35,0, 0.55,0.55,0.55, 0xffd23f);
  p.box(0,0.35,0, 0.72,0.14,0.14, 0xfff3b0);
  p.box(0,0.35,0, 0.14,0.72,0.14, 0xfff3b0);
  return p.build();
}
// 护盾球（低面数立方体，半透明）
function geomShield(){ const p=poly(); p.box(0,0.7,0, 1.5,1.8,1.5, 0x66e0ff); return p.build(); }
