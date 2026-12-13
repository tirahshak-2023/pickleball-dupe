// ROUTE B · Season: the free 30-tier track as one long strip that opens on your tier. The next reward is called out.
M_.tierReward = (r) => r.item ? { kind: 'item', g: D.GBY[r.item], label: D.GBY[r.item].name, sub: 'Look only · Legendary' } : r.ch ? { kind: 'chest', t: r.ch, label: `${D.RARITY[r.ch].n} chest`, sub: 'Opens right away' } : { kind: 'coin', label: `+${r.c} Coins`, sub: 'Coins' };
// Tier rewards pay out by themselves the moment a tier is reached (src/meta/season.js), so there is nothing to claim here.
PB.act('mjump', () => { const tr = PB.$('.mt-track'); const c = PB.$(`.mt-tr[data-t="${PB.tierOf() || 1}"]`); if (tr && c) tr.scrollTo({ left: c.offsetLeft - (tr.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); return false; });
PB.act('mscroll', ({ v }) => { const tr = PB.$('.mt-track'); if (tr) tr.scrollBy({ left: +v * 700, behavior: 'smooth' }); return false; });

M_.trCard = (r, tier) => {
  const t = r.t, rw = M_.tierReward(r), reached = t <= tier, claimed = reached, can = false, cur = t === tier, nxt = t === tier + 1;
  const need = D.tierNeed(t), pts = need - S.points;
  const art = rw.kind === 'chest' ? `<span class="mt-trart chest" style="--rc:${D.RARITY[rw.t].col}"><i class="mt-halo"></i>${K.chest(rw.t, can)}</span>` : rw.kind === 'item' ? `<span class="mt-trart">${K.gearIcon(rw.g)}</span>` : `<span class="mt-trart coin"><i class="coin-i"></i></span>`;
  const state = claimed ? `<span class="mt-tag ok">${ic('check')}Earned</span>` : `<span class="mt-tag ${nxt ? 'gold' : ''}">${ic('lock')}${nxt ? `${pts} pts to go` : `${fmt(need)} pts`}</span>`;
  const fill = reached ? 100 : nxt ? PB.pct(S.points, D.tierNeed(t - 1), need) : 0;
  return `<div class="mt-tr ${cur ? 'cur' : ''} ${can ? 'can' : ''} ${claimed ? 'done' : ''} ${nxt ? 'nxt' : ''} ${rw.kind !== 'coin' ? 'big' : ''}" data-t="${t}" style="--rc:${rw.kind === 'chest' ? D.RARITY[rw.t].col : rw.kind === 'item' ? '#ffc247' : 'rgba(255,255,255,.3)'}">
    <i class="mt-trl"><b style="width:${fill}%"></b></i>
    ${cur ? '<em class="mt-here">You are here</em>' : nxt ? '<em class="mt-here nx">Next tier</em>' : ''}
    <div class="mt-trn"><small>Tier</small><b>${t}</b></div>${art}<div class="mt-trt"><b>${esc(rw.label)}</b><small>${rw.sub}</small></div><div class="mt-tra">${state}</div></div>`;
};

PB.screen('season', {
  title: 'Season', nav: 'season',
  laws: [
    ['goal', 'The strip opens centred on your tier, the line fills toward the next tier, and the callout counts the points to the next big reward. The gradient does the motivating.'],
    ['zeigarnik', 'The next reward is named with the points still to go, so unfinished business is in plain sight.'],
    ['chunking', 'Thirty tiers become one strip you slide through, with a chest or a gift every fifth tier as a landmark. The page holds one strip and one callout, nothing else.'],
    ['similarity', 'Every coin tier looks alike and every chest looks like a chest, so you can read what a tier holds before reading a word.'],
    ['peakend', 'Tier 30 ends the strip on the legendary kit. Rewards arrive the moment a tier is reached, with no extra step.'],
    ['restorff', 'Exactly one orange action: Play to earn points.'],
  ],
  render() {
    const tier = PB.tierOf(), sv = S.seasonView || {}, nextBig = D.TRACK.find((r) => r.t > tier && (r.ch || r.item));
    const next = D.TRACK[tier] || null, ptsNext = next ? D.tierNeed(next.t) - S.points : 0;
    const nb = nextBig ? M_.tierReward(nextBig) : null;
    return `<div class="mt-wrap">
      <div class="mt-head">${K.ribbon('Season', `Season ${sv.index || 1} · free track${sv.daysLeft ? ` · ends in ${sv.daysLeft} day${sv.daysLeft === 1 ? '' : 's'}` : ''}`)}<span class="sp"></span>
        <div class="mt-tierbig">${M_.hex('#ff7a2b', tier, 92)}<div><small>Your tier</small><b><i data-cu="${S.points}">${S.points}</i><em> pts</em></b>${next ? K.bar(PB.pct(S.points, D.tierNeed(tier), D.tierNeed(tier + 1)), { cls: 'big', col: 'var(--pri)', label: `${ptsNext} to tier ${next.t}` }) : '<small>Track complete</small>'}</div></div>
      </div>
      <div class="mt-strip">
        ${nb ? `<div class="mt-callout"><i>${ic('target')}</i><div><small>Next big reward</small><b>${esc(nb.label)} at tier ${nextBig.t}</b></div><span class="mt-tag gold">${nextBig.t - tier} tier${nextBig.t - tier > 1 ? 's' : ''} away · ${fmt(D.tierNeed(nextBig.t) - S.points)} pts</span></div>` : ''}
        <span class="sp"></span>
        <button class="mt-pg" data-act="mscroll" data-v="-1" aria-label="Scroll back">${ic('back')}</button><button class="mt-pg" data-act="mjump"><span>Your tier</span></button><button class="mt-pg" data-act="mscroll" data-v="1" aria-label="Scroll forward">${ic('next')}</button>
      </div>
      <div class="mt-track scroll-keep" tabindex="-1">${D.TRACK.map((r) => M_.trCard(r, tier)).join('')}</div>
    </div>
    <div class="mt-foot">${K.btn('Play to earn points', { k: 'pri', size: 'lg', icon: 'play', act: 'hubMode', v: 'quick', primary: true })}</div>`;
  },
  after(el) {
    const tr = PB.$('.mt-track', el), tier = PB.tierOf() || 1, c = PB.$(`.mt-tr[data-t="${tier}"]`, el);
    if (!tr) return;
    const centre = () => { tr.scrollLeft = c.offsetLeft - (tr.clientWidth - c.offsetWidth) / 2; };
    if (el.classList.contains('fresh') || M_.trackX == null) centre(); else tr.scrollLeft = M_.trackX;
    tr.addEventListener('scroll', () => { M_.trackX = tr.scrollLeft; });
    tr.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tr.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    M_.count(el);
  },
});
