// WebSocket 房间协议端到端测试（Node 24 内置 WebSocket）
const URL='ws://localhost:8000/ws';
function client(label){
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(URL);
    const msgs=[];
    ws.onopen=()=>resolve({ws,msgs,send:(o)=>ws.send(JSON.stringify(o)),close:()=>ws.close()});
    ws.onerror=reject;
    ws.onmessage=(e)=>{ msgs.push(JSON.parse(e.data)); };
  });
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;
const ok=(n,c,x)=>{ if(c)pass++;else{fail++;console.log(' FAIL',n,x===undefined?'':x);} };

const a=await client('A');
await wait(100);
a.send({t:'create',max:8});
await wait(150);
const created=a.msgs.find(m=>m.t==='created');
ok('create returns room',!!created&&/^[A-Z0-9]{4,6}$/.test(created.room),created);
const code=created.room, idA=created.id;
ok('created includes id/slot',!!idA&&created.slot===0);

const b=await client('B');
await wait(100);
b.send({t:'join',room:code});
await wait(150);
const joined=b.msgs.find(m=>m.t==='joined');
ok('join succeeds',!!joined&&joined.room===code,joined);
ok('join slot 1',joined&&joined.slot===1,joined&&joined.slot);
const peersA=a.msgs.filter(m=>m.t==='peers');
ok('host gets peers update',peersA.length>=1);
const lastPeers=peersA[peersA.length-1];
ok('peers include both',lastPeers&&lastPeers.peers.length===2,lastPeers&&lastPeers.peers);

// state 广播
a.send({t:'state',d:{u:0.5,lateral:1,speed:20,x:1,y:2,z:3}});
await wait(150);
const stateB=b.msgs.filter(m=>m.t==='state');
ok('state broadcast to peer',stateB.length>=1,stateB.length);
ok('state car has id',stateB.length&&stateB[stateB.length-1].cars[0].id===idA);
ok('state payload intact',stateB.length&&stateB[stateB.length-1].cars[0].u===0.5);

// countdown 广播
a.send({t:'countdown',n:3});
await wait(150);
ok('countdown broadcast',b.msgs.some(m=>m.t==='countdown'&&m.n===3));

// event 转发
a.send({t:'event',d:{t:'skill',skill:'emp',from:idA}});
await wait(150);
ok('event broadcast',b.msgs.some(m=>m.t==='event'&&m.d&&m.d.skill==='emp'));

// 无效房间
const c=await client('C');
await wait(80);
c.send({t:'join',room:'ZZZZZZ'});
await wait(120);
ok('bad room rejected',c.msgs.some(m=>m.t==='error'));

// 断开后 peers 更新
b.close();
await wait(200);
const peersAfter=a.msgs.filter(m=>m.t==='peers');
ok('peer removal broadcast',peersAfter[peersAfter.length-1].peers.length===1,peersAfter[peersAfter.length-1].peers.length);

a.close(); c.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail>0?1:0);
