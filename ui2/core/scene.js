// Story moments as scenes (career progression, 2026-12-12, design §8): never a dialog box. A full screen with the
// people in 3D (src/ui2/scene3d.js, PB3D.scene), their lines one at a time, and your answers. Each type has its own
// controls: Visit (walk the academies, try a drill), Form (the registration form, hold to sign), Meeting (the wallet
// or the list on the table), the job interview (the job, the days, the questions), Shop (the kit, your coach's
// picks), Classes, Phone (the messages on your phone), Montage. The career logic decides; this only shows and asks.
(() => {
  const S = PB.S, CA = G.career;
  const car = () => G.profile().career || null;
  const save = () => G.commit();
  const usd = (n) => `$${PB.fmt(Math.round(+n || 0))}`;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const SC = (S.sc = S.sc || {});
  const ROLE = { coach: 'Head coach', family: 'Family', manager: 'Your manager', mate1: 'Academy mate', mate2: 'Academy mate', mate3: 'Academy mate', showoff: 'Academy mate', me: 'You' };
  const DATA = { 'academy-visits': 'visit', registration: 'form', 'job-interview': 'job', 'kit-shop': 'shop', classes: 'classes' };

  // ---- the moment being played ------------------------------------------------------------------------------
  // SC: { id, v (the view, kept after the moment is played), i (line), phase: lines|then, then: [lines], data }
  const load = (id) => {
    const c = car(); if (!c) return false;
    const mid = id || CA.storyNext(c);
    const v = mid ? CA.storyView(c, mid) : null;
    if (!v) return false;
    Object.assign(SC, { id: mid, v, i: 0, phase: 'lines', then: [], data: freshData(v), stop: v.extra?.stops?.[0]?.id || null, aucI: 0 });
    return true;
  };
  const freshData = (v) => {
    const x = v.extra || {};
    if (DATA[v.id] === 'form') return { ...(x.fields || {}) };
    if (DATA[v.id] === 'job') return { kind: (x.jobs || [])[0]?.kind || null, days: 3, answers: (x.questions || []).map(() => null) };
    if (DATA[v.id] === 'shop') return { cart: { ...(x.advice || {}) } };
    if (DATA[v.id] === 'classes') return { extras: Object.fromEntries((x.extras || []).map((e) => [e.id, !!e.on])) };
    if (DATA[v.id] === 'visit') return { trials: {} };
    if (x.panel?.kind === 'picks') return { pick: x.panel.on ?? x.panel.items?.[0]?.id ?? null };
    return {};
  };
  PB.scene = (id) => { if (load(id)) PB.go('scene', {}, { replace: PB.cur === 'career' }); };
  // a new player in the same world (design §9.28): the old career goes to the archive (it can be reopened), the
  // world is copied forward, and the new player meets the coach and the academies again
  const startAgain = () => {
    const p = G.profile(), old = p.career;
    const look = p.look || {};
    const n = CA.newCareerSameWorld(old, { name: p.name || 'PLAYER', gender: old.me.gender, age: 18, nation: old.me.nation, hand: look.hand || (look.lefty ? 'left' : 'right'), skin: look.skin, face: look.face, look });
    if (!n) { PB.toast('That did not work. Try again from the Career screen.', 'bad'); return; }
    p.careerArchive = [...(p.careerArchive || []), old].slice(-5);
    p.career = n;
    save();
    PB.toast('A new career, in the same world.');
    if (load()) PB.go('scene', {}, { replace: true }); else PB.go('career', {}, { replace: true });
  };
  // the coach walks up after a Quick Play win (Career opens): a staged career is made here, its first moment waits
  PB.rcApproach = () => {
    const p = G.profile(), f = S.rc?.form || {};
    if (!p.career) {
      const look = p.look || {};
      p.career = CA.newCareer({ story: true, name: p.name || 'PLAYER', gender: f.gender || 'f', age: 18, nation: f.nation || 'USA', hand: look.hand || (look.lefty ? 'left' : 'right'), skin: look.skin, face: look.face, look });
      save();
    }
    if (load()) PB.go('scene', {}, { noHist: true }); else PB.go('hub', {}, { noHist: true });
  };

  // ---- the 3D stage (kept across re-renders; a new moment with a new set or cast gets a new stage) ------------
  let stage = null;
  const castOf = (v) => {
    const kind = DATA[v.id];
    let cast = v.cast.map((p) => ({ role: p.role, look: p.look, me: p.role === 'me' }));
    if (v.scene === 'phone' || v.scene === 'montage') cast = [{ role: 'me', look: G.profile().career?.me?.look || G.myLook(), me: true, pose: v.scene === 'phone' ? 'phone' : 'stand' }];
    if (kind === 'visit') {
      const s = (v.extra?.stops || []).find((x) => x.id === SC.stop);
      cast = [{ role: 'coach', look: s?.coachLook }, { role: 'me', look: car()?.me?.look, me: true }];
    }
    if (!cast.some((p) => p.role === 'me') && v.scene !== 'phone') cast.push({ role: 'me', look: car()?.me?.look, me: true });
    return cast.map((p) => ({ ...p, look: p.look || G.myLook() }));
  };
  const setOf = (v) => (DATA[v.id] === 'classes' ? 'hall' : v.set || 'courts');
  const mountStage = () => {
    const cv = document.querySelector('.sc-cv');
    if (!cv || !window.PB3D?.scene || !SC.v) return;
    const cast = castOf(SC.v), key = JSON.stringify([setOf(SC.v), cast.map((p) => [p.role, p.look])]);
    if (stage && stage.key === key) { stage.ctl.attach(cv); }
    else { stage?.ctl.destroy(); stage = { key, ctl: PB3D.scene(cv, { set: setOf(SC.v), cast }) }; }
    const who = line()?.who;
    stage.ctl.say(SC.v.scene === 'phone' ? 'me' : who && who !== 'me' ? who : SC.v.cast.find((p) => p.role !== 'me')?.role || 'me');
  };
  const dropStage = () => { stage?.ctl.destroy(); stage = null; };

  // ---- lines and answers ------------------------------------------------------------------------------------
  const lines = () => (SC.phase === 'then' ? SC.then : SC.v.lines);
  const line = () => lines()[SC.i] || null;
  const lastLine = () => SC.i >= lines().length - 1;
  const nameOf = (who) => (who === 'me' ? car()?.me?.name || 'You' : SC.v.cast.find((p) => p.role === who)?.name || ROLE[who] || '');
  const roleOf = (who) => {
    if (who === 'me') return 'You';
    if (who === 'coach') { const a = CA.careerHome(car())?.academy; return a ? `Head coach · ${a.name}` : 'Coach'; }
    return ROLE[who] || '';
  };
  const finish = () => {
    const c = car();
    const next = c && CA.storyNext(c);
    if (next && load(next)) { PB.refresh(); return; }
    SC.id = null; SC.v = null; dropStage();
    PB.go('career', {}, { replace: true });
  };
  PB.act('scNext', () => {
    if (!SC.v) return false;
    if (!lastLine()) { SC.i++; PB.sfx('tick'); PB.refresh(); return false; }
    if (SC.phase === 'then') { finish(); return false; }
    return false;
  });
  PB.act('scSkip', () => { if (SC.v && SC.phase === 'lines') { SC.i = Math.max(0, SC.v.lines.length - 1); PB.refresh(); } return false; });
  // an answer: the career decides (it may refuse: not enough money, a field missing); then the reply plays
  PB.act('scPick', ({ c: choice }) => {
    const ch = SC.v?.choices.find((x) => x.id === choice); if (!ch) return false;
    // a choice that is a mini-game (the one-on-one is the feed game): play it, then answer with the score
    if (ch.mini && SC.data.miniScore == null) { PB.mini(ch.mini, ({ score }) => { SC.data.miniScore = score; PB.acts.scPick({ c: ch.id }); }, { title: SC.v.title }); return false; }
    const data = ch.data || ch.mini ? SC.data : {};
    if (DATA[SC.v.id] === 'visit') data.academy = SC.stop;
    const r = CA.storyPlay(car(), SC.v.id, ch.id, data);
    if (!r?.ok) { PB.toast(esc(r?.message || 'Not like that.'), 'bad'); return false; }
    if (r.newCareer) { startAgain(); return false; }
    save();
    PB.sfx(ch.tone === 'cold' ? 'back' : 'go');
    const other = SC.v.cast.find((p) => p.role !== 'me')?.role;
    if (stage && other) stage.ctl.react(other, ch.tone === 'cold' ? 'crossed' : ch.tone === 'warm' ? 'clap' : 'listen');
    if (ch.then?.length) { SC.phase = 'then'; SC.then = ch.then; SC.i = 0; PB.refresh(); return false; }
    finish(); return false;
  });

  // ---- each scene type's own controls ------------------------------------------------------------------------
  PB.act('scStop', ({ v }) => { SC.stop = v; PB.refresh(); return false; });
  PB.act('scTrial', () => {
    const s = SC.stop;
    PB.mini('targets', ({ score }) => { SC.data.trials[s] = score; PB.toast(score >= 0.7 ? 'The coach liked that.' : 'The coach watched closely.'); PB.refresh(); }, { by: SC.v.extra.stops.find((x) => x.id === s)?.coach, title: 'A trial drill' });
    return false;
  });
  PB.act('scField', ({ k, v, value }) => { const x = v ?? value; SC.data[k] = k === 'age' ? PB.clamp(+x, 16, 30) : x; return k !== 'name'; });
  PB.act('scAge', ({ v }) => { SC.data.age = PB.clamp((+SC.data.age || 18) + (+v), 16, 30); });
  PB.act('scJob', ({ v }) => { SC.data.kind = v; });
  PB.act('scDays', ({ v }) => { SC.data.days = +v; });
  PB.act('scAnswer', ({ q, v }) => { SC.data.answers[+q] = +v; });
  PB.act('scCart', ({ slot, tier }) => { SC.data.cart[slot] = +tier; });
  PB.act('scExtra', ({ v }) => { SC.data.extras[v] = !SC.data.extras[v]; });
  PB.act('scPickCard', ({ v }) => { SC.data.pick = v; PB.refresh(); return false; });

  const visitPanel = (x) => {
    const s = x.stops.find((y) => y.id === SC.stop) || x.stops[0];
    const tabs = x.stops.map((y) => `<button class="sc-stop ${y.id === s.id ? 'on' : ''}" data-act="scStop" data-v="${y.id}"><small>${esc(y.label)}</small><b>${esc(y.name)}</b><em>${esc(y.feeText)}</em></button>`).join('');
    const tried = SC.data.trials[s.id];
    return `<div class="sc-stops">${tabs}</div>
      <div class="sc-card"><h3>${esc(s.name)}</h3><p>${esc(s.blurb)}</p>
        <dl><dt>Head coach</dt><dd>${esc(s.coach)}, ${esc(s.coachStyle)}</dd><dt>Courts</dt><dd>${esc(s.facilities)}</dd><dt>Fee</dt><dd>${esc(s.feeText)}</dd><dt>Your savings</dt><dd>${usd(x.money)}</dd></dl>
        <div class="sc-row">${K.btn(tried != null ? 'Try the drill again' : 'Try a drill', { k: SEC, size: 'sm', icon: 'play', act: 'scTrial' })}${tried != null ? `<span class="sc-note">${tried >= 0.7 ? 'You impressed the coach.' : 'The coach saw what you can do.'}</span>` : ''}</div></div>`;
  };
  const formPanel = (x) => {
    const d = SC.data;
    const nations = x.nations.map((n) => `<option value="${n.id}" ${n.id === d.nation ? 'selected' : ''}>${esc(n.name)}</option>`).join('');
    const tog = (k, v, l) => `<button class="sc-tog ${d[k] === v ? 'on' : ''}" data-act="scField" data-k="${k}" data-v="${v}" aria-pressed="${d[k] === v}">${esc(l)}</button>`;
    return `<div class="sc-paper"><h3>Registration</h3><small class="sc-letter">${esc(SC.v.kicker || '')}</small>
      <label><small>Full name</small><input class="sc-in" data-input="scField" data-k="name" maxlength="24" value="${esc(d.name || '')}"></label>
      <label><small>Age</small><span class="sc-step">${K.btn('−', { k: SEC, size: 'sm', act: 'scAge', v: -1 })}<b>${d.age}</b>${K.btn('+', { k: SEC, size: 'sm', act: 'scAge', v: 1 })}</span></label>
      <label><small>Plays in</small><span class="sc-row">${tog('gender', 'f', 'Women’s events')}${tog('gender', 'm', 'Men’s events')}</span></label>
      <label><small>Nation</small><select class="sc-in" data-input="scField" data-k="nation">${nations}</select></label>
      <label><small>Plays with</small><span class="sc-row">${tog('hand', 'right', 'Right hand')}${tog('hand', 'left', 'Left hand')}</span></label>
      <p class="sc-note">Your family’s savings depend on your age.</p></div>`;
  };
  const jobPanel = (x) => {
    const d = SC.data;
    const jobs = x.jobs.map((j) => `<button class="sc-pick ${d.kind === j.kind ? 'on' : ''}" data-act="scJob" data-v="${j.kind}"><b>${esc(j.role)}</b><small>${esc(j.name)} · ${esc(j.payText)}${j.hard ? ' · hard on the legs' : ''}</small></button>`).join('');
    const days = x.days.map((y) => `<button class="sc-pick ${d.days === y.n ? 'on' : ''}" data-act="scDays" data-v="${y.n}"><b>${esc(y.text)}</b></button>`).join('');
    const qs = x.questions.map((q, i) => `<div class="sc-q"><b>“${esc(q.q)}”</b>${q.answers.map((a) => `<button class="sc-tog ${d.answers[i] === a.view ? 'on' : ''}" data-act="scAnswer" data-q="${i}" data-v="${a.view}">${esc(a.text)}</button>`).join('')}</div>`).join('');
    return `<div class="sc-card sc-job"><h4>The job</h4><div class="sc-picks">${jobs}</div><h4>Days a week</h4><div class="sc-picks">${days}</div><h4>The interview</h4>${qs}</div>`;
  };
  const shopPanel = (x) => {
    const d = SC.data, SLOT = { paddle: 'Paddle', shoes: 'Shoes', bag: 'Bag' };
    let total = 0;
    const rows = Object.entries(x.items).map(([slot, tiers]) => {
      const have = x.have[slot] || 0;
      return `<div class="sc-shelf"><h4>${SLOT[slot] || slot}</h4><div class="sc-picks">${tiers.map((t) => {
        const own = t.tier <= have, on = (d.cart[slot] ?? have) === t.tier;
        if (on && !own) total += t.price;
        return `<button class="sc-pick ${on ? 'on' : ''} ${own && t.tier !== have ? 'off' : ''}" data-act="scCart" data-slot="${slot}" data-tier="${t.tier}" ${own && t.tier < have ? 'disabled' : ''}><b>${esc(t.name)}</b><small>${own ? (t.tier === have ? 'Yours' : '') : usd(t.price)}${x.advice?.[slot] === t.tier ? ' · your coach’s pick' : ''}</small></button>`;
      }).join('')}</div></div>`;
    }).join('');
    return `<div class="sc-card sc-shop">${rows}<p class="sc-total">Total <b>${usd(total)}</b> · you have ${usd(x.money)}</p></div>`;
  };
  const classesPanel = (x) => `<div class="sc-card">${x.extras.map((e) => `<button class="sc-pick ${SC.data.extras[e.id] ? 'on' : ''}" data-act="scExtra" data-v="${e.id}" aria-pressed="${!!SC.data.extras[e.id]}"><b>${SC.data.extras[e.id] ? ic('check') : ''}${esc(e.name)}</b><small>${esc(e.costText)} · ${esc(e.blurb)}</small></button>`).join('')}<p class="sc-note">Paid at the end of each week. Cancel any time.</p></div>`;
  const deskPanel = (x) => {
    const rows = x.wallet ? x.wallet.map((w) => `<li><span>${esc(w.label)}</span><b>${esc(w.value)}</b></li>`).join('')
      : x.list && x.list[0]?.title ? null
      : x.list ? x.list.map((w) => `<li><span>${esc(w.name)}</span><b>${esc(w.price)}</b></li>`).join('')
        : x.extras ? x.extras.map((w) => `<li><span>${esc(w.name)}</span><b>${esc(w.cost)}</b></li>`).join('') : '';
    // cards on the table (the agencies): a title, a line, a quote
    if (rows === null) return `<div class="sc-cards">${x.list.map((w) => `<div class="sc-card scp-offer"><b>${esc(w.title)}</b><p>${esc(w.text)}</p>${w.sub ? `<q>${esc(w.sub)}</q>` : ''}</div>`).join('')}</div>`;
    return rows ? `<div class="sc-paper sc-desk"><h3>${x.wallet ? 'The numbers' : x.list ? 'Your coach’s list' : 'Classes in town'}</h3><ul>${rows}</ul></div>` : '';
  };
  // generic panels a moment can ask for (extra.panel.kind): a letter, the paper, a draw board, a trophy
  const STAGE_HEAD = { R16: 'First round', QF: 'Quarter-finals', SF: 'Semi-finals', F: 'Final' };
  const letterPanel = (p) => `<div class="sc-paper scp-letter"><small>${esc(p.from || '')}</small><h3>${esc(p.title || '')}</h3>${(p.body || []).map((t) => `<p>${esc(t)}</p>`).join('')}</div>`;
  const paperPanel = (p) => `<div class="sc-news"><div class="sc-mast">${esc(p.masthead || 'The paper')}</div><h3>${esc(p.headline || '')}</h3>${p.standfirst ? `<p class="sc-stand">${esc(p.standfirst)}</p>` : ''}
    ${p.rows?.length ? `<table class="sc-tab">${p.rows.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${esc(r.a)}</td><td>${esc(r.b)}</td><td>${esc(r.c || '')}</td></tr>`).join('')}</table>` : ''}${p.caption ? `<small class="sc-cap">${esc(p.caption)}</small>` : ''}</div>`;
  const boardPanel = (p) => `<div class="sc-board"><h3>${esc(p.name || 'The draw')}</h3>${p.rounds?.length ? `<div class="sc-bracket">${p.rounds.map((r) => `<div class="sc-rd"><h4>${esc(STAGE_HEAD[r.stage] || r.stage)}</h4>${r.matches.map((m) => `<div class="sc-m ${m.me ? 'me' : ''}"><span class="${m.w === 'a' ? 'w' : ''}">${esc(m.a || '…')}</span><span class="${m.w === 'b' ? 'w' : ''}">${esc(m.b || '…')}</span></div>`).join('')}</div>`).join('')}</div>` : `<p>${esc(p.note || '')}</p>`}</div>`;
  const trophyPanel = (p) => `<div class="sc-trophy"><span class="sc-cup">${ic('trophy')}</span><small>${esc(p.event || '')}</small><b>${esc(p.stage || '')}</b></div>`;
  // the national shirt: your name and number on the back (kit day)
  const shirtPanel = (p) => `<div class="scp-shirt"><svg viewBox="0 0 200 200" aria-hidden="true"><path d="M60 22 L40 30 L8 62 L30 90 L48 76 L48 186 L152 186 L152 76 L170 90 L192 62 L160 30 L140 22 Q100 44 60 22 Z" fill="${esc(p.color || '#1e3a8a')}" stroke="#fff" stroke-width="4"/><text x="100" y="92" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" letter-spacing="2">${esc(String(p.name || '').toUpperCase())}</text><text x="100" y="160" text-anchor="middle" font-size="64" font-weight="900" fill="#fff">${esc(String(p.number || ''))}</text></svg><small>${esc(p.nation || '')}</small></div>`;
  // the auction hall's screen: your lot, the paddles, the price climbing bid by bid, the hammer
  const usd0 = (n) => `$${Math.round(n || 0).toLocaleString('en-US')}`;
  const auctionPanel = (p) => {
    const bids = p.bids || [];
    const head = `<div class="scp-auc-h"><small>${esc(p.league || '')}</small><b>${esc(p.lot || '')}</b><span>Base ${usd0(p.base)}</span></div>`;
    if (!bids.length) return `<div class="scp-auc">${head}<div class="scp-auc-p"><small>Clubs with a paddle ready</small>${p.clubs?.length ? `<ul class="scp-auc-c">${p.clubs.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '<p>None yet</p>'}</div></div>`;
    return `<div class="scp-auc" data-live="${bids.length}">${head}<div class="scp-auc-price"><small>Current bid</small><b class="scp-auc-now">${usd0(bids[0].price)}</b><span class="scp-auc-who">${esc(bids[0].club)}</span></div>
      <ol class="scp-auc-log">${bids.map((b, i) => `<li class="${i ? 'wait' : ''}" data-p="${b.price}" data-c="${esc(b.club)}"><span>${esc(b.club)}</span><b>${usd0(b.price)}</b></li>`).join('')}</ol>
      ${p.sold ? `<div class="scp-auc-sold wait"><b>Sold</b><span>${esc(p.sold.club)} · ${usd0(p.sold.price)} a season · ${p.sold.seasons} season${p.sold.seasons > 1 ? 's' : ''}</span></div>` : ''}</div>`;
  };
  // the lineup board: five rubbers, your club's players against theirs, yours lit
  const lineupPanel = (p) => `<div class="scp-board"><h3>${esc(p.home ? 'Home' : 'Away')} · v ${esc(p.opponent || '')}</h3><ol>${(p.rubbers || []).map((r) => `<li class="${r.me ? 'me' : ''}"><small>${esc(r.name)}</small><b>${esc(r.ours.join(' & ') || '—')}</b><span>${esc(r.theirs.join(' & ') || '—')}</span></li>`).join('')}</ol></div>`;
  // the analyst's charts, from your recorded matches: bars with the sample size on each
  const chartsPanel = (p) => p.empty ? `<div class="scp-charts"><p>${esc(p.note || '')}</p></div>` : `<div class="scp-charts"><small>${p.matches} matches · ${p.rallies} rallies</small>${(p.groups || []).map((g) => `<h4>${esc(g.title)}</h4>${g.rows.map((r) => `<div class="scp-bar ${g.bad ? 'bad' : ''}"><span>${esc(r.label)}</span><i style="--w:${Math.max(2, Math.min(100, r.v))}%"></i><b>${r.v}%</b><em>${r.n}</em></div>`).join('')}`).join('')}</div>`;
  // a checklist: the physio's tests, a return plan
  const checklistPanel = (p) => `<div class="sc-paper sc-desk"><h3>${esc(p.title || '')}</h3><ul>${(p.rows || []).map((r) => `<li><span>${esc(r.label)}</span><b>${esc(r.value || '')}</b></li>`).join('')}</ul></div>`;
  // cards to choose one of (sites, applicants, players at auction): the pick goes with the answer
  const picksPanel = (p) => `<div class="scp-picks"><h3>${esc(p.title || '')}</h3><div class="scp-pk">${(p.items || []).map((it) => `<button class="scp-pk-i ${SC.data.pick === it.id ? 'on' : ''}" data-act="scPickCard" data-v="${esc(it.id)}" aria-pressed="${SC.data.pick === it.id}"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}${(it.rows || []).map((r) => `<span><em>${esc(r[0])}</em>${esc(r[1])}</span>`).join('')}</button>`).join('')}</div>${p.note ? `<p class="sc-note">${esc(p.note)}</p>` : ''}</div>`;
  // the press: three articles side by side (retirement)
  const articlesPanel = (p) => `<div class="scp-arts">${(p.items || []).map((a) => `<div class="sc-news"><div class="sc-mast">${esc(a.outlet || 'The paper')}</div><h3>${esc(a.headline || '')}</h3>${(a.body || []).slice(0, 2).map((t) => `<p class="sc-stand">${esc(t)}</p>`).join('')}</div>`).join('')}</div>`;
  const PANELS = { picks: picksPanel, articles: articlesPanel, lineup: lineupPanel, charts: chartsPanel, checklist: checklistPanel, auction: auctionPanel, letter: letterPanel, paper: paperPanel, board: boardPanel, trophy: trophyPanel, shirt: shirtPanel };
  const panelOf = (v) => {
    const x = v.extra || {};
    if (x.panel && PANELS[x.panel.kind]) return PANELS[x.panel.kind](x.panel);
    switch (DATA[v.id]) {
      case 'visit': return visitPanel(x);
      case 'form': return formPanel(x);
      case 'job': return jobPanel(x);
      case 'shop': return shopPanel(x);
      case 'classes': return classesPanel(x);
      default: return v.scene === 'meeting' || x.wallet || x.list ? deskPanel(x) : '';
    }
  };

  // ---- the screen -------------------------------------------------------------------------------------------
  const choicesHtml = (v) => {
    if (SC.phase !== 'lines' || !lastLine()) return '';
    return `<div class="sc-ch">${v.choices.map((c, n) => {
      if (DATA[v.id] === 'form' && c.data) return `<button class="btn pri lg sc-hold" data-hold="${c.id}" data-primary><span class="sc-ink"></span><span>${ic('check')}Hold to sign</span></button>`;
      return `<button class="btn ${n === 0 ? 'pri' : SEC} sc-c" data-act="scPick" data-c="${c.id}" ${n === 0 && v.choices.length === 1 ? 'data-primary' : ''}><kbd>${n + 1}</kbd><span>${esc(c.label)}</span>${c.hint ? `<small>${esc(c.hint)}</small>` : ''}</button>`;
    }).join('')}</div>`;
  };
  const phoneHtml = (v) => {
    const caller = v.cast[0];
    const face = caller?.look && window.PB3D?.url ? PB3D.url({ look: caller.look }, { view: 'face', pose: 'relax' }) : '';
    const shown = (SC.phase === 'lines' ? v.lines.slice(0, SC.i + 1) : v.lines).map((l) => `<p class="sc-bub ${l.who === 'me' ? 'me' : ''}">${esc(l.text)}</p>`).join('')
      + (SC.phase === 'then' ? SC.then.slice(0, SC.i + 1).map((l) => `<p class="sc-bub ${l.who === 'me' ? 'me' : ''}">${esc(l.text)}</p>`).join('') : '');
    return `<div class="sc-phone"><div class="sc-ph-top">${face ? `<img src="${face}" alt="">` : ''}<b>${esc(caller?.name || '')}</b><small>${esc(roleOf(caller?.role))}</small></div>
      <div class="sc-ph-body">${shown}</div>
      <div class="sc-ph-foot">${SC.phase === 'lines' && lastLine() ? choicesHtml(v) : K.btn(SC.phase === 'then' && lastLine() ? 'Close' : 'Next', { k: 'pri', act: 'scNext', primary: true })}</div></div>`;
  };
  PB.screen('scene', {
    title: 'Career', chrome: false, bg: null, cls: 'sc-scene', noBack: false,
    keys: { 1: ['scKey', { n: 0 }], 2: ['scKey', { n: 1 }], 3: ['scKey', { n: 2 }], 4: ['scKey', { n: 3 }], ' ': ['scNextKey', {}] },
    enter() { if (!SC.v) load(); },
    render() {
      const v = SC.v;
      if (!v) return `<div class="sc sc-empty">${K.btn('Back to Career', { k: 'pri', go: 'career', primary: true })}</div>`;
      const ln = line();
      const top = `<div class="sc-top"><small>${esc(v.kicker || '')}</small>${v.title ? `<h2>${esc(v.title)}</h2>` : ''}</div>
        <button class="sc-leave" data-back aria-label="Leave for now">${ic('back')}<span>Later</span><kbd>Esc</kbd></button>`;
      if (v.scene === 'phone') return `<div class="sc sc-phone-scene"><canvas class="sc-cv"></canvas><div class="sc-vig"></div>${top}${phoneHtml(v)}</div>`;
      const panel = SC.phase === 'lines' && lastLine() ? panelOf(v) : '';
      const say = ln ? `<div class="sc-say ${ln.who === 'me' ? 'me' : ''}"><div class="sc-who"><b>${esc(nameOf(ln.who))}</b><small>${esc(roleOf(ln.who))}</small></div><p class="sc-line">${esc(ln.text)}</p>
        ${SC.phase === 'lines' && lastLine() ? choicesHtml(v) : `<div class="sc-ch">${SC.phase === 'lines' ? `<button class="btn ghost sc-skip" data-act="scSkip">Skip</button>` : ''}${K.btn(SC.phase === 'then' && lastLine() ? 'Continue' : 'Next', { k: 'pri', act: 'scNext', primary: true, icon: 'next' })}</div>`}
        <i class="sc-pips">${lines().map((_, i) => `<b class="${i <= SC.i ? 'on' : ''}"></b>`).join('')}</i></div>` : '';
      return `<div class="sc sc-t-${esc(v.scene)} ${panel ? 'has-panel' : ''}"><canvas class="sc-cv"></canvas><div class="sc-vig"></div>${top}${panel ? `<aside class="sc-panel scroll-keep">${panel}</aside>` : ''}${say}</div>`;
    },
    after(el) {
      mountStage();
      // the live hall: each paddle in turn, the price climbing, then the hammer (Space or a tap shows it all)
      const auc = el.querySelector('.scp-auc[data-live]');
      clearInterval(SC.aucT);
      if (auc) {
        const rows = [...auc.querySelectorAll('.scp-auc-log li')];
        let i = SC.aucI || 0;
        const show = () => {
          rows.forEach((r, k) => r.classList.toggle('wait', k > i));
          const r = rows[Math.min(i, rows.length - 1)];
          auc.querySelector('.scp-auc-now').textContent = r.querySelector('b').textContent;
          auc.querySelector('.scp-auc-who').textContent = r.dataset.c;
          r.scrollIntoView?.({ block: 'nearest' });
          if (i >= rows.length - 1) { auc.querySelector('.scp-auc-sold')?.classList.remove('wait'); clearInterval(SC.aucT); }
        };
        show();
        if (i < rows.length - 1) SC.aucT = setInterval(() => { i++; SC.aucI = i; show(); }, 650);
        auc.addEventListener('click', () => { i = rows.length - 1; SC.aucI = i; show(); });
      }
      // hold to sign: press and hold; Enter signs straight away
      const h = el.querySelector('.sc-hold');
      if (h) {
        let t = null;
        const ink = h.querySelector('.sc-ink');
        const go = () => { PB.acts.scPick({ c: h.dataset.hold }); };
        const start = (e) => { e.preventDefault(); ink.style.transition = 'width .9s linear'; ink.style.width = '100%'; t = setTimeout(() => { t = null; go(); }, 900); };
        const stop = () => { if (t) { clearTimeout(t); t = null; ink.style.transition = 'width .2s'; ink.style.width = '0'; } };
        h.addEventListener('pointerdown', start); h.addEventListener('pointerup', stop); h.addEventListener('pointerleave', stop); h.addEventListener('pointercancel', stop); h.addEventListener('contextmenu', (e) => e.preventDefault());
        h.addEventListener('click', (e) => { if (e.detail === 0) go(); });
      }
    },
    leave() { dropStage(); clearInterval(SC.aucT); SC.aucI = 0; },
  });
  PB.act('scKey', ({ n }) => { const c = SC.v && SC.phase === 'lines' && lastLine() ? SC.v.choices[+n] : null; if (c && !(DATA[SC.v.id] === 'form' && c.data)) PB.acts.scPick({ c: c.id }); return false; });
  PB.act('scNextKey', () => { if (SC.v && !(SC.phase === 'lines' && lastLine())) PB.acts.scNext(); return false; });
})();
