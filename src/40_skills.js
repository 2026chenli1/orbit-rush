// ===== 技能系统 =====
const SKILLS=[
  {id:'boost', name:'蘑菇', color:hex(0xff5a5a), icon:'M'},
  {id:'shield',name:'星星', color:hex(0xffd23f), icon:'★'},
  {id:'missile',name:'龟壳', color:hex(0x3ec46d), icon:'G'},
  {id:'emp',   name:'闪电', color:hex(0xa855f7), icon:'⚡'}
];
function buildItemBoxes(tr,count){
  const boxes=[];
  for(let i=0;i<count;i++){
    const u=(i+0.5)/count;
    const lanes=[-tr.width*0.45,0,tr.width*0.45];
    const a=trackAt(tr,u), lane=lanes[i%3];
    boxes.push({u, lateral:lane, x:a.x+a.side[0]*lane, y:a.y, z:a.z+a.side[2]*lane,
      active:true, respawn:0, spin:i*0.7});
  }
  return boxes;
}
function randomSkill(rng){ return Math.floor(rng()*SKILLS.length); }
function pickupItems(g,tr){
  for(const b of g.boxes){
    b.spin+=g.dt*2;
    if(!b.active){ b.respawn-=g.dt; if(b.respawn<=0) b.active=true; continue; }
    for(const car of g.cars){
      if(car.finished||car.item!==null||car.itemCooldown>0) continue;
      const du=Math.abs(((car.u-b.u+1.5)%1)-0.5);
      if(du<0.006 && Math.abs(car.lateral-b.lateral)<2.2){
        car.item=randomSkill(g.rng); b.active=false; b.respawn=5;
        if(car.id===g.localId && g.onPickup) g.onPickup(car.item);
      }
    }
  }
}
function useSkill(car,g){
  if(car.item===null) return false;
  const sk=SKILLS[car.item];
  if(sk.id==='boost'){ car.boost=2.4; }
  else if(sk.id==='shield'){ car.shield=5; }
  else if(sk.id==='missile'){
    // 找赛道上前方最近的车
    let best=null,bestDu=1;
    for(const o of g.cars){
      if(o.id===car.id) continue;
      const du=((o.u-car.u)+1)%1;
      if(du>0 && du<bestDu){ bestDu=du; best=o; }
    }
    if(best){
      if(best.shield>0){ best.shield=0; }
      else { best.spin=1.2; best.speed*=0.4; best.hitFlash=0.6; }
      g.events.push({t:'skill',from:car.id,to:best.id,skill:'missile'});
    }
  }
  else if(sk.id==='emp'){
    for(const o of g.cars){
      if(o.id===car.id) continue;
      if(o.shield>0){ o.shield=0; }
      else { o.slow=2.5; o.hitFlash=0.4; }
    }
    g.events.push({t:'skill',from:car.id,skill:'emp'});
    g.flash=0.7;
  }
  car.item=null; car.itemCooldown=0.6;
  if(car.id===g.localId && g.onUseSkill) g.onUseSkill(sk.id);
  return true;
}
// 技能粒子/视觉：命中闪光、涡轮尾焰等在渲染层处理
