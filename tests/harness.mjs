import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const SRC=path.join(ROOT,'src');
// 逻辑模块：00-60（排除 70 渲染 / 80 入口）
const files=fs.readdirSync(SRC).filter(f=>f.endsWith('.js')&&!/^(70|80)/.test(f)).sort();
const code=files.map(f=>fs.readFileSync(path.join(SRC,f),'utf8')).join('\n');
const names=new Set();
for(const s of [code]){ const re=/^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm; let m;
  while((m=re.exec(s))) names.add(m[1]); }
const sb={console,Math,Date,Float32Array,Uint16Array,Set,Map,Array,Object,Number,String,JSON,
  setTimeout,clearTimeout,URLSearchParams:class{has(){return false}get(){return null}},
  location:{search:'',protocol:'http:',host:'localhost'},performance:{now:()=>0},
  WebSocket:class{},window:{addEventListener:()=>{}},document:{getElementById:()=>({})}};
sb.globalThis=sb; vm.createContext(sb);
vm.runInContext(code+'\n;globalThis.__x={'+[...names].filter(n=>n!=='__x').map(n=>`${n}:(typeof ${n}!='undefined'?${n}:undefined)`).join(',')+'};',sb);
const X=sb.__x;

let pass=0,fail=0;
function ok(name,c,extra){ if(c) pass++; else {fail++;console.log('  FAIL:',name,extra===undefined?'':extra);} }
const near=(a,b,e=1e-3)=>Math.abs(a-b)<e;

// 数学
const P=X.mat4(); X.m4perspective(1,1.6,0.1,100,P);
ok('persp finite',isFinite(P[0])&&P[10]<0);
const V=X.mat4(); X.m4lookAt([0,0,10],[0,0,0],[0,1,0],V);
ok('lookAt tz',near(V[14],-10));
const A=X.mat4(),B=X.mat4(),C=X.mat4(); X.m4identity(B); X.m4pose(3,2,-5,0.7,1,1,1,A); X.m4mul(A,B,C);
ok('mul identity',Array.from(A).every((v,i)=>near(v,C[i])));
ok('angNorm',near(X.angNorm(Math.PI*3),Math.PI));

// 赛道
const tr=X.buildTrack(14,9);
ok('track samples',tr.N===140,tr.N);
ok('track total>0',tr.total>100,tr.total);
const at=X.trackAt(tr,0), mid=X.trackAt(tr,0.5);
ok('trackAt finite',isFinite(at.x)&&isFinite(at.z)&&isFinite(at.heading));
ok('trackAt wraps',near(X.trackAt(tr,1).x,at.x,0.5));
const proj=X.projectToTrack(tr,at.x,at.z);
ok('project u~0',proj.u<0.02||proj.u>0.98,proj.u);
ok('project lateral~0',Math.abs(proj.lateral)<0.5,proj.lateral);
const tm=X.buildTrackMesh(tr);
ok('track mesh color field',Array.isArray(tm.color)&&tm.color.length===tm.pos.length/3*4);
ok('track mesh idx valid',tm.idx.every(i=>i>=0&&i<tm.pos.length/3));

// 几何
const kg=X.geomKart([1,1,1,1],[1,1,1,1],[1,1,1,1]);
ok('kart pos/color',kg.pos.length/3===kg.color.length/4);
ok('kart normals',kg.normal.length===kg.pos.length);
ok('kart idx',kg.idx.every(i=>i>=0&&i<kg.pos.length/3));

// 车辆物理：直线加速
let s=X.newSession('solo',1); X.setupSolo(s,tr,0);
const car=s.cars[0]; X.placeCar(car,tr,0,0);
const startU=car.u;
for(let i=0;i<60;i++) X.stepCar(car,tr,1/60,{throttle:1,steer:0,drift:false});
ok('car accelerates',car.speed>10,car.speed);
ok('car progresses',car.u>startU,car.u);
ok('car speed cap',car.speed<=X.CAR_CFG.maxSpeed+0.1,car.speed);
// 转向改变横向
const before=car.lateral;
for(let i=0;i<30;i++) X.stepCar(car,tr,1/60,{throttle:1,steer:1,drift:false});
ok('steer moves lateral',car.lateral>before+0.1,`${before}->${car.lateral}`);

