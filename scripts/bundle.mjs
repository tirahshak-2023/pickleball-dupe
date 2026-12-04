// Zero-dependency bundler: turns the ES modules under src/ (plus the parts of
// three.js they import) into one classic script, dist/game.js, so the game
// runs from file:// with a plain <script> tag. Each module becomes a function
// in a small registry; imports are checked against exports at build time.
//
//   node scripts/bundle.mjs            build dist/game.js
//   node scripts/bundle.mjs --watch    rebuild when src/ changes
import { readFileSync, writeFileSync, mkdirSync, watch } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = resolve(root, 'src/main.js');
const OUT = resolve(root, 'dist/game.js');

function resolveSpec(spec, from) {
  if (spec === 'three') return resolve(root, 'node_modules/three/build/three.module.js');
  if (spec.startsWith('three/')) return resolve(root, 'node_modules/three', spec.slice(6));
  if (spec.startsWith('.')) return resolve(dirname(from), spec);
  throw new Error(`Cannot resolve "${spec}" from ${relative(root, from)}`);
}

const ID = /^[A-Za-z_$][\w$]*$/;

// "{ a, b as c, default as d }" -> [[imported, local], ...]
function parseList(body) {
  return body.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = s.match(/^([\w$]+)(?:\s+as\s+([\w$]+))?$/);
    if (!m) throw new Error(`Cannot parse binding "${s}"`);
    return [m[1], m[2] || m[1]];
  });
}

