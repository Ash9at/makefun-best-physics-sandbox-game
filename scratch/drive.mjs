// Spanwright headless driver: serves game/ locally, drives headless Chromium
// over CDP (Node stdlib WebSocket), runs SPAN debug calls, captures screenshots
// and asserts the game boots clean. Fresh scratch tooling for this bounty.
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = '/home/hatch/.cache/puppeteer/chrome/linux-158.0.8127.88/chrome-linux64/chrome';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAME_DIR = path.join(ROOT, 'game');
const SHOTS = path.join(ROOT, 'screenshots');
const PORT = 8137;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const fp = path.join(GAME_DIR, url === '/' ? 'index.html' : url);
      if (!fp.startsWith(GAME_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(PORT, () => resolve(server));
  });
}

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
  throw new Error('chrome DevTools not reachable');
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map();
    this.errors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.errors.push('exception: ' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text || 'unknown'));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.errors.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  }
  async shot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return fs.statSync(file).size;
  }
}

async function main() {
  const mode = process.argv[2] || 'shots';
  const server = await serve();
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=9222`, '--window-size=1280,720',
    '--autoplay-policy=no-user-gesture-required',
    `http://127.0.0.1:${PORT}/index.html`
  ], { stdio: 'ignore' });
  try {
    const ws = new WebSocket(await getWsUrl(9222));
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const cdp = new CDP(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(1500);
    // Boot check.
    const boot = await cdp.eval(`(function(){ return { hasSpan: !!window.SPAN, state: window.SPAN && window.SPAN.state ? window.SPAN.state() : null, errors: window.SPAN ? window.SPAN.errors : [] }; })()`);
    console.log('boot:', JSON.stringify(boot));
    if (!boot.hasSpan) throw new Error('SPAN missing — game did not boot');

    if (mode === 'probe') {
      const scenario = process.argv[3] || 'weak';
      const setup = {
        weak: `SPAN.demoWeakBridge();`,
        weakload: `SPAN.demoWeakBridge(); SPAN.debugAddWeight(640, 592); SPAN.debugAddWeight(640, 540);`,
        cover1: `SPAN.demoBridge(); SPAN.debugAddWeight(640, 592); SPAN.run();`,
        cover2: `SPAN.demoBridge(); SPAN.debugAddWeight(640, 592); SPAN.debugAddWeight(640, 540); SPAN.run();`,
        cover3: `SPAN.demoBridge(); SPAN.debugAddWeight(612, 592); SPAN.debugAddWeight(668, 592); SPAN.debugAddWeight(640, 540); SPAN.run();`,
        lean: `SPAN.demoLeanBridge(); SPAN.run();`,
        leanw: `SPAN.demoLeanBridge(); SPAN.debugAddWeight(640, 592); SPAN.run();`
      }[scenario];
      if (setup) await cdp.eval(setup);
      if (scenario === 'impact') {
        // Truck onto the span, then drop a weight on the deck and watch the
        // strain spike step by step.
        await cdp.eval(`SPAN.demoBridge(); SPAN.run();`);
        let st = null;
        for (let i = 0; i < 40; i++) { st = await cdp.eval(`SPAN.stepN(10)`); if (st.truckX >= 560) break; }
        console.log('pre-drop', JSON.stringify(st));
        await cdp.eval(`SPAN.debugAddWeight(640, 520);`);
        for (let i = 0; i < 30; i++) {
          st = await cdp.eval(`SPAN.stepN(1)`);
          console.log('impact step', i, 'maxStrain', st.maxStrain, 'constraints', st.constraints, 'truckX', st.truckX, 'truckY', st.truckY);
        }
        console.log('page errors:', cdp.errors.length);
        return;
      }
      for (let i = 0; i < 30; i++) {
        const st = await cdp.eval(`SPAN.stepN(10)`);
        console.log(scenario, JSON.stringify(st));
        if (st.result || st.broken > 0) break;
      }
      console.log('page errors:', cdp.errors.length, cdp.errors.slice(0, 3));
    } else if (mode === 'verify') {
      // 1. Demo bridge holds under the truck (crossing takes ~5 s).
      await cdp.eval(`SPAN.demoBridge(); SPAN.run();`);
      const s1 = await cdp.eval(`SPAN.stepN(360)`);
      console.log('bridge after 6s:', JSON.stringify(s1));
      // 2. Weak bridge collapses.
      await cdp.eval(`SPAN.demoWeakBridge();`);
      const s2 = await cdp.eval(`SPAN.stepN(240)`);
      console.log('weak bridge after 4s:', JSON.stringify(s2));
      // 3. Tower builds and holds at the flag line (settle + 2 s hold).
      await cdp.eval(`SPAN.demoTower(); SPAN.run();`);
      const s3 = await cdp.eval(`SPAN.stepN(420)`);
      console.log('tower after 7s:', JSON.stringify(s3));
      // 4. Free machine.
      await cdp.eval(`SPAN.demoMachine();`);
      const s4 = await cdp.eval(`SPAN.stepN(120)`);
      console.log('machine after 2s:', JSON.stringify(s4));
      const errs = cdp.errors.concat(boot.errors || []);
      console.log('page errors:', errs.length, errs.slice(0, 5));
      const ok = s1.result && s1.result.win && s2.broken >= 1 && s2.result && !s2.result.win && s3.result && s3.result.win && errs.length === 0;
      console.log(ok ? 'VERIFY PASS' : 'VERIFY FAIL');
      process.exitCode = ok ? 0 : 1;
    } else {
      // Screenshots.
      fs.mkdirSync(SHOTS, { recursive: true });
      // 1-cover: bridge, truck mid-span, two weights riding the deck as cargo
      // (stress overlay on; a standing bridge runs cool — the glow lives in
      // the collapse shot, where beams strain as the deck gives way).
      await cdp.eval(`SPAN.demoBridge(); SPAN.hideTitle(); document.getElementById('btn-stress').click(); SPAN.debugAddWeight(612, 592); SPAN.debugAddWeight(668, 592); SPAN.run();`);
      let cov = null;
      for (let i = 0; i < 40; i++) {
        cov = await cdp.eval(`SPAN.stepN(10)`);
        if (cov.broken > 0 || (cov.truckX >= 590 && cov.truckX <= 710)) break;
      }
      console.log('cover state:', JSON.stringify(cov));
      await cdp.eval(`SPAN.pause();`);
      await sleep(200);
      console.log('1-cover.jpg', await cdp.shot(path.join(SHOTS, '1-cover.jpg')), 'bytes');
      // 2-collapse: weak bridge caught MID-FALL. Two deck beams snap in the
      // settle transient; the truck noses into the gap from truckY~635.
      // Capture early in the dip (+4 steps past 634) while the truck is
      // still tilted at the rim — 20 steps later it is a dark blob in the
      // pit. The lose banner fires at truckY>700, far below this frame.
      // Stress overlay is still on from the cover (do not click it again).
      await cdp.eval(`SPAN.demoWeakBridge();`);
      const col = await cdp.eval(`(function(){ var st = SPAN.state(); var n = 0; while (st.truckY <= 634 && n < 400) { st = SPAN.stepN(2); n += 2; } for (var k = 0; k < 4; k++) st = SPAN.stepN(1); SPAN.pause(); st.steps = n; return st; })()`);
      console.log('collapse state:', JSON.stringify(col));
      await sleep(200);
      console.log('2-collapse.jpg', await cdp.shot(path.join(SHOTS, '2-collapse.jpg')), 'bytes');
      // 3-tower: tower standing at the flag line.
      await cdp.eval(`SPAN.demoTower(); SPAN.run();`);
      await cdp.eval(`SPAN.stepN(60)`);
      await sleep(400);
      console.log('3-tower.jpg', await cdp.shot(path.join(SHOTS, '3-tower.jpg')), 'bytes');
      // 4-machine: free-play machine with thruster + toolbar visible.
      await cdp.eval(`SPAN.demoMachine();`);
      await cdp.eval(`SPAN.stepN(40)`);
      await sleep(400);
      console.log('4-machine.jpg', await cdp.shot(path.join(SHOTS, '4-machine.jpg')), 'bytes');
      console.log('page errors:', cdp.errors.length, cdp.errors.slice(0, 5));
    }
    ws.close();
  } finally {
    chrome.kill();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
