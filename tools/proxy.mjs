// 本地 CONNECT 代理：把 github.com:443 转发到可达 IP（20.205.243.166）
// 用途：本机 DNS 到 github.com 不稳定时，给 git push 用。
import net from 'node:net';
const TARGET_IP = process.env.GH_IP || '20.205.243.166';
const TARGET_PORT = 443;
const LISTEN = 18443;
const server = net.createServer((client) => {
  let buf = Buffer.alloc(0);
  client.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    const idx = buf.indexOf('\r\n\r\n');
    if (idx < 0) return;
    const head = buf.slice(0, idx).toString();
    const m = head.match(/^CONNECT\s+([^\s:]+):(\d+)/);
    if (!m) { client.write('HTTP/1.1 400 Bad Request\r\n\r\n'); client.destroy(); return; }
    const host = m[1], port = parseInt(m[2], 10);
    const target = net.connect(TARGET_PORT, TARGET_IP, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (buf.length > idx + 4) target.write(buf.slice(idx + 4));
      client.pipe(target); target.pipe(client);
    });
    target.on('error', () => client.destroy());
    client.on('error', () => target.destroy());
    client.removeAllListeners('data');
  });
  client.on('error', () => {});
});
server.listen(LISTEN, '127.0.0.1', () => console.log(`proxy listening 127.0.0.1:${LISTEN} -> ${TARGET_IP}:${TARGET_PORT}`));
