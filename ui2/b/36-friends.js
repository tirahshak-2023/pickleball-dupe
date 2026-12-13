// ROUTE B · Friends: following list on the left, the selected player on the lit stage on the right. Invites in one press.
S.mfr = S.mfr ?? { sel: null, rsel: null, code: '' };
M_.frSel = () => { const l = S.friends.list; return l.find((f) => f.id === S.mfr.sel) || l[0]; };
M_.rqSel = () => { const l = S.friends.requests; return l.find((f) => f.id === S.mfr.rsel) || l[0]; };
M_.frCrew = (id) => D.CREW.members.some((m) => m.id === id);
PB.act('mfsel', ({ id }) => { S.mfr.sel = id; });
PB.act('mrsel', ({ id }) => { S.mfr.rsel = id; });
PB.act('mfcode', ({ value }) => { S.mfr.code = (value || '').toUpperCase().replace(/[^A-Z0-9-]/g, ''); return false; });
PB.act('mfollow', () => {
  const v = S.mfr.code.replace(/^-+|-+$/g, '');
  if (!v) { PB.toast('Type a friend code first', 'bad'); return false; }
  S.mfr.code = ''; PB.acts.follow({ value: v }); PB.sfx('go');
});
PB.act('minvite', ({ id, v }) => PB.acts.friendPlay({ id, kind: v === 'doubles' ? 'partner' : 'friendly' }));
PB.act('mgest', ({ id, v }) => { const g = D.GESTURES.find((x) => x[0] === v); PB.toast(`${esc(g[1])} sent to ${esc(M_.who(id))}`); return false; });
PB.act('mfdecline', ({ id }) => { PB.acts.fdecline({ id }); PB.toast('Request declined'); });

M_.frRow = (f, act, sel) => {
  const r = PB.rankOf(f.level);
  return `<button class="mt-sk mt-fr ${sel ? 'sel' : ''}" style="--rc:${r.col}" data-act="${act}" data-id="${f.id}" aria-pressed="${!!sel}" aria-label="${esc(f.name)}, ${f.status || 'request'}, level ${f.level}">
    <span class="avc">${PB.face(f.id)}</span>
    <span class="mt-frn"><b>${esc(f.name)}</b><small>${esc(f.note)}</small></span>
    <span class="mt-frs">${f.status ? M_.state(f.status) : '<span class="mt-tag gold">Request</span>'}</span>
    <span class="mt-frl">${K.rank(f.level, 44)}<b>${f.level.toFixed(2)}</b></span></button>`;
};
M_.frDetail = (f, mode) => {
  if (!f && mode !== 'req') return `<div class="mt-fd"><div class="mt-ipt"><small>Following</small><h2>No one yet</h2><p>Follow a friend with their player code. Once they accept you can play friendlies and pair up for doubles.</p></div></div>`;
  if (!f) return `<div class="mt-fd"><div class="mt-ipt"><small>All caught up</small><h2>No requests</h2><p>Following is one-way until you accept. New requests appear here and as a badge on the people icon.</p></div></div>`;
  const r = PB.rankOf(f.level), st = D.STYLES[f.style] || ['All-rounder', ''];
  return `<div class="mt-fd" style="--rc:${r.col}"><i class="mt-glow"></i><span class="mt-fdav">${PB.face(f.id)}</span><div class="mt-ipt"><small>${f.status ? M_.state(f.status) : 'Wants to follow you'}</small><h2>${esc(f.name)}</h2>
    <p>${esc(f.from)} · ${st[0]}</p>
    <div class="mt-fl">${K.rank(f.level, 84)}<span><b data-cu="${f.level}" data-dec="2">${f.level.toFixed(2)}</b><small>${r.n}</small></span></div>
    <p class="mt-fnote">${esc(f.note)}</p>
    <div class="mt-fa"><button class="mt-pg" data-sheet="mt-friend" data-id="${f.id}"><span>Full card</span></button>${mode === 'req' ? `<button class="mt-pg" data-act="mfdecline" data-id="${f.id}"><span>Decline</span></button>` : ''}</div></div></div>`;
};
M_.frFoot = (tab, f) => {
  if (tab === 'add') return K.btn('Follow', { k: 'pri', size: 'lg', icon: 'plus', act: 'mfollow', primary: true });
  if (tab === 'req') return f ? K.btn(`Accept ${esc(f.name.split(' ')[0])}`, { k: 'pri', size: 'lg', icon: 'check', act: 'faccept', d: { id: f.id }, primary: true }) : K.btn('Back to following', { k: 'pri', size: 'lg', icon: 'friends', act: 'tab', d: { s: 'friends', v: 'list' }, primary: true });
  if (!f) return K.btn('Follow someone', { k: 'pri', size: 'lg', icon: 'plus', act: 'tab', d: { s: 'friends', v: 'add' }, primary: true });
  const off = f.status === 'Offline';
  return `${K.btn('Doubles partner', { k: 'sec', icon: 'friends', act: 'minvite', d: { id: f.id, v: 'doubles' } })}${K.btn(off ? 'Offline' : 'Invite to friendly', { k: 'pri', size: 'lg', icon: off ? 'clock' : 'play', act: 'minvite', d: { id: f.id, v: 'friendly' }, primary: true })}`;
};

