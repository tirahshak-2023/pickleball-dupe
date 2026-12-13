// CORE · Match setup as steps (owner, 2026-12-11): one question per page, never three cards up front.
//   Quick Play: Format (format, length, opponent link) -> Arena -> VS.
//   Online:     Format (singles / doubles / team up / full court) -> How (ranked / friendly / private room)
//               -> Friend or Room when needed -> the search screen.
// The routes draw these pages in their own look; the choices and the order live here.
// Online keeps its own format (prefs.oformat), so Quick Play's remembered format never leaks into it.
(() => {
  const S = PB.S, A = PB.acts;

  // Online formats the server plays (src/online-state.js ONLINE_FORMATS):
  //   partner = you and them on opposite sides, each with a computer partner; team = two friends against a computer pair.
  // Team up and Full court are private rooms only (PRIVATE_ONLY).
  PB.OFORMATS = [
    ['singles', 'Singles', '1 v 1', 'One against one. Ranked, friendly or a private room.'],
    ['partner', 'Doubles', '2 v 2', 'You and a computer partner against another player and theirs.'],
    ['team', 'Team up', '2 v 2', 'You and a friend on one side, against a computer pair.'],
    ['full', 'Full court', '2 v 2', 'Four people, two a side. Played in a private room.'],
  ];
  const HOWS = { singles: ['ranked', 'friendly', 'room'], partner: ['ranked', 'friendly', 'room'], team: ['friendly', 'host', 'join'], full: ['host', 'join'] };
  const OK = { singles: ['ranked', 'friendly', 'host', 'join'], partner: ['ranked', 'friendly', 'host', 'join'], team: ['friendly', 'host', 'join'], full: ['host', 'join'] };
  PB.oPrivate = (f = S.prefs.oformat) => f === 'team' || f === 'full';
  PB.oFormatName = (f = S.prefs.oformat) => (PB.OFORMATS.find((x) => x[0] === f) || PB.OFORMATS[0])[1];
  PB.howChoices = () => HOWS[S.prefs.oformat] || HOWS.singles;
  // [name, icon, line] for one way to play, worded for the format picked
  PB.how = (id) => {
    const team = S.prefs.oformat === 'team';
    return {
      ranked: ['Ranked', 'trophy', 'Matched by Level. Your Level can change and a win earns a chest.'],
      friendly: team ? ['Invite a friend', 'friends', 'Someone you follow plays on your side. Level never changes.'] : ['Friendly', 'friends', 'Play someone you follow. Level never changes.'],
      room: ['Private room', 'shield', 'Host one, or join with a code. Level never changes.'],
      host: ['Host a room', 'shield', 'The server gives you a code to share.'],
      join: ['Join with a code', 'globe', 'Type the code a friend sent you.'],
    }[id];
  };
  PB.howOf = () => { const o = S.prefs.ofmt; return (o === 'host' || o === 'join') && PB.howChoices().includes('room') ? 'room' : o; };

  const fix = () => {
    const p = S.prefs;
    if (!OK[p.oformat]) p.oformat = 'singles';
    if (!OK[p.oformat].includes(p.ofmt)) p.ofmt = OK[p.oformat][0];
    p.ranked = p.ofmt === 'ranked';
  };
  PB.flowFix = fix;
  // the ladder and server format of the online match the setup describes
  PB.onlineSpec = () => { fix(); const f = S.prefs.oformat; return { fmt: f, ladder: f === 'singles' ? 'singles' : 'doubles' }; };

  // where the current choice leads, and what the one primary button says: [label, icon, { act } | { go }]
  PB.flowNext = () => {
    fix();
    const p = S.prefs;
    if (p.ofmt === 'ranked') return ['Find a ranked match', 'play', { act: 'ogo' }];
    if (p.ofmt === 'friendly') return [p.oformat === 'team' ? 'Choose your partner' : 'Choose who to play', 'next', { go: 'ofriend' }];
    if (PB.howChoices().includes('room')) return ['Next: host or join', 'next', { go: 'oroom' }];
    if (p.ofmt === 'join') return ['Next: enter the code', 'next', { go: 'oroom' }];
    return ['Open the room', 'play', { act: 'ogo' }];
  };
  PB.flowCrumbs = (deep = true) => { fix(); const out = ['Online', PB.oFormatName()]; if (deep) out.push(PB.how(PB.howOf())[0]); return out; };

  // ---- Quick Play -------------------------------------------------------------------------------------------
  A.qfmt = ({ v }) => { A.pref({ k: 'format', v }); };
  A.qlen = ({ v }) => { A.pref({ k: 'length', v }); };
  A.qarena = ({ v }) => {
    const i = +v, a = D.ARENAS[i];
    if (!a) return false;
    if (i > PB.arenaIdx()) { PB.toast(`${esc(a.n)} opens at Level ${a.min.toFixed(2)}`, 'bad'); return false; }
    A.pref({ k: 'arena', v: i });
  };
  A.qnext = () => { PB.go('parena'); return false; };

  // ---- Online -----------------------------------------------------------------------------------------------
  A.o1 = ({ v }) => { if (!OK[v]) return false; S.prefs.oformat = v; fix(); A.pref({ k: 'oformat', v }); };
  A.o2 = ({ v }) => {
    const p = S.prefs;
    if (v === 'room') { if (p.ofmt !== 'host' && p.ofmt !== 'join') { p.ofmt = 'host'; A.host(); } } else { p.ofmt = v; if (v === 'host') A.host(); }
    fix(); A.pref({ k: 'ofmt', v: p.ofmt });
  };
  A.onext = () => { fix(); PB.go('ohow'); return false; };
  // the How page's button: go on to the next page, or start (ranked, or opening a private room)
  A.ogo = () => {
    const [, , to] = PB.flowNext();
    if (to.go) { PB.go(to.go); return false; }
    if (S.prefs.ofmt === 'join' && (S.prefs.room || '').length !== 5) { PB.go('oroom'); return false; }
    return A.startMatch({ kind: 'online' });
  };
  A.oroomMode = ({ v }) => { S.prefs.ofmt = v === 'join' ? 'join' : 'host'; if (v === 'host') A.host(); else S.prefs.room = ''; fix(); };
  A.oroomGo = () => {
    if (S.prefs.ofmt === 'join' && (S.prefs.room || '').length !== 5) { PB.toast('Room codes are 5 letters and numbers', 'bad'); return false; }
    return A.startMatch({ kind: 'online' });
  };

  // ---- Friendly / Invite: someone you follow ----------------------------------------------------------------
  // Computer-run players play here and now on this device; live players get a private room and its code.
  // A computer-run player cannot be the far side of an online doubles match, so Doubles lists them as unavailable.
  PB.friendOk = (f) => {
    if (!f) return [false, ''];
    if (f.status === 'Offline') return [false, 'Offline'];
    if (f.status === 'In a match') return [false, 'In a match'];
    if (S.prefs.oformat === 'partner' && f.status === 'Computer-run') return [false, 'Plays singles or Team up'];
    return [true, f.status === 'Computer-run' ? 'Plays now on this device' : 'Gets a room invite'];
  };
  A.ofriend = ({ id }) => { S.oFriend = id; };
  A.ofriendGo = () => {
    const f = (S.friends?.list || []).find((x) => x.id === S.oFriend), [ok, why] = PB.friendOk(f);
    if (!f) { PB.toast('Pick someone first', 'bad'); return false; }
    if (!ok) { PB.toast(`${esc(f.name)}: ${why}`, 'bad'); return false; }
    const of = S.prefs.oformat;
    return A.friendPlay({ id: f.id, kind: of === 'team' ? 'partner' : 'friendly', format: of });
  };
})();
