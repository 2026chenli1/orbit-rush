// ===== 车辆物理 + AI =====
const CAR_CFG={
  maxSpeed:34, accel:26, brake:38, drag:0.9, steerRate:2.2,
  grip:5.5, offroadDrag:0.965, lapCount:3
};
function newCar(id,name,color,opts){
  opts=opts||{};
  return {
    id, name, color, isAI:!!opts.isAI, skill:opts.skill||0,
    u:opts.u||0, lateral:opts.lateral||0,
    x:0,y:0,z:0, heading:0, speed:0, vy:0,
    lap:0, prevU:opts.u||0, prog:opts.u||0, rank:0, finished:false, finishTime:0,
    shield:0, boost:0, slow:0, spin:0, hitFlash:0,
    item:null, itemCooldown:0, aiLine:opts.aiLine||0, aiSkillTimer:2+gRandom()*3,
    lastInput:{throttle:0,steer:0,drift:false}
  };
}
// 用确定性随机给 AI 线路偏好（初始化阶段即可，独立序列）
let _gseed=12345; function gRandom(){ _gseed=(_gseed*1664525+1013904223)>>>0; return _gseed/4294967296; }

// 把车从赛道坐标同步到世界坐标
function syncCarWorld(car,tr){
  const a=trackAt(tr,car.u);
  car.x=a.x+a.side[0]*car.lateral; car.z=a.z+a.side[2]*car.lateral; car.y=a.y;
}
// 重置到赛道上（开局/掉出界）
function placeCar(car,tr,u,lateral){
  car.u=u; car.lateral=lateral; car.prevU=u; car.prog=u;
  car.speed=0; car.heading=trackAt(tr,u).heading; syncCarWorld(car,tr);
}
// 物理更新：输入 {throttle,steer,drift}
function stepCar(car,tr,dt,input){
  const C=CAR_CFG;
  car.shield=Math.max(0,car.shield-dt);
  car.boost=Math.max(0,car.boost-dt);
  car.slow=Math.max(0,car.slow-dt);
  car.spin=Math.max(0,car.spin-dt);
  car.hitFlash=Math.max(0,car.hitFlash-dt);
  car.itemCooldown=Math.max(0,car.itemCooldown-dt);
  if(car.finished){ car.speed*=0.98; return; }
  if(car.spin>0){ car.speed*=0.94; car.lateral+=Math.sin(car.spin*20)*dt*2; 
    car.lateral=clamp(car.lateral,-tr.width*0.98,tr.width*0.98); syncCarWorld(car,tr); return; }

  let throttle=input.throttle||0, steer=input.steer||0, drift=!!input.drift;
  car.lastInput={throttle,steer,drift};
  let maxSp=C.maxSpeed*(car.boost>0?1.5:1)*(car.slow>0?0.55:1);
  if(throttle>0) car.speed+=C.accel*throttle*dt;
  else if(throttle<0) car.speed+=C.brake*throttle*dt;
  car.speed*=Math.pow(C.drag,dt*3); // 阻力
  car.speed=clamp(car.speed,-6,maxSp);

  // 转向：速度越快转向角越小；漂移提高转向
  const sf=Math.min(1,Math.abs(car.speed)/12);
  const rate=C.steerRate*(drift?1.45:1)*(0.35+0.65*sf);
  car.lateral+=steer*rate*dt*(car.speed>=0?1:-1);
  // 漂移侧滑回正
  if(!drift) car.lateral*=Math.pow(0.985,dt*60*0.1);
  // 出界惩罚
  const over=Math.abs(car.lateral)-tr.width*0.92;
  if(over>0){ car.speed*=Math.pow(C.offroadDrag,dt*60*0.1); car.lateral=clamp(car.lateral,-tr.width*1.05,tr.width*1.05); }

  // 沿赛道前进（弧长推进）
  const du=(car.speed*dt)/tr.total;
  car.u=car.u+du;
  const prevU=car.prevU;
  if(car.u>=1){ car.u-=1; car.lap++; }
  if(car.u<0){ car.u+=1; car.lap=Math.max(0,car.lap-1); }
  // 圈数进度：0..1 内的比赛进度
  car.prog=car.lap+car.u;
  car.prevU=prevU;
  // 朝向 = 赛道切线 + 横向修正
  const a=trackAt(tr,car.u);
  car.heading=a.heading + steer*0.12 + clamp(-car.lateral*0.01,-0.15,0.15);
  syncCarWorld(car,tr);
}

// AI 决策：前瞻赛道点，计算横向目标，控制转向/油门/漂移/技能
function aiInput(car,tr,g,dt){
  const look=0.010+Math.min(0.02,Math.abs(car.speed)*0.0005);
  const ahead=trackAt(tr,car.u+look);
  const cur=trackAt(tr,car.u);
  // 期望横向：走内线 + 线路偏好 + 避让前车
  let targetLat=car.aiLine*tr.width*0.55;
  // 弯道内切：根据前方朝向变化
  const turn=angNorm(ahead.heading-cur.heading);
  targetLat-=turn*tr.width*1.6;
  // 避让：找前方近车
  for(const o of g.cars){
    if(o.id===car.id) continue;
    const du=((o.u-car.u)+1)%1;
    if(du>0 && du<0.02 && Math.abs(o.lateral-car.lateral)<2.4){
      targetLat+=(o.lateral>car.lateral?-1:1)*3.5;
    }
  }
  targetLat=clamp(targetLat,-tr.width*0.86,tr.width*0.86);
  const err=targetLat-car.lateral;
  const steer=clamp(err*0.55,-1,1);
  const drift=Math.abs(turn)>0.10 && Math.abs(car.speed)>16;
  let throttle=1;
  if(Math.abs(turn)>0.22 && Math.abs(car.speed)>26) throttle=0.3;
  // AI 用技能
  car.aiSkillTimer-=dt;
  if(car.item && car.aiSkillTimer<=0){ useSkill(car,g); car.aiSkillTimer=3+gRandom()*4; }
  return {throttle,steer,drift};
}
