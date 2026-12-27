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
  float diff=max(dot(n,normalize(uLight)),0.0);
  vec3 col=vCol*uTint*(0.52+diff*0.62);
  vec3 v=normalize(uCam-vWorld);
  float rim=pow(1.0-max(dot(n,v),0.0),2.5);
  col+=vCol*uTint*rim*0.35;
  float d=length(uCam-vWorld);
  float fog=clamp((d-uFogNear)/(uFogFar-uFogNear),0.0,0.85);
  col=mix(col,uFogCol,fog);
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
    build(){ return {pos:new Float32Array(pos),normal:new Float32Array(nor),
      color:new Float32Array(col),idx:new Uint16Array(idx)}; }
  };
}

// 机器人/玩家机甲模型（人形轮廓：头/躯干/肩/腿，顶点色浅灰，靠 uTint 染队色）
function geomBot(){
  const p=poly();
  p.box(0,0.55,0, 0.62,0.68,0.36, 0xdde6f5);      // 躯干
  p.box(0,1.12,0, 0.34,0.34,0.34, 0xffffff);      // 头
  p.box(0,1.12,0.18, 0.22,0.10,0.04, 0x22e6ff);   // 面罩
  p.box(-0.48,0.72,0, 0.26,0.26,0.3, 0xb9c7dc);   // 左肩
  p.box( 0.48,0.72,0, 0.26,0.26,0.3, 0xb9c7dc);   // 右肩
  p.box(-0.48,0.35,0.16, 0.16,0.16,0.52, 0xa9b8d0); // 左臂
  p.box( 0.48,0.35,0.16, 0.16,0.16,0.52, 0xa9b8d0); // 右臂
  p.box(-0.18,0.08,0, 0.22,0.22,0.26, 0x8fa0bb);  // 左腿
  p.box( 0.18,0.08,0, 0.22,0.22,0.26, 0x8fa0bb);  // 右腿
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
