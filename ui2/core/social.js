// Crews and follows, from the game's Crew client (src/crew-client.js: the server when there is one, else the
// local-first service). The client is asynchronous, so this keeps the last answer in PB.social and projects it
// into the shapes the screens read (D.CREW, D.FRIENDS, S.crew, S.friends). Actions call the client, then reload.
(() => {
  const S = PB.S, C = G.crew, ROLE = G.meta.roles;
  const SOC = PB.social = { mine: null, directory: [], suggestions: [], at: 0, busy: null };
  const ago = (t) => { if (!t) return ''; const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 2 ? 'Online' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  const topLevel = (x) => x?.top?.level ?? x?.levels?.singles ?? x?.level ?? 2.5;

  // Load (or reload) everything the social screens need. Cheap to call: at most once every few seconds unless forced.
  PB.socialLoad = (force = false) => {
    if (SOC.busy) return SOC.busy;
    if (!force && Date.now() - SOC.at < 8000) return Promise.resolve(SOC.mine);
    SOC.busy = (async () => {
      try {
        const mine = await C.refresh();
        if (mine?.ok) SOC.mine = mine;
        if (!SOC.mine?.crew) { const d = await C.call('directory', { near: PB.S.lv?.singles }); if (d?.ok) SOC.directory = d.crews || []; }
        const s = await C.call('suggestions'); if (s?.ok) SOC.suggestions = s.players || [];
      } catch (e) { /* offline: keep what we had */ }
      SOC.at = Date.now(); SOC.busy = null;
      if (PB.live && PB.cur && ['hub', 'crew', 'friends', 'play', 'profile'].includes(PB.cur)) PB.refresh();
      return SOC.mine;
    })();
    return SOC.busy;
  };
  // Run a Crew operation, toast its message on failure, reload on success.
  PB.crewOp = async (op, args = {}, okText = '') => {
    const r = await C.call(op, args);
    if (!r?.ok) { PB.toast(esc(r?.message || 'That did not work.'), 'bad'); return r; }
    if (okText) PB.toast(okText);
    await PB.socialLoad(true);
    if (PB.overlay) PB.refreshSheet();
    return r;
  };

  const member = (m) => {
    const id = m.me ? 'me' : PB.person(m.id, { name: m.name, look: m.look, style: m.style, from: m.code });
    return { id, rid: m.id, raw: m, name: m.name, me: !!m.me, cpu: !!m.cpu, code: m.code, roles: (m.roles || ['member']).map((r) => ROLE[r] || r), roleIds: m.roles || ['member'], level: topLevel(m), last: m.me ? 'Online' : m.cpu ? 'Computer-run' : ago(m.seen) };
  };
  const eventLine = (e) => {
    const mineId = SOC.mine?.crew?.id;
    const others = (e.crews || []).filter((id) => id !== mineId).map((id) => e.names?.[id] || 'A crew');
    const vs = e.kind === 'practice' ? 'Crew practice' : e.kind === 'duel' ? (e.sides?.b || []).map((x) => x.name).join(' / ') || 'Member match' : others.join(', ') || e.kindName;
    const at = e.agreed?.start || e.proposed?.[0]?.start;
    const when = at ? new Date(at).toLocaleString([], { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const state = { proposed: 'Awaiting a time', scheduled: 'Scheduled', live: e.myLine ? 'Your line is ready' : 'Playing now', done: 'Finished', cancelled: 'Cancelled' }[e.status] || e.status || '';
    const res = e.result?.winner ? (e.result.winner === mineId ? 'Won' : 'Lost') : '';
    return { id: e.id, vs: String(vs), when, state: res || state, fmt: [e.kindName, e.size ? `${(e.lines || []).length} lines` : '', e.format ? `games to ${e.format.target}` : ''].filter(Boolean).join(' · '), ev: e, playable: !!e.myLine };
  };
  // A spend needs the Captain and a Treasurer (two different people). signed.* are names or null.
  const spendLine = (s) => ({
    id: s.id, why: s.note || s.kindName || 'Spend', kind: s.kindName || s.kind, amt: s.amount || 0, by: s.byName || 'A member',
    cap: s.signed?.captain || null, tre: s.signed?.treasurer || null, needsMe: !!s.canSign, signAs: s.signAs, canDecline: !!s.canDecline, canWithdraw: !!s.canWithdraw, raw: s,
  });

  // Called by PB.sync before every render.
  PB.syncSocial = () => {
    if (!SOC.at && !SOC.busy) PB.socialLoad();
    const mine = SOC.mine, cr = mine?.crew;
    const members = cr ? (cr.members || []).map(member) : [];
    const meM = members.find((m) => m.me);
    D.CREW = cr ? {
      id: cr.id, name: cr.name, tag: cr.tag, a: cr.primary, b: cr.secondary, cup: cr.cups || 0, rank: `${cr.wins || 0}–${cr.losses || 0}`, treasury: cr.treasury || 0,
      roles: Object.values(ROLE), members: members.filter((m) => !m.me), all: members, my: meM?.roleIds || [], capacity: cr.capacity, policy: cr.policy, minLevel: cr.minLevel,
      battles: (mine.events || []).map(eventLine), requests: (cr.spends || []).map(spendLine), joinRequests: cr.requests || [], slotPrice: cr.slotPrice, can: mine.me?.can || {}, signer: mine.me?.signer || {}, perks: cr.perks || {}, log: cr.spendLog || [], locker: cr.locker || [],
      focus: cr.focusName || null, captain: cr.captain, raw: cr,
    } : { id: null, name: 'No crew yet', tag: '—', a: '#3a4766', b: '#1c2433', cup: 0, rank: '', treasury: 0, roles: Object.values(ROLE), members: [], all: [], my: [], battles: [], requests: [], joinRequests: [], can: {}, signer: {}, perks: {}, log: [], locker: [], raw: null };
    PB.crewMembers = () => D.CREW.all;
    S.crew = { ...(S.crew || {}), form: S.crew?.form || { name: '', tag: '', code: '' }, member: !!cr, requests: D.CREW.requests, treasury: D.CREW.treasury, directory: SOC.directory, invites: mine?.invites || [], requested: mine?.requested || [], loaded: !!SOC.at, code: mine?.code || '' };
    const f = mine?.follow || { following: [], followers: [], sent: [], incoming: [] };
    const friend = (x, note) => {
      const id = PB.person(`f-${x.id}`, { name: x.name, look: x.card?.look, style: x.card?.style, from: x.code });
      return { id, rid: x.id, name: x.name, code: x.code, from: x.code, style: x.card?.style || 'All-rounder', level: topLevel(x.card), status: x.card?.cpu ? 'Computer-run' : x.card?.online ? 'Online' : 'Offline', note: note || (x.card?.crew ? `${x.card.crew.name || x.card.crew}` : x.card?.top ? `${x.card.top.rank} · ${x.card.top.ladder}` : '') };
    };
    D.FRIENDS = f.following.map((x) => friend(x));
    D.REQUESTS = f.incoming.map((x) => friend(x, 'Wants to follow you'));
    S.friends = { list: D.FRIENDS, requests: D.REQUESTS, followers: f.followers, sent: f.sent, suggestions: SOC.suggestions, code: mine?.code || '', inbox: mine?.inbox || [] };
  };

  const A = PB.acts;
  // ---- follows ----------------------------------------------------------------------------------------------
  A.follow = ({ value, id }) => { const code = String(value || '').trim().toUpperCase(); if (!id && code.length < 4) { PB.toast('Type a player code, like P-ABC123', 'bad'); return false; } PB.crewOp('follow', id ? { playerId: id } : { code }, 'Follow request sent'); return false; };
  A.faccept = ({ id }) => { const r = D.REQUESTS.find((x) => x.id === id); if (r) PB.crewOp('respondFollow', { playerId: r.rid, accept: true }, `You accepted ${esc(r.name)}`); return false; };
  A.fdecline = ({ id }) => { const r = D.REQUESTS.find((x) => x.id === id); if (r) PB.crewOp('respondFollow', { playerId: r.rid, accept: false }); return false; };
  A.unfollow = ({ id }) => { const r = D.FRIENDS.find((x) => x.id === id); if (r) PB.crewOp('unfollow', { playerId: r.rid }, `You no longer follow ${esc(r.name)}`); return false; };
  // A friendly with someone you follow: a live room when they are online, else their computer-run stand-in.
  // kind: 'friendly' (against them) or 'partner' (they play on your side). format: the online room to open if they play live:
  // singles; partner = opposite sides, each with a computer partner; team = the two of you against a computer pair.
  A.friendPlay = async ({ id, kind = 'friendly', format }) => {
    const r = D.FRIENDS.find((x) => x.id === id) || PB.S.friends.list.find((x) => x.id === id); if (!r) return false;
    const room = format || (kind === 'partner' ? 'team' : 'singles');
    if (room === 'partner' && r.status === 'Computer-run') { PB.toast(`${esc(r.name)} plays singles or Team up`, 'bad'); return false; }
    const s = await C.friendSpec(r.rid, kind);
    if (s?.ok) { PB.toVersus({ kind: 'crew', spec: s.spec }, { kind: 'crew', title: kind === 'partner' ? 'Friendly doubles' : 'Friendly' }); return false; }
    if (s?.reason === 'live') {
      // they play live: open a private room and send them its code as soon as the server gives one (PB.onGame)
      S.inviteTo = { rid: r.rid, name: r.name, format: room };
      S.prefs.ofmt = 'host'; S.prefs.oformat = room;
      PB.acts.startMatch({ kind: 'online' }); return false;
    }
    PB.toast(esc(s?.message || 'Could not set up that match'), 'bad'); return false;
  };
  // ---- crews -----------------------------------------------------------------------------------------------
  A.crewJoin = ({ id }) => { PB.crewOp('join', { crewId: id }, 'Request sent'); return false; };
  A.crewCancel = ({ id }) => { PB.crewOp('cancelRequest', { crewId: id }); return false; };
  A.crewForm = ({ k, value }) => { S.crew.form[k] = String(value || '').toUpperCase(); return false; };
  A.crewCreate = () => { const f = S.crew.form; PB.crewOp('create', { name: f.name.slice(0, 24), tag: f.tag.slice(0, 5) }, 'Crew created: you are its Captain'); return false; };
  A.crewInviteAccept = ({ id }) => { PB.crewOp('join', { crewId: id }, 'Welcome to your crew'); return false; };
  A.crewInviteDecline = ({ id }) => { PB.crewOp('declineInvite', { crewId: id }); return false; };
  A.crewDecide = ({ id, ok }) => { PB.crewOp('decideRequest', { crewId: D.CREW.id, playerId: id, accept: ok === 'true' }, ok === 'true' ? 'Accepted' : 'Declined'); return false; };
  A.crewPolicy = ({ v }) => { PB.crewOp('setPolicy', { crewId: D.CREW.id, policy: v }, 'Joining rule saved'); return false; };
  A.crewSlot = async () => { const r = await C.buySlot(); if (!r?.ok) PB.toast(esc(r?.message || 'Could not buy a slot'), 'bad'); else { PB.toast('One more crew slot'); await PB.socialLoad(true); } return false; };
  A.crewWithdrawSpend = ({ id }) => { PB.crewOp('withdrawSpend', { crewId: D.CREW.id, id }, 'Spend withdrawn'); return false; };
  A.crewInviteCode = () => { const code = S.crew.form.code.trim(); if (code.length < 4) { PB.toast('Type the player code of the person to invite', 'bad'); return false; } PB.crewOp('invite', { crewId: D.CREW.id, code }, 'Invite sent'); return false; };
  A.crewLeave = () => { PB.confirm(`Leave ${esc(D.CREW.name)}?`, '<p>You lose your roles and your place in the crew\'s battles. You can join another crew straight away.</p>', 'Leave crew', 'crewLeaveOk', { danger: true }); return false; };
  A.crewLeaveOk = () => { PB.closeOverlay(true); PB.crewOp('leave', {}, 'You left the crew'); return false; };
  A.sign = ({ id }) => { const r = D.CREW.requests.find((x) => String(x.id) === String(id)); if (r) PB.crewOp('signSpend', { crewId: D.CREW.id, id: r.id }, 'Signed'); return false; };
  A.spendDecline = ({ id }) => { PB.crewOp('declineSpend', { crewId: D.CREW.id, id }, 'Declined'); return false; };
  A.deposit = ({ v }) => {
    const n = Math.max(1, Math.round(+v || 0)), p = G.profile();
    if ((p.coins || 0) < n) { PB.toast(`You need ${PB.fmt(n - (p.coins || 0))} more Coins`, 'bad'); return false; }
    (async () => { const r = await C.call('deposit', { crewId: D.CREW.id, amount: n }); if (!r?.ok) { PB.toast(esc(r?.message || 'Deposit failed'), 'bad'); return; } p.coins -= n; G.commit(); PB.toast(`Paid ${PB.fmt(n)} Coins into the treasury`); await PB.socialLoad(true); })();
    return false;
  };
  A.setRole = ({ id, role, on }) => { PB.crewOp('setRole', { crewId: D.CREW.id, playerId: id, role, on: on === 'true' }); return false; };
  A.crewInvite = ({ id, value }) => { PB.crewOp('invite', id ? { crewId: D.CREW.id, playerId: id } : { crewId: D.CREW.id, code: String(value || '').toUpperCase() }, 'Invite sent'); return false; };
  // Play my line in a crew event (when its window is open), or a practice match against a crew-mate.
  A.crewPlay = async ({ id, mate }) => {
    let r;
    if (id) { const b = D.CREW.battles.find((x) => x.id === id); r = await C.matchSpec(id, b?.ev?.myLine ? { fixtureId: b.ev.myLine.fixtureId, line: b.ev.myLine.line } : {}); }
    else {
      const m = D.CREW.all.find((x) => x.id === mate) || D.CREW.members.find((x) => x.cpu) || D.CREW.members[0];
      if (!m) { PB.toast('Your crew has nobody to practise with yet', 'bad'); return false; }
      r = await C.friendSpec(m.rid, 'friendly');
      // Not following them yet (a follow is answered later): practise against a bot at their Level and style meanwhile.
      if (r?.reason === 'not-followed') {
        if (!(S.friends.sent || []).some((x) => x.id === m.rid)) C.call('follow', { playerId: m.rid }).then(() => PB.socialLoad(true));
        PB.toast(`Follow sent to ${esc(m.name)}. Until they accept, you practise against a bot at their Level.`);
        PB.toVersus({ kind: 'quick', ladder: 'singles', format: PB.formatOf(11), botLevel: m.level, botStyle: m.raw?.style || 'allround' }, { direct: true });
        return false;
      }
    }
    if (!r?.ok) { PB.toast(esc(r?.message || 'No match to play right now'), 'bad'); return false; }
    PB.toVersus({ kind: 'crew', spec: r.spec }, { kind: 'crew', title: r.spec.title || 'Crew match' });
    return false;
  };

  // The page for a player with no crew: invites waiting, crews to join (nearest Level first), and a crew of your own.
  // follows still waiting for the other person (computer-run players accept within a few minutes)
  PB.pendingLine = () => { const w = PB.S.friends?.sent || []; return w.length ? `<span class="fls-line" style="display:block;margin-bottom:6px">Waiting for ${w.slice(0, 3).map((x) => `<b>${esc(x.name)}</b>`).join(', ')}${w.length > 3 ? ` and ${w.length - 3} more` : ''} to accept.</span>` : ''; };
  PB.crewNone = (sec = 'sec') => {
    const inv = (S.crew.invites || []).map((c) => `<li><b>${esc(c.name)} <small>${esc(c.tag)}</small></b><span>${c.members} of ${c.capacity} · Captain ${esc(c.captain)}</span>${K.btn('Join', { k: 'pri', size: 'sm', act: 'crewInviteAccept', d: { id: c.id } })}${K.btn('No thanks', { k: sec, size: 'sm', act: 'crewInviteDecline', d: { id: c.id } })}</li>`).join('');
    const pol = { open: 'Open', request: 'By request', invite: 'Invite only' };
    const dir = (S.crew.directory || []).slice(0, 12).map((c) => {
      const asked = (S.crew.requested || []).includes(c.id), full = c.members >= c.capacity;
      const btn = asked ? K.btn('Requested · cancel', { k: sec, size: 'sm', act: 'crewCancel', d: { id: c.id } }) : c.policy === 'invite' || full ? `<span class="rc-note">${full ? 'Full' : 'Invite only'}</span>` : K.btn(c.policy === 'open' ? 'Join' : 'Ask to join', { k: sec, size: 'sm', act: 'crewJoin', d: { id: c.id } });
      return `<li><b>${esc(c.name)} <small>${esc(c.tag)}</small></b><span>${c.members}/${c.capacity} · Level ${(+c.level || 0).toFixed(1)} · ${c.wins || 0}–${c.losses || 0} · ${pol[c.policy] || c.policy}</span>${btn}</li>`;
    }).join('');
    const f = S.crew.form;
    const make = `<p class="rc-note">Name 3 to 24 letters, tag 2 to 5. You become its Captain; invite friends with their player code.</p>
      <div class="rc-form"><label><small>Name</small><input class="rc-sel" maxlength="24" data-input="crewForm" data-k="name" value="${esc(f.name)}" placeholder="KITCHEN KINGS"></label>
      <label><small>Tag</small><input class="rc-sel rc-tag" maxlength="5" data-input="crewForm" data-k="tag" value="${esc(f.tag)}" placeholder="KK"></label></div>
      <div class="rc-row">${K.btn('Create crew', { k: 'pri', act: 'crewCreate' })}</div>`;
    return `<div class="rc-grid rc-crewnone">${inv ? K.panel('Invites for you', `<ul class="rc-list">${inv}</ul>`) : ''}
      ${K.panel('Crews to join', S.crew.loaded ? (dir ? `<ul class="rc-list">${dir}</ul>` : '<p class="rc-note">No crews are taking players right now. Start your own.</p>') : '<p class="rc-note">Loading crews…</p>')}
      ${K.panel('Start a crew', make)}</div>`;
  };
})();
