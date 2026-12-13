// Career "Body" tab: how the athlete feels (words and bars, never the hidden
// numbers), injuries with their rehab stage and what helps or hurts, the
// physio's certificate, and a one-off assessment when there is no physio.
import { Screen, btn, card, esc, note } from '../kit.js';
import { careerView, weekOptions } from '../../career/index.js';
// careerView().body has no certificate or rehab plan yet: read them (pure,
// read-only) from the life adapter until index.js exposes them.
import { assess, returnStage } from '../../career/life-adapter.js';
import { lifeCareer, section, nothing, cash, cap, plain, chips, meter, confirmAction, runPlan } from './life-common.js';

const FRESH = ['exhausted', 'tired', 'fine', 'fresh'];
const FIT = ['poor', 'below par', 'normal', 'good', 'excellent'];
const MORALE = ['low', 'flat', 'good', 'high'];

export const CERT = {
  fit: { label: 'Fit to play', cls: 'fit' },
  restricted: { label: 'Fit with restrictions', cls: 'restricted' },
  unfit: { label: 'Unfit to play', cls: 'unfit' },
};
const BY = {
  physio: 'Signed by your physio.',
  'visiting physio': 'Signed by a visiting physio.',
  self: 'How you feel yourself. Nobody qualified has signed it.',
};
const RULES = { 'one-match-a-day': 'One match a day', strapping: 'Strapping', 'lighter-week': 'A lighter week', 'rest-week': 'A rest week' };
const WORDS = {
  rest: 'rest', diet: 'good food', sleep: 'sleep', massage: 'massage', physio: 'physio sessions', yoga: 'yoga', weights: 'weights',
  'heavy-weights': 'heavy weights', strength: 'strength work', 'low-impact': 'low-impact work', 'diet-plan': 'a diet plan',
  'ball-machine': 'ball machine', footwork: 'footwork', 'practice-sets': 'practice sets', 'physio-clearance': "a physio's clearance",
  drills: 'drills', party: 'parties', 'late-night': 'late nights', match: 'competitive matches',
};
const word = (id) => esc(WORDS[id] || plain(id));

function extras(career, body) {
  const certificate = body.certificate && typeof body.certificate === 'object' ? body.certificate : assess(career);
  const rs = body.rehab !== undefined ? body.rehab : returnStage(career);
  const list = Array.isArray(rs) ? rs : rs?.all || [];
  return { certificate, rehab: Object.fromEntries(list.map((r) => [r.id, r])) };
}

export class BodyTab extends Screen {
  constructor(ctx) {
    super(ctx);
    this.booked = null; // { week, a }: the visiting physio's certificate this week
    this.on({ 'body-assess': () => this.book() });
  }

  book() {
    const career = lifeCareer(this.ctx);
    const fee = career ? weekOptions(career).assessment?.fee : undefined;
    if (!Number.isFinite(fee)) return;
    confirmAction(this.ctx, {
      title: 'Book a physio assessment?',
      html: `<p>A visiting physio checks you over once for ${cash(fee)}. You have ${cash(careerView(career).money)}.</p><p>They can clear an injury that has fully healed.</p>`,
      ok: `Book · ${cash(fee)}`,
    }, () => runPlan(this, { assessment: true }, (res) => {
      const a = res.results.find((r) => r.kind === 'assessment')?.assessment;
      if (!a) return 'Assessment booked.';
      this.booked = { week: career.week, a };
      return `The visiting physio says: ${CERT[a.certificate]?.label || 'checked'}.`;
    }));
  }

  injury(i, r) {
    const niggle = i.grade === 'niggle';
    const stage = niggle ? 'A niggle: you can play, but look after it.' : `Rehab stage ${i.stage}: ${esc(i.stageName || r?.name || '')}`;
    const body = `<p class="cl-effect">${stage}</p>`
      + (r && !niggle ? `<i class="k-bar" role="img" aria-label="Progress through this stage"><i style="width:${Math.round(Math.max(0, Math.min(1, r.progress || 0)) * 100)}%"></i></i>` : '')
      + (r?.helps?.length ? `<div>What helps: ${chips(r.helps.map(word), 'up')}</div>` : niggle ? '<div>What helps: <span class="cl-chips"><span class="cl-chip up">rest</span><span class="cl-chip up">a lighter week</span></span></div>' : '')
      + (r?.hurts?.length ? `<div>What hurts: ${chips(r.hurts.map(word), 'dn')}</div>` : '');
    return card({ title: esc(i.dx || cap(plain(i.region))), sub: `${esc(cap(plain(i.region)))} · ${esc(cap(i.grade))}`, body, cls: niggle ? '' : 'bad' });
  }

  certificate(c) {
    if (!c) return nothing();
    const k = CERT[c.certificate] || CERT.fit;
    const rules = (c.restrictions || []).map((x) => esc(RULES[x] || cap(plain(x))));
    const body = `<div class="cl-cert ${k.cls}">${k.label}</div><p class="cl-effect">${BY[c.by] || ''}</p>`
      + (rules.length ? `<div>Restrictions: ${chips(rules)}</div>` : '')
      + (c.notes?.length ? `<ul class="cl-notes">${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '');
    return card({ title: 'Fitness certificate', sub: 'Can you play this week?', body, cls: k.cls === 'fit' ? '' : k.cls === 'unfit' ? 'bad' : 'hot' });
  }

  render() {
    if (!this.root) return;
    const career = lifeCareer(this.ctx);
    const view = career ? careerView(career) : null;
    if (!view) { this.paint(`<div class="cl-life">${section('Body')}${nothing()}</div>`); return; }
    const b = view.body || {};
    const open = (view.unlocked || []).includes('body');
    const meters = [
      meter('Freshness', b.freshness, FRESH, 'How rested you are. Hard weeks and matches tire you out.'),
      open && meter('Fitness', b.fitness, FIT, 'Your stamina: how long you last at full pace.'),
      open && meter('Morale', b.morale, MORALE, 'How you feel about your game.'),
      open && b.form && meter('Form', b.form, null, 'How your recent play has gone.'),
    ].filter(Boolean).join('');
    let html = section('Condition', 'How your body feels this week') + `<div class="cl-meters">${meters || nothing()}</div>`;
    if (!open) { this.paint(`<div class="cl-life">${html}</div>`); return; }
    if (b.careerOver) html += note(`Your playing career is over: ${esc(b.careerOver.reason || 'your body cannot take any more')}.`, 'bad');
    const x = extras(career, b);
    const inj = b.injuries || [];
    html += section('Injuries', inj.length ? 'Follow the rehab stage to get back sooner' : '')
      + (inj.length ? `<div class="k-grid wide">${inj.map((i) => this.injury(i, x.rehab[i.id])).join('')}</div>` : nothing('No injuries right now.'));
    const booked = this.booked && this.booked.week === view.week ? { ...this.booked.a, by: 'visiting physio' } : null;
    const opts = weekOptions(career);
    const fee = opts.assessment?.fee;
    const book = Number.isFinite(fee) ? card({
      title: 'Physio assessment', sub: 'You have no physio on your team',
      body: '<p class="cl-effect">A visiting physio checks you over once. They can clear an injury that has fully healed, so you can play again.</p>',
      actions: btn('Book assessment', 'body-assess', { kind: 'buy', sub: `${cash(fee)} fee`, disabled: !!opts.retired }),
    }) : '';
    html += section('Physio') + `<div class="k-grid wide">${this.certificate(booked || x.certificate)}${book}</div>`;
    this.paint(`<div class="cl-life">${html}</div>`);
  }
}