// 圈数推进
let s2=X.newSession('solo',2); X.setupSolo(s2,tr,0);
const c2=s2.cars[0]; X.placeCar(c2,tr,0.99,0); c2.speed=30;
for(let i=0;i<120;i++) X.stepCar(c2,tr,1/60,{throttle:1,steer:0,drift:false});
ok('lap increments',c2.lap>=1,c2.lap);

// AI 能跑完整圈
let s3=X.newSession('solo',3); X.setupSolo(s3,tr,3);
s3.state='race';
const ai=s3.cars[1];
const aiStart=ai.prog;
for(let i=0;i<600;i++) X.updateSession(s3,1/60,{throttle:0,steer:0,drift:false,use:false});
ok('AI progresses',ai.prog>aiStart+0.1,`${aiStart}->${ai.prog}`);
ok('AI stays on track',Math.abs(ai.lateral)<=tr.width*1.1,ai.lateral);

// 技能
let s4=X.newSession('solo',4); X.setupSolo(s4,tr,2); s4.state='race';
const me=s4.cars[0]; me.item=0; // boost
X.useSkill(me,s4);
ok('boost applies',me.boost>0&&me.item===null,me.boost);
me.item=2; // missile
const other=s4.cars[1]; other.u=me.u+0.01; other.shield=0; other.spin=0;
X.useSkill(me,s4);
ok('missile hits',other.spin>0||other.speed<10,`spin=${other.spin} spd=${other.speed}`);
me.item=3; // emp
for(const c of s4.cars) c.slow=0;
X.useSkill(me,s4);
ok('emp slows others',s4.cars.filter(c=>c.id!==me.id).every(c=>c.slow>0||c.shield>0));
me.item=1; X.useSkill(me,s4); ok('shield applies',me.shield>0);

// 道具箱
let s5=X.newSession('solo',5); X.setupSolo(s5,tr,0); s5.state='race';
const b=s5.boxes[0]; const c5=s5.cars[0];
X.placeCar(c5,tr,b.u,b.lateral); c5.item=null; c5.itemCooldown=0;
X.pickupItems(s5,tr);
ok('item pickup',c5.item!==null&&!b.active,`item=${c5.item}`);

// 排名
let s6=X.newSession('solo',6); X.setupSolo(s6,tr,2); s6.state='race';
s6.cars[0].u=0.5; s6.cars[1].u=0.8; s6.cars[2].u=0.2;
X.updateSession(s6,1/60,{throttle:0,steer:0,drift:false,use:false});
ok('ranking',s6.cars[1].rank===1&&s6.cars[2].rank===3,s6.cars.map(c=>c.rank).join(','));

// 完赛
let s7=X.newSession('solo',7); X.setupSolo(s7,tr,0); s7.state='race';
s7.cars[0].lap=X.CAR_CFG.lapCount-1; s7.cars[0].u=0.999; s7.cars[0].speed=30;
for(let i=0;i<60&&!s7.finished;i++) X.updateSession(s7,1/60,{throttle:1,steer:0,drift:false,use:false});
ok('race finishes',s7.finished&&s7.cars[0].finished);
// 冲线后计时冻结（回主菜单不再累加）
const frozen=s7.raceTime;
for(let i=0;i<120;i++) X.updateSession(s7,1/60,{throttle:1,steer:0,drift:false,use:false});
ok('time frozen after finish',near(s7.raceTime,frozen),`${frozen}->${s7.raceTime}`);

console.log(`\n${pass} passed, ${fail} failed`);
if(fail>0) process.exit(1);