PB.screen('friends', {
  title: 'Friends',
  laws: [
    ['proximity', 'Each row keeps face, name, status and Level together; the detail panel and its invite buttons sit beside the list, close to the person they act on.'],
    ['aesthetic', 'No selected character figure: a clean panel with a small round face, a rank hex and the Level in big numbers is enough to pick a partner.'],
    ['chunking', 'Three tabs: who you follow, who asked, and how to add someone. Six rows is the most you ever see at once.'],
    ['hicks', 'Following a friend takes one decision at a time: pick a row, then one orange invite. Secondary choices (partner, full card, decline) are cyan or ghost.'],
    ['postel', 'The friend-code field accepts any case and stray spaces or dashes, and cleans them for you before it sends.'],
    ['working', 'Online, In a match and Offline each use a coloured dot and a word, and an offline friend explains why you cannot invite them.'],
    ['mental', 'Following is one-way until accepted (as on every social game), and the Requests tab says so.'],
  ],
  render() {
    const tab = PB.tab('friends', 'list'), nreq = S.friends.requests.length;
    const tabs = K.tabs([['list', `Following (${S.friends.list.length})`], ['req', 'Requests', nreq], ['add', 'Follow by code']], tab);
    let body, f, who;
    if (tab === 'list') { f = M_.frSel(); who = f ? f.id : 'me'; body = f ? `<div class="mt-frl6">${S.friends.list.map((x) => M_.frRow(x, 'mfsel', x.id === f.id)).join('')}</div>` : K.empty('Nobody yet', PB.pendingLine() + 'Follow a friend by their code, or a player from your crew. Computer-run players answer within a few minutes.'); }
    else if (tab === 'req') { f = M_.rqSel(); who = f ? f.id : 'me'; body = nreq ? `<div class="mt-frl6">${S.friends.requests.map((x) => M_.frRow(x, 'mrsel', x.id === f.id)).join('')}</div><p class="mt-frmsg">${ic('info')}Following is one-way until you accept. Accepting means you follow each other.</p>` : K.empty('No requests right now', 'When someone asks to follow you, they appear here.'); }
    else { who = 'me'; body = `<div class="mt-add"><small>Friend code</small><input class="field" data-input="mfcode" name="friend-code" placeholder="e.g. P-7K2QX" value="${esc(S.mfr.code)}" autocomplete="off" spellcheck="false" aria-label="Friend code"><p>Any case, spaces and dashes are fine. We tidy it up.</p>
      <div class="mt-mycode"><small>Your code</small><b>${esc(S.friends.code || '…')}</b>${K.btn('Copy', { k: 'sec', size: 'sm', icon: 'copy', act: 'mcopy', d: { v: S.friends.code } })}</div></div>`; }
    const info = tab === 'add' ? `<div class="mt-fd"><div class="mt-ipt"><small>Share your code</small><h2>Find a friend</h2><p>Type a friend’s code to follow them. They get a request; once they accept you follow each other.</p><p class="mt-fnote">You can then invite them to a friendly or ask them to be your doubles partner.</p></div></div>` : M_.frDetail(f, tab);
    return `<div class="mt-l mt-frwrap"><div class="mt-head">${K.ribbon('Friends', 'Follow people · play friendlies')}</div><div class="mt-tabrow">${tabs}</div><div class="mt-pbody2">${body}</div></div>
      <div class="mt-ipw mt-frw">${info}</div>
      <div class="mt-foot">${M_.frFoot(tab, f)}</div>`;
  },
  after(el) {
    const tab = PB.tab('friends', 'list'), f = tab === 'list' ? M_.frSel() : tab === 'req' ? M_.rqSel() : null;
    M_.count(el);
    const inp = PB.$('input.field', el);
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); PB.$('[data-primary]', el).click(); } });
  },
});
PB.act('mcopy', ({ v }) => { try { navigator.clipboard.writeText(v); } catch (e) { /* demo: clipboard may be blocked */ } PB.toast(`Copied ${esc(v)}`); return false; });

PB.sheet('mt-friend', {
  render(ds) {
    const id = ds.id, fr = S.friends.list.find((x) => x.id === id), cm = D.CREW.members.find((x) => x.id === id), p = D.RV[id];
    const level = fr ? fr.level : cm ? cm.level : 4, r = PB.rankOf(level), st = D.STYLES[p.style] || ['All-rounder', ''];
    const status = fr ? fr.status : cm ? (cm.last === 'Online' ? 'Online' : cm.last === 'In a match' ? 'In a match' : 'Offline') : 'Offline';
    const crew = M_.frCrew(id), off = status === 'Offline';
    return `<div class="mt-sh mt-fcard" style="--rc:${r.col}"><div class="mt-fch"><span class="mt-fdav big">${PB.face(id)}</span>
      <div><small>${M_.state(status)}</small><h2>${esc(p.name)}</h2><p>${esc(p.from)}</p><div class="mt-fl">${K.rank(level, 62)}<span><b>${level.toFixed(2)}</b><small>${r.n}</small></span></div></div></div>
      <div class="mt-fcs"><div class="mt-stat"><b>${st[0]}</b><small>Play style</small></div><div class="mt-stat"><b>${crew ? D.CREW.tag : '—'}</b><small>Crew</small></div><div class="mt-stat"><b>${esc(fr?.code || '—')}</b><small>Player code</small></div></div>
      <div class="mt-sha mt-sha2">${K.btn('Doubles partner', { k: 'sec', icon: 'friends', act: 'minvite', d: { id, v: 'doubles' } })}${K.btn(off ? 'Offline' : 'Invite to friendly', { k: 'pri', size: 'lg', icon: off ? 'clock' : 'play', act: 'minvite', d: { id, v: 'friendly' }, primary: true })}</div></div>`;
  },
});
