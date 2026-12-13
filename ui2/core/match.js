// The pause sheet over the live 3D match, shared by both routes (loaded after the route files, so it replaces the
// prototype's fake-match pause). Everything comes from the game: score, timeouts left, the fuel in your bag.
(() => {
  const S = PB.S, F = G.meta.fuel;
  const KEYS = [['J', 'Drive'], ['K', 'Dink'], ['L', 'Lob'], ['I', 'Drop'], ['Shift', 'Attack'], ['Arrows', 'Aim'], ['WASD', 'Move'], ['T', 'Timeout'], ['1–4', 'Refuel'], ['Esc', 'Resume']];
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  PB.sheet('pause', {
    kind: 'modal', cls: 'flpz rpz',
    render(ds = {}) {
      const m = G.match.info?.() || {}, name = (S.look?.name || 'YOU');
      const score = m.score ? `<p class="rpz-sc"><b>${esc(name)}</b> <em>${m.score.near}</em><i>:</i><em>${m.score.far}</em> <b>Opponents</b>${m.bestOf > 1 ? `<small>Games ${m.games.near}–${m.games.far}</small>` : ''}</p>` : '';
      const tl = m.timeoutsLeft;
      const fuelLeft = Math.max(0, 3 - (m.fuelUsed || 0));
      const fuel = ds.fuel ? F.FUEL_ORDER.map((id, i) => {
        const n = m.fuel?.[id] || 0, f = F.FUEL[id];
        return `<button class="rpz-f" data-act="refuel" data-v="${id}" ${n > 0 && fuelLeft > 0 ? '' : 'disabled'} title="${esc(f.blurb)}"><kbd>${i + 1}</kbd><b>${esc(f.name)}</b><small>${n} in bag</small></button>`;
      }).join('') : '';
      return `<div class="flpz-h"><small>${esc(m.title || 'Match')} · paused</small><h3>Paused</h3>${score}</div>
        <div class="rpz-b">
          ${fuel ? `<div class="rpz-fuel"><small>Refuel · ${fuelLeft} of 3 left this match</small><div>${fuel}</div></div>` : ''}
          <div class="rpz-keys"><small>Controls</small><div>${KEYS.map(([k, n]) => `<span><kbd>${k}</kbd>${n}</span>`).join('')}</div></div>
        </div>
        <div class="mact flpz-a">
          ${ds.forfeit ? K.btn(ds.kind === 'career' ? 'Retire' : 'Forfeit', { k: 'danger', size: 'sm', icon: 'flag', act: 'forfeit' }) : K.btn('Leave match', { k: 'danger', size: 'sm', act: 'quit' })}
          ${ds.kind === 'quick' ? K.btn('Restart', { k: SEC, size: 'sm', act: 'restart' }) : ''}
          ${ds.medical ? K.btn('Medical timeout', { k: SEC, size: 'sm', icon: 'medical', act: 'medical' }) : ''}
          ${ds.timeouts && tl != null ? K.btn(`Timeout · ${tl} left`, { k: SEC, size: 'sm', icon: 'clock', act: 'timeout', off: tl < 1 }) : ''}
          <span class="sp"></span>${K.btn('Resume', { k: 'pri', size: 'lg', icon: 'play', act: 'resume', primary: true })}</div>`;
    },
  });
  // number keys refuel while the sheet is open
  const prevKey = PB.onKey;
  PB.onKey = (e) => {
    if (PB.overlay?.id === 'pause' && /^Digit[1-4]$/.test(e.code)) { PB.acts.refuel({ v: F.FUEL_ORDER[+e.code.slice(5) - 1] }); PB.refreshSheet(); return false; }
    return prevKey ? prevKey(e) : undefined;
  };
})();
