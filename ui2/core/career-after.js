// Career after playing (owner, 2026-12-11), and the academy screen shared with active players.
//   retire:     the press writes about it (three articles), then a few weeks of rest
//   What next?: asked every week until the player chooses: an academy, buying into a club, retiring for good,
//               or "Nothing for now". Retiring for good keeps the save: the player can reconsider, or start again
//               (the old career goes to the archive and can be reopened).
//   academy:    open it, trial young players (your read of their talent, in words), advise each student once a week,
//               coach in person (one-on-ones are the "feed" game), enter junior events, place graduates with clubs
//               or sign them for the club you own
//   ownership:  businesspeople put money in beside you (meetings, offers), every league sells clubs in its own
//               week, live bidding rounds against rival groups, then the handover, board meetings and selling up
(() => {
  const S = PB.S, CA = G.career, A = PB.acts;
  const { car, save, usd, SEC, head, lines, UI, say, inboxTab } = PB.rc;
  const tab = (dflt) => PB.tab('career', dflt);

  // ---- actions --------------------------------------------------------------------------------------------
  A.raChoose = ({ id }) => {
    const r = CA.afterChoose(car(), id);
    if (r?.ok) {
      if (id === 'academy') S.tab.career = 'academy';
      else if (id === 'owner') S.tab.career = 'owner';
      else if (id === 'nothing') PB.toast('Another week, then. You will be asked again.');
    } else say(r);
    save();
  };
  A.raForeverAsk = () => { PB.confirm('Retire for good?', '<p>You step away from pickleball. Your save is kept: you can change your mind, or start a new career.</p>', 'Retire for good', 'raForever', { danger: true }); return false; };
  A.raForever = () => { PB.closeOverlay(true); say(CA.afterChoose(car(), 'forever')); S.tab.career = 'home'; PB.refresh(); return false; };
  A.raReconsider = () => { say(CA.afterReconsider(car()), 'Welcome back.'); S.tab.career = 'home'; };
  A.raNewAsk = () => { PB.confirm('Start a new career?', '<p>This career goes to your archive. You can open it again from the new-career screen.</p>', 'Start again', 'raNew'); return false; };
  A.raNew = () => {
    PB.closeOverlay(true);
    const p = G.profile();
    p.careerArchive = [...(p.careerArchive || []), p.career].slice(-5);
    p.career = null; UI.report = null; UI.days = null; S.tab.career = 'week';
    save(); PB.refresh(); return false;
  };
  A.rcUnarchive = () => {
    const p = G.profile(), arc = p.careerArchive || [];
    if (!arc.length) return;
    p.career = arc[arc.length - 1]; p.careerArchive = arc.slice(0, -1);
    UI.report = null; UI.days = null; S.tab.career = 'home'; save();
  };
  A.raWeek = () => {
    const r = CA.advanceWeek(car()) || {};
    if (!r.ok) PB.toast(esc(r.message || 'Not yet.'), 'bad');
    else { UI.report = r; UI.cer = 0; }
    save();
  };
  // academy
  const ac = (action, okText) => say(CA.academy(car(), action), okText);
  A.raFound = () => { const n = document.querySelector('#ra-name')?.value; ac({ found: { name: n } }, 'Your academy is open.'); };
  A.raTrial = ({ id }) => { ac({ trial: id }); };
  A.raAdmit = ({ id }) => { ac({ admit: id }, 'Welcome to the academy.'); };
  A.raLetGo = ({ id }) => { ac({ release: id }, 'They have gone home.'); return 'close'; };
  A.raAdvise = ({ id, topic }) => { ac({ advise: { id, topic } }, 'Advice given.'); return 'close'; };
  A.raEnter = ({ id, on }) => { ac({ enter: { id, on: on === '1' } }, on === '1' ? 'Entered for the next junior event.' : 'Entry withdrawn.'); };
  A.raFocus = ({ id }) => { ac({ focus: id }); };
  A.raUpgrade = ({ id }) => { ac({ upgrade: id }, 'Built.'); };
  A.raSlot = () => { ac({ addSlot: true }, 'Room for one more student.'); };
  A.raDays = ({ v }) => { const a = car().academy; ac({ coachDays: PB.clamp((a.coachDays || 0) + (+v), 0, 5) }); };
  A.raOne = ({ id, name }) => {
    PB.mini('feed', ({ score }) => { ac({ oneOnOne: { id, score } }, `A one-on-one with ${name}. It shows next week.`); }, { title: `One-on-one: ${name}` });
    return false;
  };
  A.raGrad = ({ id, to }) => { const r = CA.academy(car(), { graduate: { id, to } }); if (r?.ok) PB.toast(r.signed ? `Signed for ${esc(r.signed)}.` : `Placed with a club. Fee: ${usd(r.fee)}.`); else say(r); save(); return 'close'; };
  // ownership
  const ow = (action, okText) => { const r = CA.owner(car(), action); if (r?.ok && r.said) PB.toast(esc(r.said)); else say(r, okText); save(); return r; };
  A.raPitch = ({ id, ask }) => { ow({ pitch: { id, ask: +ask } }); return 'close'; };
  A.raAccept = ({ id }) => { ow({ acceptOffer: id }, 'They are in.'); };
  A.raRelease = ({ id }) => { ow({ release: id }, 'They are out.'); };
  A.raOwn = ({ v }) => { const v0 = CA.ownerView(car()); ow({ own: Math.max(0, (v0.own || 0) + (+v)) }); };
  A.raJoin = ({ id }) => { ow({ join: id }, 'You are in the room.'); };
  A.raBid = ({ id, amount }) => { const r = ow({ bid: { lot: id, amount: +amount } }); if (r?.closed) PB.toast(r.won ? 'Sold, to your consortium!' : 'The hammer fell for someone else.', r.won ? '' : 'bad'); };
  A.raPass = ({ id }) => { const r = ow({ pass: id }); if (r?.closed) PB.toast(r.won ? 'Sold, to your consortium!' : 'The hammer fell for someone else.', r.won ? '' : 'bad'); };
  A.raDrop = ({ id }) => { ow({ drop: id }, 'You stepped out of the bidding.'); };
  A.raSetup = ({ step, choice }) => { ow({ setup: { step, choice: choice || null } }); };
  A.raBoard = ({ item, choice }) => { const r = CA.owner(car(), { board: { item, choice } }); if (r?.ok) PB.toast(esc(r.note || 'Decided.')); else say(r); save(); };
  A.raSellAsk = () => { PB.confirm('Sell your stake?', '<p>Your share of the club is sold to the buyer. The money is yours.</p>', 'Sell', 'raSell', { danger: true }); return false; };
  A.raSell = () => { PB.closeOverlay(true); ow({ sell: true }, 'Sold.'); PB.refresh(); return false; };

  // ---- sheets ---------------------------------------------------------------------------------------------
  PB.sheet('raAdvice', {
    render(ds) {
      const a = CA.careerView(car()).academy, s = a?.students.find((x) => x.id === ds.id); if (!s) return '';
      return `<h3>Talk to ${esc(s.name)}</h3><p class="rc-note">One talk a week. ${s.advice ? `Now: ${esc(s.advice.name)}.` : ''}</p>
        <div class="rw-list">${a.advice.map((t) => `<button class="rc-chip rw-pick" data-act="raAdvise" data-id="${s.id}" data-topic="${t.id}"><b>${esc(t.name)}</b><small>${esc(t.text)}</small></button>`).join('')}</div>
        <div class="mact">${K.btn('Let them go', { k: 'danger', size: 'sm', act: 'raLetGo', d: { id: s.id } })}</div>`;
    },
  });
  PB.sheet('raGrad', {
    render(ds) {
      const v = CA.careerView(car()), s = v.academy?.students.find((x) => x.id === ds.id); if (!s) return '';
      const club = CA.ownerView(car())?.club;
      return `<h3>${esc(s.name)} is ready</h3><p>${esc(s.name)} can play at club level now.</p><div class="rw-list">
        <button class="rc-chip rw-pick" data-act="raGrad" data-id="${s.id}" data-to="place"><b>Place with a club</b><small>A club signs them and pays the academy a fee. Your academy’s name grows.</small></button>
        ${club ? `<button class="rc-chip rw-pick" data-act="raGrad" data-id="${s.id}" data-to="sign"><b>Sign for ${esc(club.name)}</b><small>They join the club you own, in place of its weakest player.</small></button>` : ''}</div>`;
    },
  });
  PB.sheet('raPitch', {
    render(ds) {
      const v = CA.ownerView(car()), i = v?.investors.find((x) => x.id === ds.id); if (!i) return '';
      const asks = [100000, 200000, 350000, 500000, 750000];
      return `<h3>Meet ${esc(i.name)}</h3><p>${esc(i.business)}. ${esc(i.size)}. Wants: <b>${esc(i.wants)}</b>. ${esc(i.wantsText)}</p>
        <p class="rc-note">Ask for what you need. Too much and they may walk away; they can offer less.</p>
        <div class="rc-row">${asks.map((a) => K.btn(usd(a), { k: SEC, act: 'raPitch', d: { id: i.id, ask: a } })).join('')}</div>`;
    },
  });
  PB.sheet('raDossier', {
    render(ds) {
      const d = CA.clubDossier(car(), ds.club); if (!d) return '';
      return `<h3>${esc(d.name)}</h3><p>${esc(d.city)}, ${esc(d.nation)} · ${esc(d.league)}, ${esc(d.division)}</p>
        <div class="rc-kv"><span>Last season</span><b>${d.position ? `#${d.position} of ${d.teams}` : '—'}</b><span>Titles</span><b>${d.titles}</b><span>Fans</span><b>${esc(d.fans)}</b><span>Manager</span><b>${esc(d.manager?.name || '—')}</b>
        <span>Money in (week)</span><b>about ${usd(d.income)}</b><span>Money out (week)</span><b>about ${usd(d.costs)}</b><span>Asking price</span><b>about ${usd(d.price)}</b></div>
        <h4>Squad</h4><ul class="rc-list">${d.squad.map((p) => `<li><b>${esc(p.name)}</b><span>${p.gender === 'f' ? 'W' : 'M'} · ${p.age} · Level ${p.level.toFixed(1)}</span></li>`).join('')}</ul>`;
    },
  });

  // ---- the academy screen -------------------------------------------------------------------------------------
  const academy = (v) => {
    const a = v.academy, c = car();
    if (!a) return `<p class="rc-note">An academy is not open to you yet.</p>`;
    if (!a.founded) {
      return K.panel('Start an academy', `<p>Lease courts, hire a hitting partner, put up nets. Young players apply; you choose who to train. Money buys courts and places, never ready-made players.</p>
        <div class="rc-form"><label><small>Name</small><input id="ra-name" class="rc-sel" maxlength="28" value="${esc(a.name)}"></label></div>
        <p class="rc-note">Opening costs ${usd(6000)}, then the weekly upkeep.</p><div class="rc-row">${K.btn('Open the academy', { k: 'pri', icon: 'check', act: 'raFound', primary: true })}</div>`);
    }
    const coaching = v.retired
      ? `<p>Days on court with your students each week: <span class="rc-step">${K.btn('−', { k: SEC, size: 'sm', act: 'raDays', v: -1 })}<b>${c.academy.coachDays || 0}</b>${K.btn('+', { k: SEC, size: 'sm', act: 'raDays', v: 1 })}</span></p>`
      : '<p class="rc-note">Plan “Coach at your academy” days in your week to coach in person.</p>';
    const st = a.students.map((s) => `<li class="ra-st"><div><b>${esc(s.name)}</b><span>${s.age} · ${esc(s.style)} · Level ${(+s.level).toFixed(1)}${s.injured ? ` · injured, ${s.injured} wk` : ''}</span>
        <small>Mood ${esc(s.morale)} · ${esc(s.fatigue)}${s.advice ? ` · ${esc(s.advice.name)}` : ''}${s.read ? ` · ${esc(s.read.potential)}` : ''}</small></div>
        <span class="rc-row">${K.btn('Advise', { k: SEC, size: 'sm', sheet: 'raAdvice', d: { id: s.id } })}${K.btn('One-on-one', { k: SEC, size: 'sm', act: 'raOne', d: { id: s.id, name: s.name } })}
        ${K.btn(s.entered ? 'Entered ✓' : 'Enter junior event', { k: s.entered ? 'ghost' : SEC, size: 'sm', act: 'raEnter', d: { id: s.id, on: s.entered ? 0 : 1 } })}
        ${s.ready ? K.btn('Ready to go pro', { k: 'pri', size: 'sm', sheet: 'raGrad', d: { id: s.id } }) : ''}</span></li>`).join('');
    const apps = a.applicants.map((s) => `<li><b>${esc(s.name)}</b><span>${s.age} · ${esc(s.style)}${s.read ? ` · ${esc(s.read.potential)}${s.read.weak ? `; ${esc(s.read.weak)}` : ''}` : ''}</span>
        ${s.read ? '' : K.btn('Trial', { k: SEC, size: 'sm', act: 'raTrial', d: { id: s.id } })}${K.btn('Take them on', { k: SEC, size: 'sm', act: 'raAdmit', d: { id: s.id }, off: a.students.length >= a.slots })}</li>`).join('');
    const fac = a.facilities.map((f) => `<li><b>${esc(f.name)}</b><span>${f.level} of ${f.max}</span>${f.cost != null ? K.btn(`Build · ${usd(f.cost)}`, { k: SEC, size: 'sm', act: 'raUpgrade', d: { id: f.id } }) : '<span class="rc-pill">Best</span>'}</li>`).join('');
    const focus = a.focusOptions.map((f) => `<button class="rc-chip ${a.focus === f.id ? 'on' : ''}" data-act="raFocus" data-id="${f.id}"><b>${esc(f.name)}</b><span class="rc-hs">${PB.rc.hints(f.hints)}</span></button>`).join('');
    const res = [...a.results.map((r) => `<li><b>${esc(r.name)}</b><span>${esc(r.won ? 'won a junior event' : `junior event: ${r.stage}`)}</span></li>`), ...a.graduates.map((g) => `<li><b>${esc(g.name)}</b><span>went pro</span></li>`)].join('');
    return `<div class="rc-grid">
      ${K.panel(`${esc(a.name)} <small>${esc(a.reputation)} · ${a.students.length} of ${a.slots} places</small>`, `${coaching}<ul class="rc-list">${st || '<li>No students yet. Take someone on from the applicants.</li>'}</ul>${a.slot ? `<div class="rc-row">${K.btn(`Add a place · ${usd(a.slot.cost)}`, { k: 'ghost', size: 'sm', act: 'raSlot' })}</div>` : ''}`)}
      ${K.panel('Applicants', `<ul class="rc-list">${apps || '<li>Nobody this week. Young players apply over time.</li>'}</ul>`)}
      ${K.panel('This term’s training', `<div class="rc-chips">${focus}</div><p class="rc-note">Next junior event: week ${(a.nextJunior % 36) + 1}.</p>`)}
      ${K.panel('Courts and facilities', `<ul class="rc-list">${fac}</ul>`)}
      ${res ? K.panel('Results', `<ul class="rc-list">${res}</ul>`) : ''}</div>`;
  };

  // ---- club ownership ---------------------------------------------------------------------------------------
  const ownerTab = (v) => {
    const o = CA.ownerView(car());
    if (!o) return '';
    if (o.club) return clubPage(o);
    const inv = o.investors.map((i) => {
      const st = i.status === 'in' ? `<span class="rc-pill">In · ${usd(i.commit)}</span>${K.btn('Release', { k: 'ghost', size: 'sm', act: 'raRelease', d: { id: i.id } })}`
        : i.status === 'offer' ? `${K.btn(`Accept ${usd(i.offer)}`, { k: SEC, size: 'sm', act: 'raAccept', d: { id: i.id } })}`
          : i.canMeet ? K.btn('Meet', { k: SEC, size: 'sm', sheet: 'raPitch', d: { id: i.id }, off: !o.meetingsLeft }) : '<small>Not now</small>';
      return `<li><div><b>${esc(i.name)}</b><span>${esc(i.business)} · ${esc(i.size)} · wants ${esc(i.wants.toLowerCase())}</span>${i.said ? `<small>${esc(i.said)}</small>` : ''}</div>${st}</li>`;
    }).join('');
    const win = o.windows.map((w) => `<li><b>${esc(w.league)}</b><span>${w.now ? 'Selling now' : `in ${w.weeksAway} week${w.weeksAway === 1 ? '' : 's'}`}</span></li>`).join('');
    const lots = o.lots.map((l) => lotCard(l, o)).join('');
    const hist = o.recent.map((h) => `<li><b>${esc(h.name || h.clubName || 'Club')}</b><span>${h.winner ? `to ${esc(h.winner.name || h.winner)}` : 'unsold'}${h.price ? ` · ${usd(h.price)}` : ''}</span></li>`).join('');
    return `<div class="rc-grid">
      ${lots ? K.panel('On the block now', lots, { cls: 'rc-dec' }) : ''}
      ${K.panel('Your consortium', `<p>You are ${esc(o.fame)} in the game. Buying a club takes partners.</p>
        <div class="rc-kv"><span>Partners’ money</span><b>${usd(o.committed)}</b><span>Your own money in</span><b>${usd(o.own)} <span class="rc-step">${K.btn('− $50,000', { k: SEC, size: 'sm', act: 'raOwn', v: -50000 })}${K.btn('+ $50,000', { k: SEC, size: 'sm', act: 'raOwn', v: 50000 })}</span></b><span>You can bid up to</span><b>${usd(o.power)}</b><span>Meetings left this week</span><b>${o.meetingsLeft}</b></div>`)}
      ${K.panel('Businesspeople', `<ul class="rc-list ra-inv">${inv}</ul>`)}
      ${lots ? '' : K.panel('Auction weeks', `<p class="rc-note">Each league sells one club from each division, in its own week after the season.</p><ul class="rc-list">${win}</ul>`)}
      ${hist ? K.panel('Recent sales', `<ul class="rc-list">${hist}</ul>`) : ''}</div>`;
  };
  const lotCard = (l, o) => {
    const bids = l.bids.slice(-6).reverse().map((b) => `<li class="${b.mine ? 'mine' : ''}"><b>${esc(b.who)}</b><em>${usd(b.amount)}</em></li>`).join('');
    const live = l.joined ? `<div class="rc-row">${l.leading ? `<span class="rc-pill">You lead</span>${K.btn('Hold', { k: SEC, size: 'sm', act: 'raPass', d: { id: l.id } })}` : K.btn(`Bid ${usd(l.next)}`, { k: 'pri', size: 'sm', act: 'raBid', d: { id: l.id, amount: l.next }, off: l.next > o.power })}${K.btn('Drop out', { k: 'ghost', size: 'sm', act: 'raDrop', d: { id: l.id } })}</div>`
      : `<div class="rc-row">${K.btn('Dossier', { k: 'ghost', size: 'sm', sheet: 'raDossier', d: { club: l.clubId } })}${K.btn('Join the bidding', { k: SEC, size: 'sm', act: 'raJoin', d: { id: l.id }, off: !o.committed })}</div>`;
    return `<div class="rc-fx ra-lot ${l.leading ? 'in' : ''}"><div><b>${esc(l.name)}</b><small>${esc(l.league)} · reserve ${usd(l.reserve)}${l.leader ? ` · leading: ${esc(l.leader)}` : ''} · rivals: ${l.rivals.filter((r) => r.active).map((r) => esc(r.name)).join(', ') || 'none left'}</small></div>${bids ? `<ul class="rc-list ra-bids">${bids}</ul>` : ''}${live}</div>`;
  };
  const clubPage = (o) => {
    const c = o.club, s = c.setup;
    if (!s.board || !s.squad || !s.manager || !s.goal) {
      let step;
      if (!s.board) step = K.panel('Step 1 · Meet your partners', `<ul class="rc-list">${c.stakes.map((x) => `<li><b>${esc(x.name)}</b><span>${Math.round(x.share * 100)}%${x.wants ? ` · wants ${esc(x.wants)}` : ''}</span></li>`).join('')}</ul><div class="rc-row">${K.btn('Shake hands', { k: 'pri', act: 'raSetup', d: { step: 'board' }, primary: true })}</div>`);
      else if (!s.squad) step = K.panel('Step 2 · Meet the squad', `<ul class="rc-list">${c.dossier.squad.map((p) => `<li><b>${esc(p.name)}</b><span>${p.gender === 'f' ? 'W' : 'M'} · ${p.age} · Level ${p.level.toFixed(1)}</span></li>`).join('')}</ul><div class="rc-row">${K.btn('Done', { k: 'pri', act: 'raSetup', d: { step: 'squad' }, primary: true })}</div>`);
      else if (!s.manager) step = K.panel(`Step 3 · The manager: ${esc(c.manager || '—')}`, `<p>Keep them, or pay them off and bring in someone new.</p><div class="rc-row">${K.btn('Keep', { k: 'pri', act: 'raSetup', d: { step: 'manager', choice: 'keep' } })}${K.btn('Replace', { k: 'danger', act: 'raSetup', d: { step: 'manager', choice: 'replace' } })}</div>`);
      else step = K.panel('Step 4 · The goal for the season', `<p>The partners judge the season by it.</p><div class="rw-list">${c.goals.map((g) => `<button class="rc-chip rw-pick" data-act="raSetup" data-step="goal" data-choice="${g.id}"><b>${esc(g.name)}</b></button>`).join('')}</div>`);
      return `<div class="rc-grid">${K.panel(`${esc(c.name)} is yours`, `<p>${esc(c.league)}, ${esc(c.division)}. The handover takes four steps.</p>`)}${step}</div>`;
    }
    const ag = c.board.agenda;
    const board = ag ? K.panel('Board meeting', ag.items.map((it) => `<div class="ra-item"><p>${esc(it.text)}</p>${ag.answered[it.id] ? '<span class="rc-pill">Decided</span>' : `<div class="rc-row">${it.choices.map((x) => K.btn(esc(x.label), { k: SEC, size: 'sm', act: 'raBoard', d: { item: it.id, choice: x.id } })).join('')}</div>`}</div>`).join(''), { cls: 'rc-dec' }) : '';
    const led = (c.ledger || []).slice(-6).reverse().map((l) => `<li><b>${esc(l.note || `Week ${(l.week % 36) + 1}`)}</b><em class="${l.income - l.costs < 0 ? 'neg' : ''}">${PB.rc.signed(l.income - l.costs)}</em></li>`).join('');
    return `<div class="rc-grid">${board}
      ${K.panel(`${esc(c.name)} <small>${esc(c.league)} · ${esc(c.division)}</small>`, `<div class="rc-kv"><span>Club bank</span><b>${PB.rc.signed(c.balance)}</b><span>Board</span><b>${esc(c.boardMood)}</b><span>Goal</span><b>${esc(c.goalName || '—')}</b><span>Manager</span><b>${esc(c.manager || '—')}</b><span>Your share</span><b>${Math.round((c.stakes.find((x) => x.id === 'me')?.share || 0) * 100)}%</b></div>`)}
      ${K.panel('The club’s money', led ? `<ul class="rc-list">${led}</ul>` : '<p class="rc-note">The first week is still to come.</p>')}
      ${c.sale ? K.panel('Selling up', `<p>${esc(c.sale.buyer)} would buy the club for about ${usd(c.sale.value)}. Your share: ${usd(c.sale.mine)}.</p><div class="rc-row">${K.btn('Sell your stake', { k: 'danger', size: 'sm', act: 'raSellAsk' })}</div>`) : ''}</div>`;
  };

  // ---- home: the press, the rest, What next? ----------------------------------------------------------------
  const news = (av) => `<div class="ra-news">${av.news.map((n) => `<article class="ra-art"><small>${esc(n.outlet)}</small><h4>${esc(n.headline)}</h4>${n.body.map((p) => `<p>${esc(p)}</p>`).join('')}</article>`).join('')}</div>`;
  const home = (v, av) => {
    if (av.phase === 'rest') {
      const log = av.log.slice().reverse().map((l) => lines(l.lines)).join('');
      return `${news(av)}<div class="rc-grid">${K.panel(`Time off <small>${av.restLeft} week${av.restLeft === 1 ? '' : 's'} to go</small>`, log || '<p>The first quiet morning in years.</p>')}</div>`;
    }
    if (av.phase === 'forever') {
      return K.panel('You have stepped away', `<p>Pickleball goes on without you. Your career is saved, just as you left it.</p><div class="rc-row">${K.btn('Reconsider', { k: SEC, act: 'raReconsider' })}${K.btn('Start a new career', { k: 'pri', act: 'raNewAsk' })}</div>`);
    }
    const opt = av.options.map((x) => `<button class="rc-chip rw-pick ra-opt ${x.taken ? 'on' : ''}" data-act="${x.id === 'forever' ? 'raForeverAsk' : 'raChoose'}" data-id="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.text)}</small></button>`).join('');
    return `<div class="rc-grid">${K.panel('What next?', `${av.askedThisWeek ? '<p class="rc-note">You will be asked again next week.</p>' : ''}<div class="rw-list">${opt}</div>`, { cls: 'rc-dec' })}
      ${K.panel('The press, when you retired', av.news.map((n) => `<p><b>${esc(n.outlet)}:</b> ${esc(n.headline)}</p>`).join(''))}</div>`;
  };
  const render = (v) => {
    const c = car(), av = CA.afterView(c);
    if (!av) return `<div class="mt-wrap rx rx-${ROUTE}">${head(v)}${K.panel('Career complete', `<p>${esc(v.retired.summary || 'Your playing career is over.')}</p>`)}${PB.rc.overviewTab(v)}</div>`;
    const t = [['home', av.phase === 'rest' ? 'Time off' : 'Home']];
    if (av.paths.includes('academy') || c.academy?.founded) t.push(['academy', 'Academy']);
    if (av.paths.includes('owner') || c.owners?.club) t.push(['owner', 'Club ownership']);
    t.push(['inbox', 'Inbox'], ['overview', 'Your career']);
    const cur = t.some(([k]) => k === tab('home')) ? tab('home') : 'home';
    const body = { home: () => home(v, av), academy: () => academy(v), owner: () => ownerTab(v), inbox: () => inboxTab(v), overview: () => PB.rc.overviewTab(v) }[cur]();
    const go = av.phase === 'forever' ? '' : `<div class="rc-go">${K.btn(av.phase === 'rest' ? 'Rest another week' : 'Next week', { k: 'pri', size: 'lg', icon: 'next', act: 'raWeek', primary: true })}</div>`;
    return `<div class="mt-wrap rx rx-${ROUTE}">${head(v)}<div class="rc-tabs">${K.tabs(t, cur, 'rcTab')}</div><div class="rc-body">${body}</div>${go}</div>`;
  };
  PB.rcAfter = { render, academy, owner: ownerTab };
})();
