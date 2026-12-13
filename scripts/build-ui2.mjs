// Builds the two menu UIs (Route B "Pro Tour" and Route C "Night Series") from ui2/ into dist/:
//   dist/ui-b.js, dist/ui-b.css, dist/ui-c.js, dist/ui-c.css
// The game picks one at boot (Settings -> Interface). Each route is classic script on top of the
// game bundle: it talks to the game only through window.PBGame (src/ui2/bridge.js).
// CSS is scoped under #ui so the menus never restyle the match HUD (and the other way round).
//
//   node scripts/build-ui2.mjs            build both
//   node scripts/build-ui2.mjs --watch    rebuild when ui2/ changes
import { readFileSync, writeFileSync, readdirSync, mkdirSync, watch } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'ui2');
const out = resolve(root, 'dist');
const rd = (p) => readFileSync(resolve(src, p), 'utf8');

const font = (family, file, weight, style = 'normal') => `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url(../ui2/assets/fonts/${file}) format('woff2')}`;
const FONTS = {
  b: [font('Barlow Condensed', 'barlow-condensed-normal-600.woff2', 600), font('Barlow Condensed', 'barlow-condensed-normal-700.woff2', 700),
    font('Barlow Condensed', 'barlow-condensed-italic-700.woff2', 700, 'italic'), font('Barlow Condensed', 'barlow-condensed-italic-800.woff2', 800, 'italic'),
    font('Barlow', 'barlow-normal-500.woff2', 500), font('Barlow', 'barlow-normal-600.woff2', 600), font('Barlow', 'barlow-normal-700.woff2', 700)],
  c: [font('Oswald', 'oswald-var-500.woff2', '200 700'), font('Rubik', 'rubik-var-400.woff2', '300 900')],
};

// ---- CSS scoping: every selector gets "#ui " in front; html/:root/body map onto #ui itself.
function scopeSelector(sel) {
  return sel.split(',').map((raw) => {
    const s = raw.trim();
    if (!s) return s;
    if (/^(from|to|\d+%)$/.test(s)) return s;
    // html.phone X / html.framed X  ->  html.phone #ui X
    let m = s.match(/^(html(?:\.[\w-]+)*)(?:\s+body)?(\s+.*)?$/);
    if (m) return m[2] ? `${m[1]} #ui ${m[2].trim()}` : `${m[1]} #ui`;
    if (s === ':root' || s === 'body' || s === 'html,body') return '#ui';
    m = s.match(/^body(\S*)\s+(.*)$/);
    if (m) return `#ui${m[1]} ${m[2]}`;
    if (s === '*') return '#ui,#ui *';
    return `#ui ${s}`;
  }).join(',');
}
function scopeCss(css) {
  let i = 0, res = '';
  const n = css.length;
  const block = () => { // returns the text of a {...} block including braces
    let depth = 0, start = i;
    for (; i < n; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') { depth--; if (depth === 0) { i++; break; } }
    }
    return css.slice(start, i);
  };
  const rules = (stop) => {
    let acc = '';
    while (i < n) {
      if (css.startsWith('/*', i)) { const e = css.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      if (css[i] === '}' && stop) { i++; return acc; }
      if (/\s/.test(css[i])) { i++; continue; }
      const brace = css.indexOf('{', i), semi = css.indexOf(';', i);
      if (brace < 0) { i = n; break; }
      if (css[i] === '@' && semi >= 0 && semi < brace) { acc += css.slice(i, semi + 1); i = semi + 1; continue; }
      const head = css.slice(i, brace).trim();
      i = brace;
      if (head.startsWith('@media') || head.startsWith('@supports')) {
        i++; acc += `${head}{${rules(true)}}`;
      } else if (head.startsWith('@')) {
        acc += head + block();
      } else {
        acc += scopeSelector(head) + block();
      }
    }
    return acc;
  };
  res = rules(false);
  return res;
}

// The prototype's demo career (4x-career*.js, 94-career-phone.js) is replaced by core/career.js on the real simulation.
const SKIP = /^(4\d-career.*|94-career-phone|24-toss|25-match|24-match|38-settings)\.js$/; // core/settings.js replaces the demo settings // fake toss/match: the real 3D match replaces them
const list = (sub, ext) => readdirSync(resolve(src, sub)).filter((f) => f.endsWith(ext) && !SKIP.test(f)).sort().map((f) => rd(`${sub}/${f}`));
const IMGS = Object.fromEntries(readdirSync(resolve(src, 'assets/img')).map((f) => [f.replace(/\.(jpg|png)$/, ''), `ui2/assets/img/${f}`]));

function build(key) {
  const css = scopeCss(rd('core/core.css') + '\n' + list(key, '.css').join('\n') + '\n' + rd('core/real.css') + '\n' + rd('core/scene.css') + '\n' + rd('core/game.css'));
  writeFileSync(resolve(out, `ui-${key}.css`), FONTS[key].join('\n') + '\n' + css);
  const core = ['laws', 'data', 'engine', 'icons', 'state', 'social', 'crew-events', 'flow'].map((n) => rd(`core/${n}.js`)).join('\n');
  const js = `// Pickleball Heroes menus · Route ${key.toUpperCase()} (built from ui2/ by scripts/build-ui2.mjs)\n`
    + `window.IMG=${JSON.stringify(IMGS)};\n(()=>{'use strict';\nconst ROUTE='${key}';\n${core}\n${list(key, '.js').join('\n')}\n${rd('core/career-mini.js')}\n${rd('core/career.js')}\n${rd('core/career-after.js')}\n${rd('core/scene.js')}\n${rd('core/match.js')}\n${rd('core/settings.js')}\n${rd('core/gallery.js')}\n${rd('core/guide.js')}\nPB.ready();\n})();\n`;
  writeFileSync(resolve(out, `ui-${key}.js`), js);
  return [js.length, css.length];
}

function buildAll() {
  mkdirSync(out, { recursive: true });
  for (const k of ['b', 'c']) {
    const [j, c] = build(k);
    console.log(`dist/ui-${k}.js ${Math.round(j / 1024)} KB · dist/ui-${k}.css ${Math.round(c / 1024)} KB`);
  }
}

buildAll();
if (process.argv.includes('--watch')) {
  let t = null;
  watch(src, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => { try { buildAll(); } catch (e) { console.error(e.message); } }, 80); });
  console.log('watching ui2/ …');
}
