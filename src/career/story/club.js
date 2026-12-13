// Story moments of club life, transfers and staff (design 2026-12-12 §9.14 transfers, §9.16 club and league life,
// §9.17 staff). The existing club system stays (three leagues, two divisions, ties of five rubbers; management picks
// the lineup and has the final say on injuries); these scenes are how you meet it. Plain language; every choice
// changes something: a person's view of you, your contract, your week, your work.
import { register } from '../story.js';
import * as Life from '../life-adapter.js';
import * as PA from '../auction.js';
import { standings, divisionOfClub } from '../clubs.js';
import { usd, flag, setFlag, seen, season, wos, club, clubName, isPro, clubWeeks, clubCast, mateCast, castOf, nameOfId, first, list, Pro } from './pro-util.js';

const lineup = (c) => Pro.lineupView(c);
const tie = (c) => lineup(c) || { opponent: 'the next club', home: true, big: false, rubbers: [], status: 'out' };
const contractEnds = (c) => !!c.me.contract && c.me.contract.until <= season(c);
const tablePos = (c) => { const L = c.league; if (!L) return null; const cl = club(c); const div = Object.entries(L.divs || {}).find(([, d]) => (d.clubs || []).includes(cl?.id)); return div ? div[0] : null; };
const reportPanel = (c) => {
  const r = Pro.selfReport(c);
  if (!r) return { panel: { kind: 'charts', empty: true, note: 'Nothing recorded yet: the analyst needs matches you played on court, not simulated.' } };
  return { panel: { kind: 'charts', matches: r.matches, rallies: r.rallies, groups: [
    { title: 'Rallies won, by length', unit: '% won', rows: r.byLength.map((b) => ({ label: b.label, v: b.rate, n: b.won + b.lost })) },
    { title: 'Errors, by shot', unit: '% errors', bad: true, rows: r.byShot.slice(0, 5).map((s) => ({ label: s.kind[0].toUpperCase() + s.kind.slice(1), v: s.rate, n: s.n })) },
    { title: 'Errors, by side and height', unit: '% errors', bad: true, rows: [{ label: 'Forehand', v: r.bySide.fh.rate, n: r.bySide.fh.n }, { label: 'Backhand', v: r.bySide.bh.rate, n: r.bySide.bh.n }, { label: 'Low balls', v: r.byHeight.low.rate, n: r.byHeight.low.n }, { label: 'High balls', v: r.byHeight.high.rate, n: r.byHeight.high.n }] },
  ], best: r.best, worst: r.worst } };
};
const ideas = (c) => Pro.selfReport(c)?.ideas || ['bhErr', 'lowErr', 'stamina', 'nerves'];
const focusLabel = (ids) => list(ids.map((f) => Pro.FOCUS[f].short));
const marketOf = (c) => Life.marketView(c);
const candPerson = (c, m) => {
  if (!m) return null;
  if (!c.world.people[m.id]) c.world.people[m.id] = { id: m.id, name: m.name, role: m.role, gender: (m.id.charCodeAt(m.id.length - 1) % 2) ? 'f' : 'm', age: 38, nation: c.me.nation };
  return m.id;
};

