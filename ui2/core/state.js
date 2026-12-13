// The game's real state, in the shapes both routes' screens read, and the actions they call.
// The profile (window.PBGame.profile()) is the only source of truth: sync() projects it into PB.S
// before every render, and every action calls the game's own meta functions, then commits the save.
(() => {
  const S = PB.S, M = G.meta, { RANKS, ARENAS, GBY, RARITY } = D, pick = PB.pick;
  const now = () => Date.now();
  const P = () => G.profile();
  const commit = () => G.commit();
  const fail = (res) => { PB.toast(esc(res?.message || 'That did not work.'), 'bad'); return false; };

  // ---- the cast: everyone the menus can show a face for -------------------------------------------------
  // D.RV starts with the tour players; real people (Quick Play bots, Career opponents, crew mates, friends)
  // are registered here with their real look, so every screen can name them by id and draw them.
  PB.person = (id, o) => {
    if (!id) return null;
    if (!D.RV[id]) D.RV[id] = PB3D.RIVALS[id] = { name: o.name || 'Player', from: o.from || '', style: o.style || 'allround', level: o.tier || 'medium', look: o.look || PB.lookFor(id) };
    else Object.assign(D.RV[id], Object.fromEntries(Object.entries({ name: o.name, from: o.from, style: o.style, look: o.look }).filter(([, v]) => v != null)));
    return id;
  };
  // A stable look for someone the game only knows by name (crew mates, people you follow).
  PB.lookFor = (seed) => {
    let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    const at = (list, k) => list[(h >>> k) % list.length];
    return { skin: h % 6, hair: at(['short', 'ponytail', 'short'], 3), hairColor: at(PB3D.HAIR_COLORS, 5), top: at(PB3D.KIT_COLORS, 7), shorts: at(['#1c2433', '#111111', '#ffffff', '#1e66f5'], 9),
      shoes: '#f4f4f0', paddle: at(PB3D.PADDLE_COLORS, 11), headwear: at(['cap', 'visor', 'none'], 13), build: at(['athletic', 'slim', 'strong'], 15), height: at(['medium', 'short', 'tall'], 17) };
  };

  // ---- UI preferences (remembered on the profile, so a returning player is one Enter from the same match) --
  const PREFS = { mode: 'quick', format: 'singles', length: 11, botLevel: null, botStyle: 'allround', arena: null, ranked: true, room: '', ofmt: 'ranked', onlineFormat: 'partner', oformat: 'singles' };
  const prefsOf = (p) => {
    p.seen ||= {};
    const o = { ...PREFS, ...(p.seen.ui2 || {}) };
    if (!['singles', 'doubles', 'mixed'].includes(o.format)) o.format = 'singles';
    if (![11, 5, 3].includes(+o.length)) o.length = 11;
    if (!(o.ofmt in { ranked: 1, friendly: 1, host: 1, join: 1 })) o.ofmt = 'ranked';
    return o;
  };
  const savePrefs = () => { const p = P(); p.seen ||= {}; const { room, ...keep } = S.prefs; p.seen.ui2 = keep; commit(); };

  // ---- projection: profile -> S --------------------------------------------------------------------------------
  const chestOf = (s, t) => {
    if (!s.chest) return null;
    const st = s.state === 'locked' && s.chest.queued ? 'queued' : s.state;
    return { t: s.chest.type, st, end: t + s.msLeft, cost: s.cost, slot: s.slot, pos: s.queuePos };
  };
  const questOf = (q) => [q.title, Math.min(q.progress, q.target), q.target, q.done ? 1 : 0, q];
  PB.sync = () => {
    const p = P(), t = now();
    M.rewards.ensureMeta(p, t);
    S.created = !!p.created;
    S.drills = new Set(p.seen?.tutorial === 'done' ? D.DRILLS.map((_, i) => i) : []); // the Academy is one lesson: done means every drill
    S.look = { ...p.look, name: p.name };
    S.coins = Math.max(0, Math.round(p.coins || 0));
    S.lv = { singles: M.ladder.levelOf(p, 'singles'), doubles: M.ladder.levelOf(p, 'doubles'), mixed: M.ladder.levelOf(p, 'mixed') };
    S.best = M.ladder.bestLevel(p);
    S.cards = { singles: M.ladder.ladderCard(p, 'singles'), doubles: M.ladder.ladderCard(p, 'doubles'), mixed: M.ladder.ladderCard(p, 'mixed') };
    const sv = M.season.seasonView(p, t);
    S.seasonView = sv; S.points = sv.points;
    S.claimedTier = new Set(sv.track.filter((x) => x.reached).map((x) => x.tier)); // tier rewards pay out the moment a tier is reached
    const sItem = M.season.seasonItemFor(sv.index);
    for (const r of D.TRACK) if (r.item) r.item = GBY[sItem] ? sItem : undefined;
    S.owned = new Set([...(p.inventory || []).map((i) => i.id), ...M.gear.loanedIds(p, t), ...(p.tryAll ? D.GEAR.map((g) => g.id) : [])]);
    S.tryAll = !!p.tryAll;
    S.equipped = { ...p.equipped };
    const cs = M.chests.chestSummary(p, t);
    S.chestSummary = cs;
    S.chests = cs.slots.map((s) => chestOf(s, t));
    S.free = { n: cs.free.stored, max: cs.free.max, next: t + cs.free.msToNext };
    const q = M.quests.ensureQuests(p, t);
    S.quests = { daily: q.daily.map(questOf), weekly: q.weekly.map(questOf), bonus: q.bonus };
    // the routes' own "bonus claimed" flags follow the save: the bonus pays itself (they used to add coins on screen only)
    S.mq = { ...(S.mq || {}), bonus: !!q.bonus }; S.mt = { ...(S.mt || {}), bonus: !!q.bonus };
    S.questReward = M.economy.QUESTS.reward; // what quests and the daily bonus really pay
    // when each set rolls over (src/meta/rng.js: days roll at the reset hour, weeks start on Monday)
    const R = M.rng, toDay = R.msToNextDay(t), toWeek = toDay + ((7 - ((R.dayIndex(t) + 3) % 7 + 7) % 7) - 1) * 86400000;
    S.questEnds = { daily: t + toDay, weekly: t + toWeek };
    S.swaps = M.quests.rerollsLeft(p, t);
    S.store = M.store.storeView(p, t);
    const deal = S.store.deals.find((d) => d.kind === 'item' && !d.bought) || S.store.deals.find((d) => d.kind === 'item');
    S.deal = deal ? { id: deal.id, bought: deal.bought, price: deal.price, full: deal.full, index: deal.index, off: Math.round(deal.discount * 100) } : { id: null, bought: true };
    S.prefs ||= prefsOf(p);
    if (S.prefs.botLevel == null) S.prefs.botLevel = Math.round(M.ladder.levelOf(p, S.prefs.format) * 4) / 4;
    const open = PB.arenaIdx();
    if (S.prefs.arena == null || S.prefs.arena > open) S.prefs.arena = open;
    S.settings = G.uiSettings();
    S.bag = { ...p.bag };
    PB.syncSocial?.(p, t);
    PB.syncCareer?.(p, t);
  };

  // ---- helpers ------------------------------------------------------------------------------------------------
  PB.lv = () => S.lv[S.prefs?.format] ?? S.lv.singles;
  PB.rankOf = (l) => { let r = RANKS[0]; for (const x of RANKS) if (l >= x.min) r = x; return r; };
  PB.rankIdx = (l) => RANKS.indexOf(PB.rankOf(l));
  PB.nextRank = (l) => RANKS[Math.min(RANKS.length - 1, PB.rankIdx(l) + 1)];
  PB.arenaIdx = () => Math.max(0, M.ladder.arenaOf(P()).order - 1);
  // the last arena you may pick (all of them while Try everything is on)
  PB.arenaOpen = () => (P().tryAll ? D.ARENAS.length - 1 : PB.arenaIdx());
  PB.tierOf = () => S.seasonView?.tier ?? 0;
  PB.myLook = () => G.myLook();
  PB.lookWith = (id) => { const g = GBY[id]; const l = PB.myLook(); if (g) Object.assign(l, g.look); return { look: l, name: S.look.name, number: '7' }; };
  PB.chestBusy = () => S.chests.some((c) => c && c.st === 'unlocking');
  PB.speedCost = (c) => c?.cost ?? 0;
  PB.formatOf = (length) => (+length === 3 ? { target: 11, bestOf: 3, winBy: 2 } : { target: +length === 5 ? 5 : 11, bestOf: 1, winBy: 2 });

  const A = PB.acts;
  // ---- profile and the look -----------------------------------------------------------------------------------
  const PIN = { top: 'kit', shorts: 'kit', paddle: 'paddle', shoes: 'shoes' };
  A.look = ({ k, v }) => {
    const p = P(), val = v === 'true' ? true : v === 'false' ? false : k === 'skin' ? +v : v;
    p.look[k] = val;
    // a colour picked here shows over the worn item (its stats still count); headwear and glasses take the slot back
    if (PIN[k]) { p.look.pin ||= {}; p.look.pin[k] = true; }
    if (k === 'headwear') M.gear.unequip(p, 'head');
    if (k === 'glasses' && !val) M.gear.unequip(p, 'eyes');
    commit(); G.dress();
  };
  A.nameinput = ({ value }) => { P().name = (value || '').toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').slice(0, 12) || 'PLAYER'; commit(); return false; };
  A.created = () => {
    const p = P(); p.name = String(p.name || '').trim() || 'PLAYER';
    const first = !p.created; p.created = true; commit(); G.dress();
    PB.hist = []; PB.go('hub', {}, { noHist: true });
    // Coach Rae (core/guide.js) takes it from here: she walks a new player into their first Quick Play
    return false;
  };
  A.tutorial = () => { PB.closeOverlay(true); G.tutorial(); return false; };

  // ---- mode and setup -----------------------------------------------------------------------------------------
  A.mode = ({ v }) => { S.prefs.mode = v; savePrefs(); };
  A.hubMode = ({ v }) => { if (v === 'career' && !P().career) { PB.toast(esc(PB.CAREER_LOCKED || 'Not yet.')); return false; } if (v === 'career') { S.tab.career = 'home'; PB.go('career'); } else if (v === 'practice') { PB.go('howto'); } else { S.prefs.mode = v; savePrefs(); PB.go(v === 'crew' ? 'crew' : 'play'); } return false; };
  A.pref = ({ k, v }) => {
    S.prefs[k] = ['length', 'arena'].includes(k) ? +v : k === 'ranked' ? v === 'true' : v;
    if (k === 'format') S.prefs.botLevel = Math.round(M.ladder.levelOf(P(), v) * 4) / 4;
    savePrefs();
  };
  A.lvl = ({ v }) => { S.prefs.botLevel = v === 'me' ? Math.round(PB.lv() * 4) / 4 : PB.clamp(Math.round((S.prefs.botLevel + +v) * 4) / 4, 2, 8); savePrefs(); };
  A.host = () => { S.prefs.room = ''; };
  A.joinroom = ({ value }) => { S.prefs.room = (value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); return false; };

  // ---- the match flow: setup -> (search) -> VS -> the real match -> results -> rewards ------------------------------
  // cfg is what the game's startMatch takes; the plan tells the VS screen who is on court.
  const quickCfg = () => {
    const p = S.prefs;
    return { kind: 'quick', ladder: p.format, format: PB.formatOf(p.length), botLevel: p.botLevel, botStyle: p.botStyle, arena: M.arenas.ARENAS[p.arena]?.id };
  };
  // Put a planned match's people into the cast and open the VS screen.
  PB.toVersus = (cfg, extra = {}) => {
    const plan = G.plan(cfg);
    const reg = (x, i, side) => x && PB.person(x.id || `${side}-${i}-${x.name}`, x);
    const far = plan.people.far.map((x, i) => reg(x, i, 'far'));
    const partner = plan.people.near[1] ? reg(plan.people.near[1], 1, 'near') : null;
    S.session = {
      kind: cfg.kind === 'crew' ? 'crew' : cfg.kind, cfg, plan, format: plan.ladder || 'singles', length: plan.format.bestOf > 1 ? 3 : plan.format.target,
      ranked: false, opp: far[0], oppPartner: far[1] || null, partner, oppLevel: plan.people.far[0]?.level ?? PB.lv(),
      arena: Math.max(0, (M.arenas.ARENAS.findIndex((a) => a.look === plan.arena.look && (!plan.arena.light || a.light === plan.arena.light)) + 1 || PB.arenaIdx() + 1) - 1),
      title: plan.eventName, round: plan.roundName, fx: 1, ...extra,
    };
    // a match against a computer player needs no matchmaking screen (owner, 2026-12-12): straight to court
    if (extra.direct) { G.play(cfg); return; }
    PB.go('vs');
  };
  // The first thing a new player does: one game to 5 against an easy bot with Rae (src/main.js matchPlan, cfg.first)
  A.firstMatch = () => { PB.sfx('go'); PB.toVersus({ kind: 'quick', first: true, ladder: 'singles', format: { target: 5, bestOf: 1, winBy: 2 } }, { first: true, direct: true }); return false; };
  // the title screen is the loading screen: Start waits for the court (src/main.js bootState)
  PB.bootReady = () => { const b = G.boot?.(); return !b || !!b.ready; };
  // the title's two athletes: you (or the default player before you have made one) and a rival from the tour
  PB.titleCast = () => {
    try {
      const me = PB3D.url({ look: G.myLook(), name: (G.profile().name || 'YOU').slice(0, 10), number: '7' }, { view: 'full', pose: 'ready', turn: -0.35, w: 640, h: 900, shadow: true });
      const rv = PB3D.url({ rival: Object.keys(PB3D.RIVALS)[1] || Object.keys(PB3D.RIVALS)[0] }, { view: 'full', pose: 'bounce', turn: 0.45, t: 0.3, w: 640, h: 900, shadow: true });
      return { me, rv };
    } catch (e) { return null; }
  };
  // keep the title's bar, step and tip in step with the real load; the Start button appears when it is done
  PB.titleBoot = (root) => {
    const tick = () => {
      const b = G.boot?.() || { p: 1, ready: true, text: 'Ready', tip: '' }, el = PB.$(root); if (!el) return;
      const bar = el.querySelector('.tb-bar i'); if (bar) bar.style.width = `${Math.round(b.p * 100)}%`;
      const st = el.querySelector('.tb-st'); if (st) st.textContent = b.ready ? 'Ready' : b.text;
      const tp = el.querySelector('.tb-tip'); if (tp && b.tip && tp.dataset.t !== b.tip) { tp.dataset.t = b.tip; tp.innerHTML = `<em class="tl">Tip</em> ${b.tip}`; }
      el.classList.toggle('ready', !!b.ready);
    };
    tick(); PB.every(150, tick);
  };
  PB.needsFirst = () => !P().created && !P().seen?.first;
  A.startMatch = ({ kind } = {}) => {
    const p = S.prefs, k = kind || (p.mode === 'online' ? 'online' : p.mode === 'crew' ? 'crew' : 'quick');
    if (k === 'crew') { PB.go('crew'); return false; }
    if (k === 'online') {
      const { fmt, ladder } = PB.onlineSpec(); // core/flow.js: online keeps its own format
      S.session = { kind: 'online', format: ladder, length: 5, ranked: p.ofmt === 'ranked', opp: null, oppLevel: PB.lv(), arena: PB.arenaIdx(), fx: 1 };
      S.search = { t: 0, range: 0.25, status: 'Connecting…', code: '', how: p.ofmt };
      if (p.ofmt === 'join' && p.room.length !== 5) { PB.toast('Room codes are 5 letters and numbers', 'bad'); return false; }
      G.online.start(p.ofmt === 'host' ? 'host' : p.ofmt === 'join' ? 'code' : 'quick', { format: fmt, code: p.room, ranked: p.ofmt === 'ranked', ladder });
      PB.go('search');
      return false;
    }
    PB.toVersus(quickCfg(), { direct: true });
    return false;
  };
  // VS -> the court. The coin toss, warm-up and every point happen in the 3D match.
  A.vsGo = () => { const s = S.session; if (!s?.cfg) return false; G.play(s.cfg); return false; };
  A.tossGo = A.vsGo;
  A.cancelSearch = () => { G.online.cancel(); PB.back(); return false; };

  // In-match overlays (pause, forfeit): the game owns the match, these only ask it.
  A.pause = () => { G.match.pause(true); return false; };
  A.resume = () => { PB.closeOverlay(true); G.match.pause(false); return false; };
  A.timeout = () => { const r = G.match.timeout(); if (r && !r.ok) return fail(r); PB.closeOverlay(true); G.match.pause(false); return false; };
  A.medical = () => { const r = G.match.medical(); if (r && !r.ok) return fail(r); PB.closeOverlay(true); G.match.pause(false); return false; };
  A.refuel = ({ v }) => { G.match.fuel(v); };
  A.restart = () => { PB.closeOverlay(true); G.match.restart(); return false; };
  A.quit = () => { PB.closeOverlay(true); G.match.quit(); return false; };
  A.forfeit = () => {
    const career = S.session?.kind === 'career';
    PB.confirm(career ? 'Retire from the match?' : 'Concede this match?', `<p>${career ? 'Stop now to protect your body. ' : ''}It counts as a loss${S.session?.ranked ? ' and your Level may drop' : ''}.</p>`, career ? 'Retire' : 'Concede', 'forfeitOk', { danger: true });
    return false;
  };
  A.forfeitOk = () => { PB.closeOverlay(true); G.match.forfeit(); return false; };

  // The game finished a match: turn its result and reward report into the results and rewards screens.
  PB.matchOver = ({ kind, result, report, side = 'near', title, online, career, coach, opponent = null }) => {
    const won = result?.winner === side;
    const opp = side === 'near' ? 'far' : 'near';
    const games = result?.games || [];
    const last = games[games.length - 1] || { near: 0, far: 0 };
    const sum = result?.summary?.[side] || {};
    const lvl = report?.level;
    const before = lvl?.before ?? PB.lv(), after = lvl?.after ?? before;
    const counts = !!lvl?.counted;
    const ch = report?.chest;
    S.res = {
      win: won, you: last[side] ?? 0, bot: last[opp] ?? 0, gw: [games.filter((g) => g[side] > g[opp]).length, games.filter((g) => g[opp] > g[side]).length],
      games: games.map((g) => [g[side], g[opp]]), forfeit: result?.forfeit || null, retired: result?.forfeit ? (result.forfeit === side ? 'me' : 'them') : null,
      stats: { winners: sum.winners || 0, errors: sum.errors || 0, best: sum.longestRally || 0, perfect: sum.byKind?.perfect || 0, shots: sum.shots || 0, aces: sum.aces || 0, fastest: sum.fastestMph || 0 },
      delta: counts ? +(after - before).toFixed(2) : 0, before, after, rankUp: !!report?.rankUp, arenaUp: !!report?.arenaUp, counts,
      provisional: !!lvl?.provisional, placementLeft: lvl?.placementLeft ?? 0,
      reason: (report?.notes || [])[0] || (kind === 'career' ? (career?.type === 'academy' ? 'Your coach was watching.' : 'Career matches are paid in prize money, never Coins.') : !report ? '' : 'Practice matches never change your Level.'),
      notes: report?.notes || [], coins: report?.coins?.total || 0, pts: report?.season?.added || 0,
      chest: ch?.dropped ? ch.type : null, chestFull: ch?.dropped === false && ch?.reason === 'slots-full',
      quests: report?.quests || null, seasonRewards: report?.season?.rewards || [],
      career: career ? { ...career, academy: career.type === 'academy', prize: Math.max(0, career.money || 0), next: !!career.next, failed: career.ok === false } : null, online: !!online, kind, title,
      coach: !!coach, // a coach walks up after this match (Career opens: core/career.js PB.rcApproach)
    };
    if (S.session) S.session.kind = kind; else S.session = { kind, format: report?.ladder || 'singles', length: 11, arena: PB.arenaIdx(), opp: null };
    // online: the other player's real name on the results (the screens look names up by id in D.RV)
    if (online && opponent) S.session.opp = PB.person('online-opp', { name: String(opponent), from: 'Online' });
    const steps = [];
    if (S.res.chest || S.res.chestFull) steps.push({ type: 'chest' });
    if (report) steps.push({ type: 'coins' }, { type: 'quest' });
    else if (kind === 'career' && career && career.type !== 'academy') steps.push({ type: 'coins' }); // prize money (an academy match pays none)
    if (S.res.rankUp) steps.push({ type: 'rankup' });
    S.rewards = { steps, i: 0 };
    PB.show('results', {}, { reset: true });
  };
  const home = () => (!P().created ? 'create' : S.session?.kind === 'career' ? 'career' : S.session?.kind === 'crew' ? 'crew' : 'hub');
  // after the results: home, or the coach walking up (Career opens) when this match crossed the line
  const leave = () => { PB.hist = []; G.toMenu(); if (S.res?.coach && P().created && PB.rcApproach) { S.res.coach = false; PB.rcApproach(); return; } PB.go(home(), {}, { noHist: true }); };
  A.rnext = () => {
    const r = S.rewards; r.i++;
    if (r.i >= r.steps.length) { leave(); return false; }
  };
  A.rskip = () => { leave(); return false; };
  A.rematch = () => {
    if (S.res?.online) { G.online.rematch(true); PB.toast('Rematch asked: waiting for the other side'); return false; }
    if (S.session?.cfg) G.play({ ...S.session.cfg, seed: undefined });
    return false;
  };
  // results -> rewards (Route C names it so)
  A.toRewards = () => { if (!S.rewards.steps.length) return A.rskip(); PB.go('rewards'); return false; };

  // ---- chests, quests, shop, locker ----------------------------------------------------------------------------------
  PB.loot = (contents, t) => {
    const items = (contents?.items || []).map((x) => ({ id: x.id, dup: !!x.dup, coins: x.coins || 0 }));
    S.loot = { t, coins: contents?.coins || 0, item: items.find((x) => !x.dup)?.id || items[0]?.id || null, items };
  };
  PB.openChestNow = (t, contents) => { PB.loot(contents, t); PB.go('chest'); };
  A.chest = ({ v }) => {
    const i = +v, c = S.chests[i], p = P(), t = now();
    if (!c) { PB.toast('Win an Online ranked match or a Crew battle to earn a chest'); return false; }
    if (c.st === 'ready') { const r = M.chests.openChest(p, i, null, t); if (!r.ok) return fail(r); commit(); PB.openChestNow(c.t, r.contents); return false; }
    if (c.st === 'locked' || c.st === 'queued') {
      if (c.st === 'queued') { const r = M.chests.unqueue(p, i, t); if (!r.ok) return fail(r); commit(); PB.toast('Taken out of the queue'); return; }
      const r = M.chests.startUnlock(p, i, t); if (!r.ok) return fail(r); commit();
      PB.toast(r.queued ? `Queued: ready in ${PB.tl(r.ready - t)}` : `Unlocking: ready in ${PB.tl(r.ready - t)}`); return;
    }
    if (c.st === 'unlocking') { PB.confirm(`Open the ${RARITY[c.t].n} chest now?`, `<p>Skip the wait for <b>${PB.fmt(c.cost)}</b> Coins. You have <b>${PB.fmt(S.coins)}</b>.</p><p>Coins only skip a wait. They never buy Level or skill.</p>`, 'Open now', 'chestNow', { v: i }); return false; }
  };
  A.chestNow = ({ v }) => {
    const i = +v, c = S.chests[i], p = P(), t = now();
    if (!c) return 'close';
    if (S.coins < c.cost) { PB.toast(`You need ${PB.fmt(c.cost - S.coins)} more Coins`, 'bad'); return 'close'; }
    const r = M.chests.speedUp(p, i, t); if (!r.ok) { fail(r); return 'close'; }
    const o = M.chests.openChest(p, i, null, t); commit(); PB.closeOverlay(true);
    if (!o.ok) return fail(o);
    PB.openChestNow(c.t, o.contents); return false;
  };
  A.freeChest = () => { const r = M.chests.openFreeChest(P(), now()); if (!r.ok) return fail(r); commit(); PB.openChestNow('free', r.contents); return false; };
  // Quests pay the moment they are done; there is nothing to claim by hand.
  A.qclaim = () => { PB.toast('Quests pay out as soon as they are done'); return false; };
  // the prototype's claim buttons: quests and the daily bonus pay themselves, so these only say so (no coins on screen only)
  A.mclaimall = () => { PB.toast('Quests pay out as soon as they are done'); return false; };
  A.mbonus = () => { PB.toast('The daily bonus pays out with your third daily'); return false; };
  A.mqall = () => { PB.toast('Quests pay out as soon as they are done'); return false; };
  A.qswap = ({ i, k }) => {
    const kind = k === 'weekly' ? 'weekly' : 'daily';
    if (S.swaps < 1) { PB.toast('One swap per day', 'bad'); return; }
    const r = M.quests.rerollQuest(P(), kind, +i, now()); if (!r.ok) return fail(r); commit();
    PB.toast(`New quest: ${esc(r.quest.title)}`);
  };
  A.tier = () => { PB.toast('Season tiers pay out the moment you reach them'); return false; };
  A.seasonClaim = () => { const r = M.season.claimSeasonEnd(P(), now()); if (!r.ok) return fail(r); commit(); PB.toast('Season reward claimed'); };
  // Buying: what = 'deal' | 'deal:<index>' | 'chest:<type>' | 'gear:<id>' | 'crew'
  A.buy = ({ what }) => {
    const [k, id] = String(what).split(':'), p = P(), t = now();
    let r;
    if (k === 'deal') {
      const idx = id != null ? +id : S.deal.index;
      const d = S.store.deals[idx];
      r = M.store.buyDeal(p, idx, t); if (!r.ok) return fail(r); commit(); PB.sfx('coin');
      if (d?.kind === 'chest') { PB.openChestNow(d.type, r.contents); return false; }
      PB.toast(`${esc(r.item?.name || 'Item')} is in your Locker`); return;
    }
    if (k === 'chest') { r = M.store.buyChest(p, id, t); if (!r.ok) return fail(r); commit(); PB.sfx('coin'); PB.openChestNow(id, r.contents); return false; }
    if (k === 'gear') { r = M.store.buyItem(p, id, t); if (!r.ok) return fail(r); commit(); PB.sfx('coin'); PB.toast(`${esc(GBY[id].name)} is in your Locker`); return; }
    if (k === 'crew') { const q = G.crew.slotOffer(); if (!q?.ok) return fail(q); r = M.store.buyCrewSlot(p, q, t); if (!r.ok) return fail(r); commit(); PB.toast(`Crew slot bought: room for ${PB.fmt(r.capacity)} players`); return; }
  };
  A.wear = ({ id }) => {
    const g = GBY[id], p = P(); if (!g) return false;
    if (p.equipped[g.slot] === id && !M.gear.SLOTS[g.slot].functional) M.gear.unequip(p, g.slot);
    else { const r = M.gear.equip(p, id, now()); if (!r.ok) return fail(r); }
    // wearing something shows it: drop the Create colour that was shown over that slot
    if (p.look.pin) for (const [k, slot] of Object.entries(PIN)) if (slot === g.slot) delete p.look.pin[k];
    if (g.slot === 'head') delete p.look.headwear;
    commit(); G.dress();
  };
  A.unwear = ({ slot }) => { M.gear.unequip(P(), slot); commit(); G.dress(); };
  A.fuel = ({ v }) => { const r = G.buyFuel(v); if (r && !r.ok) return fail(r); };
  A.ltab = ({ v }) => { S.tab.locker = v; };
  A.tab = ({ s, v }) => { S.tab[s || PB.cur] = v; };

  // ---- settings ------------------------------------------------------------------------------------------------------
  A.set = ({ k, v }) => { G.setSetting(k, /^-?\d+(\.\d+)?$/.test(v) ? +v : v === 'true' ? true : v === 'false' ? false : v); };
  A.tog = ({ k }) => { G.setSetting(k, !S.settings[k]); };
  A.route = ({ v }) => { if (v === G.route) return false; PB.confirm('Switch the interface?', `<p>The menus reload in the ${v === 'b' ? 'Pro Tour' : 'Night Series'} style. Your progress is kept.</p>`, 'Switch', 'routeOk', { v }); return false; };
  A.routeOk = ({ v }) => { G.setRoute(v); return false; };
  A.exportSave = () => { const code = G.save.exportCode(); S.saveCode = code; try { navigator.clipboard.writeText(code); PB.toast('Backup code copied. Keep it somewhere safe'); } catch { PB.toast('Select the code and copy it'); } };
  A.saveCodeInput = ({ value }) => { S.saveCode = value; return false; };
  A.importSave = () => { const r = G.save.importCode(S.saveCode || ''); if (!r.ok) return fail(r); PB.toast(`Restored ${esc(P().name)}`); S.saveCode = ''; };
  A.resetSave = () => { PB.confirm('Erase everything?', '<p>Your player, Coins, Locker, Level and Career are deleted from this device. This cannot be undone.</p>', 'Erase', 'resetOk', { danger: true }); return false; };
  A.resetOk = () => { G.save.reset(); S.prefs = null; PB.closeOverlay(true); PB.hist = []; PB.go('create', {}, { noHist: true }); return false; };

  // ---- what the game tells the menus (src/ui2/bridge.js ui.event) ----------------------------------------------------
  PB.onGame = (name, d = {}) => {
    if (name === 'online-matched') { (S.search || (S.search = { t: 0, status: '', code: '', how: S.prefs?.ofmt })).matched = true; return; }
    if (name === 'online-status') {
      const q = S.search || (S.search = { t: 0, status: '', code: '', how: S.prefs?.ofmt });
      if (d.message) q.status = d.message;
      if (d.code) {
        q.code = d.code;
        // a friendly with a followed player who plays live: the room is open, send them its code
        if (S.inviteTo) { G.crew.invite(S.inviteTo.rid, { kind: 'friendly', code: d.code, format: S.inviteTo.format || 'singles' }).then((r) => PB.toast(r?.ok === false ? esc(r.message || 'Invite not sent') : `Invite sent to ${esc(S.inviteTo?.name || 'your friend')}`, r?.ok === false ? 'bad' : '')); S.inviteTo = null; }
      }
      if (PB.live && PB.cur === 'search') { const e = PB.$('#flsS'); if (e && !d.code) e.textContent = q.status; else PB.refresh(); }
      return;
    }
    if (name === 'profile' || name === 'settings') { if (PB.live && !PB.overlay && PB.cur && !['create', 'search', 'vs'].includes(PB.cur)) PB.refresh(); }
  };

  // ---- live timers on screen ---------------------------------------------------------------------------------------
  setInterval(() => {
    if (!PB.live) return;
    const t = now();
    PB.$$('[data-end]').forEach((el) => { el.textContent = PB.tl(+el.dataset.end - t); });
    // a chest that finished unlocking (or a free chest that refilled) shows at once on the hub
    if (PB.cur === 'hub' && !PB.overlay && S.chests) {
      const cs = M.chests.chestSummary(P(), t);
      const sig = cs.slots.map((s) => s.state).join() + cs.free.stored;
      if (PB._chestSig && PB._chestSig !== sig) PB.refresh();
      PB._chestSig = sig;
    }
  }, 1000);
})();
