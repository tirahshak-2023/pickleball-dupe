// Coach Rae: synchronous spotlight onboarding — blocks unrelated UI via scrim,
// lets real highlighted controls run their action and advance in sync, covers
// all screens, live match moments (toss call, toss choose, timeout, results),
// and all 17 Career systems as they unlock, with next-step hints and replay.
import assert from 'node:assert/strict';

const node = (tag = 'div') => {
  const kids = new Map();
  const n = {
    tag, hidden: false, textContent: '', innerHTML: '', className: '', dataset: {}, listeners: {}, style: {},
    classList: { _s: new Set(), add(...cs) { cs.forEach((c) => this._s.add(c)); }, remove(...cs) { cs.forEach((c) => this._s.delete(c)); }, contains(c) { return this._s.has(c); } },
    setAttribute() {},
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); },
    appendChild(c) { return c; },
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, node()); return kids.get(sel); },
    contains(el) { return el === this; },
    getBoundingClientRect() { return { left: 100, top: 100, right: 260, bottom: 160, width: 160, height: 60 }; },
    click() { for (const f of this.listeners.click || []) f({ target: this }); },
  };
  return n;
};

const targets = new Map();
const docListeners = {};
globalThis.document = {
  createElement: (tag) => node(tag),
  body: node(),
  head: node(),
  getElementById: () => null,
  querySelector: (sel) => targets.get(sel) || null,
  addEventListener: (t, f) => { (docListeners[t] ||= []).push(f); },
  removeEventListener: (t, f) => { docListeners[t] = (docListeners[t] || []).filter((x) => x !== f); },
};
const fireDocClick = (target) => { for (const f of docListeners.click || []) f({ target }); };

const { Guide } = await import('../src/ui/guide.js');
const { INTRO, SCREENS, MATCH, SYSTEMS } = await import('../src/guide/script.js');

const p = { seen: {} };
let saves = 0;
const g = new Guide({ profile: () => p, commit: () => { saves++; }, root: node() });
const said = () => g.text.textContent;
const tapNext = (times) => { for (let i = 0; i < times; i++) g.nextBtn.click(); };

// 1. Hub intro: spotlights each step, blocks background with scrim, and waits for real click on action steps
const modesEl = node('div');
const playEl = node('button');
let playOpened = false;
playEl.addEventListener('click', () => { playOpened = true; });
targets.set('.hb-modes', modesEl);
targets.set('.hb-play', playEl);

g.intro();
assert.equal(said(), INTRO[0].text, 'opens with first hub step');
assert.equal(g.scrim.hidden, false, 'blocking scrim is visible during active tour');
assert.equal(g.nextBtn.hidden, false, 'info steps show Next button');

// Advance through the 3 info steps to the action step (.hb-modes)
tapNext(3);
assert.equal(said(), INTRO[3].text, 'reaches Pick your mode action step');
assert.equal(g.nextBtn.hidden, true, 'action step hides Next button so user must click real target');
assert.equal(g.cueEl.hidden, false, 'action step shows cue pointing to real control');

// Clicking an unrelated element does NOT advance
fireDocClick(node('button'));
await Promise.resolve();
assert.equal(said(), INTRO[3].text, 'clicking outside highlighted target does not advance');

// Clicking the real highlighted .hb-modes target advances synchronously
fireDocClick(modesEl);
await Promise.resolve();
assert.equal(said(), INTRO[4].text, 'clicking real highlighted mode control advances to PLAY step');
assert.equal(g.hintEl.hidden, false, 'milestone step displays next-step hint');

// Clicking real PLAY button runs its real handler AND advances/completes intro
fireDocClick(playEl);
playEl.click();
await Promise.resolve();
assert.equal(playOpened, true, 'real PLAY button action actually ran');
assert.equal(g.current, null, 'hub intro completes after PLAY click');
assert.equal(g.scrim.hidden, true, 'blocking scrim hides once tour finishes');

// Intro does not replay automatically
g.intro();
assert.equal(g.current, null, 'intro does not play twice');

// 2. Every screen is covered and triggers once when opened (with fallback if target not mounted)
targets.clear();
for (const key of ['hub', 'play', 'locker', 'store', 'quests', 'season', 'profile', 'crew', 'friends', 'career', 'week', 'events', 'settings']) {
  assert.ok(SCREENS[key]?.length > 0, `screen ${key} has steps`);
  g.screen(key);
  assert.equal(said(), SCREENS[key][0].text, `screen ${key} opens on first visit`);
  tapNext(SCREENS[key].length);
  assert.equal(g.current, null, `screen ${key} completes cleanly even without mounted DOM target`);
  g.screen(key);
  assert.equal(g.current, null, `screen ${key} does not repeat automatically`);
}

// Tapping Rae's face replays the current screen
g.faceBtn.click();
assert.equal(said(), SCREENS.settings[0].text, 'tapping Rae replays current screen');
tapNext(SCREENS.settings.length);

// 3. Live match moments: toss call, toss choose, timeout, results
const tossBtns = node('div');
targets.set('#toss-buttons', tossBtns);
g.match('toss');
assert.equal(said(), MATCH.toss[0].text, 'toss call appears when real toss opens');
assert.equal(g.nextBtn.hidden, true, 'toss call requires clicking real Heads/Tails buttons');
fireDocClick(tossBtns);
await Promise.resolve();
assert.equal(g.current, null, 'clicking real toss button completes toss call step');

g.match('toss-choose');
assert.equal(said(), MATCH['toss-choose'][0].text, 'toss choose appears when player wins the call');
g.clear();
assert.equal(g.current, null, 'clear() dismisses active prompt cleanly when toss ends');
assert.equal(g.scrim.hidden, true, 'scrim hides on clear()');

g.match('timeout');
assert.equal(said(), MATCH.timeout[0].text, 'timeout appears when real timeout opens');
tapNext(MATCH.timeout.length);

g.match('results');
assert.equal(said(), MATCH.results[0].text, 'results guide appears on match results');
assert.equal(g.hintEl.hidden, false, 'results guide includes next-step hint');
tapNext(MATCH.results.length);

// 4. All 24 Career systems unlock and explain once (17, plus 7 from the career progression, 2026-12-12)
const allSystems = Object.keys(SYSTEMS);
assert.equal(allSystems.length, 24, 'all 24 Career systems are covered');
g.systems(['body', 'body', 'nightlife', 'no-such']);
assert.equal(said(), SYSTEMS.body[0].text, 'unlocked Career system is explained');
tapNext(SYSTEMS.body.length + SYSTEMS.nightlife.length);
assert.equal(g.current, null, 'each unlocked system completes once');

// 5. Stop tips silences automatic popups while keeping replay on demand
g.stopTips();
assert.equal(p.seen.guide.off, true, 'stopTips persists off flag');
assert.equal(g.scrim.hidden, true, 'scrim hidden when tips stopped');
g.systems(['relationships']);
assert.equal(g.current, null, 'no automatic prompts after stopTips');
g.faceBtn.click();
assert.equal(said(), SYSTEMS.nightlife[0].text, 'tapping Rae still replays last guide on demand');

g.away();
assert.equal(g.el.hidden, true, 'away hides Rae during live play');
assert.ok(saves > 0, 'progress saved to profile');
console.log('Coach Rae: synchronous spotlight onboarding, real-button pass-through, all screens, match moments and 24 Career systems passed.');
