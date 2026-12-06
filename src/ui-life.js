// Career Office: energy and food, coach, club and league, national team, stats.
// Pure DOM over src/career-life.js. Everything is a suggestion or a choice;
// the only hard rule is that a career match needs energy.
import * as CL from './career-life.js';
import { RIVALS, STYLES } from './career.js';
import { FUEL_ICONS } from './stamina-hud.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Number(n).toLocaleString('en-US');
export const PURSE = '<span class="purse-ico" aria-hidden="true"></span>';
const LV = { easy: 'Easy', medium: 'Medium', hard: 'Hard', pro: 'Pro' };

// header strip shown on the World Tour screen and the Office
export function lifeHeader(p) {
  const e = CL.energyOf(p);
  const wait = e >= CL.ENERGY.cost.career ? '' : ` · ready in ${CL.fmtWait(CL.msUntilEnergy(p, CL.ENERGY.cost.career))}`;
  return `<div class="life-strip"><div class="energy"><small>ENERGY</small><i class="meter ${e < 25 ? 'low' : e < 60 ? 'mid' : ''}"><i style="width:${e}%"></i></i><b>${Math.round(e)}</b><small>${esc(wait)}</small></div>
    <div class="purse"><small>PURSE</small><b>${PURSE}${fmt(CL.purseOf(p))}</b></div></div>`;
}

export class LifeScreen {
  // ctx: { profile(), commit(), toast(html), confirm(opts), play(kind), trainWithCoach(), refreshTour() }
  constructor(ctx) { this.ctx = ctx; this.tab = 'office'; }
  get root() { return $('life-root'); }
  open(tab) { if (tab) this.tab = tab; this.draw(); }

