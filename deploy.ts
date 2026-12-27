// ASTRO ARENA — Deno Deploy server
// 静态托管 dist/index.html + WebSocket 房间（第一人称玩家状态/事件广播）。
// 协议：create / join -> created|joined；state -> 广播同房间玩家状态；countdown/event 转发。

const INDEX = await (async () => {
  try { return await Deno.readTextFile(new URL("./dist/index.html", import.meta.url)); }
  catch { return "<h1>ASTRO ARENA</h1><p>先运行 node tools/build.mjs 生成 dist/index.html</p>"; }
})();

type Conn = { id: string; ws: WebSocket; room: string; name: string; color: number | null };
const conns = new Map<string, Conn>();
const rooms = new Map<string, Set<string>>();
let seq = 0;
const roomCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
// 跨 isolate 广播
let bc: BroadcastChannel | null = null;
try { bc = new BroadcastChannel("orbit-rush"); } catch { /* 单 isolate */ }

function roomMembers(room: string) {
  const out: any[] = [];
  for (const c of conns.values()) if (c.room === room)
    out.push({ id: c.id, name: c.name, color: c.color });
  return out;
}
function broadcast(room: string, msg: any, skipId?: string) {
  const raw = JSON.stringify(msg);
  for (const c of conns.values()) if (c.room === room && c.id !== skipId) {
    try { c.ws.send(raw); } catch { /* ignore */ }
  }
  if (bc) { try { bc.postMessage({ room, raw, skipId }); } catch { /* ignore */ } }
}
if (bc) bc.onmessage = (e) => {
  const { room, raw, skipId } = e.data;
  for (const c of conns.values()) if (c.room === room && c.id !== skipId) {
    try { c.ws.send(raw); } catch { /* ignore */ }
  }
};
function announcePeers(room: string) {
  broadcast(room, { t: "peers", peers: roomMembers(room) });
}

Deno.serve({ port: Number(Deno.env.get("PORT") || 8000) }, (req) => {
  const url = new URL(req.url);
  // WebSocket 升级
  if (url.pathname === "/ws" && req.headers.get("upgrade") === "websocket") {
    const { socket, response } = Deno.upgradeWebSocket(req);
    const id = "p" + (++seq) + "-" + Math.random().toString(36).slice(2, 6);
    const conn: Conn = { id, ws: socket, room: "", name: "RIVAL", color: null };
    conns.set(id, conn);

    socket.onmessage = (ev) => {
      let m: any; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "create") {
        const code = roomCode();
        conn.room = code;
        const max = Math.max(2, Math.min(12, Number(m.max) || 8));
        (rooms.get(code) || rooms.set(code, new Set()).get(code)!).add(id);
        socket.send(JSON.stringify({ t: "created", room: code, id, slot: 0 }));
        announcePeers(code);
      } else if (m.t === "join") {
        const code = String(m.room || "").toUpperCase().trim();
        if (!code || !/^[A-Z0-9]{4,6}$/.test(code)) {
          socket.send(JSON.stringify({ t: "error", msg: "房间码无效" })); return;
        }
        const set = rooms.get(code);
        if (!set) { socket.send(JSON.stringify({ t: "error", msg: "房间不存在" })); return; }
        if (set.size >= 8) { socket.send(JSON.stringify({ t: "error", msg: "房间已满" })); return; }
        conn.room = code; set.add(id);
        socket.send(JSON.stringify({ t: "joined", room: code, id, slot: set.size - 1 }));
        announcePeers(code);
        // 通知新玩家当前倒计时状态（若比赛进行中）
      } else if (m.t === "state") {
        if (conn.room) {
          const d = m.d || {};
          d.id = id; d.name = conn.name; d.color = conn.color;
          broadcast(conn.room, { t: "state", cars: [d] }, id);
        }
      } else if (m.t === "event") {
        if (conn.room) broadcast(conn.room, { t: "event", d: m.d || {} }, id);
      } else if (m.t === "countdown") {
        if (conn.room) broadcast(conn.room, { t: "countdown", n: m.n });
      } else if (m.t === "ready") {
        if (conn.room) broadcast(conn.room, { t: "ready", id });
      } else if (m.t === "meta") {
        if (typeof m.name === "string") conn.name = m.name.slice(0, 12);
        if (typeof m.color === "number") conn.color = m.color;
        if (conn.room) announcePeers(conn.room);
      }
    };
    socket.onclose = () => {
      conns.delete(id);
      if (conn.room) {
        const set = rooms.get(conn.room);
        if (set) { set.delete(id); if (!set.size) rooms.delete(conn.room); }
        announcePeers(conn.room);
      }
    };
    return response;
  }
  // 静态资源
  if (url.pathname === "/" || url.pathname === "/index.html") {
    return new Response(INDEX, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
  if (url.pathname === "/health") {
    return Response.json({ ok: true, rooms: rooms.size, conns: conns.size });
  }
  return new Response("Not found", { status: 404 });
});
