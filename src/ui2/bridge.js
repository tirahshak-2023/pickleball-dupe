// window.PBGame: the only door between the menus (ui2/, Route B or C) and the game.
// The menus read the profile and the game's own tables through it and ask it to start matches;
// the game tells the menus what happened (match over, online status, pause) through the `ui` it gets back.
import * as rating from '../meta/rating.js';
import * as arenas from '../meta/arenas.js';
import * as economy from '../meta/economy.js';
import * as ladder from '../meta/ladder.js';
import * as chests from '../meta/chests.js';
import * as quests from '../meta/quests.js';
import * as season from '../meta/season.js';
import * as store from '../meta/store.js';
import * as rewards from '../meta/rewards.js';
import { NATIONS } from '../career/world.js';
import * as rng from '../meta/rng.js';
import * as gear from '../gear.js';
import { FUEL, FUEL_ORDER } from '../stamina.js';
import { ROLE_NAMES, LIMITS as CREW_LIMITS, SPEND_KINDS, EVENT_KINDS, EMBLEMS } from '../crew-service.js';
import { LINE_SETS, LINE_SET_NAMES, LENGTH_NAMES } from '../social/battle.js';
import * as gallery from '../gallery.js';

// The look the 3D portraits draw for the player: the creator's choices, with what the Locker puts on show
// (kit, paddle and shoes colours, headwear, glasses), exactly as kitFromLook dresses the player on court.
export function menuLook(p, now) {
  const look = gear.wornLook(p, now);
  const worn = gear.equippedItems(p, now);
  const pin = p.look?.pin || {};
  if (worn.kit && !pin.top) look.top = worn.kit.colors[0];
  if (worn.kit && !pin.shorts) look.shorts = worn.kit.colors[1];
  if (worn.paddle && !pin.paddle) look.paddle = worn.paddle.color;
  if (worn.shoes && !pin.shoes) look.shoes = worn.shoes.color;
  delete look.pin;
  return look;
}

export function createBridge(d) {
  const G = {
    route: d.route,
    setRoute: d.setRoute,
    profile: d.profile,
    commit: d.commit,
    meta: { rating, arenas, economy, ladder, chests, quests, season, store, rewards, rng, gear, fuel: { FUEL, FUEL_ORDER }, roles: ROLE_NAMES },
    career: d.Career,
    careerAuto: d.CareerAuto,
    gallery,
    nations: Object.entries(NATIONS).map(([code, n]) => ({ code, name: n.name })),
    crewClient: d.crewClient,
    // the crew service's own rules, so the Crew pages offer exactly what it allows (ui2/core/crew-events.js)
    crewRules: { LIMITS: CREW_LIMITS, SPEND_KINDS, EVENT_KINDS, EMBLEMS, LINE_SETS, LINE_SET_NAMES, LENGTH_NAMES },
    touch: d.isTouchDevice(),
    myLook: () => menuLook(d.profile(), Date.now()),
    dress: d.dress,
    // Everything the VS screen shows about a match before it starts. The seed is fixed here so the match
    // that starts afterwards has exactly these opponents.
    plan: (cfg) => {
      if (cfg.seed == null && cfg.kind !== 'career') cfg.seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
      return d.matchPlan(cfg);
    },
    play: d.play,
    boot: d.boot,
    tutorial: d.tutorial,
    toMenu: d.toMenu,
    online: d.online,
    match: d.match,
    crew: {
      ...d.crew,
      call: (op, args) => d.crewClient.call(op, args),
      refresh: () => d.crewClient.refresh(),
      last: () => d.crewClient.last || null,
      slotOffer: () => {
        const c = d.crewClient.last?.crew;
        if (!c?.id) return { ok: false, message: 'You are not in a crew.' };
        return store.crewSlotPrice({ price: c.slotPrice, extraSlots: c.extraSlots, crewId: c.id, capacity: c.capacity });
      },
      buySlot: () => d.crewClient.buySlot(),
      matchSpec: (eventId, opts) => d.crewClient.matchSpec(eventId, opts),
      friendSpec: (id, kind) => d.crewClient.friendSpec(id, kind),
      invite: (id, opts) => d.crewClient.sendRoomInvite(id, opts),
    },
    uiSettings: d.settingsView,
    setSetting: d.setSetting,
    setMuted: d.setMuted,
    hearCommentators: d.hearCommentators,
    save: d.save,
    // Food and first aid for the match bag (used between points with 1-4), paid in Coins.
    buyFuel: (id) => {
      const f = FUEL[id], p = d.profile();
      if (!f) return { ok: false, message: 'Unknown item.' };
      if ((p.coins || 0) < f.price) return { ok: false, message: `You need ${f.price - (p.coins || 0)} more Coins.` };
      p.coins -= f.price;
      p.bag[id] = (p.bag[id] || 0) + 1;
      d.commit();
      return { ok: true };
    },
    // Called by the menus once they have loaded.
    attachUI: (PB) => {
      d.attach({
        get live() { return PB.live; },
        get overGame() { return PB.live && !PB.cur; },
        show: (page) => { d.unlockAudio?.(); PB.show(page, {}, { reset: true }); },
        hide: () => PB.hide(),
        back: () => { if (PB.overlay) PB.closeOverlay(); else PB.back(); },
        toast: (html, ms) => (PB.live ? PB.toast(html) : d.gameToast(html, ms)),
        event: (name, data) => PB.onGame?.(name, data),
        matchOver: (o) => { d.music?.('results'); PB.matchOver(o); },
        pause: (o) => PB.overGame('pause', o || {}),
        unpause: () => { if (PB.overlay && !PB.cur) PB.closeOverlay(true); },
      });
    },
    overlayClosed: d.overlayClosed,
  };
  return G;
}