  draw() {
    const p = this.ctx.profile();
    const tabs = [['office', 'LOCKER ROOM'], ['coach', 'COACH'], ['club', 'CLUB & LEAGUE'], ['national', 'NATIONAL TEAM'], ['stats', 'STATS']];
    const st = CL.nationalStatus(p);
    const body = { office: () => this.officeHtml(p), coach: () => this.coachHtml(p), club: () => this.clubHtml(p), national: () => this.nationalHtml(p), stats: () => this.statsHtml(p) }[this.tab]();
    this.root.innerHTML = `${lifeHeader(p)}
      <div class="crew-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" class="${this.tab === k ? 'active' : ''}" data-la="tab" data-id="${k}">${n}${k === 'national' && st.state === 'called-up' ? ' <i>1</i>' : ''}</button>`).join('')}</div>
      <div class="crew-body">${body}</div>`;
    this.root.onclick = (e) => this.onClick(e);
  }

  // ------------------------------------------------ tabs
  officeHtml(p) {
    const L = CL.life(p);
    const e = CL.energyOf(p);
    const full = e >= 99.5 ? 'Fully rested.' : `Full in ${CL.fmtWait(CL.msUntilEnergy(p, 100))}.`;
    const eatenToday = L.eaten.day === `${new Date().getFullYear()}-${new Date().getMonth() + 1}-${new Date().getDate()}` ? L.eaten : { n: 0, gained: 0 };
    const foodLeft = Math.max(0, CL.ENERGY.foodDayCap - eatenToday.gained);
    const food = Object.keys(CL.ENERGY.food).map((id) => {
      const next = Math.min(foodLeft, CL.ENERGY.food[id] * CL.ENERGY.foodDecay ** eatenToday.n);
      return `<button class="food" data-la="eat" data-id="${id}" ${(p.bag[id] || 0) < 1 || foodLeft < 0.5 ? 'disabled' : ''}><span class="fi">${FUEL_ICONS?.[id] || ''}</span><b>${CL.FOOD_NAMES[id]}</b><small>×${p.bag[id] || 0} · +${next.toFixed(1)} energy</small></button>`;
    }).join('');
    const notes = CL.coachNotes(p, this.nextRivalCtx(p)).map((n) => `<div class="coach-note ${n.tone}"><div><small>${CL.activeCoach(p) ? esc(CL.COACHES[CL.activeCoach(p).id].name.toUpperCase()) : 'SUGGESTION'} · SUGGESTION</small><b>${esc(n.title)}</b><p>${esc(n.text)}</p></div><button class="ghost sm" data-la="dismiss" data-id="${esc(n.id)}">GOT IT</button></div>`).join('');
    const c = CL.activeCoach(p);
    const left = c ? Math.max(0, Math.ceil((c.until - Date.now()) / 86_400_000)) : 0;
    return `
      <div class="menu-section-label">Energy</div>
      <p class="hint">Career, league and national matches each cost energy (${CL.ENERGY.cost.career} to ${CL.ENERGY.cost.national}). It refills ${Math.round(CL.regenPerHour(p))} an hour while you are away. ${full} Play below ${CL.ENERGY.freshAt} and you start the match tired.</p>
      <div class="menu-section-label">Eat</div>
      <div class="food-row">${food}</div>
      <p class="hint small">Food gives a little, up to ${CL.ENERGY.foodDayCap} energy a day, and the second one gives less than the first. Rest does the real work. ${foodLeft < CL.ENERGY.foodDayCap ? `Left today: ${foodLeft.toFixed(0)}.` : ''}</p>
      <div class="menu-section-label">From your coach</div>${notes || '<p class="hint small">Nothing to suggest right now.</p>'}
      ${c ? `<div class="menu-section-label">Training</div><div class="use"><div><b>Training session</b><small>${PURSE}30 and ${CL.ENERGY.cost.training} energy for XP. Two a day at most. ${left} day${left === 1 ? '' : 's'} left on your coach's contract.</small></div><div class="use-ctl"><button class="ghost" data-la="train">TRAIN</button></div></div>` : ''}`;
  }

  nextRivalCtx(p) {
    const L = CL.life(p);
    const fx = L.season && CL.nextFixture(p);
    if (fx) return { rivalId: fx.rivalId };
    const nt = CL.nextTie(p);
    if (nt) return { rivalId: nt.rivalId };
    return p.career.current ? { rivalId: null } : {};
  }

  coachHtml(p) {
    const c = CL.activeCoach(p);
    const cards = Object.values(CL.COACHES).map((co) => {
      const mine = c?.id === co.id;
      const locked = p.level < co.minLevel;
      const foc = co.focus ? `Speciality: ${STYLES[co.focus].name}s` : 'General coaching';
      return `<div class="coach-card ${mine ? 'mine' : ''}"><span class="rar">${locked ? `LEVEL ${co.minLevel}+` : mine ? 'YOUR COACH' : 'AVAILABLE'}</span><b>${esc(co.name)}</b><p>${esc(co.blurb)}</p>
        <ul><li>${foc}</li><li>Rest refills ${Math.round((co.regen - 1) * 100)}% faster</li><li>Training sessions give ${co.trainXp} XP</li></ul>
        ${mine ? `<small>Contract ends ${new Date(c.until).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</small><button class="ghost danger" data-la="dismiss-coach">END CONTRACT</button>`
          : `<button class="menu-primary inline" data-la="hire" data-id="${co.id}" ${locked || c ? 'disabled' : ''}>HIRE FOR ${PURSE}${co.salary} A WEEK</button>`}</div>`;
    }).join('');
    return `<p class="hint">A coach suggests; you decide. They scout rivals, notice when you are tired and run training sessions. They never choose a shot for you and never make you stronger on court. Salary is paid in Purse, which you earn in career matches.</p><div class="coach-grid">${cards}</div>`;
  }

  clubHtml(p) {
    const L = CL.life(p);
    const club = L.club && CL.CLUBS[L.club.id];
    let html = '';
    if (club) {
      const lg = CL.LEAGUES[club.league];
      const s = L.season;
      html += `<div class="crew-head club-head"><div class="ch-main"><h3>${esc(club.name)} <small>${esc(club.city.toUpperCase())}</small></h3><div class="ch-sub">${esc(lg.name)} · pay ${PURSE}${club.pay.win} a win, ${PURSE}${club.pay.loss} a loss</div></div>
        <button class="ghost danger" data-la="leave-club">LEAVE CLUB</button></div>`;
      if (!s || (s.round >= CL.LEAGUE_ROUNDS && s.done)) {
        html += `${s?.done ? `<div class="agreed">Season ${s.no} finished <b>${s.done.position}${['st', 'nd', 'rd'][s.done.position - 1] || 'th'}</b>${s.done.champion ? ' · CHAMPIONS' : ''} · ${PURSE}${s.done.prize} prize.</div>` : ''}
          <button class="menu-primary" data-la="start-season">${s ? `START SEASON ${s.no + 1} (DUES ${PURSE}${club.dues})` : 'START THE SEASON'}</button>`;
      } else {
        const fx = CL.nextFixture(p);
        html += `<div class="menu-section-label">Round ${s.round + 1} of ${CL.LEAGUE_ROUNDS}</div>
          <div class="fixture"><div><small>${fx.home ? 'HOME' : 'AWAY'} · ${esc(fx.oppClub.city.toUpperCase())}</small><b>${esc(club.name)} vs ${esc(fx.oppClub.name)}</b>
          <span>You play their ace, ${esc(fx.rival.name)} · ${LV[fx.rival.level]} · ${esc(STYLES[fx.rival.style].name)}</span></div>
          <button class="menu-primary inline" data-la="play-league">PLAY ROUND ${s.round + 1}<small> · ${CL.ENERGY.cost.league} energy</small></button></div>`;
      }
      if (s) {
        const rows = CL.standings(s).map((t, i) => `<tr class="${t.id === club.id ? 'me' : ''}"><td>${i + 1}</td><td>${esc(t.club.name)}</td><td>${t.w}</td><td>${t.l}</td><td><b>${t.p}</b></td></tr>`).join('');
        html += `<div class="menu-section-label">${esc(lg.name)} · season ${s.no}</div><table class="stat-table league"><tr class="hd"><td>#</td><td>CLUB</td><td>W</td><td>L</td><td>PTS</td></tr>${rows}</table>
          <p class="hint small">Your match decides your club's result each round. The other fixtures are played out from each ace's rating.</p>`;
      }
    } else {
      html += '<p class="hint">Join a club to play a league season: seven rounds, one match each, against the other clubs\' aces. Dues are paid in Purse.</p>';
    }
    const offers = CL.clubOffers(p).slice(0, 8).map((c) => {
      const aff = CL.purseOf(p) >= c.dues;
      return `<div class="crew-row"><div><b>${esc(c.name)}</b> <small>${esc(c.city)} · ${esc(CL.LEAGUES[c.league].name)} · ace ${esc(RIVALS[c.ace].name)}</small><small class="sub">Dues ${PURSE}${c.dues} · pay ${PURSE}${c.pay.win} a win</small></div><span class="grow"></span>
        <button class="ghost" data-la="join-club" data-id="${c.id}" ${aff ? '' : 'disabled'}>${club ? 'SWITCH' : 'JOIN'}</button></div>`;
    }).join('');
    const locked = Object.values(CL.CLUBS).filter((c) => p.rating < c.minRating).length;
    html += `<div class="menu-section-label">${club ? 'Other clubs that would have you' : 'Clubs that would have you'}</div>${offers || '<p class="hint small">No other offers right now.</p>'}${locked ? `<p class="hint small">${locked} stronger clubs want a rating of 1150 or more. Yours is ${fmt(p.rating)}.</p>` : ''}
      <p class="hint small">Nobody is forced to leave and staying costs nothing. Offers just show who would take you.</p>`;
    return html;
  }

  nationalHtml(p) {
    const L = CL.life(p);
    const st = CL.nationalStatus(p);
    const nations = `<select id="nat-pick">${CL.NATIONS.map((n) => `<option ${L.nation === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><button class="ghost" data-la="set-nation">${L.nation ? 'CHANGE' : 'CHOOSE'}</button>`;
    let main = '';
    if (st.state === 'called-up') {
      main = `<div class="callup"><small>NATIONAL TEAM CALL-UP</small><b>${esc(st.nation)} needs you</b><p>${esc(st.text)} Three ties against other nations' best. ${CL.ENERGY.cost.national} energy each. You can say no; nothing is held against you.</p>
        <div class="ev-actions"><button class="menu-primary inline" data-la="accept-call">ACCEPT THE CALL-UP</button><button class="ghost" data-la="decline-call">NOT AVAILABLE THIS WEEK</button></div></div>`;
    } else if (st.state === 'touring') {
      const nt = CL.nextTie(p);
      main = `<div class="callup"><small>${esc(st.nation.toUpperCase())} · NATIONS CUP</small><b>Tie ${nt ? nt.tie + 1 : st.tour.ties.length} of ${st.tour.ties.length}</b>
        <div class="chips">${st.tour.ties.map((t, i) => `<span class="chip ${st.tour.results[i] ? (st.tour.results[i].won ? 'won' : 'lost') : ''}">${esc(t.country)}${st.tour.results[i] ? (st.tour.results[i].won ? ' · W' : ' · L') : ''}</span>`).join('')}</div>
        ${nt ? `<p>You play ${esc(nt.rival.name)} of ${esc(nt.country)} · ${LV[nt.rival.level]} · ${esc(STYLES[nt.rival.style].name)}.</p><button class="menu-primary inline" data-la="play-tie">PLAY TIE ${nt.tie + 1}<small> · ${CL.ENERGY.cost.national} energy</small></button>` : ''}</div>`;
    } else main = `<div class="callup quiet"><small>COMMITTEE</small><b>${esc(st.text)}</b>${st.score ? `<div class="meter big"><i style="width:${Math.min(100, (100 * st.score) / st.bar)}%"></i></div><small>Your score ${st.score} · usual bar ${st.bar}</small>` : ''}</div>`;
    return `<div class="crew-search"><span class="hint">Play for</span>${nations}</div>${main}
      <div class="stat-row"><span>CAPS<b>${L.caps}</b></span><span>WINS<b>${L.nationalWins}</b></span></div>
      <p class="hint small">The committee picks the squad from your rating, titles and league record. A new call-up window opens every week. You choose whether to be available; leaving the team is never an option the game takes from you or pushes you to.</p>`;
  }

  statsHtml(p) {
    const s = CL.statsSummary(p);
    const tbl = (rows, head) => rows.length ? `<table class="stat-table"><tr class="hd"><td>${head}</td><td>W</td><td>L</td><td>WIN %</td></tr>${rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.w}</td><td>${r.l}</td><td>${r.pct}%</td></tr>`).join('')}</table>` : '<p class="hint small">Play some matches to see this.</p>';
    const form = s.form.map((f) => `<i class="dot ${f.won ? 'w' : 'l'}" title="${f.won ? 'Won' : 'Lost'} ${f.pf}-${f.pa}">${f.won ? 'W' : 'L'}</i>`).join('');
    const names = { quick: 'Quick match', career: 'Tour events', daily: 'Daily challenge', league: 'League', national: 'National team', 'crew-practice': 'Crew practice' };
    const L = CL.life(p);
    const ledger = L.ledger.slice(0, 8).map((l) => `<tr><td>${new Date(l.t).toLocaleDateString([], { day: 'numeric', month: 'short' })}</td><td>${esc(l.why)}</td><td class="${l.n < 0 ? 'neg' : 'pos'}">${l.n < 0 ? '' : '+'}${l.n}</td></tr>`).join('');
    return `<div class="menu-section-label">Form (last ${s.form.length})</div><div class="form">${form || '<small class="dim">No matches yet</small>'}</div>
      <div class="two-col"><div><div class="menu-section-label">By play style</div>${tbl(s.byStyle, 'STYLE')}</div><div><div class="menu-section-label">By level</div>${tbl(s.byLevel.map((r) => ({ ...r, name: LV[r.name] || r.name })), 'LEVEL')}</div></div>
      <div class="menu-section-label">By mode</div>${tbl(s.byMode.map((r) => ({ ...r, name: names[r.key] || r.key })), 'MODE')}
      <div class="menu-section-label">Purse</div><p class="hint small">Earned ${PURSE}${fmt(s.purseEarned)} · spent ${PURSE}${fmt(s.purseSpent)} · ${s.seasons} league season${s.seasons === 1 ? '' : 's'} · ${s.leagueTitles} title${s.leagueTitles === 1 ? '' : 's'} · ${s.caps} cap${s.caps === 1 ? '' : 's'}</p>
      <table class="stat-table ledger">${ledger}</table>`;
  }

  // ------------------------------------------------ actions
  async onClick(e) {
    const b = e.target.closest('[data-la]');
    if (!b) return;
    const p = this.ctx.profile(), id = b.dataset.id, now = Date.now();
    const done = (r, okMsg) => {
      if (r && r.ok === false) this.ctx.toast(esc(r.message || 'That did not work.'), 3400);
      else if (okMsg) this.ctx.toast(okMsg);
      this.ctx.commit();
      this.draw();
    };
    switch (b.dataset.la) {
      case 'tab': this.tab = id; this.draw(); break;
      case 'eat': { const r = CL.eat(p, id, now); done(r, r.ok ? `+${r.gained} energy. ${CL.FOOD_NAMES[id]} eaten.` : null); break; }
      case 'dismiss': CL.dismissNote(p, id, now); done(null); break;
      case 'train': { const r = this.ctx.trainWithCoach(); done(r, r.ok ? `Training done: +${r.xp} XP${r.levelUps?.length ? `, level ${r.levelUps.at(-1)}!` : ''}` : null); break; }
      case 'hire': done(CL.hireCoach(p, id, now), `${CL.COACHES[id].name} is your coach for a week.`); break;
      case 'dismiss-coach': this.ctx.confirm({ title: 'End the contract', html: 'The salary for this week is not refunded.', ok: 'END CONTRACT', onOk: () => done(CL.dismissCoach(p, now)) }); break;
      case 'join-club': {
        const c = CL.CLUBS[id];
        this.ctx.confirm({ title: 'Join club', html: `Join <b>${esc(c.name)}</b>? Dues are ${PURSE}${c.dues}.${CL.life(p).club ? ' Your current season ends.' : ''}`, ok: 'JOIN', onOk: () => done(CL.joinClub(p, id, now), `Welcome to ${c.name}.`) });
        break;
      }
      case 'leave-club': this.ctx.confirm({ title: 'Leave the club', html: 'Your current season ends. Leaving is free, and you can join again later.', ok: 'LEAVE', onOk: () => done(CL.leaveClub(p, now)) }); break;
      case 'start-season': done(CL.startSeason(p, now), 'Season started.'); break;
      case 'play-league': this.ctx.play('league'); break;
      case 'set-nation': done(CL.chooseNation(p, $('nat-pick').value), 'Nation set.'); break;
      case 'accept-call': done(CL.acceptCallUp(p, now), 'Call-up accepted.'); break;
      case 'decline-call': done(CL.declineCallUp(p, now), 'The committee has been told.'); break;
      case 'play-tie': this.ctx.play('national'); break;
      default: break;
    }
  }
}
