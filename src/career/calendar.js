// Career calendar: time runs in weeks (no real-time energy timer). A season
// has 36 weeks: eight recognised opens that earn Tour Points, a regional
// league (ten rounds and play-offs), three national-team windows (the Nations
// Cup), the Tour Finals and an off-season for transfers and auctions. Weeks
// without a competition are for training, rest and life.

export const CALENDAR = {
  SEASON_WEEKS: 36,                                // weeks in a season
  OPEN_WEEKS: [4, 8, 12, 16, 20, 24, 28, 31],      // week of the season of each open
  LEAGUE_WEEKS: [2, 3, 5, 6, 9, 10, 13, 14, 17, 18], // league rounds (double round robin of six clubs)
  PLAYOFF_WEEKS: [21, 22],                         // league semi-finals, then the final
  NATIONAL_WEEKS: [7, 15, 26],                     // Nations Cup: two group tours, then the finals
  FINALS_WEEK: 33,                                 // the Tour Finals
  SEASON_END_WEEK: 34,                             // awards, promotion and relegation, offers arrive
  TRANSFER_WEEKS: [34, 35],                        // the transfer window
  AUCTION_WEEK: 35,                                // club auctions (demo)
  PRESEASON_WEEKS: [1, 36],                        // pre-season training
  ENTRY_AHEAD: 3,                                  // an open takes entries this many weeks ahead
  CALLUP_AHEAD: 1,                                 // the national squad is named this many weeks ahead
};

export const seasonOf = (week) => 1 + Math.floor(week / CALENDAR.SEASON_WEEKS);
export const weekOfSeason = (week) => 1 + (week % CALENDAR.SEASON_WEEKS);
export const absWeek = (season, wk) => (season - 1) * CALENDAR.SEASON_WEEKS + (wk - 1);
export const dateLabel = (week) => `Season ${seasonOf(week)}, Week ${weekOfSeason(week)}`;

// Everything scheduled in an absolute week (0-based from the career start).
export function weekInfo(week) {
  const wk = weekOfSeason(week);
  const open = CALENDAR.OPEN_WEEKS.indexOf(wk);
  const league = CALENDAR.LEAGUE_WEEKS.indexOf(wk);
  const playoff = CALENDAR.PLAYOFF_WEEKS.indexOf(wk);
  const national = CALENDAR.NATIONAL_WEEKS.indexOf(wk);
  return {
    week, season: seasonOf(week), wk,
    open: open >= 0 ? open : null,
    league: league >= 0 ? league : null,
    playoff: playoff === 0 ? 'semi' : playoff === 1 ? 'final' : null,
    national: national >= 0 ? national : null,
    finals: wk === CALENDAR.FINALS_WEEK,
    seasonEnd: wk === CALENDAR.SEASON_END_WEEK,
    transfers: CALENDAR.TRANSFER_WEEKS.includes(wk),
    auction: wk === CALENDAR.AUCTION_WEEK,
    preseason: CALENDAR.PRESEASON_WEEKS.includes(wk),
    lastWeek: wk === CALENDAR.SEASON_WEEKS,
    label: dateLabel(week),
  };
}

// The week's headline, in plain words, for the calendar strip.
export function weekTitle(info, world) {
  if (info.open !== null) return world?.opens?.[info.open]?.name || `Open ${info.open + 1}`;
  if (info.finals) return world?.finals?.name || 'Tour Finals';
  if (info.national !== null) return info.national === 2 ? `${world?.cupName || 'Nations Cup'} finals` : `${world?.cupName || 'Nations Cup'} tour`;
  if (info.playoff) return info.playoff === 'semi' ? 'League semi-finals' : 'League final';
  if (info.league !== null) return `League round ${info.league + 1}`;
  if (info.seasonEnd) return 'End of season';
  if (info.transfers || info.auction) return 'Off-season';
  if (info.preseason) return 'Pre-season';
  return 'Training week';
}

// Event ids, stable across saves.
export const openId = (season, index) => `s${season}-o${index + 1}`;
export const finalsId = (season) => `s${season}-tf`;
export const nationalId = (season, window) => `s${season}-n${window + 1}`;
export const leagueRoundId = (season, round) => `s${season}-l${round + 1}`;
export const playoffId = (season, stage) => `s${season}-${stage === 'semi' ? 'sf' : 'f'}`;

// The weeks ahead (absolute), each with what is scheduled.
export function weeksAhead(week, n) {
  const out = [];
  for (let w = week; w < week + n; w++) out.push(weekInfo(w));
  return out;
}

// The absolute week of the next open at or after `week`.
export function nextOpenWeek(week) {
  for (let w = week; w < week + CALENDAR.SEASON_WEEKS * 2; w++) if (weekInfo(w).open !== null) return w;
  return null;
}
