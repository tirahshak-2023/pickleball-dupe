// Helpers shared by the Pro story moments (career progression Slice 5): the people of your club as cast roles, a
// teammate, the week's facts, money in words. Pure.
import { rngFor, makePerson } from '../world.js';
import { seasonOf, weekOfSeason } from '../calendar.js';
import * as Pro from '../pro.js';

export const usd = (n) => `$${Math.round(n || 0).toLocaleString('en-US')}`;
export const flag = (c, f) => !!c.moments?.flags?.[f];
export const setFlag = (c, f) => { c.moments.flags[f] = c.week; };
export const seen = (c, id) => c.moments?.seen?.[id] !== undefined;
export const season = (c) => seasonOf(c.week);
export const wos = (c) => weekOfSeason(c.week);
export const club = (c) => (c.me.club ? c.world.clubs[c.me.club] : null);
export const clubName = (c, id = c.me.club) => c.world.clubs[id]?.name || 'the club';
export const isPro = (c) => c.stage === 'pro' && !!c.me.club && !c.retired;
export const clubWeeks = (c) => (c.me.club ? c.week - (c.me.clubSince ?? c.week) : 0);
// the club's people as cast roles: manager, clubcoach, analyst, physio, owner
export function clubCast(c) {
  const cl = club(c);
  if (!cl) return;
  c.cast = { ...(c.cast || {}), manager: cl.staff.manager, clubcoach: cl.staff.coach, analyst: cl.staff.analyst, physio: cl.staff.physio, owner: cl.staff.owner };
  if (c.agent) c.cast.agent = c.agent.id;
}
// a teammate (the same gender first, then anyone), as 'mate'; ctx.mate fixes one
export function mateCast(c, ctx = {}, role = 'mate') {
  const cl = club(c);
  if (!cl) return null;
  const mates = cl.squad.filter((id) => id !== 'me' && c.world.players[id]);
  if (!mates.length) return null;
  const same = mates.filter((id) => c.world.players[id].gender === c.me.gender);
  const pool = same.length ? same : mates;
  const r = rngFor(c.seed, 'mate', role, c.week);
  const id = ctx[role] && mates.includes(ctx[role]) ? ctx[role] : pool[Math.floor(r() * pool.length)];
  c.cast = { ...(c.cast || {}), [role]: id };
  return id;
}
// someone a scene needs who is not at the club (the psychologist, a brand's manager, a reporter): made once
export function castOf(c, role, personRole, gender = null) {
  if (c.cast?.[role] && (c.world.people[c.cast[role]] || c.world.players[c.cast[role]])) return c.cast[role];
  const q = makePerson(c.world, rngFor(c.seed, 'cast', role), { nation: c.me.nation, role: personRole, gender });
  c.cast = { ...(c.cast || {}), [role]: q.id };
  return q.id;
}
export const nameOfId = (c, id) => (id === 'me' ? c.me.name : c.world.players[id]?.name || c.world.people[id]?.name || '');
export const first = (name) => String(name || '').split(' ')[0];
export const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
export { Pro };
