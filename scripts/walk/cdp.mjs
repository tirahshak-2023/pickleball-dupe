// Tiny Chrome DevTools driver: node cdp.mjs <script.json-ish steps via env> ...
// Usage: node cdp.mjs <url> <outdir> [w h mobile] < steps.js   (steps: an async function body with page helpers)
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';

const [url, out, W = '1600', H = '900', mobile = ''] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const steps = readFileSync(0, 'utf8');
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu-sandbox',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--user-data-dir=${process.env.WALK_TMP || (await import('node:os')).tmpdir()}/pb-walk-chrome-${port}`, 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const t = list.find((x) => x.type === 'page');
    if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); break; }
  } catch { /* not up yet */ }
  await sleep(200);
}
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const waits = new Map(); const logs = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && waits.has(d.id)) { waits.get(d.id)(d); waits.delete(d.id); }
  if (d.method === 'Runtime.consoleAPICalled') logs.push(`[${d.params.type}] ` + d.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  if (d.method === 'Runtime.exceptionThrown') logs.push('[EXC] ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: 1, mobile: !!mobile });
if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Page.navigate', { url });
const evaluate = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
let shot = 0;
const snap = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const f = `${out}/${String(++shot).padStart(2, '0')}-${name}.png`; writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log('shot', f); };
const click = (sel) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'no '+${JSON.stringify(sel)}; e.click(); return 'ok'})()`);
const key = async (k) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, windowsVirtualKeyCode: k === 'Enter' ? 13 : k === 'Escape' ? 27 : 0 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }); };
// film: a frame every `every` ms for `ms` ms (JPEG), into out/<name>/ — for contact sheets
const film = async (name, ms = 4000, every = 250, until = null) => { mkdirSync(`${out}/${name}`, { recursive: true }); const t0 = Date.now(); let n = 0; while (Date.now() - t0 < ms) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); writeFileSync(`${out}/${name}/${String(++n).padStart(4, '0')}.jpg`, Buffer.from(r.result.data, 'base64')); if (until && await evaluate(until)) break; await sleep(every); } console.log('film', name, n); return n; };
const tapAt = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const clickAt = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await evaluate(expr)) return true; await sleep(250); } return false; };
const fn = new Function('h', `return (async () => { const { evaluate, snap, click, key, sleep, waitFor, logs, send, film, tapAt, clickAt } = h; ${steps} })()`);
try { await fn({ evaluate, snap, click, key, sleep, waitFor, logs, send, film, tapAt, clickAt }); } catch (e) { console.log('STEP ERROR', e.message); }
console.log(logs.filter((l) => !/^\[(log|debug|info)\]/.test(l)).slice(0, 40).join('\n'));
ws.close(); chrome.kill();
await new Promise((r) => setTimeout(r, 800));
try { (await import('node:fs')).rmSync(`${process.env.WALK_TMP || (await import('node:os')).tmpdir()}/pb-walk-chrome-${port}`, { recursive: true, force: true }); } catch {}
process.exit(0);