function transform(src, file) {
  const deps = [];
  const exports = []; // [exported, local]
  const reexports = []; // { from, names: [[imported, exported]] | '*' }
  const imports = []; // { from, names: [[imported, local]] }
  let out = src;

  // import statements (only at the start of a line, so strings/shaders are safe)
  out = out.replace(/^[ \t]*import\s+(?:([\s\S]*?)\s+from\s+)?(['"])([^'"\n]+)\2\s*;?/gm, (_, clause, __, spec) => {
    const target = resolveSpec(spec, file);
    deps.push(target);
    const v = `__i${deps.length}`;
    if (!clause) return `__r(${JSON.stringify(target)});`;
    const lines = [`const ${v} = __r(${JSON.stringify(target)});`];
    const names = [];
    let rest = clause.trim();
    const def = rest.match(/^([\w$]+)\s*(?:,\s*|$)/);
    if (def && !rest.startsWith('{') && !rest.startsWith('*')) {
      names.push(['default', def[1]]);
      lines.push(`const ${def[1]} = ${v}.default;`);
      rest = rest.slice(def[0].length).trim();
    }
    if (rest.startsWith('*')) {
      const m = rest.match(/^\*\s+as\s+([\w$]+)$/);
      if (!m) throw new Error(`Cannot parse import "${clause}" in ${relative(root, file)}`);
      lines.push(`const ${m[1]} = ${v};`);
    } else if (rest.startsWith('{')) {
      const list = parseList(rest.slice(1, rest.lastIndexOf('}')));
      names.push(...list);
      lines.push(`const { ${list.map(([a, b]) => (a === b ? a : `${a}: ${b}`)).join(', ')} } = ${v};`);
    } else if (rest) throw new Error(`Cannot parse import "${clause}" in ${relative(root, file)}`);
    imports.push({ from: target, names });
    return lines.join(' ');
  });

  // export lists, with or without "from"
  out = out.replace(/^[ \t]*export\s*\{([^}]*)\}\s*(?:from\s*(['"])([^'"\n]+)\2)?\s*;?/gm, (_, body, __, spec) => {
    const list = parseList(body);
    if (spec) {
      const target = resolveSpec(spec, file);
      deps.push(target);
      reexports.push({ from: target, names: list });
      return '';
    }
    for (const [local, exported] of list) exports.push([exported, local]);
    return '';
  });
  out = out.replace(/^[ \t]*export\s*\*\s*from\s*(['"])([^'"\n]+)\1\s*;?/gm, (_, __, spec) => {
    const target = resolveSpec(spec, file);
    deps.push(target);
    reexports.push({ from: target, names: '*' });
    return '';
  });
  // export default
  out = out.replace(/^([ \t]*)export\s+default\s+(?:(async\s+function\*?|function\*?|class)\s+([\w$]+))?/gm, (_, ind, kw, name) => {
    if (name) { exports.push(['default', name]); return `${ind}${kw} ${name}`; }
    return `${ind}__e.default = `;
  });
  // export declarations
  out = out.replace(/^([ \t]*)export\s+((?:async\s+)?function\*?|class|const|let|var)\s+([\w$]+)/gm, (_, ind, kw, name) => {
    if (!ID.test(name)) throw new Error(`Unsupported export in ${relative(root, file)}: ${kw} ${name}`);
    exports.push([name, name]);
    return `${ind}${kw} ${name}`;
  });
  if (/^[ \t]*(import|export)\b(?!\s*\()/m.test(out)) {
    const line = out.split('\n').find((l) => /^[ \t]*(import|export)\b(?!\s*\()/.test(l));
    throw new Error(`Unhandled module syntax in ${relative(root, file)}: ${line.trim().slice(0, 100)}`);
  }
  if (/\bimport\.meta\b/.test(out)) throw new Error(`import.meta is not supported (${relative(root, file)})`);
  return { code: out, deps, exports, reexports, imports };
}

// Comment lines and indentation only; never joins lines, so it can't change meaning.
function slim(code) {
  const lines = code.split('\n');
  const keep = [];
  let inBlock = false;
  for (const raw of lines) {
    const l = raw.trim();
    if (inBlock) { if (l.includes('*/')) { inBlock = false; const after = l.slice(l.indexOf('*/') + 2).trim(); if (after) keep.push(after); } continue; }
    if (l.startsWith('/*') && !l.includes('*/')) { inBlock = true; continue; }
    if (/^\/\*.*\*\/$/.test(l) && !l.slice(2, -2).includes('*/')) continue;
    if (l.startsWith('//') || l === '') continue;
    keep.push(l);
  }
  return keep.join('\n');
}

export function bundle() {
  const t0 = Date.now();
  const mods = new Map();
  const order = [];
  const visit = (file, stack = []) => {
    if (mods.has(file)) {
      if (stack.includes(file)) console.warn(`warning: import cycle ${[...stack, file].map((f) => relative(root, f)).join(' -> ')}`);
      return;
    }
    let src;
    try { src = readFileSync(file, 'utf8'); } catch { throw new Error(`Missing module ${relative(root, file)} (imported by ${relative(root, stack.at(-1) || ENTRY)})`); }
    const m = transform(src, file);
    mods.set(file, m);
    for (const d of m.deps) visit(d, [...stack, file]);
    order.push(file);
  };
  visit(ENTRY);

  // every imported name must exist in the target's exports
  const exportedNames = (file, seen = new Set()) => {
    if (seen.has(file)) return new Set();
    seen.add(file);
    const m = mods.get(file);
    const names = new Set(m.exports.map(([e]) => e));
    for (const r of m.reexports) {
      if (r.names === '*') {
        for (const n of exportedNames(r.from, seen)) if (n !== 'default') names.add(n);
      } else {
        for (const [, e] of r.names) names.add(e);
      }
    }
    return names;
  };
  for (const [file, m] of mods) {
    for (const imp of m.imports) {
      const have = exportedNames(imp.from);
      for (const [name] of imp.names) {
        if (!have.has(name)) throw new Error(`${relative(root, file)} imports "${name}" but ${relative(root, imp.from)} does not export it`);
      }
    }
  }

  const ids = new Map(order.map((f, i) => [f, i]));
  const ref = (f) => ids.get(f);
  const parts = ['(() => {', "'use strict';", 'const __defs = [], __cache = [];',
    'function __r(id) { const c = __cache[id]; if (c) return c; const e = __cache[id] = {}; __defs[id](e); return e; }',
    'function __x(e, g) { for (const k in g) Object.defineProperty(e, k, { get: g[k], enumerable: true }); }',
    'function __star(e, from) { for (const k in from) if (k !== "default" && !(k in e)) Object.defineProperty(e, k, { get: () => from[k], enumerable: true }); }'];
  for (const file of order) {
    const m = mods.get(file);
    let code = m.code.replace(/__r\("((?:[^"\\]|\\.)*)"\)/g, (_, p) => `__r(${ref(JSON.parse(`"${p}"`))})`);
    const head = [];
    if (m.exports.length) head.push(`__x(__e, { ${m.exports.map(([e, l]) => `${JSON.stringify(e)}: () => ${l}`).join(', ')} });`);
    for (const r of m.reexports) {
      if (r.names === '*') head.push(`__star(__e, __r(${ref(r.from)}));`);
      else head.push(`{ const __m = __r(${ref(r.from)}); __x(__e, { ${r.names.map(([i, e]) => `${JSON.stringify(e)}: () => __m[${JSON.stringify(i)}]`).join(', ')} }); }`);
    }
    parts.push(`// ${relative(root, file)}`, `__defs[${ref(file)}] = function (__e) {`, head.join('\n'), slim(code), '};');
  }
  parts.push(`__r(${ref(ENTRY)});`, '})();', '');
  mkdirSync(dirname(OUT), { recursive: true });
  const text = parts.join('\n');
  writeFileSync(OUT, text);
  console.log(`dist/game.js  ${(text.length / 1024).toFixed(0)} KB  ${order.length} modules  ${Date.now() - t0} ms`);
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try { bundle(); } catch (e) { console.error('build failed:', e.message); process.exit(1); }
  if (process.argv.includes('--watch')) {
    let timer = null;
    watch(resolve(root, 'src'), () => {
      clearTimeout(timer);
      timer = setTimeout(() => { try { bundle(); } catch (e) { console.error('build failed:', e.message); } }, 80);
    });
    console.log('watching src/ …');
  }
}
