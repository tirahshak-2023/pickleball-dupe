// Career "Academy" and "Auctions" tabs. Academy: facilities, places, students
// (how each is doing, who is ready), applicants and the weekly focus. Auctions
// (a demo: the other bidders are computer-run): lots with value, current bid
// and time left, then join / bid / drop out / claim, and the clubs owned.
// Every action is one planWeek call ({ academy } or { auction }); anything that
// spends Career money or cannot be undone asks for a second press.
import { Screen, btn, card, esc, head, empty, note, row, money, lv } from '../kit.js';
import { careerView } from '../../career/index.js';
import { careerPeopleStyle, runPlan, msgLine, pill, words, listOf } from './life-people.js';

const FACILITIES = { courts: 'Courts', gym: 'Gym', recovery: 'Recovery room', video: 'Video room', residence: 'Residence' };
const FAC_WORDS = ['Not built', 'Basic', 'Good', 'Top class'];
const FOCUS = [['balanced', 'Balanced week'], ['technique', 'Technique'], ['fitness', 'Fitness'], ['match-play', 'Match play'], ['mental', 'Mental skills'], ['rest', 'Rest week']];
const STYLES = { allround: 'All-rounder', banger: 'Power hitter', dinker: 'Soft game', lobber: 'Lobber', counter: 'Counter-puncher' };
// mirrors of ACADEMY / AUCTION in career/academy.js and career/auctions.js (display only; the modules decide)
const FAC_MAX = 3, MAX_SLOTS = 24, MIN_STEP = 1000, STEP_SHARE = 0.04, OPENING_SHARE = 0.4, MAX_ROUNDS = 40, ROUNDS_A_WEEK = 4;

const round100 = (x) => Math.round(x / 100) * 100;
const section = (title, body) => `<section class="kp-sec"><h3>${title}</h3>${body}</section>`;
const styleWord = (s) => STYLES[s] || words(s);

// Shared by both tabs: the last outcome and a two-press confirm.
class LifeTab extends Screen {
  constructor(ctx) {
    super(ctx);
    careerPeopleStyle();
    this.msg = '';
    this.bad = false;
    this.confirm = null;
    this.on({ 'life-cancel': () => { this.confirm = null; this.render(); } });
  }

  view() { const c = this.ctx.profile?.()?.career || null; return c ? careerView(c) : null; }

  confirmOr(key, fn) {
    if (this.confirm === key) { this.confirm = null; fn(); return; }
    this.confirm = key;
    this.msg = '';
    this.render();
  }

  // A button that turns into Confirm / Cancel after the first press.
  ask(key, label, act, { data = {}, kind = 'plain', sub = '', disabled = false } = {}) {
    if (this.confirm !== key) return btn(label, act, { kind, data, sub, disabled });
    return btn('Confirm', act, { kind: 'buy', data, sub: sub || label }) + btn('Cancel', 'life-cancel', { kind: 'ghost', data: { id: 'cancel' } });
  }

  frame(cls, title, sub, body) {
    this.paint(`<div class="kp ${cls}">${head(title, sub)}${msgLine(this.msg, this.bad)}${body}</div>`);
  }
}

// ---------------------------------------------------------------- academy
function doing(s) {
  if (typeof s.progress === 'string') return s.progress;
  if (s.injuryWeeks > 0) return `Injured: back in about ${s.injuryWeeks} week${s.injuryWeeks === 1 ? '' : 's'}`;
  if (s.fatigue >= 60) return 'Tired: needs a lighter week';
  if (s.morale < 40) return 'Low on confidence';
  if ((s.weeks || 0) < 4) return 'Settling in';
  return s.morale >= 70 ? 'Thriving' : 'Steady progress';
}

const repWords = (r) => (r >= 80 ? 'Famous' : r >= 50 ? 'Respected' : r >= 20 ? 'Known locally' : 'Just starting out');

export class AcademyTab extends LifeTab {
  constructor(ctx) {
    super(ctx);
    const name = (id) => FACILITIES[id] || words(id);
    this.on({
      'ac-focus': (d) => runPlan(this, { academy: { focus: d.id } }, `This week's focus: ${(FOCUS.find(([id]) => id === d.id) || [, words(d.id)])[1]}.`),
      'ac-upgrade': (d) => this.confirmOr(`up:${d.id}`, () => runPlan(this, { academy: { upgrade: d.id } }, `${name(d.id)} upgraded.`)),
      'ac-slot': () => this.confirmOr('slot', () => runPlan(this, { academy: { addSlot: true } }, 'A new place is ready.')),
      'ac-admit': (d) => runPlan(this, { academy: { admit: d.id } }, 'Welcome to the academy.'),
      'ac-release': (d) => this.confirmOr(`rel:${d.id}`, () => runPlan(this, { academy: { release: d.id } }, 'The student has left the academy.')),
      'ac-graduate': (d) => runPlan(this, { academy: { graduate: d.id } }, 'They have joined your team.'),
    });
  }

