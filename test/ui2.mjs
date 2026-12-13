// UI v2 (routes B and C): the menu bundles build, parse, carry no prototype wording,
// and the old page CSS stays fenced off from the menus without losing its own html.* rules.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const rd = (p) => readFileSync(new URL(p, root), 'utf8');

execFileSync(process.execPath, ['scripts/build-ui2.mjs'], { cwd: root, stdio: 'pipe' });

for (const r of ['b', 'c']) {
  const js = rd(`dist/ui-${r}.js`), css = rd(`dist/ui-${r}.css`);
  assert.doesNotThrow(() => new Function(js), `route ${r}: the bundle parses`);
  // what a player can read: strings, not comments
  const code = js.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/[^\n'"`]*$/gm, '$1');
  for (const bad of ['nothing is saved', 'is a demo', 'Demo:', '(demo)', 'Prototype shortcuts', 'Drill starts in the real game']) {
    assert.ok(!code.includes(bad), `route ${r}: no prototype wording "${bad}"`);
  }
  // the shared screens replace the route's own: Career, Settings and the pause sheet on the real systems
  for (const id of ["PB.screen('career'", "PB.screen('settings'", "PB.sheet('pause'"]) {
    const core = js.indexOf('PB.syncCareer = '); // core/career.js, bundled after every route file
    assert.ok(core > 0 && js.lastIndexOf(id) > core, `route ${r}: the last ${id} comes from the shared core`);
  }
  // every menu rule is scoped under #ui, so the match HUD is never restyled
  const loose = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((x) => x.split('{')[0].trim())
    .filter((sel) => sel && !sel.startsWith('@') && !/^(from|to|\d+%)/.test(sel))
    .flatMap((sel) => sel.split(',')).map((x) => x.trim())
    .filter((x) => x && !x.includes('#ui'));
  assert.deepEqual(loose.slice(0, 5), [], `route ${r}: every selector is scoped under #ui`);
}

// The old page styles sit in @scope (html) to (#ui). Inside @scope a selector is read as
// a descendant of the scope root, so "html.is-touch …" would never match (that hid the touch
// controls once). They must be written ":scope.is-touch …".
{
  const page = rd('index.html');
  const blocks = [...page.matchAll(/@scope \(html\) to \(#ui\) \{/g)];
  assert.ok(blocks.length >= 1, 'the old page CSS is fenced off from the menus');
  for (const m of blocks) {
    let depth = 1, i = m.index + m[0].length;
    while (depth && i < page.length) { if (page[i] === '{') depth++; else if (page[i] === '}') depth--; i++; }
    const body = page.slice(m.index + m[0].length, i - 1).replace(/\/\*[\s\S]*?\*\//g, '');
    const bad = body.match(/(?:^|[{},;])\s*html(?=[.:[\s,{])/m);
    assert.equal(bad, null, `no html-rooted selector inside @scope (found near: ${bad && body.slice(bad.index, bad.index + 60)})`);
  }
  assert.ok(page.includes(':scope.is-touch body:not(.menu-open) #touch-layer'), 'the touch controls still show on touch screens');
}

// The route is a saved setting (b or c), with ?ui= as an override for testing.
{
  const main = rd('src/main.js');
  assert.ok(/const ROUTES = \['b', 'c'\]/.test(main), 'routes B and C are offered');
  assert.ok(/settings\.ui = r; save\(\)/.test(main), 'choosing a route saves it');
}

// class names the story scene owns (ui2/core/scene.css: .sc fills its parent with a dark background) are not reused:
// look C's results used class="sc" for the score, which covered "Victory" with a dark band
{
  for (const r of ['b', 'c']) {
    const js = rd(`dist/ui-${r}.js`);
    const outside = js.split('\n').filter((l) => /class="sc"/.test(l) && !/sc-t-|PB\.screen\('scene'/.test(l));
    assert.equal(outside.length, 0, `route ${r}: class="sc" is only the story scene's (${outside[0]?.trim().slice(0, 80)})`);
  }
}

// a found online match is not cancelled by the search screen closing: the search screen's leave() cancels unless
// S.search.matched is set, and nothing set it, so every match the server found was dropped at once (2026-12-13 walk)
{
  const main = rd('src/main.js');
  const om = main.slice(main.indexOf('onMatched:'), main.indexOf('onReady:'));
  assert.ok(om.includes("ui.event('online-matched'"), 'onMatched tells the menus a match was found');
  assert.ok(om.indexOf("ui.event('online-matched'") < om.indexOf('ui.hide()'), '... before it hides them (hide runs the search screen leave())');
  for (const r of ['b', 'c']) {
    const js = rd(`dist/ui-${r}.js`);
    assert.ok(/name === 'online-matched'\)[^\n]*\.matched = true/.test(js), `route ${r}: the menus mark the search as matched`);
    assert.ok(/leave\(\) \{[^}]*if \(!S\.search\?\.matched\) G\.online\.cancel\(\)/.test(js), `route ${r}: the search screen cancels only an unmatched search`);
  }
}

console.log('ui2: bundles, wording, scoping and route setting OK');
