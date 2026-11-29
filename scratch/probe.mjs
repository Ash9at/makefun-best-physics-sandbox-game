// Probe: step the truck in chunks and log truckY to find the explosion point.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = '/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.88/chrome-linux64/chrome';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME_DIR = path.join(ROOT, 'game');
const PORT = 8138;
const MIME = { '.html': 'text/html', '.js': 'text/javascript' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('no devtools');
}

async function main() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const fp = path.join(GAME_DIR, url === '/' ? 'index.html' : url);
    if (!fp.startsWith(GAME_DIR) || !fs.existsSync(fp)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(PORT, r));
  const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=9222', '--window-size=1280,720', `http://127.0.0.1:${PORT}/index.html`], { stdio: 'ignore' });
  try {
    const ws = new WebSocket(await getWsUrl(9222));
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    });
    const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.value;
    await send('Page.enable'); await send('Runtime.enable');
    await sleep(1200);
    await ev(`SPAN.demoBridge(); SPAN.run();`);
    for (let n = 0; n < 12; n++) {
      const s = await ev(`SPAN.stepN(20)`);
      const dbg = await ev(`SPAN.debugTruck()`);
      console.log('after', (n + 1) * 20, 'steps: truckX', s.truckX, 'truckY', s.truckY, JSON.stringify(dbg));
    }
    ws.close();
  } finally { chrome.kill(); server.close(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
