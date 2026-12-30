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
const P=X.mat4(); X.m4perspective(1.18,1.6,0.08,120,P);
ok('persp finite',isFinite(P[0])&&P[10]<0);
const V=X.mat4(); X.m4lookAt([0,0,10],[0,0,0],[0,1,0],V);
ok('lookAt tz',near(V[14],-10));
const A=X.mat4(),B=X.mat4(),C=X.mat4(); X.m4identity(B); X.m4pose(3,2,-5,0.7,1,1,1,A); X.m4mul(A,B,C);
ok('mul identity',Array.from(A).every((v,i)=>near(v,C[i])));
ok('angNorm',near(X.angNorm(Math.PI*3),Math.PI));
const F=X.mat4(); X.m4full(1,2,3,0.2,0.5,0,1,F);
ok('m4full finite',Array.from(F).every(isFinite));

// 几何 / 竞技场网格
const bot=X.geomBot(), bolt=X.geomBolt(), arena=X.buildArenaMesh();
ok('bot pos/color',bot.pos.length/3===bot.color.length/3);
ok('bot idx valid',bot.idx.every(i=>i>=0&&i<bot.pos.length/3));
ok('bolt idx valid',bolt.idx.every(i=>i>=0&&i<bolt.pos.length/3));
ok('arena mesh valid',arena.pos.length>0&&arena.idx.every(i=>i>=0&&i<arena.pos.length/3));

// 碰撞
const pos=[0,0]; X.resolveArena(pos,0.55);
ok('arena clamp',pos[0]<=X.ARENA_HALF&&pos[0]>=-X.ARENA_HALF);
const pillar=X.BOTS[0]; const p2=[pillar.x,0,pillar.z];
X.resolveArena(p2,0.55);
ok('pillar pushes out',Math.abs(p2[0]-pillar.x)>pillar.w/2||Math.abs(p2[2]-pillar.z)>pillar.d/2);
// 回归：真实 actor 对象形式（{x,y,z}）也必须被碰撞挡住，不能穿墙
const actor={x:pillar.x,y:0,z:pillar.z}; X.resolveArena(actor,0.55);
ok('actor object blocked by pillar',Math.abs(actor.x-pillar.x)>pillar.w/2||Math.abs(actor.z-pillar.z)>pillar.d/2,
  `actor=(${actor.x.toFixed(2)},${actor.z.toFixed(2)})`);
const target=X.BOTS[11]; // {x:5,z:-4,w:1.8,d:1.8}
const runner={x:target.x,y:0,z:0,yaw:0,alive:true,shieldT:0,dashT:0,slowT:0,hitFlash:0,fireCd:0};
// 从 (5,0) 高速朝 -Z 直冲掩体 (5,-4)，多帧后不能进入掩体内部
for(let i=0;i<40;i++){ runner.dashT=1; X.moveActor(runner,{fwd:1,strafe:0},0.05,null); }
const inside=Math.abs(runner.x-target.x)<target.w/2 && Math.abs(runner.z-target.z)<target.d/2;
ok('dash cannot tunnel through pillar',!inside,`runner=(${runner.x.toFixed(2)},${runner.z.toFixed(2)})`);
ok('runner stays in arena',Math.abs(runner.x)<=X.ARENA_HALF&&Math.abs(runner.z)<=X.ARENA_HALF);
ok('ray hits ground',X.rayArena(0,5,0,0,-1,0,20)>4.9);
ok('hasLOS open',X.hasLOS(0,1.5,20,0,1.5,24));
ok('hasLOS blocked',!X.hasLOS(pillar.x,1.5,pillar.z-5,pillar.x,1.5,pillar.z+5));

// 移动 / 跳跃 / 冲刺
const g=X.newSession('solo');
const me=X.addLocal(g,'me','YOU',X.ACTOR_COLORS[0]);
me.yaw=0; // 面向 -Z
const z0=me.z;
for(let i=0;i<30;i++) X.moveActor(me,{fwd:1,strafe:0},1/60,null);
ok('moves forward',me.z<z0-2,`${z0}->${me.z}`);
X.moveActor(me,{fwd:0,strafe:0,jump:true},1/60,null);
ok('jump lifts',me.y>0);
me.dashT=0.5; const dz=me.z;
for(let i=0;i<10;i++) X.moveActor(me,{fwd:1,strafe:0},1/60,null);
ok('dash faster',dz-me.z>2.5,dz-me.z);

