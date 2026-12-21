// ===== 游戏状态机 =====
// 马里奥经典角色配色：红/蓝/黄/绿/紫/橙
const AI_COLORS=[hex(0xff3b4e),hex(0x2f7bff),hex(0xffd23f),hex(0x3ec46d),hex(0xa855f7),hex(0xff8c3b)];
const AI_NAMES=['MARIO','LUIGI','PEACH','BOWSER','YOSHI','DAISY'];
const PLAYER_COLOR=hex(0xff3b4e);
function newSession(mode,seed){
  const rng=makeRNG(seed||1);
  return {
    mode:mode||'solo', rng, state:'countdown', countdown:3.6, raceTime:0,
    cars:[], localId:null, events:[], flash:0, boxes:[], tr:null,
    net:null, room:null, finished:false, results:[], onPickup:null, onUseSkill:null, dt:0
  };
}
function setupSolo(s,tr,aiCount){
  s.tr=tr; s.boxes=buildItemBoxes(tr,16);
  const cars=[];
  cars.push(newCar(0,'YOU',PLAYER_COLOR,{u:0,lateral:0}));
  for(let i=0;i<aiCount;i++){
    cars.push(newCar(i+1,AI_NAMES[i%AI_NAMES.length],AI_COLORS[(i+1)%AI_COLORS.length],
      {isAI:true,skill:[0.85,0.92,1.0][i%3],u:0,lateral:((i%2)?1:-1)*tr.width*0.35,aiLine:((i%3)-1)*0.5}));
  }
  s.cars=cars; s.localId=0;
  // 起跑排位：错开 u
  cars.forEach((c,i)=>{ placeCar(c,tr,0.995-(i*0.004),c.lateral); });
}
function setupNet(s,tr,peers,myId,mySlot){
  s.tr=tr; s.boxes=buildItemBoxes(tr,16);
  s.localId=myId;
  const cars=[];
  // 本地车
  cars.push(newCar(myId,'YOU',PLAYER_COLOR,{u:0.995-mySlot*0.004,lateral:0}));
  // 远端车
  let idx=1;
  for(const [pid,p] of peers){
    cars.push(newCar(pid,p.name||('P'+idx),p.color||AI_COLORS[idx%AI_COLORS.length],
      {u:0.995-((mySlot+idx)*0.004),lateral:((idx%2)?1:-1)*tr.width*0.3}));
    idx++;
  }
  s.cars=cars;
  cars.forEach(c=>placeCar(c,tr,c.u,c.lateral));
}
function updateSession(s,dt,input){
  s.dt=dt;
  if(s.state==='countdown'){
    s.countdown-=dt; s.flash=Math.max(0,s.flash-dt*3);
    if(s.countdown<=0){ s.state='race'; s.countdown=0; }
    return;
  }
  if(s.state!=='race') return;
  if(s.finished) return; // 本地玩家冲线后冻结计时与物理，避免结束屏背后继续跑
  s.raceTime+=dt; s.flash=Math.max(0,s.flash-dt*3);
  const tr=s.tr;
  for(const car of s.cars){
    if(car.isAI){
      const ai=aiInput(car,tr,s,dt);
      stepCar(car,tr,dt,ai);
    } else if(car.id===s.localId){
      stepCar(car,tr,dt,input);
    } else {
      // 远端车：由网络状态驱动（在 applyNetState 里设置），这里只同步世界坐标
      syncCarWorld(car,tr);
    }
  }
  pickupItems(s,tr);
  // 计算排名
  const ranked=s.cars.slice().sort((a,b)=> (b.finished?1000+b.prog:b.prog)-(a.finished?1000+a.prog:a.prog));
  ranked.forEach((c,i)=>c.rank=i+1);
  // 完赛判定
  for(const c of s.cars){
    if(!c.finished && c.lap>=CAR_CFG.lapCount){
      c.finished=true; c.finishTime=s.raceTime;
      if(c.id===s.localId){ s.finished=true; s.results=ranked.slice(); }
    }
  }
  // 处理技能事件队列（本地已应用，这里广播/同步）
  s.events.length=0;
}
function applyNetState(s,carsData,startAt){
  // 用服务端广播的状态更新远端车
  for(const d of carsData){
    if(!d || d.id===undefined) continue;
    let car=s.cars.find(c=>c.id===d.id);
    if(!car){
      car=newCar(d.id,d.name||'RIVAL',d.color||AI_COLORS[s.cars.length%AI_COLORS.length],{});
      s.cars.push(car);
    }
    if(car.id===s.localId) continue; // 本地车用自己物理
    car.u=d.u; car.lateral=d.lateral; car.speed=d.speed; car.heading=d.heading;
    car.lap=d.lap; car.prog=d.prog; car.rank=d.rank;
    car.item=d.item; car.boost=d.boost; car.shield=d.shield; car.slow=d.slow; car.spin=d.spin;
    syncCarWorld(car,s.tr);
  }
}
