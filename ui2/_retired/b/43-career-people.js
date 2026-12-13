// ROUTE B · Career tabs: Team (staff) and Analyst (scouting, game plan, the mirror).
const C_PLANS = [['backhand', 'Target the backhand', 0], ['low', 'Keep it low', 1], ['slice', 'Keep slicing', 2], ['corners', 'Run them corner to corner', 3], ['lob', 'Keep lobbing', null]];
const C_staffFace = (s) => `<span class="cr-pf">${PB.face(s[4])}</span>`;

C_TAB.team = (c) => {
  const hired = D.STAFF.filter((s) => c.hired.has(s[0])), cost = hired.reduce((n, s) => n + s[3], 0);
  const club = D.CLUBS.find((x) => x.n === c.club), pay = club ? +club.pay.replace(/[^\d]/g, '') : 0;
  const card = (s) => {
    const on = c.hired.has(s[0]), rec = s[0] === 'analyst' && !on;
    return `<div class="cr-sc ${on ? 'on' : ''} ${rec ? 'rec' : ''}"><div class="tp">${C_staffFace(s)}<span><b>${s[1]}</b><em>${esc(s[2])}</em></span></div>
      <div class="foot"><span class="cost"><b class="num">$${s[3]}</b> / wk</span>${on ? C_tag('Hired', 'ok') + K.btn('Let go', { k: 'ghost', size: 'sm', act: 'cr_firecfm', d: { id: s[0] } }) : (rec ? C_tag('Needed for scouting', 'gold') : '') + K.btn('Hire', { k: 'sec', size: 'sm', act: 'cr_hire', d: { id: s[0] }, off: c.money < s[3] })}</div></div>`;
  };
  const cs = [['anna-lindqvist', 'Owner and manager', 'Selection, contracts, the final say'], ['sam-carter', 'Club coach', 'Runs squad sessions and the team plan'], ['diego-ramos', 'Club physio', c.hired.has('analyst') && c.hired.has('physio') ? 'Shares data with your analyst: injury reads gain confidence' : 'Shares data once you also have an analyst']];
  return `<div class="cr-tm"><div class="cr-tsum"><div><small>Personal team</small><b class="num">${hired.length} of ${D.STAFF.length}</b></div><div><small>Weekly staff cost</small><b class="num">${C_money(cost)}</b></div><div><small>Club pay</small><b class="num">+${C_money(pay)}</b></div><div class="note">${ic('info')}<span>Demo: computer-run staff. In the full game, real people fill these seats.</span></div></div>
    <div class="cr-sgrid">${D.STAFF.map(card).join('')}</div>
    <section class="cr-cstaff"><small>Club staff · come with ${esc(c.club)}</small>${cs.map(([id, r, e]) => `<div class="cr-cs2"><span class="cr-pf sm">${PB.face(id)}</span><span><b>${r}<i>${esc(D.RV[id].name)}</i></b><em>${esc(e)}</em></span></div>`).join('')}</section></div>`;
};

// ---- Analyst: every claim carries a sample size and a confidence; no data, no claim ----------------------------------------------
const C_conf = (p) => (p >= 70 ? ['High', 'var(--cy)', 'ok'] : p >= 50 ? ['Medium', 'var(--gold)', 'gold'] : ['Low', 'var(--mute)', 'mute']);
C_TAB.analyst = (c) => {
  const has = c.hired.has('analyst'), phys = c.hired.has('physio') && has, jake = D.CREW.members.find((m) => m.id === 'jake-hollis');
  const F = [
    { k: 'Weaker side', v: 'Backhand', p: 72, n: 14 }, { k: 'Weaker height', v: 'Low balls', p: 61, n: 11 },
    { k: 'Errors by shot', v: 'Slices into the net', p: 54, n: 9 }, { k: 'Under pressure', v: 'Tires after long rallies', p: 48, n: 7 },
    { k: 'Injury read', v: 'Possible niggle, right shoulder', p: phys ? 48 : 38, n: 5, note: phys ? 'Shared with your physio: +10' : 'Inferred from play. Never announced.' },
    { k: 'Net play', v: null, n: 3 },
  ];
  const row = (f, i) => {
    if (!has && i > 0) return `<div class="cr-fd lock"><span class="k">${f.k}</span><b>${ic('lock')}Needs an analyst</b></div>`;
    if (f.v === null) return `<div class="cr-fd none"><span class="k">${f.k}</span><b>No claim</b><em>Only ${f.n} matches recorded. Not enough to say anything.</em></div>`;
    const p = !has ? 41 : f.p, n = !has ? 3 : f.n, [lv, col, tg] = C_conf(p);
    return `<div class="cr-fd"><span class="k">${f.k}</span><b>${esc(has ? f.v : 'Backhand')}</b>${C_seg(p, { n: 10, col })}<span class="cf"><u>${C_tag(lv, tg)}</u><em>${p}% · ${n} matches</em></span>${f.note ? `<i class="nt">${esc(f.note)}</i>` : ''}</div>`;
  };
  const left = `<section class="panel cr-scout"><header><h3>Scouting report</h3><span class="aside">Saltport Open · round of 16</span></header><div class="pbody">
      <div class="cr-sct"><span class="cr-pf">${PB.face('jake-hollis')}</span><span><b>Jake Hollis</b><em>Level ${jake.level.toFixed(1)} · ${esc(D.RV['jake-hollis'].style)} style · ${esc(D.RV['jake-hollis'].from)}</em></span>
        <span class="src">${has ? `Built from his last <b>14</b> recorded matches. Older matches count less if he changes style.` : `<b>No analyst.</b> Coach Ben has only <b>3</b> recorded matches, so the read is thin.`}</span></div>
      ${F.map(row).join('')}</div></section>`;
  const plan = C_PLANS.map(([id, n, fi]) => {
    const f = fi !== null ? F[fi] : null, on = c.plan === id;
    return `<button class="cr-pl ${on ? 'on' : ''}" data-act="cplanpick" data-v="${id}" aria-pressed="${on}"><i>${on ? ic('check') : ic('target')}</i><b>${n}</b><em>${!has ? 'Needs an analyst to rate' : f ? `Fits the data: ${f.p}% ${C_conf(f.p)[0].toLowerCase()}` : 'No data backs this yet'}</em></button>`;
  }).join('');
  const right = `<div class="cr-ar"><section class="panel cr-plans"><header><h3>Game plan</h3><span class="aside">Advice only. You decide in the match.</span></header><div class="pbody">${plan}
      <div class="cr-mirror"><small>${ic('user')} The mirror · their analyst has read you</small>
        <p>Jake's analyst holds your last <b>9</b> recorded matches. The plan he is likely to play: <b>keep lobbing to your forehand</b>.</p>
        <div class="mr">${C_tag('Medium · 58%', 'gold')}${C_tag('Public injuries: none', 'ok')}</div>
        <p class="mut">Your calf is not public. A niggle played through is never announced, but it can show in your play.</p></div></div></section></div>`;
  return `<div class="cr-an">${left}${right}</div>`;
};

C_PAGE.team = (c, sub) => (sub === 'analyst' ? C_TAB.analyst(c) : C_TAB.team(c));