register([
  // ---------------------------------------------------------------- 9.16 club and league life
  {
    id: 'open-clubs', stage: 'pro', scene: 'ceremony', set: 'club', cast: ['owner', 'me'], title: 'The unveiling', kicker: (t) => clubName(t.career), opens: 'clubs', prep: (c) => clubCast(c),
    lines: [
      ['owner', (t) => `Ladies and gentlemen, the newest player of ${clubName(t.career)}.`],
      ['me', 'Cameras click. Someone hands you the shirt.'],
    ],
    extra: (c) => ({ panel: { kind: 'shirt', name: c.me.name.split(' ').slice(-1)[0], number: 2 + (c.week % 27), nation: clubName(c), color: '#0f766e' } }),
    choices: [
      { id: 'proud', label: '“I came here to win things.”', fx: { draw: 3, mood: 3, rel: { who: 'owner', cause: 'warm-words' } }, next: ['meet-manager'] },
      { id: 'humble', label: '“I am here to learn and to work.”', fx: { mood: 2, rel: { who: 'manager', cause: 'warm-words' } }, next: ['meet-manager'] },
    ],
  },
  {
    id: 'meet-manager', stage: 'pro', scene: 'talk', set: 'office', cast: ['manager', 'me'], title: 'The manager', kicker: 'The manager’s office', prep: (c) => clubCast(c),
    lines: [
      ['manager', 'Sit. I pick the team, every week, five rubbers. Nobody is sure of a place, you included.'],
      ['manager', 'Tell me what you expect from your first season here.'],
    ],
    choices: [
      { id: 'start', label: 'To play every week', fx: { mood: 1, flag: 'expect-start' }, then: [['manager', 'Then earn it in training. I watch everything.']] },
      { id: 'learn', label: 'To learn from the best players here', fx: { flag: 'expect-learn', rel: { who: 'manager', cause: 'warm-words' } }, then: [['manager', 'Good. That attitude gets minutes.']] },
      { id: 'title', label: 'To win the league', fx: { draw: 2, flag: 'expect-title' }, then: [['manager', 'We all want that. Start by winning your rubber.']] },
    ],
    next: ['meet-clubcoach'],
  },
  {
    id: 'meet-clubcoach', stage: 'pro', scene: 'talk', set: 'courts', cast: ['clubcoach', 'me'], title: 'The club coach', kicker: 'The training ground', prep: (c) => clubCast(c),
    lines: [
      ['clubcoach', 'From now on I plan your week. Training here is part of your contract: you do not pay for it any more.'],
      ['clubcoach', 'You will find my plan in your week. Change it if you must, but tell me why.'],
    ],
    choices: [
      { id: 'ok', label: 'Show me the first session', fx: { mood: 2 }, run: (c) => { leaveAcademy(c); return { ok: true, next: ['academy-goodbye'] }; } },
    ],
  },
  {
    id: 'academy-goodbye', stage: 'pro', scene: 'phone', set: 'home', cast: ['coach'], title: 'Your old coach', kicker: 'A message', block: false,
    lines: [['coach', (t) => `I saw the news. ${clubName(t.career)}! You do not need my sessions any more, but my door stays open. Proud of you.`]],
    choices: [
      { id: 'thanks', label: 'Thank you for everything', fx: { mood: 2, rel: { who: 'coach', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'lineup', stage: 'pro', hook: 'week', order: 20, repeat: 2, scene: 'ceremony', set: 'changing', cast: ['manager', 'me'], title: 'The lineup', kicker: (t) => `Against ${tie(t.career)?.opponent || ''}`, prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'meet-clubcoach') && !!lineup(c) && (lineup(c).big || lineup(c).status !== c.pro?.lastStatus || !seen(c, 'lineup')),
    lines: [['manager', (t) => { const l = tie(t.career); return l.status === 'in' ? `The board is up. You play ${l.rubbers.filter((r) => r.me).map((r) => r.name.toLowerCase()).join(' and ')}.` : 'The board is up. You are not in the five this week.'; }]],
    extra: (c) => { const l = tie(c); return { panel: { kind: 'lineup', opponent: l.opponent, home: l.home, rubbers: l.rubbers, status: l.status } }; },
    choices: [
      { id: 'ok', label: (t) => (tie(t.career)?.status === 'in' ? 'Ready' : 'Understood'), fx: {}, run: (c) => { const l = tie(c); const was = c.pro?.lastStatus; Pro.ensurePro(c).lastStatus = l.status; return { ok: true, next: l.status !== 'in' && was === 'in' ? ['benched'] : l.big && l.status === 'in' ? ['team-talk'] : [] }; } },
    ],
  },
  {
    id: 'benched', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['manager', 'me'], title: 'Left out', kicker: 'The manager’s office', prep: (c) => clubCast(c),
    lines: [['manager', 'You want to know why you are not playing. Go on, ask.']],
    choices: [
      { id: 'why', label: 'What do I need to do?', fx: { rel: { who: 'manager', cause: 'warm-words' } }, then: [['manager', 'Win your rubbers in training. And arrive fresh: I see your tiredness before you do.']] },
      { id: 'accept', label: 'I will be ready when you need me', fx: { mood: -1, rel: { who: 'manager', cause: 'warm-words' } } },
      { id: 'argue', label: 'I am better than the players you picked', fx: { mood: 1, rel: { who: 'manager', cause: 'cold-words' } }, then: [['manager', 'Then show me. Talking does not win rubbers.']] },
    ],
  },
  {
    id: 'team-talk', stage: 'pro', repeat: 5, scene: 'talk', set: 'changing', cast: ['mate', 'me'], title: 'Team talk', kicker: 'The locker room', prep: (c, x) => mateCast(c, x),
    lines: [['mate', 'Big one today. Somebody say something.']],
    choices: [
      { id: 'calm', label: '“Our game, our pace. One rally at a time.”', fx: { mood: 2, rel: { who: 'mate', cause: 'warm-words' } }, run: (c, x, d, api) => { teamMood(c, api, 'warm-words'); return { ok: true }; } },
      { id: 'fire', label: '“They are scared of us. Go and prove it.”', fx: { mood: 3, draw: 1 }, run: (c, x, d, api) => { teamMood(c, api, 'warm-words'); return { ok: true }; } },
      { id: 'quiet', label: 'Say nothing; tie your shoes', fx: {} },
    ],
  },
  {
    id: 'captain', stage: 'pro', hook: 'week', order: 40, scene: 'ceremony', set: 'changing', cast: ['manager', 'me'], title: 'The armband', kicker: 'Before training', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && clubWeeks(c) >= 60 && (c.stats.wins || 0) > (c.stats.losses || 0) * 1.4,
    lines: [['manager', 'You have been here longer than most, and you win more than most. The armband is yours.']],
    choices: [{ id: 'yes', label: 'Take it', fx: { mood: 5, draw: 4, flag: 'captain' }, run: (c, x, d, api) => { teamMood(c, api, 'warm-words'); return { ok: true }; } }],
  },
  {
    id: 'mate-mistake', stage: 'pro', hook: 'match', order: 30, repeat: 8, scene: 'talk', set: 'changing', cast: ['mate', 'me'], title: 'After the tie', kicker: 'The locker room', prep: (c, x) => mateCast(c, x),
    when: (c, f) => isPro(c) && f.type === 'league' && f.won && tieLost(c),
    lines: [['mate', 'I lost us the tie. You won yours and I threw mine away.']],
    choices: [
      { id: 'support', label: '“We win and lose as a team.”', fx: { rel: { who: 'mate', cause: 'warm-words' } } },
      { id: 'honest', label: '“You went for too much. Next time, reset.”', fx: { rel: { who: 'mate', cause: 'cold-words' } }, then: [['mate', 'Yeah. Maybe.']] },
    ],
  },
  {
    id: 'playing-hurt', stage: 'pro', hook: 'week', order: 21, repeat: 6, scene: 'talk', set: 'physio', cast: ['physio', 'manager'], title: 'Playing hurt', kicker: 'The physio room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-body') && lineup(c)?.status === 'in' && Life.injuriesOf(c).some((i) => i.stage < 3),
    lines: [
      ['physio', 'My advice: restricted. Two more weeks before full matches.'],
      ['manager', 'I need you on court this week. The decision is mine.'],
    ],
    choices: [
      { id: 'accept', label: 'Play, as the manager decides', fx: { rel: { who: 'manager', cause: 'warm-words' } }, run: (c, x, d, api) => { api.risk(0.06); return { ok: true }; } },
      { id: 'voice', label: 'Play, but say you are worried', fx: { rel: { who: 'physio', cause: 'warm-words' } }, then: [['manager', 'Noted. You still play.']], run: (c, x, d, api) => { api.risk(0.05); return { ok: true }; } },
    ],
  },
  {
    id: 'league-title', stage: 'pro', hook: 'week', order: 5, repeat: 30, scene: 'ceremony', set: 'stadium', cast: ['mate', 'me'], title: 'Champions', kicker: (t) => clubName(t.career), prep: (c, x) => mateCast(c, x),
    when: (c) => isPro(c) && wonLeague(c) && c.pro?.titleSeason !== season(c),
    lines: [['mate', 'Champions! Get up here, the trophy is heavier than it looks.']],
    extra: (c) => ({ panel: { kind: 'trophy', event: `${clubName(c)}`, stage: 'League champions' } }),
    choices: [{ id: 'lift', label: 'Lift it', fx: { mood: 8, draw: 8 }, run: (c) => { Pro.ensurePro(c).titleSeason = season(c); c.stats.leagueTitles = (c.stats.leagueTitles || 0) + 1; return { ok: true, next: ['title-paper'] }; } }],
  },
  {
    id: 'title-paper', stage: 'pro', repeat: 'any', scene: 'paper', set: 'home', cast: ['me'], title: 'The paper', kicker: 'The next morning',
    lines: [['me', 'Your club on the front page.']],
    extra: (c) => ({ panel: { kind: 'paper', masthead: 'The League Weekly', headline: `${clubName(c)} are champions`, standfirst: `${c.me.name} played a part in a season to remember.` } }),
    choices: [{ id: 'keep', label: 'Keep a copy', fx: {} }],
  },
  {
    id: 'relegation', stage: 'pro', hook: 'week', order: 22, repeat: 30, scene: 'talk', set: 'changing', cast: ['manager', 'me'], title: 'Near the bottom', kicker: 'The locker room', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && wos(c) >= 20 && wos(c) <= 30 && nearBottom(c),
    lines: [['manager', 'We are fighting to stay up. Every rubber counts now, every single one.']],
    extra: (c) => { const d = divisionOfClub(c, c.me.club); const t = d ? standings(c, d.id) : []; return { panel: { kind: 'paper', masthead: 'The League Weekly', headline: `${clubName(c)} in danger`, standfirst: 'The bottom of the table is tight.', rows: t.map((r, i) => ({ a: `${i + 1}.`, b: r.name, c: `${r.pts} pts`, me: r.id === c.me.club })), caption: d ? d.name || 'The table' : '' } }; },
    choices: [
      { id: 'fight', label: '“We stay up. I promise.”', fx: { mood: -1, flag: 'relegation-fight' }, run: (c, x, d, api) => { api.stress(6); return { ok: true }; } },
      { id: 'calm', label: '“Pressure is for later. Train well.”', fx: { mood: 1 } },
    ],
  },
  {
    id: 'retention', stage: 'pro', hook: 'week', order: 12, repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['manager', 'me'], title: 'Your contract', kicker: 'The club’s offer', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && contractEnds(c) && wos(c) >= 28 && wos(c) < 33 && !flag(c, 'retain-' + season(c)),
    lines: [
      ['manager', 'Your contract ends this season. We want to keep you, before the auction.'],
      ['manager', (t) => `Our offer: ${usd(retainOffer(t.career).salary)} a season for ${retainOffer(t.career).seasons} season${retainOffer(t.career).seasons > 1 ? 's' : ''}.`],
    ],
    extra: (c) => { const o = retainOffer(c); return { wallet: [{ label: 'Now', value: `${usd(c.me.contract?.salary || (c.me.contract?.pay || 0) * 36)} a season` }, { label: 'Their offer', value: `${usd(o.salary)} a season` }, { label: 'Length', value: `${o.seasons} season${o.seasons > 1 ? 's' : ''}` }, { label: 'At auction', value: `about ${usd(PA.myValue(c))}, if a club bids` }] }; },
    choices: [
      { id: 'accept', label: 'Accept', fx: { mood: 2, rel: { who: 'manager', cause: 'warm-words' } }, run: (c, x, d, api) => { setFlag(c, 'retain-' + season(c)); const o = retainOffer(c); return api.extend(o.salary, o.seasons); } },
      { id: 'counter', label: 'Ask for more', fx: {}, run: (c, x, d, api) => { setFlag(c, 'retain-' + season(c)); const o = retainOffer(c); const yes = Life.relationValue(c, club(c).staff.manager) >= 0; if (yes) return { ...api.extend(Math.round(o.salary * 1.1 / 50) * 50, o.seasons), next: [] }; setFlag(c, 'to-auction-' + season(c)); return { ok: true, next: ['retain-refused'] }; } },
      { id: 'auction', label: 'Go to the auction', fx: { mood: 1, rel: { who: 'manager', cause: 'cold-words' } }, run: (c) => { setFlag(c, 'retain-' + season(c)); setFlag(c, 'to-auction-' + season(c)); return { ok: true }; } },
    ],
  },
  {
    id: 'retain-refused', stage: 'pro', repeat: 'any', scene: 'talk', set: 'boardroom', cast: ['manager', 'me'], title: 'No more money', kicker: 'The club’s offer', prep: (c) => clubCast(c),
    lines: [['manager', 'That was our best offer. If you want more, the auction will tell you what you are worth.']],
    choices: [{ id: 'ok', label: 'Then I go to the auction', fx: { mood: -1 } }],
  },
  {
    id: 'released', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['manager', 'me'], title: 'Released', kicker: 'The manager’s office', prep: (c) => clubCast(c),
    lines: [['manager', 'Your contract is over and we are not keeping you. It is not personal. Good luck at the auction.']],
    choices: [{ id: 'ok', label: 'Shake hands', fx: { mood: -3 } }, { id: 'cold', label: 'Leave without a word', fx: { mood: -2, rel: { who: 'manager', cause: 'cold-words' } } }],
  },

  // ---------------------------------------------------------------- 9.14 transfers between auctions
  {
    id: 'open-transfers', stage: 'pro', scene: 'phone', set: 'home', cast: ['agent'], title: 'Your agent', kicker: 'Calling', opens: 'transfers', prep: (c) => clubCast(c),
    lines: [['agent', 'Clubs ask about you now. Between auctions a club can buy you from yours, through me. Do you want to hear the offers?']],
    choices: [
      { id: 'listen', label: 'Tell me when one comes', fx: { flag: 'transfers-listen' } },
      { id: 'no', label: 'I am happy where I am', fx: { rel: { who: 'manager', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'club-pitch', stage: 'pro', hook: 'week', order: 25, repeat: 16, scene: 'meeting', set: 'boardroom', cast: ['agent', 'me'], title: 'An offer', kicker: (t) => clubName(t.career, pitchOf(t.career)?.club), prep: (c) => clubCast(c),
    when: (c) => isPro(c) && flag(c, 'transfers-listen') && wos(c) >= 2 && wos(c) <= 26 && !contractEnds(c) && !!pitchOf(c) && c.week % 9 === 4,
    lines: [
      ['agent', (t) => `${clubName(t.career, pitchOf(t.career).club)} want to buy you from ${clubName(t.career)}.`],
      ['agent', (t) => `${usd(pitchOf(t.career).salary)} a season for ${pitchOf(t.career).seasons} seasons. Your club accepts the fee if you do.`],
    ],
    extra: (c) => { const p = pitchOf(c); return { wallet: [{ label: 'Now', value: `${usd(c.me.contract?.salary || 0)} a season, ${clubName(c)}` }, { label: 'Their offer', value: `${usd(p.salary)} a season` }, { label: 'Division', value: c.world.clubs[p.club].division === 0 ? 'Premier' : 'Challenger' }, { label: 'Length', value: `${p.seasons} seasons` }] }; },
    choices: [
      { id: 'accept', label: 'Accept', fx: { mood: 2 }, run: (c, x, d, api) => { const p = pitchOf(c); const from = c.me.club; const r = api.joinClub(p.club, p.salary, p.seasons); return r.ok ? { ok: true, ctx: { from }, next: ['tell-manager', 'farewell'] } : r; } },
      { id: 'counter', label: 'Ask for ten percent more', fx: {}, run: (c, x, d, api) => { const p = pitchOf(c); if ((c.me.draw || 0) >= 35) { const from = c.me.club; const r = api.joinClub(p.club, Math.round(p.salary * 1.1 / 50) * 50, p.seasons); return r.ok ? { ok: true, ctx: { from }, next: ['tell-manager', 'farewell'] } : r; } return { ok: true, next: ['pitch-walks'] }; } },
      { id: 'stay', label: 'Stay', fx: { rel: { who: 'manager', cause: 'warm-words' } } },
    ],
  },
  {
    id: 'pitch-walks', stage: 'pro', repeat: 'any', scene: 'phone', set: 'home', cast: ['agent'], title: 'Your agent', kicker: 'Calling',
    lines: [['agent', 'They said no to more money and walked away. You stay where you are.']],
    choices: [{ id: 'ok', label: 'Fine', fx: { mood: -1 } }],
  },
  {
    id: 'tell-manager', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['oldmanager', 'me'], title: 'Telling the manager', kicker: 'Your old club', prep: (c, x) => { const f = c.world.clubs[x.from]; if (f) c.cast = { ...(c.cast || {}), oldmanager: f.staff.manager }; },
    lines: [['oldmanager', 'I heard. I will not pretend I am happy. You did good work here.']],
    choices: [
      { id: 'thanks', label: '“Thank you for the chance.”', fx: { rel: { who: 'oldmanager', cause: 'warm-words' } } },
      { id: 'money', label: '“It was the right offer.”', fx: {} },
    ],
  },
  {
    id: 'farewell', stage: 'pro', repeat: 'any', scene: 'montage', set: 'changing', cast: ['me'], title: 'Farewell', kicker: 'Your old locker',
    lines: [['me', 'You empty your locker. A message from a teammate: “The locker room will be quieter. Go well.”']],
    choices: [{ id: 'reply', label: 'Reply: “See you on the other side of the net.”', fx: { mood: 1 } }],
  },

  // ---------------------------------------------------------------- 9.17 staff: the analyst, club staff, personal hires
  {
    id: 'open-analyst', stage: 'pro', scene: 'meeting', set: 'analyst', cast: ['analyst', 'me'], title: 'The analyst', kicker: 'The analyst room', opens: 'analyst', prep: (c) => clubCast(c),
    lines: [
      ['analyst', (t) => (Pro.selfReport(t.career) ? `I went through your last ${Pro.selfReport(t.career).matches} matches, every rally. Here is what I found.` : 'I have your scores but no recorded rallies yet. Play your league matches on court and I can show you where the points go.')],
      ['analyst', (t) => { const r = Pro.selfReport(t.career); return r ? `${r.best} ${r.worst}` : 'For now, pick what you think needs work.'; }],
      ['analyst', 'Pick one or two things. They go into your training, and I will check them in your next matches.'],
    ],
    extra: (c) => reportPanel(c),
    choices: [
      { id: 'pick', label: (t) => `Work on ${focusLabel(ideas(t.career).slice(0, 2))}`, fx: { mood: 1, rel: { who: 'analyst', cause: 'warm-words' } }, run: (c) => Pro.setFocus(c, ideas(c).slice(0, 2)) },
      { id: 'one', label: (t) => `Just ${Pro.FOCUS[ideas(t.career)[0]].short}`, fx: {}, run: (c) => Pro.setFocus(c, ideas(c).slice(0, 1)) },
      { id: 'other', label: (t) => `Work on ${focusLabel(ideas(t.career).slice(2, 4))}`, fx: {}, run: (c) => Pro.setFocus(c, ideas(c).slice(2, 4)) },
    ],
  },
  {
    id: 'analyst-meeting', stage: 'pro', repeat: 'any', scene: 'meeting', set: 'analyst', cast: ['analyst', 'me'], title: 'The analyst', kicker: 'The analyst room', prep: (c) => clubCast(c),
    lines: [
      ['analyst', (t) => { const p = t.career.pro; return p?.focus?.length ? `You have worked on ${focusLabel(p.focus)} for ${Math.max(...p.focus.map((f) => p.worked[f] || 0))} weeks. Here are your latest matches.` : 'Here are your latest matches.'; }],
      ['analyst', (t) => { const r = Pro.selfReport(t.career); return r ? r.worst : 'Still nothing recorded. Play your matches on court.'; }],
    ],
    extra: (c) => reportPanel(c),
    choices: [
      { id: 'keep', label: 'Keep the same work', fx: {} },
      { id: 'new', label: (t) => `Switch to ${focusLabel(ideas(t.career).slice(0, 2))}`, fx: {}, run: (c) => Pro.setFocus(c, ideas(c).slice(0, 2)) },
    ],
  },
  {
    id: 'scout-opponent', stage: 'pro', hook: 'week', order: 23, repeat: 4, scene: 'meeting', set: 'analyst', cast: ['analyst', 'me'], title: 'Scouting', kicker: (t) => `Before ${tie(t.career)?.opponent || 'the tie'}`, prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'open-analyst') && lineup(c)?.status === 'in' && lineup(c).big,
    lines: [
      ['analyst', (t) => { const l = lineup(t.career); const r = l.rubbers.find((x) => x.me) || { theirs: [], name: 'Singles' }; return `You play ${r.theirs.join(' and ') || 'their best'} in the ${r.name.toLowerCase()}. They hate low balls to the backhand, and they rush when the rally goes long.`; }],
      ['analyst', 'My plan: keep it low and make it long. Your call.'],
    ],
    choices: [
      { id: 'plan', label: 'Play the plan', fx: { readiness: 0.02, rel: { who: 'analyst', cause: 'warm-words' } }, run: (c) => { Pro.ensurePro(c).plan = { week: c.week, followed: true }; return { ok: true }; } },
      { id: 'own', label: 'I play my own game', fx: { mood: 1 }, run: (c) => { Pro.ensurePro(c).plan = { week: c.week, followed: false }; return { ok: true }; } },
    ],
  },
  {
    id: 'argue-analyst', stage: 'pro', hook: 'match', order: 31, repeat: 6, scene: 'talk', set: 'analyst', cast: ['analyst', 'me'], title: 'The analyst', kicker: 'After the match', prep: (c) => clubCast(c),
    when: (c, f) => isPro(c) && f.type === 'league' && !f.won && c.pro?.plan?.week === c.week && c.pro.plan.followed === false,
    lines: [['analyst', 'You lost the long rallies again, the exact thing we talked about. Why have an analyst if you ignore me?']],
    choices: [
      { id: 'sorry', label: '“You were right. Next time I play the plan.”', fx: { rel: { who: 'analyst', cause: 'warm-words' } } },
      { id: 'stand', label: '“I need to play my way.”', fx: { rel: { who: 'analyst', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'staff-weekly', stage: 'pro', hook: 'week', order: 60, repeat: 6, scene: 'phone', set: 'home', cast: ['clubcoach'], title: 'From the coach', kicker: 'Messages', block: false, prep: (c) => clubCast(c),
    when: (c) => isPro(c) && seen(c, 'meet-clubcoach') && clubWeeks(c) >= 3,
    lines: [
      ['clubcoach', (t) => staffLines(t.career)[0] || 'Good week. Keep going.'],
      ['clubcoach', (t) => staffLines(t.career)[1] || ''],
      ['clubcoach', (t) => staffLines(t.career)[2] || ''],
    ],
    choices: [{ id: 'ok', label: 'Thanks', fx: { mood: 1 } }],
  },
  {
    id: 'open-staff', stage: 'pro', scene: 'talk', set: 'boardroom', cast: ['agent', 'me'], title: 'Your own team', kicker: 'With your agent', opens: 'staff', prep: (c) => clubCast(c),
    lines: [
      ['agent', 'The club gives you a coach, a physio and an analyst. They look after twelve players.'],
      ['agent', 'You earn enough now to hire your own people: a masseuse, a strength coach, a psychologist. They work for you only.'],
    ],
    choices: [
      { id: 'look', label: 'Show me who is available', fx: {}, next: ['shortlist'] },
      { id: 'later', label: 'Later', fx: {} },
    ],
  },
  {
    id: 'shortlist', stage: 'pro', repeat: 'any', scene: 'meeting', set: 'boardroom', cast: ['agent', 'me'], title: 'The shortlist', kicker: 'Candidates', prep: (c) => clubCast(c),
    lines: [['agent', 'These are the people available this month. Pick who you want to meet.']],
    extra: (c) => ({ list: marketOf(c).slice(0, 4).map((m) => ({ title: `${m.name}, ${m.roleName}`, text: `${m.tier}. ${usd(m.wage)} a week. ${m.effect}`, sub: m.specialties ? `Good at: ${[].concat(m.specialties).join(', ')}` : '' })) }),
    choices: [
      ...[0, 1, 2].map((k) => ({ id: `meet${k}`, label: (t) => { const m = marketOf(t.career)[k]; return m ? `Meet ${m.name} (${m.roleName.toLowerCase()})` : ''; }, when: (c) => !!marketOf(c)[k], fx: {}, run: (c) => ({ ok: true, ctx: { cand: marketOf(c)[k].id }, next: ['interview'] }) })),
      { id: 'none', label: 'Nobody for now', fx: {} },
    ],
  },
  {
    id: 'interview', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['cand', 'me'], title: 'The interview', kicker: (t) => candOf(t.career, t.ctx)?.roleName || 'A candidate', prep: (c, x) => { const id = candPerson(c, marketOf(c).find((m) => m.id === x.cand)); if (id) c.cast = { ...(c.cast || {}), cand: id }; },
    lines: [
      ['me', 'How do you like to work?'],
      ['cand', (t) => { const m = candOf(t.career, t.ctx); return m ? `${m.effect} I want you to tell me how your body feels, every day, honestly.` : 'I work hard and I listen.'; }],
      ['me', 'What do you need from me?'],
      ['cand', (t) => `${usd(candOf(t.career, t.ctx)?.wage || 0)} a week, and the time to do my job properly.`],
    ],
    choices: [
      { id: 'offer', label: (t) => `Offer a contract (${usd(candOf(t.career, t.ctx)?.wage || 0)} a week)`, when: (c, x) => !!candOf(c, x), fx: {}, next: ['staff-contract'] },
      { id: 'no', label: 'Thank them and say no', fx: {} },
    ],
  },
  {
    id: 'staff-contract', stage: 'pro', repeat: 'any', scene: 'meeting', set: 'office', cast: ['cand', 'me'], title: 'The contract', kicker: (t) => candOf(t.career, t.ctx)?.name || 'A contract',
    lines: [['cand', 'How long?']],
    extra: (c, x) => { const m = candOf(c, x); return m ? { wallet: [{ label: 'Wage', value: `${usd(m.wage)} a week` }, ...((m.contracts || []).map((w) => ({ label: 'Contract', value: `${w} weeks` }))), { label: 'You have', value: usd(c.money) }] } : null; },
    choices: [
      ...[0, 1].map((k) => ({ id: `len${k}`, label: (t) => { const w = candOf(t.career, t.ctx)?.contracts?.[k]; return w ? `${w} weeks` : ''; }, when: (c, x) => !!candOf(c, x)?.contracts?.[k], fx: { mood: 1 }, run: (c, x, d, api) => { const m = candOf(c, x); return api.hire(m.id, m.contracts[k]); } })),
      { id: 'walk', label: 'Not now', fx: {} },
    ],
  },
  {
    id: 'staff-idea', stage: 'pro', hook: 'week', order: 61, repeat: 10, scene: 'talk', set: 'courts', cast: ['clubcoach', 'me'], title: 'An idea', kicker: 'After training', prep: (c) => clubCast(c),
    when: (c) => isPro(c) && clubWeeks(c) >= 6 && c.week % 11 === 5,
    lines: [['clubcoach', 'I want to try something: one session a week of only third shots. Boring, but it works.']],
    choices: [
      { id: 'try', label: 'Try it', fx: { readiness: 0.03, rel: { who: 'clubcoach', cause: 'warm-words' } }, run: (c) => { const p = Pro.ensurePro(c); p.traits.lowErr = Math.max(Pro.PRO.FLOOR, +(p.traits.lowErr - 0.02).toFixed(2)); return { ok: true }; } },
      { id: 'no', label: 'I prefer match play', fx: { rel: { who: 'clubcoach', cause: 'cold-words' } } },
    ],
  },
  {
    id: 'letting-go', stage: 'pro', repeat: 'any', scene: 'talk', set: 'office', cast: ['me'], title: 'Letting someone go', kicker: 'Your team',
    lines: [['me', 'You have decided to end a contract. How do you say it?']],
    choices: [
      { id: 'kind', label: 'Kindly, with two weeks’ pay', fx: { mood: -1 }, run: (c, x, d, api) => api.release(x.role) },
      { id: 'blunt', label: 'Bluntly, today', fx: { mood: -2 }, run: (c, x, d, api) => api.release(x.role) },
    ],
  },
]);

// The academy ends when the club coach takes over: no more term fees or classes.
function leaveAcademy(c) {
  const S = c.student;
  if (!S) return;
  S.left = c.week;
  S.term = null;
  for (const k of Object.keys(S.extras || {})) S.extras[k] = false;
}
function teamMood(c, api, cause) { const cl = club(c); for (const id of (cl?.squad || []).filter((x) => x !== 'me').slice(0, 6)) api.rel(id, cause); }
function tieLost(c) { const L = c.league; const t = L?.ties && Object.values(L.ties).find((x) => x.home === c.me.club || x.away === c.me.club); if (!t || !t.rubbers.every((r) => r.w)) return false; const side = t.home === c.me.club ? 'home' : 'away'; return t.rubbers.filter((r) => r.w === side).length < 3; }
function wonLeague(c) { const L = c.league; if (!L?.playoffs) return false; return Object.values(L.playoffs).some((p) => p?.champion && p.champion === c.me.club); }
function nearBottom(c) {
  const d = divisionOfClub(c, c.me.club);
  if (!d) return false;
  const t = standings(c, d.id);
  const pos = t.findIndex((r) => r.id === c.me.club) + 1;
  return pos >= t.length - 1 && t.some((r) => r.p > 0);
}
function retainOffer(c) { const v = PA.myValue(c); return { salary: Math.round(Math.max(c.me.contract?.salary || 0, v * 0.95) / 50) * 50, seasons: c.me.age <= 27 ? 2 : 1 }; }
function pitchOf(c) {
  const cl = club(c);
  if (!cl) return null;
  const v = PA.myValue(c);
  const better = Object.values(c.world.clubs).filter((x) => x.id !== cl.id && x.league === cl.league && x.division <= cl.division).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!better.length) return null;
  const pick = better[(c.week + c.seed) % better.length];
  const salary = Math.round(Math.max((c.me.contract?.salary || 0) * 1.15, v * 1.05) / 50) * 50;
  return { club: pick.id, salary, seasons: 2 };
}
function candOf(c, x) { return marketOf(c).find((m) => m.id === x?.cand) || null; }
function staffLines(c) {
  const cl = club(c);
  if (!cl) return [];
  const members = ['coach', 'physio', 'analyst'].map((role) => ({ role, q: c.world.people[cl.staff[role]] })).filter((m) => m.q && (m.role === 'coach' || (m.role === 'physio' && seen(c, 'open-body')) || (m.role === 'analyst' && seen(c, 'open-analyst'))));
  return Pro.staffWeekly(c, members.map((m) => ({ id: m.q.id, name: m.q.name, role: m.role, skill: m.q.skill }))).map((s) => s.text);
}
export const clubMoments = true;
