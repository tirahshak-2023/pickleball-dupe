// Crew battles, tournaments, member matches, practice and the treasury's spends, in Route B and Route C.
// The crew service (src/crew-service.js, through PB.crewOp) has always had all of these; the routes only showed
// what already existed. This is the part a person does: challenge a crew, answer a challenge, call a practice,
// pick who plays, ask the treasury for something, lend the crew's gear. Every rule (who may, how many, how much)
// stays in the service: these pages offer what the rules allow and show the service's own answer when it says no.
// The markup uses the route's kit (K) at render time, so it looks like the route it is drawn in.
(() => {
  const S = PB.S, A = PB.acts, R = G.crewRules;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const CE = (PB.cev = {});
  const blankForm = () => ({ kind: 'battle', rival: null, crews: [], size: 'small', length: 'short', entry: 0, when: ['now'], duel: 'singles', opp: null, opp2: null, partner: null });
  S.cev = { form: blankForm(), rivals: null, spend: { kind: null, primary: null, secondary: null, emblem: null, to: [], each: 50, itemId: null }, loan: {}, practice: {}, busy: false };

  // ---- time windows: a few plain choices, each at least an hour, worked out from the clock -------------------------
  const HOUR = 3600e3;
  CE.windows = (now = Date.now()) => {
    const d = new Date(now);
    const at = (days, h) => { const x = new Date(d); x.setDate(x.getDate() + days); x.setHours(h, 0, 0, 0); return x.getTime(); };
    const toSat = ((6 - d.getDay()) + 7) % 7 || 7;
    return [
      ['now', 'Now, for the next 2 hours', now, now + 2 * HOUR],
      ['tonight', 'Tonight, 7 to 10 pm', at(0, 19), at(0, 22)],
      ['tomorrow', 'Tomorrow evening, 6 to 10 pm', at(1, 18), at(1, 22)],
      ['weekend', 'Saturday, 10 am to 6 pm', at(toSat, 10), at(toSat, 18)],
    ].filter(([, , s, e]) => e - Math.max(s, now) >= HOUR).map(([id, label, s, e]) => ({ id, label, start: s, end: e }));
  };
  const chosenWindows = () => CE.windows().filter((w) => S.cev.form.when.includes(w.id)).map(({ start, end }) => ({ start, end }));
  const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const day = (t) => { const d = new Date(t), today = new Date(); const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.setHours(0, 0, 0, 0)) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : d.toLocaleDateString([], { weekday: 'short' }); };
  const span = (w) => w ? `${day(w.start)} ${clock(w.start)} to ${clock(w.end)}` : '';

  // ---- what the crew view says about me and my crew -----------------------------------------------------------
  const crew = () => D.CREW;
  const can = (perm) => !!crew().can?.[perm];
  const raw = () => crew().raw || {};
  const meRid = () => crew().all.find((m) => m.me)?.rid;
  const events = () => crew().battles.map((b) => ({ ...b.ev, line: b })).filter((e) => e && e.id);
  const OPEN = ['proposed', 'no-overlap', 'agreed', 'live'];
  // a challenge my crew has not answered yet, and I am the one who answers for it
  CE.needsMe = (e) => {
    if (!['proposed', 'no-overlap'].includes(e.status)) return false;
    if (e.kind === 'battle' || e.kind === 'tournament') return can('schedule') && e.host !== crew().id && !e.answers?.[crew().id];
    if (e.kind === 'duel' || e.kind === 'practice') return !e.answers?.[meRid()] && (e.kind === 'practice' || (e.players || []).some((p) => p.id === meRid()));
    return false;
  };
  CE.waiting = () => events().filter(CE.needsMe).length;

  const STATUS = { proposed: 'Waiting for an answer', 'no-overlap': 'No time suits both: offer others', agreed: 'Time agreed', live: 'Playing now', done: 'Finished', cancelled: 'Cancelled', expired: 'Ran out of time' };
  const title = (e) => {
    const others = (e.crews || []).filter((id) => id !== crew().id).map((id) => e.names?.[id] || 'A crew');
    if (e.kind === 'battle') return `${crew().name} v ${others[0] || 'a crew'}`;
    if (e.kind === 'tournament') return `Tournament, ${e.crews.length} crews`;
    if (e.kind === 'duel') return `Member match: ${(e.sides?.a || []).map((p) => p.name).join(' and ')} v ${(e.sides?.b || []).map((p) => p.name).join(' and ')}`;
    return 'Crew practice';
  };
  const sub = (e) => [R.LINE_SET_NAMES[e.size] || (e.ladder ? (e.ladder === 'doubles' ? 'Doubles' : 'Singles') : ''), R.LENGTH_NAMES[e.length] || '', e.entry ? `${fmt(e.entry)} Coins entry` : ''].filter(Boolean).join(' · ');

  // ---- one event as a card: what it is, when, where it stands, and what I can do about it -------------------------
  CE.card = (e) => {
    const mine = e.host === crew().id || e.by === meRid();
    const acts = [];
    if (CE.needsMe(e)) {
      acts.push(K.btn(e.kind === 'practice' ? 'Sign me up' : 'Accept', { k: 'pri', size: 'sm', icon: 'check', act: 'cevAnswer', d: { id: e.id, ok: 'true' } }));
      if (e.kind !== 'practice') acts.push(K.btn('Other times', { k: SEC, size: 'sm', icon: 'calendar', act: 'cevTimes', d: { id: e.id, mode: 'counter' } }));
      acts.push(K.btn('Decline', { k: SEC, size: 'sm', act: 'cevAnswer', d: { id: e.id, ok: 'false' } }));
    }
    if (e.status === 'no-overlap' && mine && (e.kind === 'battle' || e.kind === 'tournament' ? can('schedule') : true)) acts.push(K.btn('Offer other times', { k: 'pri', size: 'sm', icon: 'calendar', act: 'cevTimes', d: { id: e.id, mode: 'repropose' } }));
    if ((e.kind === 'battle' || e.kind === 'tournament') && ['proposed', 'no-overlap', 'agreed'].includes(e.status) && can('lineup') && !CE.needsMe(e)) acts.push(K.btn(e.lineup ? 'Change the lines' : 'Pick the lines', { k: SEC, size: 'sm', icon: 'crew', act: 'cevLineup', d: { id: e.id } }));
    if (e.status === 'live' && e.myLine) acts.push(K.btn('Play your line', { k: 'pri', size: 'sm', icon: 'play', act: 'crewPlay', d: { id: e.id } }));
    let extra = '';
    if (e.kind === 'practice' && ['agreed', 'live'].includes(e.status) && e.answers?.[meRid()]?.status === 'accepted') {
      const pool = (e.players || []).filter((p) => p.id !== meRid() && e.answers?.[p.id]?.status === 'accepted');
      extra = e.status === 'live'
        ? (pool.length ? `<div class="cev-pool"><small>Signed up: pick who to play</small>${pool.map((p) => K.btn(`${esc(p.name)} <em>${(p.level ?? 2.5).toFixed(2)}</em>`, { k: SEC, size: 'sm', act: 'cevPractice', d: { id: e.id, opp: p.id } })).join('')}</div>`
          : '<p class="cev-dim">Nobody else has signed up yet. Crew-mates join during the window.</p>')
        : `<p class="cev-dim">${pool.length} crew-mate${pool.length === 1 ? '' : 's'} signed up so far.</p>`;
    }
    if (e.status === 'agreed' && (e.kind === 'battle' || e.kind === 'tournament')) {
      acts.push(e.sitOut ? K.btn('I can play', { k: SEC, size: 'sm', act: 'cevAvail', d: { id: e.id, on: 'true' } }) : K.btn('Sit this one out', { k: SEC, size: 'sm', act: 'cevAvail', d: { id: e.id, on: 'false' } }));
      if (e.lineup) extra += `<div class="cev-lines">${e.lineup.map((l, i) => `<span><small>${(e.lines?.[i] || 'line') === 'doubles' ? 'Doubles' : 'Singles'} ${i + 1}</small><b>${l.map((p) => esc(p.me ? 'You' : p.name)).join(' and ') || 'Open'}</b></span>`).join('')}</div><p class="cev-dim">Picked by ${esc(e.lineupBy || 'the Coach')}. Lines fill themselves when the window opens.</p>`;
      else extra += `<p class="cev-dim">${can('lineup') ? 'Pick the lines, or leave it: when the window opens, open lines are filled by Level.' : 'The Coach picks the lines. Open lines are filled by Level when the window opens.'}</p>`;
    }
    if (['live', 'done'].includes(e.status) && e.fixtures?.length) {
      extra += `<div class="cev-fx">${e.fixtures.slice(0, 6).map((fx) => `<div><small>${esc(e.names?.[fx.a] || '')} v ${esc(e.names?.[fx.b] || '')}</small>${fx.lines.map((l) => `<span class="${l.mine ? 'me' : ''} ${l.result ? 'set' : ''}"><i>${l.kind === 'doubles' ? 'D' : 'S'}${l.i + 1}</i>${esc(l.a.map((p) => p.me ? 'You' : p.name).join(' & ') || 'Nobody free')} v ${esc(l.b.map((p) => p.me ? 'You' : p.name).join(' & ') || 'Nobody free')}${l.result ? `<b>${![fx.a, fx.b].includes(crew().id) ? `${esc(e.names?.[l.result.winner === 'a' ? fx.a : fx.b] || '')} won` : (l.result.winner === 'a') === (fx.a === crew().id) ? 'Won' : 'Lost'}${!l.a.length || !l.b.length ? ' (walkover)' : ''}</b>` : l.waiting ? '<b>Reported</b>' : ''}</span>`).join('')}</div>`).join('')}</div>`;
    }
    if (e.status === 'done' && e.result?.winner) extra += `<p class="cev-res ${e.result.winner === crew().id ? 'w' : 'l'}">${e.result.winner === crew().id ? 'Your crew won' : `${esc(e.names?.[e.result.winner] || 'They')} won`}</p>`;
    if (mine && ['proposed', 'no-overlap', 'agreed'].includes(e.status)) acts.push(K.btn('Cancel', { k: SEC, size: 'sm', act: 'cevCancel', d: { id: e.id } }));
    const w = e.agreed ? `Agreed: ${span(e.agreed)}` : e.proposed?.length ? `Offered: ${e.proposed.slice(0, 3).map(span).join(' · ')}` : '';
    return `<article class="cev-card st-${e.status} k-${e.kind}">
      <header><div><small>${esc(R.EVENT_KINDS[e.kind] || '')}</small><b>${esc(title(e))}</b><em>${esc(sub(e))}</em></div><span class="cev-st">${esc(STATUS[e.status] || e.status)}</span></header>
      ${w ? `<p class="cev-when">${ic('calendar')}${esc(w)}</p>` : ''}${extra}${acts.length ? `<div class="cev-acts">${acts.join('')}</div>` : ''}</article>`;
  };

  // ---- the Battles page: what is waiting for me, what is set, what to start --------------------------------------
  CE.page = () => {
    const evs = events(), open = evs.filter((e) => OPEN.includes(e.status)), done = evs.filter((e) => !OPEN.includes(e.status)).slice(0, 4);
    const ask = open.filter(CE.needsMe), rest = open.filter((e) => !CE.needsMe(e));
    const start = [
      can('schedule') ? K.btn('Challenge a crew', { k: 'pri', icon: 'trophy', act: 'cevNew', v: 'battle' }) : '',
      can('schedule') ? K.btn('Host a tournament', { k: SEC, icon: 'trophy', act: 'cevNew', v: 'tournament' }) : '',
      K.btn('Member match', { k: SEC, icon: 'paddle', act: 'cevNew', v: 'duel' }),
      K.btn('Call a practice', { k: SEC, icon: 'ball', act: 'cevNew', v: 'practice' }),
    ].filter(Boolean).join('');
    return `<div class="cev-page">
      ${ask.length ? `<section class="cev-sec"><h3>Waiting for your answer</h3>${ask.map(CE.card).join('')}</section>` : ''}
      <section class="cev-sec"><h3>Coming up</h3>${rest.length ? rest.map(CE.card).join('') : K.empty('Nothing planned', can('schedule') ? 'Challenge a crew near your Level, or call a practice for your crew-mates.' : 'Your Coach sets up battles. You can still start a member match or call a practice.')}</section>
      <section class="cev-sec cev-start"><h3>Start something</h3><div class="cev-acts">${start}</div>
        <p class="cev-dim">Everything is played in a time window both sides agree, never at one exact minute.${can('schedule') ? '' : ' Only the Coach answers challenges and hosts for the crew.'}</p></section>
      ${done.length ? `<section class="cev-sec"><h3>Finished</h3>${done.map(CE.card).join('')}</section>` : ''}
    </div>`;
  };

  // ---- starting something: one sheet, its fields depend on the kind ---------------------------------------------
  const pills = (name, list, cur, multi = false) => `<div class="cev-pills">${list.map(([v, l]) => `<button class="${(multi ? cur.includes(v) : cur === v) ? 'on' : ''}" data-act="cevForm" data-k="${name}" data-v="${esc(v)}" aria-pressed="${multi ? cur.includes(v) : cur === v}">${l}</button>`).join('')}</div>`;
  const field = (label, body, note = '') => `<div class="cev-f"><b>${label}</b>${body}${note ? `<small>${note}</small>` : ''}</div>`;
  const loadRivals = async () => {
    if (S.cev.busy) return;
    S.cev.busy = true;
    const r = await G.crew.call('directory', { near: raw().level, limit: 20 });
    S.cev.rivals = (r?.crews || []).filter((x) => x.id !== crew().id);
    S.cev.busy = false;
    PB.refreshSheet();
  };
  PB.sheet('cev-new', {
    kind: 'modal',
    render() {
      const f = S.cev.form, kind = f.kind;
      const HEAD = { battle: ['Challenge a crew', 'Your best players against theirs, line by line.'], tournament: ['Host a tournament', 'Three to eight crews, everyone plays everyone.'], duel: ['Member match', 'You against crew-mates. It counts toward Level.'], practice: ['Call a practice', 'Crew-mates sign up for the window. Practice never changes Level.'] }[kind];
      const mates = crew().all.filter((m) => !m.me);
      let body = '';
      if (kind === 'battle' || kind === 'tournament') {
        if (!S.cev.rivals) { loadRivals(); body += field(kind === 'battle' ? 'Against' : 'Invite', '<p class="cev-dim">Finding crews near your Level…</p>'); }
        else body += field(kind === 'battle' ? 'Against' : `Invite 2 to ${R.LIMITS.tournamentCrews[1] - 1} crews`, S.cev.rivals.length
          ? `<div class="cev-pick">${S.cev.rivals.slice(0, 10).map((c) => { const on = kind === 'battle' ? f.rival === c.id : f.crews.includes(c.id); return `<button class="${on ? 'on' : ''}" data-act="cevForm" data-k="${kind === 'battle' ? 'rival' : 'crews'}" data-v="${c.id}" aria-pressed="${on}"><b>${esc(c.name)}</b><small>${esc(c.tag || '')} · Level ${(c.level ?? 2.5).toFixed(2)} · ${c.size ?? c.members ?? ''} players</small></button>`; }).join('')}</div>`
          : '<p class="cev-dim">No other crews right now.</p>');
        if (kind === 'battle' && f.rival && can('scout')) {
          const rep = S.cev.scout?.[f.rival];
          body += field('Scouting', rep ? scoutView(rep) : `${K.btn('Scout them', { k: SEC, size: 'sm', icon: 'search', act: 'cevScout', v: f.rival })}<p class="cev-dim">See their players, Levels and how their lines have done.</p>`);
        }
        body += field('Lines', pills('size', Object.keys(R.LINE_SETS).map((k) => [k, R.LINE_SET_NAMES[k]]), f.size));
        if (kind === 'tournament') body += field('Entry', pills('entry', R.LIMITS.entryTiers.map((n) => [String(n), n ? `${fmt(n)} Coins` : 'Free']), String(f.entry)), 'Paid from each crew\'s treasury; the winner takes the pot.');
      }
      if (kind === 'duel') {
        body += field('Format', pills('duel', [['singles', 'Singles'], ['doubles', 'Doubles']], f.duel));
        body += field(f.duel === 'doubles' ? 'Opponents (two)' : 'Opponent', `<div class="cev-pick">${mates.map((m) => { const on = f.opp === m.rid || f.opp2 === m.rid; return `<button class="${on ? 'on' : ''}" data-act="cevForm" data-k="opp" data-v="${m.rid}" aria-pressed="${on}"><b>${esc(m.name)}</b><small>Level ${m.level.toFixed(2)}${m.cpu ? ' · Computer-run' : ''}</small></button>`; }).join('') || '<p class="cev-dim">Nobody else is in your crew yet.</p>'}</div>`);
        if (f.duel === 'doubles') body += field('Your partner', `<div class="cev-pick">${mates.filter((m) => m.rid !== f.opp && m.rid !== f.opp2).map((m) => `<button class="${f.partner === m.rid ? 'on' : ''}" data-act="cevForm" data-k="partner" data-v="${m.rid}" aria-pressed="${f.partner === m.rid}"><b>${esc(m.name)}</b><small>Level ${m.level.toFixed(2)}</small></button>`).join('')}</div>`);
      }
      if (kind !== 'duel') body += field('Game length', pills('length', Object.entries(R.LENGTH_NAMES), f.length));
      body += field('When', pills('when', CE.windows().map((w) => [w.id, w.label]), f.when, true), kind === 'practice' ? 'Pick one or more.' : 'Pick one or more. They pick what suits them.');
      const ready = f.when.length && (kind === 'battle' ? !!f.rival : kind === 'tournament' ? f.crews.length >= R.LIMITS.tournamentCrews[0] - 1 : kind === 'duel' ? (f.duel === 'doubles' ? f.opp && f.opp2 && f.partner : !!f.opp) : true);
      const go = { battle: 'Send the challenge', tournament: 'Send the invitations', duel: 'Send the challenge', practice: 'Call the practice' }[kind];
      return `<h3>${HEAD[0]}</h3><div class="mbody cev-sheet"><p>${HEAD[1]}</p>${body}</div>
        <div class="mact">${K.btn('Cancel', { k: SEC, close: true })}${K.btn(go, { k: 'pri', act: 'cevSend', primary: true, off: !ready })}</div>`;
    },
  });
  A.cevNew = ({ v }) => { S.cev.form = { ...blankForm(), kind: v || 'battle' }; PB.openSheet('cev-new'); return false; };
  // the Analyst's look at a rival before challenging: who plays, how strong, how their lines have gone
  const pct = (x) => x.n ? `${x.won} of ${x.n} won` : 'none played yet';
  const scoutView = (r) => {
    const top = r.members.slice(0, 6).map((m) => { const t = Object.values(m.levels || {}).filter((x) => typeof x === 'number'); return `<span><b>${esc(m.name)}</b><em>${t.length ? Math.max(...t).toFixed(2) : 'New'}</em></span>`; }).join('');
    // the scouting focus: study one style; simulated lines against players of that style go a little better
    const NAMES = { allround: 'All-rounders', banger: 'Bangers', dinker: 'Dinkers', lobber: 'Lobbers', counter: 'Counterpunchers' };
    const cur = crew().raw?.focus || null;
    const styles = Object.entries(r.styles || {}).sort((a, b) => b[1] - a[1]);
    const mix = styles.map(([k, n]) => `${n} ${NAMES[k] || k}`).join(' · ');
    const pick = `<div class="cev-pills">${Object.keys(NAMES).map((k) => `<button class="${cur === k ? 'on' : ''}" data-act="cevFocus" data-v="${k}" aria-pressed="${cur === k}">${NAMES[k]}</button>`).join('')}</div>`;
    return `<div class="cev-scout"><div class="cev-lines">${top}</div><p class="cev-dim">${r.members.length} players · ${r.events} battles played · singles lines ${pct(r.lines.singles)} · doubles lines ${pct(r.lines.doubles)}</p>
      <p class="cev-dim">They play: ${esc(mix || 'unknown')}. Your crew's scouting focus (lines played by the computer go a little better against that style):</p>${pick}</div>`;
  };
  A.cevFocus = async ({ v }) => {
    const cur = crew().raw?.focus || null;
    await PB.crewOp('setFocus', { crewId: crew().id, focus: cur === v ? null : v }, cur === v ? 'Scouting focus cleared.' : 'Scouting focus set.');
    return false;
  };
  A.cevScout = async ({ v }) => {
    const r = await PB.crewOp('scout', { crewId: crew().id, targetId: v });
    if (r?.ok) { S.cev.scout = { ...(S.cev.scout || {}), [v]: r.report }; PB.refreshSheet(); }
    return false;
  };
  A.cevForm = ({ k, v }) => {
    const f = S.cev.form;
    if (k === 'when') f.when = f.when.includes(v) ? f.when.filter((x) => x !== v) : [...f.when, v];
    else if (k === 'crews') f.crews = f.crews.includes(v) ? f.crews.filter((x) => x !== v) : [...f.crews, v].slice(0, R.LIMITS.tournamentCrews[1] - 1);
    else if (k === 'opp') {
      if (f.duel === 'singles') f.opp = f.opp === v ? null : v;
      else if (f.opp === v) f.opp = null; else if (f.opp2 === v) f.opp2 = null; else if (!f.opp) f.opp = v; else f.opp2 = v;
      if (f.partner === v) f.partner = null;
    } else if (k === 'duel') Object.assign(f, { duel: v, opp: null, opp2: null, partner: null });
    else if (k === 'entry') f.entry = +v;
    else if (k === 'rival' || k === 'partner') f[k] = f[k] === v ? null : v;
    else f[k] = v;
    PB.refreshSheet(); return false;
  };
  A.cevSend = async () => {
    const f = S.cev.form, windows = chosenWindows(), base = { crewId: crew().id, kind: f.kind, windows };
    const args = f.kind === 'battle' ? { ...base, invite: [f.rival], size: f.size, length: f.length }
      : f.kind === 'tournament' ? { ...base, invite: f.crews, size: f.size, length: f.length, entry: f.entry }
        : f.kind === 'duel' ? { ...base, opponents: f.duel === 'doubles' ? [f.opp, f.opp2] : [f.opp], partner: f.duel === 'doubles' ? f.partner : null }
          : { ...base, length: f.length };
    const ok = { battle: 'Challenge sent. They answer within a few minutes.', tournament: f.entry ? 'Invitations sent. Your entry waits in the Treasury for two signatures.' : 'Invitations sent.', duel: 'Challenge sent.', practice: 'Practice called. Crew-mates sign up for the window.' }[f.kind];
    const r = await PB.crewOp('createEvent', args, ok);
    if (r?.ok) { PB.closeOverlay(true); S.tab.crew = 'battles'; S.cev.form = blankForm(); PB.refresh?.(); }
    return false;
  };
  A.cevAnswer = ({ id, ok }) => { const yes = ok === 'true'; PB.crewOp('respondEvent', { eventId: id, accept: yes }, yes ? 'Answered. The time is set once both sides agree.' : 'Declined.'); return false; };
  A.cevCancel = ({ id }) => { PB.confirm('Cancel this?', '<p>It is cancelled for everyone. Paid entries go back to the treasuries.</p>', 'Cancel it', 'cevCancelOk', { id, danger: true }); return false; };
  A.cevCancelOk = ({ id }) => { PB.closeOverlay(true); PB.crewOp('cancelEvent', { eventId: id }, 'Cancelled'); return false; };
  A.cevAvail = ({ id, on }) => { const yes = on === 'true'; PB.crewOp('setAvailability', { eventId: id, available: yes }, yes ? 'You are in.' : 'You sit this one out.'); return false; };
  A.cevPractice = async ({ id, opp }) => {
    const r = await G.crew.matchSpec(id, { opponents: [opp] });
    if (!r?.ok) { PB.toast(esc(r?.message || 'No match to play right now'), 'bad'); return false; }
    PB.toVersus({ kind: 'crew', spec: r.spec }, { kind: 'crew', title: r.spec.title || 'Crew practice' });
    return false;
  };

  // ---- the lines: who plays which line (the Coach); a gap is filled by Level when the window opens ----------------
  const lineName = (kind, i) => `${kind === 'doubles' ? 'Doubles' : 'Singles'} ${i + 1}`;
  PB.sheet('cev-lineup', {
    kind: 'modal',
    render() {
      const L0 = S.cev.lineup, e = events().find((x) => x.id === L0?.id);
      if (!e) return `<h3>The lines</h3><div class="mbody"><p>That event has moved on.</p></div><div class="mact">${K.btn('Close', { k: SEC, close: true, primary: true })}</div>`;
      const ms = crew().all, set = e.lines || [];
      const rows = set.map((kind, i) => {
        const want = kind === 'doubles' ? 2 : 1, cur = L0.lines[i] || [];
        return field(`${lineName(kind, i)} <small>${cur.length} of ${want}</small>`, `<div class="cev-pills">${ms.map((m) => { const on = cur.includes(m.rid), elsewhere = !on && L0.lines.some((l, j) => j !== i && l.includes(m.rid)); return `<button class="${on ? 'on' : ''} ${elsewhere ? 'busy' : ''}" data-act="cevLine" data-i="${i}" data-v="${m.rid}" aria-pressed="${on}">${esc(m.me ? 'You' : m.name)} <em>${(+m.level || 0).toFixed(2)}</em></button>`; }).join('')}</div>`);
      }).join('');
      return `<h3>Pick the lines</h3><div class="mbody cev-sheet"><p>${esc(title(e))}. A player plays one line; picking someone again moves them. Leave a line open and it is filled by Level when the window opens.</p>${rows}</div>
        <div class="mact">${K.btn('Clear', { k: SEC, act: 'cevLineClear' })}${K.btn('Cancel', { k: SEC, close: true })}${K.btn('Save the lines', { k: 'pri', act: 'cevLineSave', primary: true })}</div>`;
    },
  });
  A.cevLineup = ({ id }) => {
    const e = events().find((x) => x.id === id); if (!e) return false;
    S.cev.lineup = { id, lines: (e.lines || []).map((_, i) => (e.lineup?.[i] || []).map((p) => p.id)) };
    PB.openSheet('cev-lineup'); return false;
  };
  A.cevLine = ({ i, v }) => {
    const L0 = S.cev.lineup, e = events().find((x) => x.id === L0.id), n = +i, want = (e?.lines?.[n] === 'doubles') ? 2 : 1;
    const line = L0.lines[n];
    if (line.includes(v)) L0.lines[n] = line.filter((x) => x !== v);
    else { L0.lines = L0.lines.map((l) => l.filter((x) => x !== v)); L0.lines[n] = [...L0.lines[n], v].slice(-want); }
    PB.refreshSheet(); return false;
  };
  A.cevLineClear = () => { S.cev.lineup.lines = S.cev.lineup.lines.map(() => []); PB.refreshSheet(); return false; };
  A.cevLineSave = async () => { const L0 = S.cev.lineup; const r = await PB.crewOp('setLineup', { eventId: L0.id, lines: L0.lines }, 'Lines saved'); if (r?.ok) PB.closeOverlay(true); return false; };

  // ---- other times: answer with your own windows, or offer new ones when nothing overlaps -------------------------
  PB.sheet('cev-times', {
    kind: 'modal',
    render() {
      const T0 = S.cev.times, e = events().find((x) => x.id === T0?.id);
      if (!e) return `<h3>Other times</h3><div class="mbody"><p>That event has moved on.</p></div><div class="mact">${K.btn('Close', { k: SEC, close: true, primary: true })}</div>`;
      const theirs = e.proposed?.length ? `<p class="cev-dim">They offered: ${e.proposed.slice(0, 3).map(span).join(' · ')}</p>` : '';
      return `<h3>${T0.mode === 'counter' ? 'Answer with other times' : 'Offer other times'}</h3><div class="mbody cev-sheet"><p>${esc(title(e))}.</p>${theirs}
        ${field('When suits you', pills('when', CE.windows().map((w) => [w.id, w.label]), S.cev.form.when, true), 'Pick one or more. The earliest stretch both sides share becomes the time.')}</div>
        <div class="mact">${K.btn('Cancel', { k: SEC, close: true })}${K.btn('Send these times', { k: 'pri', act: 'cevTimesSend', primary: true, off: !S.cev.form.when.length })}</div>`;
    },
  });
  A.cevTimes = ({ id, mode }) => { S.cev.times = { id, mode }; S.cev.form = { ...blankForm(), when: ['tonight', 'tomorrow'] }; PB.openSheet('cev-times'); return false; };
  A.cevTimesSend = async () => {
    const T0 = S.cev.times, windows = chosenWindows();
    const r = T0.mode === 'counter' ? await PB.crewOp('respondEvent', { eventId: T0.id, accept: true, windows }, 'Your times are sent.') : await PB.crewOp('reproposeEvent', { eventId: T0.id, windows }, 'New times offered.');
    if (r?.ok) PB.closeOverlay(true);
    return false;
  };

  // ---- the treasury: ask it for something (the Captain or a Treasurer), and lend the crew's gear ------------------
  const SWATCH = ['#e2432a', '#ff8a1f', '#ffd23f', '#3ad07a', '#1fb8a4', '#2f7bd9', '#7a5cff', '#e04fa0', '#f2f2f2', '#1c2433'];
  const L = () => R.LIMITS;
  const spendKinds = () => {
    const c = raw(), court = c.court || 0;
    return [
      ['banner', 'New banner and kit colours', L().bannerPrice],
      ['training', `Training week (${L().trainingWeekDays} days): crew practice pays more`, L().trainingWeekPrice, c.training ? 'A training week is running' : ''],
      ['court', court < L().courtPrices.length ? `Practice courts, level ${court + 1}` : 'Practice courts', L().courtPrices[court], court >= L().courtPrices.length ? 'Fully built' : ''],
      ['slot', `One more member slot (${crew().capacity || 0} now)`, crew().slotPrice || L().slotPrice, (crew().capacity || 0) >= L().maxCap ? 'The crew is as big as it gets' : ''],
      ['locker', `A bigger gear locker (${c.lockerSize || L().lockerStart} spaces now)`, L().lockerPrice, (c.lockerSize || 0) >= L().lockerMax ? 'As big as it gets' : ''],
      ['gear', 'Gear for the locker, to lend to members', null],
      ['bonus', 'A prize bonus for members', null],
    ];
  };
  PB.sheet('cev-spend', {
    kind: 'modal',
    render() {
      const s = S.cev.spend, free = (crew().treasury || 0) - (raw().reserved || 0);
      const list = `<div class="cev-pick">${spendKinds().map(([k, l, price, off]) => `<button class="${s.kind === k ? 'on' : ''}" data-act="cevSpendKind" data-v="${k}" ${off ? 'disabled' : ''} aria-pressed="${s.kind === k}"><b>${esc(l)}</b><small>${off ? esc(off) : price != null ? `${fmt(price)} Coins` : 'You choose'}</small></button>`).join('')}</div>`;
      let more = '';
      if (s.kind === 'banner') {
        more = field('Main colour', `<div class="cev-sw">${SWATCH.map((c) => `<button style="--c:${c}" class="${(s.primary || crew().a) === c ? 'on' : ''}" data-act="cevSpendSet" data-k="primary" data-v="${c}" aria-label="Main colour ${c}"></button>`).join('')}</div>`)
          + field('Second colour', `<div class="cev-sw">${SWATCH.map((c) => `<button style="--c:${c}" class="${(s.secondary || crew().b) === c ? 'on' : ''}" data-act="cevSpendSet" data-k="secondary" data-v="${c}" aria-label="Second colour ${c}"></button>`).join('')}</div>`)
          + `<div class="cev-ban" style="--a:${s.primary || crew().a};--b:${s.secondary || crew().b}"><b>${esc(crew().tag)}</b><span>${esc(crew().name)}</span></div>`;
      }
      if (s.kind === 'gear') {
        const have = new Set((raw().locker || []).map((g) => g.id));
        const items = D.GEAR.filter((g) => L().gearPrices[g.rar] && !have.has(g.id) && !/look|kit/.test(g.slot)).slice(0, 18);
        more = field('Which piece', `<div class="cev-pick g">${items.map((g) => `<button class="${s.itemId === g.id ? 'on' : ''}" data-act="cevSpendSet" data-k="itemId" data-v="${g.id}" aria-pressed="${s.itemId === g.id}"><b>${esc(g.name)}</b><small>${esc(D.RARITY[g.rar]?.n || g.rar)} · ${fmt(L().gearPrices[g.rar])} Coins</small></button>`).join('')}</div>`, 'The crew owns it and lends it to members for up to a month.');
      }
      if (s.kind === 'bonus') {
        const ms = crew().all;
        more = field('Who gets it', `<div class="cev-pick">${ms.map((m) => `<button class="${s.to.includes(m.rid) ? 'on' : ''}" data-act="cevSpendSet" data-k="to" data-v="${m.rid}" aria-pressed="${s.to.includes(m.rid)}"><b>${esc(m.me ? 'You' : m.name)}</b><small>${esc(m.roles.join(', '))}</small></button>`).join('')}</div>`)
          + field('Coins each', pills('each', [25, 50, 100, 250, 500].map((n) => [String(n), fmt(n)]), String(s.each)));
      }
      const price = s.kind === 'gear' ? (s.itemId ? L().gearPrices[D.GBY[s.itemId]?.rar] : 0) : s.kind === 'bonus' ? s.each * s.to.length : spendKinds().find(([k]) => k === s.kind)?.[2] || 0;
      const ready = s.kind && (s.kind !== 'gear' || s.itemId) && (s.kind !== 'bonus' || s.to.length) && (s.kind !== 'banner' || s.primary || s.secondary);
      return `<h3>Ask the treasury</h3><div class="mbody cev-sheet"><p>Every spend needs two signatures: the Captain and a Treasurer, two different people. Asking signs it for you.</p>
        ${field('What for', list)}${more}
        <p class="cev-sum">Free in the treasury: <b>${fmt(Math.max(0, free))} Coins</b>${price ? ` · This costs <b>${fmt(price)} Coins</b>` : ''}</p></div>
        <div class="mact">${K.btn('Cancel', { k: SEC, close: true })}${K.btn('Ask for it', { k: 'pri', act: 'cevSpendSend', primary: true, off: !ready || price > free })}</div>`;
    },
  });
  A.cevSpend = () => { S.cev.spend = { kind: null, primary: null, secondary: null, emblem: null, to: [], each: 50, itemId: null }; PB.openSheet('cev-spend'); return false; };
  A.cevSpendKind = ({ v }) => { S.cev.spend.kind = v; PB.refreshSheet(); return false; };
  A.cevSpendSet = ({ k, v }) => { const s = S.cev.spend; if (k === 'to') s.to = s.to.includes(v) ? s.to.filter((x) => x !== v) : [...s.to, v]; else if (k === 'each') s.each = +v; else s[k] = v; PB.refreshSheet(); return false; };
  A.cevSpendSend = async () => {
    const s = S.cev.spend, args = { crewId: crew().id, kind: s.kind };
    if (s.kind === 'banner') Object.assign(args, { primary: s.primary || crew().a, secondary: s.secondary || crew().b });
    if (s.kind === 'gear') args.itemId = s.itemId;
    if (s.kind === 'bonus') Object.assign(args, { to: s.to, each: s.each });
    const r = await PB.crewOp('raiseSpend', args, 'Asked. It waits for the second signature.');
    if (r?.ok) PB.closeOverlay(true);
    return false;
  };
  // the bonus amount pills reuse cevForm's markup: send them to the spend
  const formAct = A.cevForm;
  A.cevForm = (d) => (d.k === 'each' ? A.cevSpendSet(d) : formAct(d));

  // the crew locker: what it holds, who has what, lend and take back (a Treasurer)
  CE.locker = () => {
    const c = raw(), items = c.locker || [], mates = crew().all;
    if (!items.length) return `<p class="cev-dim">The locker is empty (${c.lockerSize || L().lockerStart} spaces). ${can('raiseSpend') ? 'Ask the treasury for gear to lend to members.' : 'The Captain or a Treasurer can buy gear for it.'}</p>`;
    return `<div class="cev-lock">${items.map((g) => {
      const pick = S.cev.loan[g.id];
      const act = g.holder ? `<span class="cev-dim">With ${esc(g.holder)}</span>${can('gearLoans') ? K.btn('Take back', { k: SEC, size: 'sm', act: 'cevRecall', d: { id: g.id } }) : ''}`
        : can('gearLoans') ? `<div class="cev-pills">${mates.slice(0, 8).map((m) => `<button class="${pick === m.rid ? 'on' : ''}" data-act="cevLoanTo" data-id="${g.id}" data-v="${m.rid}">${esc(m.me ? 'You' : m.name)}</button>`).join('')}</div>${K.btn('Lend for a week', { k: 'pri', size: 'sm', act: 'cevLend', d: { id: g.id }, off: !pick })}` : '<span class="cev-dim">In the locker</span>';
      return `<div class="cev-li"><b>${esc(g.name)}</b><small>${esc(D.RARITY[g.rarity]?.n || g.rarity)}</small>${act}</div>`;
    }).join('')}</div>`;
  };
  A.cevLoanTo = ({ id, v }) => { S.cev.loan[id] = S.cev.loan[id] === v ? null : v; PB.refresh?.(); return false; };
  A.cevLend = ({ id }) => { const to = S.cev.loan[id]; if (!to) return false; PB.crewOp('loanGear', { crewId: crew().id, itemId: id, to, days: 7 }, 'Lent for a week'); S.cev.loan[id] = null; return false; };
  A.cevRecall = ({ id }) => { PB.crewOp('recallGear', { crewId: crew().id, itemId: id }, 'Back in the locker'); return false; };
})();
