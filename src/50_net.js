// ===== 联机客户端（WebSocket 房间）=====
function defaultWSURL(){
  const p=location.protocol==='https:'?'wss:':'ws:';
  // 部署时同源；本地开发可 ?ws=ws://localhost:8000 覆盖
  const q=new URLSearchParams(location.search);
  if(q.get('ws')) return q.get('ws');
  return p+'//'+location.host;
}
function NetClient(){
  const self={
    ws:null, connected:false, room:null, slot:-1, myId:null,
    peers:new Map(), onState:null, onEvent:null, onStatus:null, startAt:0,
    connect(url,onOpen){
      try{ self.ws=new WebSocket(url); }catch(e){ onStatus&&onStatus('连接失败'); return; }
      self.ws.onopen=()=>{ self.connected=true; onOpen&&onOpen(); };
      self.ws.onclose=()=>{ self.connected=false; onStatus&&onStatus('已断开'); };
      self.ws.onerror=()=>{ onStatus&&onStatus('网络错误'); };
      self.ws.onmessage=(e)=>{
        let m; try{ m=JSON.parse(e.data); }catch(_){ return; }
        if(m.t==='created'||m.t==='joined'){
          self.room=m.room; self.slot=m.slot; self.myId=m.id;
          onStatus&&onStatus(m.t==='created'?'房间已创建':'已加入房间');
        } else if(m.t==='peers'){
          self.peers.clear();
          for(const p of m.peers) if(p.id!==self.myId) self.peers.set(p.id,{state:p, rx:0,ry:0,rz:0,rh:0, tx:0,ty:0,tz:0,th:0});
          onState&&onState('peers',Array.from(self.peers.keys()));
        } else if(m.t==='state'){
          // 广播的状态数组
          if(m.startAt) self.startAt=m.startAt;
          onState&&onState('state',m.cars,m.startAt);
        } else if(m.t==='event'){
          onEvent&&onEvent(Object.assign({t:'event'},m.d||{}));
        } else if(m.t==='countdown'){
          onEvent&&onEvent({t:'countdown',n:m.n});
        } else if(m.t==='error'){
          onStatus&&onStatus(m.msg||'错误');
        }
      };
    },
    create(max){
      this.send({t:'create',max:max||8});
    },
    join(room){ this.send({t:'join',room:String(room||'').toUpperCase()}); },
    sendState(car){ this.send({t:'state',d:{u:car.u,lateral:car.lateral,speed:car.speed,heading:car.heading,
      x:car.x,y:car.y,z:car.z,lap:car.lap,prog:car.prog,item:car.item,boost:car.boost,
      shield:car.shield,slow:car.slow,spin:car.spin,rank:car.rank,finished:car.finished,color:car.color,name:car.name}}); },
    sendEvent(ev){ this.send({t:'event',d:ev}); },
    ready(ready){ this.send({t:'ready',ready:!!ready}); },
    send(m){ if(self.ws&&self.ws.readyState===1) self.ws.send(JSON.stringify(m)); },
    start(onReady,autoCreate){
      self.connect(defaultWSURL(),()=>{
        if(self.pendingRoom) self.join(self.pendingRoom);
        else if(autoCreate!==false) self.create();
        onReady&&onReady();
      });
    }
  };
  return self;
}
