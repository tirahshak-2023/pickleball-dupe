// ROUTE C · Friends: monogram player cards (Level is the rating, rank band is the tier colour). Following / Requests, follow by code.
M_.playerCard = (p, o = {}) => {
  const lv = p.level, r = PB.rankOf(lv), name = M_.who(p.id);
  return K.gearCard({
    rar: M_.rarOf(lv), rating: lv.toFixed(1), icon: K.mono(name), name: esc(name), line: o.line ?? esc(p.from),
    cls: `mt-sm ${o.on ? 'on' : ''}`, foot: o.foot ?? `<span>${r.n}</span>${o.status ? M_.state(p.status) : ''}`, badge: o.badge,
  });
};
PB.act('mfcode', ({ value }) => { S.mt.code = (value || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14); return false; });
PB.act('mfollow', () => {
  const code = (S.mt.code || '').replace(/-+$/, '').trim();
  if (code.length < 3) { PB.toast('Type a friend code first, for example PH-7K2Q', 'bad'); return false; }
  PB.acts.follow({ value: code }); S.mt.code = ''; return;
});
PB.act('minvite', ({ k, v }) => PB.acts.friendPlay({ id: v, kind: k === 'partner' ? 'partner' : 'friendly' }));
PB.act('mgest', ({ v, id }) => { const g = D.GESTURES.find((x) => x[0] === v); PB.toast(`${g[1]} sent to ${M_.who(id)}`); return 'close'; });
PB.sheet('mt-gest', {
  kind: 'modal',
  render: (ds) => `<h3>Send to ${esc(M_.who(ds.id))}</h3><div class="mbody"><p>Preset gestures only. There is no text chat in this build.</p><div class="mt-gests">${D.GESTURES.map(([id, l]) => `<button class="btn ghost" data-act="mgest" data-v="${id}" data-id="${ds.id}"><span>${l}</span></button>`).join('')}</div></div><div class="mact">${K.btn('Close', { k: 'ghost', close: true, primary: true })}</div>`,
});

PB.screen('friends', {
  title: 'Friends',
  laws: [
    ['hicks', 'Two tabs and one detail panel. Following is a grid of at most six cards a page; requests wait in their own tab.'],
    ['postel', 'The code field forgives case, spaces and dashes: "ph 7k2q" and "PH-7K2Q" both work. Nothing is sent until you press Follow.'],
    ['similarity', 'Every person is a card with the same shape: monogram, name, Level as the rating, rank band as the tier colour.'],
    ['restorff', 'The selected friend is lifted and outlined; the one teal button, Invite, sits at the end of their panel.'],
    ['working', 'Presence (online, in a match, offline) is shown on the card, so you never open a profile to find out if someone is free.'],
    ['mental', 'Following is one-way until the other person accepts, like a friend list in other games. Requests show a count on the tab.'],
  ],
  render() {
    const T = PB.tab('friends', 'following'), list = S.friends.list, reqs = S.friends.requests;
    const tabs = K.tabs([['following', 'Following'], ['requests', 'Requests', reqs.length]], T);
    const follow = `<div class="mt-fol"><input class="field" id="mfcode" data-input="mfcode" placeholder="Friend code, e.g. PH-7K2Q" value="${esc(S.mt.code)}" autocomplete="off" aria-label="Follow by code" maxlength="14">${K.btn('Follow', { k: 'ghost', size: 'sm', icon: 'plus', act: 'mfollow' })}</div>`;
    let body;
    if (T === 'requests') {
      body = reqs.length ? `<div class="mt-reqs mt-in">${reqs.map((p, i) => `<div class="mt-req"><span class="mt-mono-lg">${K.mono(M_.who(p.id))}</span><div class="mt-bt"><b>${esc(M_.who(p.id))}</b><span>${esc(p.from)} · Level ${p.level.toFixed(2)} · ${PB.rankOf(p.level).n}</span><span>${esc(p.note)}. They see you only after you accept.</span></div>
        <div class="mt-br">${K.btn('Decline', { k: 'ghost', size: 'sm', act: 'fdecline', d: { id: p.id } })}${K.btn('Accept', { k: 'plum', size: 'lg', icon: 'check', act: 'faccept', d: { id: p.id }, primary: i === 0 })}</div></div>`).join('')}</div>`
        : K.empty('No requests', 'When someone follows you, their card shows up here.', K.btn('Back to following', { k: 'ghost', act: 'tab', v: 'following' }));
    } else {
      const per = M_.page('fr', list, 6);
      let sel = S.mt.friend; if (!list.find((x) => x.id === sel)) sel = list[0]?.id; S.mt.friend = sel;
      const f = list.find((x) => x.id === sel), r = f && PB.rankOf(f.level), nm = f && M_.who(f.id);
      body = !list.length ? K.empty('Nobody yet', PB.pendingLine() + `Follow a friend with their player code. Your code is <b>${esc(S.friends.code || '…')}</b>. Computer-run players accept within a few minutes.`, S.friends.code ? K.btn('Copy my code', { k: 'ghost', icon: 'copy', act: 'rsCopy', v: S.friends.code }) : '') : `<div class="mt-fr"><div class="mt-fg">${per.items.map((p) => M_.pick(M_.playerCard(p, { on: p.id === sel, status: true }), 'msel', 'friend', p.id, `${M_.who(p.id)}, ${p.status}`)).join('')}${per.pages > 1 ? `<div class="mt-fgp">${per.pager}</div>` : ''}</div>
      ${f ? `<aside class="mt-fd" style="--rc:${r.col}"><div class="hd">${K.mono(nm, 'lg')}<div><b>${esc(nm)}</b><span>${esc(f.from)}</span>${M_.state(f.status)}</div></div>
        <dl><div><dt>Code</dt><dd>${esc(f.code || '–')}</dd></div><div><dt>Level</dt><dd>${f.level.toFixed(2)}</dd></div><div><dt>Rank</dt><dd style="color:${r.col}">${r.n}</dd></div><div><dt>Style</dt><dd>${esc(f.style)}</dd></div></dl>
        <p class="nt">${esc(f.note)}</p>
        <div class="ac">${K.btn('Ask to partner', { k: 'ghost', size: 'sm', act: 'minvite', v: f.id, d: { k: 'partner' } })}${f.status === 'Offline' ? K.btn('Offline', { k: 'pri', size: 'lg', icon: 'clock', off: true }) : K.btn('Invite to a friendly', { k: 'pri', size: 'lg', icon: 'play', act: 'minvite', v: f.id, d: { k: 'friendly' }, primary: true })}</div></aside>` : ''}</div>`;
    }
    return `<div class="mt-pg frd">
      ${M_.head('Friends', 'Following is one-way until they accept', K.btn('Back', { k: 'ghost', size: 'sm', icon: 'back', back: true }))}
      <div class="mt-tabrow">${tabs}${follow}</div>
      <div class="mt-main tp">${body}</div>
    </div>`;
  },
  after(el) {
    const i = PB.$('#mfcode', el);
    if (i) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); PB.$('[data-act=mfollow]', el)?.click(); } });
  },
});
