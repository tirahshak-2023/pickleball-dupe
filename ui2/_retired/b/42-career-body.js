// ROUTE B · Career tab: Body. Condition bands, the 6-stage "road to recovery", the physio certificate, hints.
// Hidden numbers are shown as bands only. Body-language signals are not advice.
const C_condRow = (label, icon, v, bands, cols, note) => {
  const i = Math.min(bands.length - 1, Math.floor(PB.clamp(v, 0, 99.9) / (100 / bands.length)));
  return `<div class="cr-cd"><span class="l">${label}</span>${C_seg(v, { n: 10, col: cols[Math.min(cols.length - 1, i)] })}<b>${bands[i]}</b>${note ? `<em>${note}</em>` : ''}</div>`;
};

C_PAGE.body = (c) => {
  const b = c.body, inj = C_inj(c), cert = b.cert, stg = inj ? inj.stage : 7;
  const risk = PB.clamp(b.load * 0.4 + (inj ? (7 - inj.stage) * 6 : 0), 0, 100), rec = PB.clamp(100 - b.load * 0.75 + (c.eve === 'early' ? 10 : 0), 0, 100);
  const track = C_STAGES.map((s, i) => {
    const n = i + 1, st = !inj || n < stg ? 'done' : n === stg ? 'now' : 'next';
    return `<div class="cr-sg ${st}"><b class="num">${n}</b><span>${s.n}</span><em>${st === 'now' ? 'You are here' : st === 'done' ? 'Done' : 'Ahead'}</em></div>`;
  }).join('');
  const sNow = C_stage(c);
  const certs = [['fit', 'Fit', 'check'], ['restrictions', 'Fit with restrictions', 'info'], ['unfit', 'Unfit', 'x']];
  const certHelp = { fit: 'No limits on club, league or national matches.', restrictions: 'Sprints and long rallies are limited. Management has the final say.', unfit: 'Opens only: playing Unfit makes the injury worse and longer.' }[cert];
  const certRow = `<div class="cr-cert2"><small>Physio certificate</small><div class="cr-cs">${certs.map(([id, l, i]) => `<div class="cr-cc ${id} ${cert === id ? 'on' : ''}">${ic(i)}<b>${l}</b>${cert === id ? ic('check') : ''}</div>`).join('')}</div><p>${certHelp}${c.hired.has('physio') ? '' : ' No physio on your team: a one-off assessment costs a fee.'}</p></div>`;
  const road = inj ? `<section class="panel cr-road"><header><h3>Road to recovery</h3><span class="aside"><span class="cr-tag bad">${esc(inj.region)}</span> ${esc(inj.grade)} · never bought off</span></header><div class="pbody">
      <div class="cr-track">${track}</div>
      <div class="cr-sd">
        <div><small>${ic('check')}Helps this stage</small><p>${esc(sNow.help)}</p></div>
        <div class="bad"><small>${ic('x')}Sends you back</small><p>${esc(sNow.bad)}</p></div>
        <div><small>${ic('user')}Speeds it up</small><p>${esc(sNow.staff)}${c.hired.has('physio') ? '' : ' (not hired)'}</p></div>
      </div>${certRow}</div></section>`
    : `<section class="panel cr-road"><header><h3>Road to recovery</h3><span class="aside"><span class="cr-tag ok">No injury</span></span></header><div class="pbody"><div class="cr-track">${track}</div><p class="cr-clear">${ic('check')}<span>${c.cleared ? `Your ${esc(c.cleared.toLowerCase())} is cleared. The physio signed you off at Stage 6.` : 'You are fit and healthy.'} Rest still matters: grinding without it leads to burnout and injury.</span></p>${certRow}</div></section>`;
  const food = D.FOODS.find((f) => f[0] === c.food), sig = inj ? `Favouring the ${inj.region.toLowerCase()} late in rallies.` : 'Moving freely on every shot.';
  const cond = `<section class="panel cr-cond"><header><h3>Condition</h3><span class="aside">Bands, not numbers</span></header><div class="pbody">
      ${C_condRow('Stamina', 'bolt', b.stamina, ['Empty', 'Low', 'Fair', 'Strong', 'Peak'], ['var(--bad)', 'var(--gold)', 'var(--gold)', 'var(--cy)', 'var(--cy)'])}
      ${C_condRow('Load', 'dumbbell', b.load, ['Light', 'Moderate', 'Heavy', 'Red zone'], ['var(--cy)', 'var(--cy)', 'var(--gold)', 'var(--bad)'])}
      ${C_condRow('Recovery', 'heart', rec, ['Poor', 'Fair', 'Good', 'Excellent'], ['var(--bad)', 'var(--gold)', 'var(--cy)', 'var(--cy)'])}
      ${C_condRow('Mood', 'star', b.mood, ['Low', 'Flat', 'Settled', 'Good', 'Buzzing'], ['var(--bad)', 'var(--gold)', 'var(--cy)', 'var(--cy)', 'var(--cy)'])}
      ${C_condRow('Injury risk', 'info', risk, ['Low', 'Raised', 'High', 'Very high'], ['var(--cy)', 'var(--gold)', 'var(--bad)', 'var(--bad)'])}
      <div class="cr-hl"><small>Hints, never rules</small><p>Light and clean food helps (your plan: ${esc(food[1])}). Early nights recover best.</p><p class="sig"><b>Signal, not advice:</b> ${esc(sig)} Your physio decides.</p></div>
    </div></section>`;
  return `<div class="cr-bd2">${road}${cond}</div>`;
};
