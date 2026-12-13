// Career week screen: the calendar strip, daytime / evening / food picks,
// pending decisions, fixture entries and the "play this week" flow that ends
// with the week report. Effects show as ▲/▼ hints only, never numbers.
import { Screen, btn, card, head, note, row, stat, esc, fmt, money, lv, injectStyle } from '../kit.js';
import { careerView, weekOptions, planWeek, nextMatch, advanceWeek, skipMatch } from '../../career/index.js';

const KIND = { open: 'Open', league: 'League', national: 'National team', trial: 'Trial' };
const STATUS = { entries: 'Entries open', drawn: 'Draw made', done: 'Finished' };
const DISC = { singles: 'Singles', doubles: 'Doubles', mixed: 'Mixed doubles' };

const cap = (s) => String(s ?? '').replace(/^./, (c) => c.toUpperCase());
const txt = (x) => (x == null ? '' : typeof x === 'object'
  ? String(x.text ?? x.title ?? x.headline ?? x.label ?? x.summary ?? x.name ?? '') : String(x));
const paras = (x) => (Array.isArray(x) ? x : txt(x).split(/\n+/))
  .map(txt).filter((t) => t.trim()).map((t) => `<p>${esc(t)}</p>`).join('');
const list = (items) => {
  const t = (Array.isArray(items) ? items : []).map(txt).filter(Boolean);
  return t.length ? `<ul class="cw-list">${t.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : '';
};
const same = (a, b) => String(a) === String(b);
const has = (ids, id) => (ids || []).some((x) => same(x, id));
const findId = (items, id) => (items || []).find((x) => x && same(x.id, id));
const signedMoney = (n) => `${n < 0 ? '−' : '+'}${money(Math.abs(n))}`;
const pid = (p) => (p && typeof p === 'object' ? (p.id ?? p.name) : p);
const pname = (p) => (p && typeof p === 'object' ? (p.name ?? p.id) : p);
const sec = (title, sub, body) => (body ? `<section class="cw-sec"><h3>${title}${sub ? `<small>${sub}</small>` : ''}</h3>${body}</section>` : '');
const grid = (cards, cls = '') => (cards ? `<div class="k-grid ${cls}">${cards}</div>` : '');

// Hint items { what, dir, big, text } -> "▲ text" / "▲▲ text" / "▼ text". Text only, no numbers.
function spans(items, dir) {
  return (Array.isArray(items) ? items : []).map((h) => {
    const label = typeof h === 'string' ? h : txt(h?.text ?? h?.what);
    if (!label) return '';
    const up = (dir || h?.dir) !== 'down';
    // colour says good or bad: more risk, stress, fatigue or cost is bad even though it goes up
    const worse = /risk|stress|fatigue|injur|cost|spend/i.test(`${h?.what || ''} ${label}`);
    const good = dir ? dir !== 'down' : worse ? !up : up;
    return `<span class="k-hint ${good ? 'up' : 'dn'}">${(up ? '▲' : '▼').repeat(h?.big ? 2 : 1)} ${esc(label)}</span>`;
  }).join('');
}
const hintsBox = (html) => (html ? `<div class="cw-hints">${html}</div>` : '');

const isEntered = (f) => !!((Array.isArray(f.entered) ? f.entered.length : f.entered)
  || (f.options || []).some((o) => o.entered || (o.divisions || []).some((d) => d.entered)));

function formatText(f) {
  if (!f || !f.target) return '';
  const n = Number(f.bestOf) || 1;
  return `Game to ${f.target}${n > 1 ? `, best of ${n}` : ', single game'}`;
}

const CSS = `
.cw { padding-bottom: 12px; }
.cw .k-btn { min-height: 44px; min-width: 44px; }
.cw .k-card-b p { margin: 0 0 6px; }
.cw .k-card-b p:last-child { margin-bottom: 0; }
.cw .k-hint.up { color: #7dff8a; }
.cw .k-hint.dn { color: #ff7a6b; }
.cw .k-note + .k-note { margin-top: 4px; }
.cw-cal { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.cw-chip { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 7px 10px; border-radius: 10px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.cw-chip small { color: #9fb2a7; font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }
.cw-chip b { overflow: hidden; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.cw-chip.on { background: rgba(220,232,106,0.12); box-shadow: inset 0 0 0 2px var(--k-accent, #dce86a); }
.cw-sec { display: flex; flex-direction: column; gap: 8px; }
.cw-sec > h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 6px 0 0; color: #c8d4c8; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; }
.cw-sec > h3 small { color: #9fb2a7; font-size: 11px; font-weight: 600; letter-spacing: 0.04em; text-transform: none; }
.cw-hints { display: flex; flex-wrap: wrap; gap: 2px 0; }
.cw-why { color: #ffb0a4; font-size: 11.5px; }
.cw-ok { color: #a8f5b0; font-weight: 800; }
.cw-divs { display: flex; flex-direction: column; gap: 8px; }
.cw-opt { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.cw-opt > span { min-width: 92px; color: #a9bbaf; font-size: 10.5px; font-weight: 900; letter-spacing: 0.12em; text-transform: uppercase; }
.cw-bar { position: sticky; bottom: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 12px; background: rgba(6,18,15,0.95); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14), 0 -6px 18px rgba(0,0,0,0.3); font-size: 12px; }
.cw-opp { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.cw-opp > small, .cw-scout > small, .cw-news small { color: #9fb2a7; font-size: 9.5px; letter-spacing: 0.16em; text-transform: uppercase; }
.cw-list { margin: 0 0 6px; padding-left: 18px; }
.cw-list li { margin: 2px 0; }
.cw-money { margin: 4px 0 8px; }
.cw-news { display: flex; flex-direction: column; gap: 2px; }
.cw-report { max-width: 720px; }
@media (max-width: 640px) { .cw-cal { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-height: 520px) {
  .cw { gap: 6px; padding-bottom: 6px; }
  .cw-cal { grid-template-columns: repeat(6, minmax(84px, 1fr)); overflow-x: auto; scrollbar-width: none; }
  .cw-chip { padding: 4px 8px; }
  .cw-chip small { font-size: 9px; }
  .cw-chip b { font-size: 11px; }
  .cw .k-grid { grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
  .cw .k-grid.wide { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
  .cw .k-card { gap: 4px; padding: 8px 10px; }
  .cw .k-card-b { font-size: 11.5px; line-height: 1.35; }
  .cw .k-btn { min-height: 44px; padding: 4px 12px; }
  .cw-sec { gap: 5px; }
  .cw-sec > h3 { margin-top: 2px; }
  .cw-bar { padding: 6px 10px; }
}
`;
injectStyle('k-career-week', CSS);

export class WeekScreen extends Screen {
  constructor(ctx, { onPlay } = {}) {
    super(ctx);
    this.onPlay = onPlay;
    this.sel = { day: [], evening: null, food: [] };
    this.selWeek = null;
    this.opts = null;
    this.spec = null;
    this.checked = false;
    this.report = null;
    this.on({
      day: (d) => this.pick('day', d.id),
      evening: (d) => this.pick('evening', d.id),
      food: (d) => this.pick('food', d.id),
      confirm: () => this.confirmWeek(),
      decide: (d) => this.decide(d),
      enter: (d) => this.enter(d),
      unenter: (d) => this.withdrawEntry(d),
      decline: (d) => this.decline(d),
      check: () => this.check(),
      play: () => this.play(),
      withdrawMatch: () => this.withdrawMatch(),
      advance: () => this.advance(),
      continue: () => { this.report = null; this.render(); },
    });
  }

  career() { return this.ctx.profile?.()?.career || null; }
  say(text, ms = 2600) { if (text) this.ctx.toast?.(esc(text), ms); }
  ask(opts) { if (typeof this.ctx.confirm === 'function') this.ctx.confirm(opts); else opts.onOk?.(); }
  save() { this.ctx.commit?.(); }
  show(inner) { this.paint(`<div class="k-screen cw">${inner}</div>`); return this; }
  planOf() { return { day: [...this.sel.day], evening: this.sel.evening, food: [...this.sel.food] }; }

  // One planWeek call: report the outcome, save, redraw.
  apply(plan) {
    const r = planWeek(this.career(), plan) || {};
    this.say(r.message || (r.ok ? '' : 'That did not work this week.'));
    this.save();
    this.render();
    return r;
  }

  render() {
    const career = this.career();
    if (!career) return this.show(note('No career in progress.', 'bad'));
    const v = careerView(career) || {};
    if (this.report) return this.show(this.header(v, false) + this.reportCard(this.report));
    if (v.retired) return this.show(this.header(v, false) + this.retiredCard(v.retired));
    const o = weekOptions(career) || {};
    this.opts = o;
    if (this.selWeek === null || !same(this.selWeek, o.week)) {
      const p = o.plan || {};
      this.sel = { day: [...(p.day || [])], evening: p.evening ?? null, food: [...(p.food || [])] };
      this.selWeek = o.week;
      this.spec = null;
      this.checked = false;
    }
    const plan = o.ok === false ? '' : o.locked ? this.lockedNote(o) : this.planSection(o);
    return this.show([
      this.header(v, true),
      o.ok === false ? note(esc(o.message || 'This week is not open for planning.'), 'bad') : '',
      this.decisionsSection(o),
      plan,
      this.fixturesSection(o),
      this.playSection(o),
    ].join(''));
  }

  header(v, withCal) {
    const rank = typeof v.rank === 'number' ? `#${fmt(v.rank)}` : esc(txt(v.rank) || '—');
    const right = stat('Money', money(v.money)) + stat('Career Level', esc(txt(v.levelText) || '—')) + stat('Rank', rank);
    const when = [
      v.name && esc(v.name),
      v.date && esc(v.date),
      v.season != null && `Season ${esc(v.season)} · Week ${esc(v.weekOfSeason ?? v.week ?? '')}`,
    ].filter(Boolean).join(' · ');
    return head(esc(v.title || 'This week'), when, right) + (withCal ? this.calendar(v) : '');
  }

  calendar(v) {
    const up = (v.upcoming || []).slice(0, 6);
    if (!up.length) return '';
    const chips = up.map((u, i) => {
      const on = u.week != null && v.week != null ? same(u.week, v.week) : i === 0;
      return `<div class="cw-chip${on ? ' on' : ''}" role="listitem"><small>${esc(u.date || '')}</small>`
        + `<b title="${esc(u.title || '')}">${esc(u.title || 'Free week')}</b></div>`;
    }).join('');
    return `<div class="cw-cal" role="list" aria-label="Coming up">${chips}</div>`;
  }

  retiredCard(r) {
    const body = paras(r?.summary) || '<p>Your playing career is over.</p>';
    return card({ title: 'Career complete', sub: 'Thanks for playing', body, cls: 'hot cw-report' });
  }

  planSection(o) {
    const s = this.sel;
    const dayMax = Math.max(1, Number(o.dayMax) || 1);
    const foodMax = Math.max(1, Number(o.foodPicks) || 1);
    const pickCard = (kind, item, on, body, sub = '') => {
      const off = item.available === false;
      const label = kind === 'evening' ? (on ? 'Chosen ✓' : 'Choose') : (on ? 'Picked ✓' : 'Pick');
      return card({
        title: esc(item.name || cap(item.id)), sub, cls: on ? 'hot' : off ? 'dim' : '',
        body: body + (off && item.reason ? `<p class="cw-why">${esc(item.reason)}</p>` : ''),
        actions: btn(label, kind, { kind: on ? 'primary' : 'ghost', data: { id: item.id }, disabled: off && !on }),
      });
    };
    const day = (o.day || []).map((a) => pickCard('day', a, has(s.day, a.id),
      (a.blurb ? `<p>${esc(a.blurb)}</p>` : '') + hintsBox(spans(a.hints)), esc(cap(a.group || '')))).join('');
    const eve = (o.evening || []).map((e) => pickCard('evening', e, s.evening != null && same(s.evening, e.id),
      hintsBox(spans(e.plus, 'up') + spans(e.minus, 'down')))).join('');
    const food = (o.food || []).map((f) => pickCard('food', f, has(s.food, f.id),
      hintsBox(spans(f.hints)), Number(f.cost) > 0 ? money(f.cost) : '')).join('');
    const saved = this.isSaved(o);
    const status = [
      `Daytime ${s.day.length}/${dayMax}`,
      s.evening != null ? 'Evening set' : 'No evening yet',
      food ? `Food ${s.food.length}/${foodMax}` : '',
    ].filter(Boolean).join(' · ');
    return sec('Daytime', `Pick up to ${dayMax}`, grid(day))
      + sec('Evening', 'Pick one', grid(eve))
      + sec('Food', `Pick up to ${foodMax}`, grid(food))
      + `<div class="cw-bar"><span>${status}${saved ? ' · <b>Plan saved</b>' : ''}</span>`
      + `${btn('Confirm week', 'confirm', { kind: 'primary' })}</div>`;
  }

  isSaved(o) {
    const p = o.plan || {}, s = this.sel;
    const eq = (a = [], b = []) => a.length === b.length && a.every((x) => has(b, x));
    return !!(p.day?.length || p.evening != null)
      && eq(s.day, p.day || []) && eq(s.food, p.food || []) && same(s.evening ?? '', p.evening ?? '');
  }

  lockedNote(o) {
    const p = o.plan || {};
    const names = (items, ids) => (ids || []).map((id) => findId(items, id)?.name).filter(Boolean);
    const picks = [...names(o.day, p.day), ...names(o.evening, p.evening != null ? [p.evening] : []), ...names(o.food, p.food)];
    return note(`Your week is under way — the plan is locked in.${picks.length ? ` <b>${picks.map((n) => esc(n)).join(' · ')}</b>` : ''}`);
  }

  decisionsSection(o) {
    const cards = (o.decisions || []).map((d) => card({
      title: esc(d.title || 'Decision'), sub: esc(cap(d.kind || '')), cls: 'hot',
      body: paras(d.text) + (d.advice ? note(esc(txt(d.advice))) : ''),
      actions: (d.choices || []).map((c) => btn(esc(c.label || cap(c.id)), 'decide',
        { kind: 'info', data: { id: d.id, choice: c.id } })).join(''),
    })).join('');
    return sec('Decisions', 'Needs an answer', grid(cards, 'wide'));
  }

  fixturesSection(o) {
    const cards = (o.fixtures || []).map((f) => this.fixtureCard(f)).join('');
    return sec('Fixtures', '', grid(cards, 'wide'));
  }

  fixtureCard(f) {
    const entered = isEntered(f);
    const open = f.status === 'entries';
    const opts = open ? (f.options || []).map((opt, oi) => {
      const p = (opt.partners || [])[0];
      const singles = opt.disc === 'singles';
      const divs = (opt.divisions || []).map((d) => (d.entered
        ? `<span class="k-pill">Entered ✓ ${esc(d.name || '')}</span>`
        : btn(`Enter ${esc(d.name || '')}`, 'enter', {
          kind: 'buy', data: { fx: f.id, opt: oi, div: d.id },
          sub: (Number(d.fee) > 0 ? money(d.fee) : 'Free') + (!singles && p != null ? ` · with ${esc(pname(p))}` : ''),
        }))).join('');
      return `<div class="cw-opt"><span>${esc(DISC[opt.disc] || cap(opt.disc))}</span>${divs || '<small>No divisions open</small>'}</div>`;
    }).join('') : '';
    const national = f.kind === 'national' && f.status !== 'done';
    const actions = (national ? btn('Decline availability', 'decline', { kind: 'danger', data: { fx: f.id } }) : '')
      + (entered && !national && f.status !== 'done' ? btn('Withdraw', 'unenter', { kind: 'danger', data: { fx: f.id } }) : '');
    return card({
      title: esc(f.name || 'Fixture'),
      sub: [f.date && esc(f.date), esc(KIND[f.kind] || cap(f.kind)), esc(STATUS[f.status] || cap(f.status))].filter(Boolean).join(' · '),
      cls: entered ? 'hot' : f.status === 'done' ? 'dim' : '',
      body: (entered ? '<p class="cw-ok">You’re entered.</p>' : '') + (opts ? `<div class="cw-divs">${opts}</div>` : ''),
      actions,
    });
  }

  playSection(o) {
    let body;
    if (this.spec) body = this.matchCard(this.spec);
    else if (this.checked) {
      body = card({
        title: 'No more matches this week', body: '<p>Your matches for this week are done. Move on when you are ready.</p>',
        actions: btn('Advance to next week', 'advance', { kind: 'primary' }),
      });
    } else {
      body = card({
        title: 'Next match',
        body: `<p>${o.locked ? 'Your week is under way. See who you play next.' : 'Checking your next match starts the week and locks in your plan.'}</p>`,
        actions: btn('Check next match', 'check', { kind: 'info' }),
      });
    }
    return sec('Play this week', '', body);
  }

  matchCard(spec) {
    const c = spec.context || {};
    const level = (n) => (typeof n === 'number' ? lv(n) : esc(n));
    const opp = (c.opponents || []).map((p) => `<span class="k-pill">${esc(p?.name || 'Opponent')}`
      + `${p?.level != null ? ` · Level ${level(p.level)}` : ''}</span>`).join('');
    const form = formatText(spec.format);
    const scout = (Array.isArray(c.scouting) ? c.scouting : [c.scouting]).map(txt).filter(Boolean);
    return card({
      title: esc(txt(spec.title) || txt(c.title) || txt(c.event) || 'Your next match'),
      sub: c.type ? esc(cap(c.type)) : '', badge: c.isFinal ? 'Final' : '', cls: 'hot',
      body: `<div class="cw-opp"><small>vs</small>${opp || '<span class="k-pill">Opponent to be confirmed</span>'}</div>`
        + (form ? row('Format', esc(form)) : '')
        + (spec.controls === 'pro' ? note('Pro controls: you run your player') : '')
        + (scout.length ? `<div class="cw-scout"><small>Scouting</small>${list(scout)}</div>` : ''),
      actions: btn('Play', 'play', { kind: 'primary' }) + btn('Withdraw', 'withdrawMatch', { kind: 'danger' }),
    });
  }

  reportCard(r) {
    const m = r.money || {};
    const lines = (m.lines || []).map((l) => row(esc(txt(l.label ?? l.text) || 'Other'),
      l.amount != null && Number.isFinite(Number(l.amount)) ? signedMoney(Number(l.amount)) : '')).join('');
    const nl = r.newsletter;
    const headline = typeof nl === 'string' ? nl : txt(nl?.headline ?? nl?.title);
    const body = [
      paras(r.body),
      list(r.results),
      m.start != null || m.end != null ? `<div class="cw-money">${row('Money', `${money(m.start)} → ${money(m.end)}`)}${lines}</div>` : '',
      list(r.messages),
      headline ? `<p class="cw-news"><small>Newsletter</small><b>${esc(headline)}</b></p>` : '',
      (r.unlocked || []).map(() => note('Something new has opened in your career.')).join(''),
      r.retired ? note('Your playing career has come to an end.') : '',
      r.next ? row('Next up', [r.next.date, r.next.title].filter(Boolean).map((t) => esc(t)).join(' · ')) : '',
    ].join('');
    return card({
      title: `Week report${r.title ? ` · ${esc(r.title)}` : ''}`, sub: esc(r.date || ''), body, cls: 'cw-report',
      actions: btn('Continue', 'continue', { kind: 'primary' }),
    });
  }

  pick(kind, raw) {
    const o = this.opts || {};
    const item = findId(o[kind], raw);
    if (!item) return;
    const s = this.sel;
    if (kind === 'evening') {
      if (item.available !== false) s.evening = item.id;
    } else {
      const max = Math.max(1, Number(kind === 'day' ? o.dayMax : o.foodPicks) || 1);
      const picks = s[kind];
      const i = picks.findIndex((x) => same(x, item.id));
      if (i >= 0) picks.splice(i, 1);
      else if (item.available !== false) { picks.push(item.id); while (picks.length > max) picks.shift(); }
    }
    this.render();
  }

  confirmWeek() {
    const r = planWeek(this.career(), this.planOf()) || {};
    if (!r.ok) this.say(r.message || 'That plan does not work.');
    else { this.say(r.message || 'Week planned.'); this.selWeek = null; }
    this.save();
    this.render();
  }

  decide(ds) {
    const d = findId(this.opts?.decisions, ds.id);
    const c = findId(d?.choices, ds.choice);
    if (d && c) this.apply({ decide: { [d.id]: c.id } });
  }

  enter(ds) {
    const f = findId(this.opts?.fixtures, ds.fx);
    const opt = f?.options?.[Number(ds.opt)];
    const d = findId(opt?.divisions, ds.div);
    if (!f || !opt || !d) return;
    const p = (opt.partners || [])[0];
    const entry = opt.disc === 'singles' ? `${f.id}:singles:${d.id}`
      : { event: f.id, disc: opt.disc, div: d.id, ...(p != null ? { partner: pid(p) } : {}) };
    this.apply({ enter: [entry] });
  }

  withdrawEntry(ds) {
    const f = findId(this.opts?.fixtures, ds.fx);
    if (f) this.ask({ title: 'Withdraw entry?', html: `Pull out of <b>${esc(f.name)}</b>?`, ok: 'Withdraw', onOk: () => this.apply({ withdraw: [f.id] }) });
  }

  decline(ds) {
    const f = findId(this.opts?.fixtures, ds.fx);
    if (f) this.ask({ title: 'Decline availability?', html: `Tell the selectors you are not available for <b>${esc(f.name)}</b>?`, ok: 'Decline', onOk: () => this.apply({ withdraw: [f.id] }) });
  }

  check() {
    const o = this.opts;
    const go = () => {
      const career = this.career();
      if (o && !o.locked && !this.isSaved(o) && (this.sel.day.length || this.sel.evening != null || this.sel.food.length)) {
        const r = planWeek(career, this.planOf()) || {};
        if (!r.ok) { this.say(r.message || 'Confirm your week plan first.'); return; }
      }
      const spec = nextMatch(career);
      this.spec = spec || null;
      this.checked = !spec;
      this.save();
      this.render();
    };
    if (o && !o.locked) this.ask({ title: 'Start your week?', html: 'This starts your week. Your plan locks in and can’t be changed after this.', ok: 'Start week', onOk: go });
    else go();
  }

  play() {
    const spec = this.spec;
    if (!spec) return;
    if (typeof this.onPlay !== 'function') { this.say('Match play is not available here.'); return; }
    this.spec = null;
    this.onPlay(spec);
  }

  withdrawMatch() {
    const spec = this.spec;
    if (!spec) return;
    this.ask({
      title: 'Withdraw from this match?', html: 'You will forfeit this match.', ok: 'Withdraw',
      onOk: () => {
        const r = skipMatch(this.career(), spec, 'withdraw');
        this.say(r?.message || (r && r.ok === false ? 'You cannot withdraw from this match.' : ''));
        this.spec = null;
        this.checked = false;
        this.save();
        this.render();
      },
    });
  }

  advance() {
    const r = advanceWeek(this.career()) || {};
    this.ctx.guide?.system(r.unlocked || []);
    if (!r.ok) { this.say(r.message || 'Finish this week first.'); this.checked = false; }
    else { this.report = r; this.spec = null; this.checked = false; this.selWeek = null; }
    this.save();
    this.render();
  }
}
