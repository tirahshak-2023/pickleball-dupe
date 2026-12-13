// ROUTE B · Chest reveal: a sleek crate under a shaft of light. Drop, shake, burst, then coins and the item. Click anywhere to fast-forward.
function F_skipChest() { const r = PB.$('.flc2'); if (r && !r.classList.contains('skip')) { r.classList.add('skip'); PB.$$('.flc2 b[data-to]', r).forEach((b) => { b.textContent = b.dataset.to; }); } }
PB.screen('chest', {
  title: 'Chest', chrome: false, wash: 'flsw', bg: null,
  esc: () => PB.back(),
  laws: [
    ['peakend', 'The chest is a peak moment: a drop, a shake that builds, a burst of light and then the reward. It ends on one button, Claim.'],
    ['doherty', 'The crate reacts within a few hundred milliseconds and the whole reveal is about two and a half seconds. Click anywhere or press Enter to skip ahead.'],
    ['working', 'The card shows what the item is, its rarity, slot, tier and what it does, so the player does not need to open the Locker to find out.'],
    ['mental', 'Rarity is told by colour and by name, and "Look only" is stated in words, so gear is never mistaken for a stat purchase.'],
    ['restorff', 'Everything is dark and quiet except the rarity colour and the orange Claim, so the reward is the thing that stands out.'],
  ],
  render() {
    const L = S.loot, r = D.RARITY[L.t] || { n: 'Free', col: '#38d98a' }, g = L.item ? D.GBY[L.item] : null;
    const gr = g ? D.RARITY[g.rar] : null;
    return `<div class="flc2" style="--rc:${r.col}">
      <div class="shaft"></div><div class="bgl"></div>
      <div class="flc2-hd"><small>${esc(r.n)} chest</small></div>
      <div class="flc2-stage"><i class="rays"></i><i class="burst"></i><i class="floor"></i>
        <div class="fl-crate"><div class="cl">${K.chest(L.t)}</div><div class="op">${K.chest(L.t, true)}</div></div>
        <div class="coins"><i class="coin-i"></i><span>+<b data-to="${L.coins}">0</b></span><small>Coins</small></div>
        ${Array.from({ length: 14 }, (_, i) => `<i class="pc" style="--a:${i * 25.7}deg;--d:${180 + (i % 4) * 40}px;--t:${i * 18}ms"></i>`).join('')}
      </div>
      <div class="flc2-card ${g ? '' : 'none'}">${g ? `<div class="hd2" style="--gc:${gr.col}"><span class="gi">${K.gearIcon(g)}</span><span class="nm"><small>New item</small><b>${esc(g.name)}</b><span>${K.rarity(g.rar)}<em>${esc(D.SLOTS[g.slot])} · Tier ${g.tier}</em></span></span></div>
          <div class="fx"><small>Effect</small><b>${esc(g.fx)}</b></div><p>${ic('info')}<span>Look-only items never change your stats. Gear effects are small and capped by your arena.</span></p>`
        : `<div class="hd2"><span class="nm"><small>No new item</small><b>Coins this time</b></span></div><p>${ic('info')}<span>Your Coins are added to your balance. Coins never buy Level or skill.</span></p>`}</div>
      <div class="flc2-act">${K.btn('Claim', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true })}</div>
      <div class="flc2-skip">Click anywhere to skip</div>
    </div>`;
  },
  after() {
    PB.sfx('chest');
    PB.after(1500, () => PB.sfx('perfect'));
    const L = S.loot;
    PB.after(1550, () => { const b = PB.$('.flc2 .coins b'); if (b && !b.closest('.skip')) PB.countUp(b, L.coins, 900); });
    const root = PB.$('.flc2'); if (root) root.addEventListener('click', (e) => { if (!e.target.closest('button')) F_skipChest(); });
  },
});