// 射击命中 + 击杀计分
const g2=X.newSession('solo');
const a=X.addLocal(g2,'me','YOU',X.ACTOR_COLORS[0]);
const b=X.addBot(g2,0);
a.x=0;a.y=0;a.z=10;a.yaw=0;a.pitch=0;   // 面向 -Z
b.x=0;b.y=0;b.z=2;b.hp=20;               // 正前方 8 米，一发即可击杀
X.fireBolt(g2,a,false);
let killed=false;
for(let i=0;i<60;i++) X.stepBolts(g2,1/60,(ev)=>{ if(ev.t==='kill') killed=true; });
ok('bolt damages target',b.hp<100,b.hp);
ok('kill increments score',a.kills>=1&&b.deaths>=1,`k=${a.kills} d=${b.deaths}`);

// 技能
const g3=X.newSession('solo');
const u=X.addLocal(g3,'me','YOU',X.ACTOR_COLORS[0]);
const e=X.addBot(g3,0); e.x=0;e.z=u.z-4;u.skill='dash'; X.useSkill(g3,u,null);
ok('dash skill',u.dashT>0);
u.skill='shield'; X.useSkill(g3,u,null); ok('shield skill',u.shieldT>0);
u.skill='rocket'; X.useSkill(g3,u,null); ok('rocket spawns bolt',g3.bolts.some(x=>x.active&&x.big));
for(const x of g3.bolts) x.active=false;
u.skill='emp'; X.useSkill(g3,u,null); ok('emp slows',e.slowT>0&&e.hp<100);

// 道具箱拾取
const g4=X.newSession('solo');
const p=X.addLocal(g4,'me','YOU',X.ACTOR_COLORS[0]);
p.x=g4.pickups[0].x; p.z=g4.pickups[0].z; g4.pickups[0].cd=0; p.skill=null;
X.stepPickups(g4,1/60,null);
ok('pickup grants skill',!!p.skill&&g4.pickups[0].cd>0,p.skill);

// 状态机：倒计时 + AI + 结束
const g5=X.newSession('solo');
X.addLocal(g5,'me','YOU',X.ACTOR_COLORS[0]); X.addBot(g5,0);
X.updateSession(g5,1,null,null);
ok('countdown ticks',g5.state==='countdown'&&g5.countdown<3);
for(let i=0;i<200;i++) X.updateSession(g5,1/60,{fwd:0,strafe:0},null);
ok('enters play',g5.state==='play');
const bot5=g5.actors[1], bx=bot5.x, bz=bot5.z;
for(let i=0;i<60;i++) X.updateSession(g5,1/60,{fwd:0,strafe:0},null);
ok('AI moves',Math.hypot(bot5.x-bx,bot5.z-bz)>0.2);
X.localActor(g5).kills=X.SCORE_LIMIT;
X.updateSession(g5,1/60,{fwd:0,strafe:0},null);
ok('score limit ends',g5.state==='over');

// 联机状态应用与插值
const g6=X.newSession('net'); g6.state='play';
const r=X.addRemote(g6,{id:'p2',name:'P2',color:X.ACTOR_COLORS[1],slot:1});
X.applyNetState(g6,[{id:'me',x:0,z:0},{id:'p2',x:12,y:0,z:-8,yaw:1.2,pitch:0.1,hp:70,kills:3,alive:true}],'me');
ok('remote target set',near(r.tx,12)&&near(r.tz,-8));
X.updateSession(g6,1/60,{fwd:0,strafe:0},null);
ok('remote interpolates',r.x>-14&&r.x<12,r.x);
ok('remote hp synced',r.hp===70&&r.kills===3);
ok('ranking sorted',X.rankList(g6).length===g6.actors.length);

console.log(`\n${pass} passed, ${fail} failed`);
if(fail>0) process.exit(1);