  render() {
    if (!this.root) return;
    const view = this.view();
    const a = view?.academy || null;
    if (!a) { this.frame('kp-academy', 'Academy', '', empty('Nothing here yet.')); return; }
    const students = listOf(a.students) || [];
    const applicants = listOf(a.applicants) || [];
    const slots = Number(a.slots) || 0;
    const full = students.length >= slots;
    const parts = [];
    parts.push(`<div class="kp-card-row">${pill(`You have ${money(view.money)}`)}${pill(esc(repWords(Number(a.reputation) || 0)))}${pill(`${students.length} of ${slots} places used`)}</div>`);
    parts.push(section('Weekly focus', `<div class="kp-card-row">${FOCUS.map(([id, label]) => btn(label, 'ac-focus', { kind: a.focus === id ? 'info' : 'ghost', data: { id } }).replace('<button ', `<button aria-pressed="${a.focus === id}" `)).join('')}</div>`));
    const fac = Object.entries(a.facilities || {}).map(([id, lvl]) => {
      const n = Number(lvl) || 0;
      const top = n >= FAC_MAX;
      return card({ title: esc(FACILITIES[id] || words(id)), sub: FAC_WORDS[n] || `Level ${n}`, actions: top ? btn('Fully built', 'ac-upgrade', { disabled: true, data: { id } }) : this.ask(`up:${id}`, 'Upgrade', 'ac-upgrade', { data: { id }, sub: 'Costs Career money' }) });
    }).join('');
    if (fac) parts.push(section('Facilities', `<div class="k-grid">${fac}</div>`));
    parts.push(section('Places', `<div class="kp-card-row">${slots >= MAX_SLOTS ? btn('No more places', 'ac-slot', { disabled: true, data: { id: 'slot' } }) : this.ask('slot', 'Add a place', 'ac-slot', { data: { id: 'slot' }, sub: 'Costs Career money' })}</div>`));
    const st = students.map((s) => card({
      title: esc(s.name), sub: `Age ${Math.floor(Number(s.age) || 0)} · Level ${lv(s.level)} · ${esc(styleWord(s.style))}`,
      body: `<div class="kp-tags">${pill(esc(doing(s)))}${s.ready ? pill('Ready to join your team', 'kp-ready') : ''}</div>`,
      actions: (s.ready ? btn('Bring into your team', 'ac-graduate', { kind: 'primary', data: { id: s.id } }) : '') + this.ask(`rel:${s.id}`, 'Release', 'ac-release', { kind: 'ghost', data: { id: s.id } }),
      cls: s.ready ? 'hot' : '',
    })).join('');
    parts.push(section('Students', st ? `<div class="k-grid wide">${st}</div>` : empty('No students yet. Admit an applicant below.')));
    const ap = applicants.map((s) => card({
      title: esc(s.name), sub: `Age ${Math.floor(Number(s.age) || 0)} · Level ${lv(s.level)} · ${esc(styleWord(s.style))}`,
      actions: btn('Admit', 'ac-admit', { kind: 'primary', data: { id: s.id }, disabled: full, sub: full ? 'No free place' : '' }),
    })).join('');
    if (ap) parts.push(section('Applicants', `<div class="k-grid">${ap}</div>`));
    const grads = listOf(a.graduates) || [];
    if (grads.length) parts.push(section('Graduates', grads.slice(-5).map((g) => row(esc(g.name), `Week ${esc(g.week)}`)).join('')));
    this.frame('kp-academy', esc(a.name || 'Academy'), 'Young players you train, and the place they train in.', parts.join(''));
  }
}

// ---------------------------------------------------------------- auctions
const stepOf = (lot) => Math.max(MIN_STEP, round100((Number(lot.value) || 0) * STEP_SHARE));
const minBidOf = (lot) => (lot.leader ? (Number(lot.price) || 0) + stepOf(lot) : round100((Number(lot.value) || 0) * OPENING_SHARE));
const fansWord = (f) => (f >= 0.7 ? 'Big following' : f >= 0.4 ? 'Steady crowd' : 'Small crowd');

export class AuctionsTab extends LifeTab {
  constructor(ctx) {
    super(ctx);
    this.bids = {};
    this.on({
      'au-join': (d) => runPlan(this, { auction: { join: d.id } }, 'You have joined the bidding.'),
      'au-less': (d) => this.step(d.id, -1),
      'au-more': (d) => this.step(d.id, 1),
      'au-bid': (d) => {
        const lot = this.lot(d.id);
        if (!lot) return;
        const amount = this.amountFor(lot);
        delete this.bids[d.id];
        runPlan(this, { auction: { bid: d.id, amount } }, `You bid ${money(amount)}.`);
      },
      'au-drop': (d) => this.confirmOr(`drop:${d.id}`, () => runPlan(this, { auction: { drop: d.id } }, 'You have left the bidding.')),
      'au-claim': (d) => this.confirmOr(`claim:${d.id}`, () => runPlan(this, { auction: { claim: d.id } }, 'The club is yours.')),
    });
  }

  lot(id) { return (listOf(this.view()?.auctions?.lots) || []).find((l) => l.id === id) || null; }
  amountFor(lot) { return Math.max(minBidOf(lot), this.bids[lot.id] || 0); }
  step(id, dir) {
    const lot = this.lot(id);
    if (!lot) return;
    this.bids[id] = Math.max(minBidOf(lot), this.amountFor(lot) + dir * stepOf(lot));
    this.render();
  }

  lotCard(lot) {
    const me = lot.bidders?.me || null;
    const mine = lot.leader === 'me';
    const open = lot.status === 'open';
    const left = Math.max(1, Math.ceil((MAX_ROUNDS - (Number(lot.round) || 0)) / ROUNDS_A_WEEK));
    const body = row('Club Level', Number.isFinite(lot.level) ? lv(lot.level) : '—') + row('Value', money(lot.value))
      + row('Current bid', lot.price > 0 ? `${money(lot.price)}${mine ? ' (yours)' : ''}` : 'No bids yet')
      + row('Time left', open ? `Ends after a round with no new bid; at most ${left} week${left === 1 ? '' : 's'}` : words(lot.status));
    let actions = '';
    if (open && !me) actions = btn('Join', 'au-join', { kind: 'info', data: { id: lot.id } });
    else if (open && !me.active) actions = pill('You dropped out');
    else if (open && mine) actions = pill('You have the highest bid') + this.ask(`drop:${lot.id}`, 'Drop out', 'au-drop', { kind: 'ghost', data: { id: lot.id } });
    else if (open) {
      const amt = this.amountFor(lot);
      actions = `<div class="kp-step">${btn('−', 'au-less', { data: { id: lot.id }, title: 'Lower the bid', disabled: amt <= minBidOf(lot) })}<output aria-live="polite">${money(amt)}</output>${btn('+', 'au-more', { data: { id: lot.id }, title: 'Raise the bid' })}</div>`
        + btn('Bid', 'au-bid', { kind: 'buy', data: { id: lot.id }, sub: money(amt) }) + this.ask(`drop:${lot.id}`, 'Drop out', 'au-drop', { kind: 'ghost', data: { id: lot.id } });
    } else if (lot.status === 'sold' && mine) actions = this.ask(`claim:${lot.id}`, 'Claim', 'au-claim', { kind: 'primary', data: { id: lot.id }, sub: `Pay ${money(lot.price)}` });
    return card({ title: esc(lot.name || 'Club'), sub: open ? 'Bidding open' : mine ? 'You won' : words(lot.status), body, actions, cls: mine ? 'hot' : '' });
  }

  render() {
    if (!this.root) return;
    const view = this.view();
    const au = view?.auctions || null;
    if (!au) { this.frame('kp-auctions', 'Club auctions', '', empty('Nothing here yet.')); return; }
    const lots = (listOf(au.lots) || []).filter((l) => l.status === 'open' || (l.status === 'sold' && l.leader === 'me'));
    const owned = listOf(au.owned) || [];
    const hist = (listOf(au.history) || []).slice(-3).reverse();
    const parts = [];
    if (au.label || au.demo) parts.push(note(esc(au.label || 'Demo: the other bidders are computer-run.')));
    parts.push(`<div class="kp-card-row">${pill(`You have ${money(view.money)}`)}</div>`);
    parts.push(section('Clubs for sale', lots.length ? `<div class="k-grid wide">${lots.map((l) => this.lotCard(l)).join('')}</div>` : empty('No clubs are for sale right now.')));
    if (owned.length) parts.push(section('Your clubs', `<div class="k-grid">${owned.map((o) => card({ title: esc(o.name), sub: `Bought in week ${esc(o.since)} for ${money(o.paid)}`, body: row('Value', money(o.value)) + row('Balance', money(o.balance)) + row('Fans', fansWord(Number(o.fans) || 0)) })).join('')}</div>`));
    if (hist.length) parts.push(section('Recent sales', hist.map((h) => row(esc(h.name), h.status === 'sold' ? `${money(h.price)} to ${h.winner?.kind === 'user' ? 'you' : esc(h.winner?.name || 'a bidder')}` : 'Not sold')).join('')));
    this.frame('kp-auctions', 'Club auctions', 'Bid for clubs, then run the ones you win.', parts.join(''));
  }
}
