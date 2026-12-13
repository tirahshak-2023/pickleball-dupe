## 10. Career epics (2026-12-11)
Earlier in the day: match setup as steps in both routes (core/flow.js, b|c/22-play.js); season tiers say Earned; results say Forfeited / Your opponent retired; the day-by-day week logic (src/career/week-plan.js, test/career-week7.mjs).

Done and tested this session. Every feature is a full story flow, not a demo button. The owner's decisions are in ~/pickeball-heroes GAME.md §7 and ~/Desktop/Pickle ORGS.
- E1 The week, lived day by day:
  - Engine: startWeek, dayView, endDay (src/career/index.js; texts in src/career/days.js).
  - UI: the 7-day planner (a day slot and an evening slot each; match days fixed; "Coach's pick" with its reason; food), then one day at a time.
- E2 Staff as steps in the week:
  - The physio's report on physio days; the analyst's self-scouting on data days.
  - Match day runs as steps: the physio's check, then the coach's plan, then the match. The coach can be your own, the club manager or the national coach. Following the plan or not is remembered (matchBrief, briefAnswer).
  - After the match: cool-down, ice bath, massage or physio (afterMatchOptions/afterMatch; body.js afterMatchCare).
- E3 Training mini-games (ui2/core/career-mini.js):
  - 10 games on 3 mechanics:
    - timing: intervals, rhythm, lift, breath
    - targets: targets, roller, focus
    - choice: ladder, film, feed
  - "Just do it" skips the game. The score goes to CA.sessionResult; after the lock, a session changes the body directly (body.js sessionAdjust).
  - Each game has a [data-art] SVG slot for the owner's art.
- E4 Retirement (src/career/after.js, index.js retire/afterWeek/afterView/afterChoose/afterReconsider):
  - Three news articles, staff and sponsor deals end, then 3 rest weeks.
  - Then "What next?" is asked every week: Academy / Buy into a club / Retire for good / Nothing for now.
  - "Retire for good" keeps the save: the player can reconsider, or start a new career. The old career goes to profile.careerArchive, and the creator can reopen it.
- E5 Club ownership (src/career/owners.js; index.js owner/ownerView/clubDossier):
  - Investors: meet up to 2 a week; they say yes, offer less, or say no. Your own money goes in alongside theirs.
  - Every league has its own auction week (Americas and Euro-Africa week 35, Asia-Pacific 36), with one club per division on sale.
  - Live bidding rounds against rival groups, then a 4-step handover: partners, squad, manager (keep or replace), season goal.
  - Running the club: weekly club money, board meetings every 12 weeks, the season goal judged, league prize money.
  - Selling your stake opens only after 12 weeks of ownership.
- E6 Academy (academy.js additions; index.js academy()):
  - Opening it is its own step (name, $6,000).
  - Trials give your read of a young player's talent, in words; how well you read it grows with your best Level.
  - Advice to each student, once a week: work on the weak spot / a talk to lift them / rest / push.
  - Coaching: active players plan "Coach at your academy" days; retired players set coaching days. One-on-ones are the "feed" game.
  - Junior events every 6 weeks.
  - Graduates are placed with a club for a fee, or signed for the club you own.
- E7 Season end:
  - The club's renewal decision is hidden until week 34 (transfers.js KEEP_REL/KEEP_MARGIN; a 'released' card becomes a message).
  - The season is told in order: the tour's best and the leagues, then your season, then your club. After that comes the week report.
- E8 Moments:
  - After a match: a fist bump with your partner; after a final, hugs for your partner or coach, and finding your partner in the stands.
  - Gifts on the Life tab: flowers, a signed paddle, a pendant (for your partner), dinner for the team. A 4-week wait before giving the same person another; stories go into the newsletter.
- Tests: test/career-epics.mjs (appended to npm test). All career tests pass. test/match-career.mjs still fails on the Match-B hash check, as it did before this session (in-match code was not touched).
- UI files:
  - ui2/core/career-mini.js, career.js (rebuilt) and career-after.js, built in that order (scripts/build-ui2.mjs).
  - Styles: rw-, ra- and rm- classes in ui2/core/real.css.
  - Checked headless in Route B, Route C and phone size 1280x592.

Tuning to look at: owned clubs lose about $1,400 a week before prize money. A Challenger club ends most seasons in the red, so the board asks for capital.

Gallery, Settings route styles, shop Today, Laws of UX and phone pass: done in §11.

## 11. Coach Rae, Try everything, Gallery (2026-12-11)

**Coach Rae in the menus** (`ui2/core/guide.js`, bundled last in both routes):
- A live 3D figure (PB3D frames, poses cheer/bounce/ready/pump) with a speech bubble that types out, and a spotlight ring with a tap hand on the real control.
- Tours, each shown once and stored in `profile.seen.guide[id]`:
  - `welcome`: "I'm Rae… till the end of this", then Quick Play → format → court → Play. It waits for the real presses (`click`/`go`).
  - `results`, then `hub2`: Level, chests, free chest (the daily bonus), chest opening, quests, Online with friends, Friends, and the Ask Rae button.
  - First visits: shop, locker, crew, season, quests, profile, friends, ohow, settings, howto, plus Career: careerNew, careerWeek, careerDay, careerMatch, careerAfter, careerRetired.
- How it works:
  - `PB.after_render` follows the tour across screens and re-measures targets 320 and 800 ms after each step (cards that slide in).
  - The card flips to the far side, or to the top, so it never covers the target.
  - Enter means Next or press; Esc means skip.
- Ask Rae: a face button (`.rae-ib`, act `raeAsk`) on both top bars replays the tour of the current screen.
- Settings has a new Coach tab (`PB.coachTab`): Rae on/off, Try everything, replay first steps, lessons on court, replay all, the Academy.
- The old "Learn the basics?" prompt after creating a player is gone. Rae takes the new player into Quick Play instead.

**Rae on court** (`src/coach.js`, `MatchCoach`):
- Starts in the first Quick Play (`profile.seen.coach.match`), or the next one after Settings → Lessons on court.
- Uses `game.onShot`, `game.onRallyEnd` and `timingRing`. These hooks are only used by the Academy otherwise, and the two never run together.
- For the first 5 incoming balls, time slows, then stops on the perfect moment with a big key prompt (J drive, K soft, L lob, Shift+J attack, I chop), and waits for the press.
- Each lesson shows once: grade feedback, the serve (`humanServing`), the return, scoring, the kitchen and bounce rules, energy and refuel 1–4, timeouts, then goodbye.
- Phones get touch wording. Skip lessons ends it, and it is stopped when the match ends or you leave.
- Headless Chrome draws about 1 frame a second, so tests step the match clock by hand (`game.update(1/60)`).

**Try everything** (owner: "give me access to everything right now"):
- `profile.tryAll` starts on for every player (set in `PB.tryAllCheck`) and can be turned off in Settings → Coach.
- Opens every arena (`PB.arenaOpen`).
- Every gear item can be worn: `gear.usable` and `S.owned`.
- Career: `Career.openEverything(career)` opens every system with its setup (staff market, academy, auctions, sponsor and club offers) and sends one inbox message. It sets `career.tryAll`, which lets `owner()`/`ownerView` work for an active player, so a Club ownership tab appears in the Career tabs.
- Turning it off stops new opening. Systems already open stay open.

**Gallery**:
- `src/gallery.js` stores clips in IndexedDB `pb-gallery`, at most 60; the oldest go first.
- `src/clips.js` now saves each clip into the Gallery, with a thumbnail and the score. Clips download only when there is no IndexedDB.
- Screen `gallery` (`ui2/core/gallery.js`): watch, Share (system share sheet), Download, Delete with confirm, skeleton while loading, an empty state that teaches V then G.
- A camera button on both top bars opens it.

**Also:**
- Settings is drawn in each route's own style:
  - B: settings panel plus a live preview (key map, timing window, ball colour, Rae).
  - C: glass rows with a bottom bar.
  - The class `rs-night` is used, not `rs-c` (that one is the control wrapper).
- Route B shop Today shows 3 deals per page (`mdealpage`). It was 6 cards overlapping.
- Career week: offers waiting for an answer moved to the side column, so the week planner is first.
- An offline banner on online, friends and crew screens, plus toasts when the connection drops or returns.
- "Why it works" (Laws of UX) notes for Gallery and Settings.
- Phone sizes for Rae.
- Test: `test/rae-tryall.mjs`, appended to `npm test`.

Next: more on-court lessons (doubles stacking, the third-shot drop), Rae lines for crew battles, and a Gallery trim/title editor.

## 12. Owner's fix list from five recordings (2026-12-12)

The owner watched the build and listed what was wrong ("more about making fun with UI and not a game"). Fixed before
the Career brainstorm:

- **One loading screen, the new one.** The old `#loading` cover (index.html) is now a blank navy frame for the moment
  before the menus load; its text is hidden. The title screen *is* the loading screen (pickleball-heroes decision
  2026-11-20: logo, a rules tip, a progress bar driven by real work). `src/main.js boot()` shows the title as soon as
  the menus are in and loads the court behind it; `bootState` (progress, step, tip, ready) reaches the title through
  `G.boot()`, and Start only works once the court is ready (`PB.bootReady`). The title's empty right side now shows two
  of the game's own athletes (you and a rival, `PB.titleCast`), in both routes.
- **Music by screen** (pickleball-heroes decision 2026-11-21): `src/music.js`. Menu track in the menus, the intro track
  over the coin toss, silence in rallies, the results track on results; 1 s fades; Settings, Video and sound, Music.
  The three tracks in `audio/music/` are the ACE-Step takes from the Godot build (menu seed 11, match seed 47 as the
  intro, results seed 5). **The owner has not approved them**: they are provisional; replace the files to change them.
- **First launch is the match.** A new player's Start plays one game to 5 against an easy bot (`cfg.first` in
  `matchPlan`: difficulty easy, practice, no toss, a seed where you serve first), Rae on court, no VS screen. After it:
  results (Rae introduces herself), then Create your player (Rae's `create` tour), then home (`hub2`).
  `profile.seen.first` marks it done; quitting it lands on Create. Settings, Coach, "First steps again" replays it.
- **No VS screen for bot matches.** `PB.toVersus(cfg, { direct: true })` goes straight to court: Quick Play, the bot
  fallback from search, and computer-run friends. Career and crew matches keep VS. The VS underline no longer cuts
  through the letters (Route B `.flv-vs b::after`).
- **Spoon-fed serve.** `src/coach.js`: for your first three serves a big J prompt (phone: an animated swipe-up) sits
  over the court until you serve. The scoring lesson says the real target (5 in the first match).
- **Esc and pause.** A PAUSE button is on screen in every match (`#btn-pause`, phone too). Esc pauses and calls
  `preventDefault`; in full screen the Keyboard Lock API keeps Esc for the game (hold Esc to leave full screen, as the
  browser says). The full-screen button now shows on desktop menus too (it is ours, so the lock applies).
- **Rae locks the screen while she talks.** Only her card and the spotlighted button take presses (pointer, mouse,
  touch, click, keys); anything else nudges the spotlight. A slanted Route B card gets a slanted spotlight of its own
  shape; the tap hand sits inside the spotlight.
- **NEW tags.** Every way into a place you have not been (Shop, Locker, Crew, Season, Quests, Profile, Friends,
  Online, Settings, How to play, Career) wears a lime NEW tag until Rae has shown you round it (`PB.newDoors`).
- **Scroll boxes.** `markScroll` (core/guide.js) marks a box that really scrolls; only then its edge fades (top when
  there is more above, bottom when there is more below), with a "More below" cue on the Career page. Nothing short is
  faded and no line is sliced.
- **Career: no story is invented.** Try everything now opens courts and gear only. `Career.closeEverything` puts a
  career that the old switch opened back on its own story (systems whose trigger has not happened close; their offers
  and the "Everything is open" note go). `openEverything` stays for tests and no longer invents sponsor or club offers.
- **Career: the next event first.** A banner at the top of the week (`nextUp` in core/career.js): your match this
  week, else the event you are entered in, else the next open taking entries with its Enter buttons, else when the
  next one opens. "Your first event" until you have played one.
- **Training shows your player.** `PB3D.activity` (src/ui2/portrait.js) poses the real athlete rig: yoga flow,
  stretches, squats with a bar, high knees, dance steps, ladder footwork, shadow strokes, calm breathing, film study,
  feeding. The mini-game drives it (each press is a rep or the next pose; the marker is the breath or the squat; the
  ladder steps where you answer). The sheet is now athlete on the left, the game on the right.

Open for the Career brainstorm (owner: "you still haven't gotten the vision of Career mode"): the Career layout
(the owner preferred the old six tabs to the current dashboard, but agrees it should be a dashboard), when each part
of Career opens, and the Career vision itself.

## 13. Career progression, Slice 1: Locked → Student (2026-12-12)

Design: `docs/superpowers/specs/2026-12-12-career-progression-design.md` (approved). Plan: `docs/superpowers/plans/2026-12-12-career-progression-plan.md`.
Slice 1 is built; Slices 2–7 (circuit, nationals, agent and auction, Pro, the end and after, funnel/visibility/fast-forward) are next.

**Opening Career.** Home shows the Career card locked with one line ("Coaches are watching the players who keep winning."), no number.
`src/main.js careerTally`: each Quick Play win adds by the bot's Level band (below 2.75: 0; 2.75–3.49: 1; 3.50+: 3); at 8 the results
flow ends with the coach walking up (`ui2/core/state.js leave()` → `PB.rcApproach`). "Not now": the coach texts every 3 wins, then a
friend from the academy (`coach-text`, `friend-nudge`). The old "Start career" creator is no longer reachable.

**Logic (pure, `src/career/`).**
- `stages.js`: Student → Circuit → National → Pro → Retired; `staged(c)` = `c.moments.on`. Saves without it are unchanged (they report Pro).
- `story.js`: the moment engine (queue, hooks week/match/day, cooldowns, effects, follow-ups, `autoPlay` for the simulation). The
  state is `career.moments` (`career.story` was already the newsletter). Moments live in `story/*.js`; `story/student.js` has 35.
- `student.js`: three academies per save (community $1,200 / club $2,000 / elite $3,500 a 12-week term, weekly plan +10%), family
  savings by age, jobs (café, shop, warehouse, delivery, tutoring 20+; 2–4 fixed days), classes paid weekly (yoga, gym, food plan),
  kit (shoes go on the body as protective gear in `body.js PROTECTIVE`; a better paddle trains a little better), academy matches on
  Saturdays from the second week (one game to 11, Level weight 0.5, visitors every 4th week), hidden coach readiness and the coach's
  next step in words.
- `index.js`: `newCareer({story:true})`, `storyNext/storyView/storyPlay/storyAsk/storyPhone/storyAuto`, `careerHome`; the student week
  (5 slots, job days fixed, weekends rest unless a match, evenings rest); opens hidden and refused for a student; `unlocks.js` queues a
  staged system's `open-<id>` moment instead of opening it.

**Screens.** `ui2/core/scene.js` + `scene.css`: screen `scene`, every moment full screen with the people in 3D (`src/ui2/scene3d.js`,
`PB3D.scene`: sets courts, office, home, job/café, shop, changing room, hall; poses talk, listen, crossed, hips, point, phone, shake,
sign, clap, cheer…). Types: talk, meeting (the numbers on the desk), visit (the three academies, a trial drill), form (registration,
hold to sign), the job interview, shop, classes, phone, montage. Keys 1–4 answer, Space/Enter next, Esc leaves (the moment waits).
`ui2/core/career.js`: a staged career opens into its waiting moment; the Student home is four cards (coach + next step, next match,
money, this week) with a phone icon when messages wait; no tabs, no tour, no rank. Rae has student tours (`careerStudent`,
`careerStudentMatch`). The dead route Career scripts moved to `ui2/_retired/`.

**Tests.** `test/career-stages.mjs`, `test/career-story.mjs`, `test/career-student.mjs` (appended to `npm test`). `test/guide.mjs` now
counts 24 Career systems (17 + regional, opens, nc, auction, press, gifts, mind, each with the coach's lines in `src/guide/script.js`).

**Walked in the browser (2026-12-12).** Look B desktop: locked card → threshold win → coach → every first-evening scene → home.
Look C desktop and look B phone (844×390 touch): the first evening, two weeks with sessions (mini-games), the first academy match,
the results, the after-match moment and both week reports, with no errors. Fixed on the way: a student's untouched week is academy
sessions on free weekdays (`studentDefaultDays`), a student's weeks are named "Training week" / "Academy match" (`weekName`, no tour
calendar words), an academy match shows an "Academy match" result card with no prize money, results with nothing to collect go
straight back (empty reward steps used to crash `rewards`; pro prize matches get their prize step back), hold-to-sign survives a
long press on touch, the B results tips use tap wording on touch, and the student home keeps the week on the first phone screen.

**Known / next.** Old saves are not moved to stages yet (they stay as they were); `migrateStage` is ready for Slice 2. After the coach
is "ready" the line stays at "Nearly there" until Slice 2 adds the coach entering you in local tournaments. Family and managers wear
the athlete rig's sports top (the rig has no street clothes yet).

## 14. Career progression, Slice 2: Student → Circuit (2026-12-12)

The plan is `docs/superpowers/plans/2026-12-12-career-progression-plan.md`; the design is `docs/superpowers/specs/2026-12-12-career-progression-design.md` (§9.7–9.10).

**Logic (pure, seeded):**
- `src/career/circuit.js` is the local circuit.
  - The region is 40 players: your academy mates plus regional players. They start with last year's points.
  - **Local tournaments** come every 3 weeks: 8 players, one game to 11, entry $25, winner $300, ranking points W100/F60/SF35/QF15.
  - **Regional tournaments** come every 6 weeks: 16 players, best of 3, entry $50 plus $40 travel, winner $800.
  - The ranking counts the last 52 weeks.
  - **Draws:** the top quarter is seeded and the rest are drawn at random. The draw is made when the week locks. Matches are at the weekend.
  - The computer plays every other match by the Level gap.
  - **Entries and withdrawals:** a match you don't play is a walkover. Withdrawing returns the entry fee but not the travel.
- `src/career/story/circuit.js` holds 38 moments:
  - gate 7 "name-down" (the coach puts your name down; stage → circuit);
  - the night before and tournament day, both on Friday night, with the draw board;
  - first win, first final, first title, then the local paper;
  - self-entry after a first title;
  - the regional letter after a first final;
  - the travel cost; the first ranking; the top 20 and top 10; "known name" (press);
  - regional champion, then the paper;
  - slump, a mate's break, the first real paddle;
  - quitting the job (the wallet shows real costs, the term fee included), the notice talk and full-time; or keeping one day;
  - the local gear deal: free paddle and shoes, and a signing at the shop every 4 weeks as a fixed day;
  - the opens' invitation (a regional title or Career Level 3.50), the opens talk, doubles pairing;
  - the opens' hotel, big venue, upset win, deep run, partner error, first open title, ranking and finals.
- `src/career/autopilot.js` plays a staged career week by week under a policy: diligent, average, lazy or reckless.
  - It answers moments, plans by the stage, enters what the stage allows, and plays every match.
  - Matches are decided by ability, which is the start Level plus what training has built, so a lazy player really falls behind.
  - The funnel test (Slice 7) and the testing tool both use it.
- The term review and the fees talk also run on the circuit (the academy term continues).
- The coach's next step has circuit lines.

**UI:**
- **Career home on the circuit:**
  - top row: the coach (with one money line), your next match (with the next tournament under it), and tournaments (the next two, with Enter or Withdraw once you enter yourself, and "Your coach picks your tournaments for now" before that);
  - second row: the week (with Classes and Kit shop in its header) and Results / Regional ranking.
  - It fits one screen in both looks on desktop. On a phone, look C fits and look B puts the week first.
- **Scene panels:** letter, the paper (masthead, headline, standfirst, table, caption), the draw board (rounds), and the trophy.
  - Scene roots are now `sc-t-<type>`, so a scene type can never pick up a panel's styles. This bug made the whole letter scene serif and capitals.
- **New 3D sets:**
  - circuit: check-in hall with the draw board, car, press room, hotel, tunnel, stadium;
  - later stages (built now): federation hall, auction hall, physio room, analyst room, studio, restaurant, boardroom.
  - Every board carries words, never a brand.
- **Rae:** the `careerCircuit` tour covers tournaments, who enters you, results and the week.
- **Testing tool:** Settings → Coach → "Jump my career to: Circuit · National · Pro · Retired".
  - It only appears while Try everything is on.
  - It plays the career forward with the diligent policy.
- **Performance:** the three WebGL renderers no longer read shader logs on every first draw (`debug.checkShaderErrors` is on only with `?debug`). In headless Chrome this was a 5–25 s stall each time a new material appeared.

**Tests:**
- `test/career-circuit.mjs` covers:
  - name-down; the coach's entry; 8- and 16-player draws; formats;
  - winning a local title (prize, points, paper);
  - self-entry; the regional letter; entering and withdrawing a regional (fee back, travel kept);
  - quitting the job (evenings open); the gear deal (a shop day once in four weeks); the opens' invitation reaching your entries;
  - three autopilot careers that reach the circuit and the ranking.
- `career-story` now accepts the letter scene type, and treats paper and letter as quiet scenes.

**Walked in the browser (Slice 2):**
- Settings → Coach → Jump → circuit home → three tournament matches → results → reports → scenes, in both looks on desktop, plus homes on phone.
- Fixes from the walk:
  - the home layout (it now fits);
  - a scene type picking up a panel's styles;
  - tournament-day moments moved to Friday night (the draw exists then);
  - the draw board's lines over its text;
  - the versus and results screens say "Local tournament" / "Regional tournament" / "National Championship" instead of "Career event";
  - look C's career result shows the real prize money (it was hard-coded $0);
  - look B's result line says when circuit prizes are paid.
- The headless driver now deletes its Chrome profile after each run (the profiles had filled the disk).

## 15. Career progression, Slice 3: Circuit → National (2026-12-12)

**Logic:**
- `src/career/nationals.js`:
  - **The National Championship** is in week 30 of each season.
    - The federation invites you 5 weeks ahead if any of these is true:
      - you are in the regional top 8;
      - you reached an open semi-final;
      - you reached the quarter-finals last year;
      - you are in the top 8 of the committee's view of your nation.
    - The field is the best of your nation, filled from the regional pool and new players, with six reserves.
    - The draw is 32 players, best of 3, entry $100 plus $60 travel. Prizes: W $5,000, F $2,500, SF $1,200, QF $600, R16 $250, R32 $100.
    - The draw and the matches reuse the circuit engine (`circuit.js` kind `nc`).
    - Accepting the invitation withdraws any tournament you entered that week (the fee comes back).
  - **The national contract** has tiers by the committee's view: A $1,500, B $1,000, C $700, D $400 a week.
    - It is paid every week and reviewed at season end (week 34).
    - It is lost if you fall to 10th or lower in your nation.
    - A review clause costs 10% of the pay and limits a fall to one tier, or keeps a tier D contract instead of losing it.
    - Walking away ends the contract, and the committee stops picking you. Coming back is possible when you are in your nation's top 4.
- **Gate 14** (the federation's letter, which is the step into stage 3) needs all of these:
  - regional top 8;
  - at least one regional played;
  - Career Level ≥ 3.00 (`GATE.NC_LEVEL`); or an open semi-final instead of the ranking.
  - The gate now sits under the circuit stage (`SYSTEM_STAGE.nc = 'circuit'`); under the national stage it could never open.
- **Gate 15** (the call-up): an NC semi-final, Level ≥ 4.25, and the committee's top 6.
  - New `STAGED_REQUIRES` (stages.js): in a staged career the national team and the agent need the National Championship, not the tour ranking. `unlocks.js` uses it in `checkUnlocks` and `openNow`.
- `src/career/story/nationals.js` holds 21 moments:
  - the federation's letter; the yearly invitation; arrival (with the draw board); facing a national top-10 player;
  - the run (national paper); champion (anthem, trophy, then the front page); missing out;
  - the call-up phone call, then the contract meeting; kit day (the shirt with your name); camp; first cap;
  - not picked; under review; the review letter; walking away (your letter, then the press); coming back; captain; the Nations Cup final.
- **Quitting the job** now needs prize money over the last 12 weeks covering 10 weeks of costs, or savings for 24 weeks. Before, lifetime prize money triggered it, and players quit with $500 in the bank. `St.notePrize` / `St.recentPrize` track this.
- **The student week at national level:** seven day slots; the week is named after the championship or the Nations Cup tour.

**UI:**
- The results card on the home gains a National section: the championship (when, invitation status, best result); then the national team, caps, the contract tier and pay, and "Stop playing for my country".
- New shirt panel; new national camp set; Rae's `careerNational` tour.

**Tests:** `test/career-nationals.mjs` covers:
- the Level floor;
- the letter, which moves you to stage 3;
- the invitation, accepting it, and the clashing tournament being withdrawn;
- 32 players, the best of the nation, best of 3, five rounds to the title, $5,000, the anthem and the front page;
- the champion invited back; missing out two years on;
- the call-up, a tier A contract paid weekly, losing it at the review, coming back, walking away, the review clause;
- four autopilot careers, of which at least three reach stage 3 within 120 weeks.

## 16. Career progression, Slice 4: National → Pro (2026-12-12)

You join a league only through a player auction, and only an agent can enter you.

**Logic:**
- `src/career/auction.js` (new) runs the player auction. It is separate from `auctions.js`, which handles club ownership.
  - **Auction weeks:** each league holds its auction once a season, one league a week: Americas in week 34, Euro-Africa in 35, Asia-Pacific in 36.
  - **The leagues an agent works with:** basic covers your home league, standard covers two leagues, elite covers all three.
  - **The base price meeting** offers low, fair or high: 0.6, 0.9 or 1.3 × what a typical club would pay you per season (from the pay table, with a draw bonus).
  - **Retention:** clubs keep the best 55% of their ending contracts. The rest go into the pool, along with free agents of the region.
  - **Bidding:** clubs bid in rounds, from their own valuation (the division's pay × need × a seeded spread, capped at 40% of the club's budget), raising by at least 6%. Their style (bold, steady, cautious) decides how readily they raise.
  - **The result:** the winning bid is the salary per season, paid weekly over 36 weeks. The club sets 1–3 seasons (longer for young, good players; 1 at 32 and over).
  - **No bids:** you are unsold and stay on the circuit.
  - **Stopping a club:** you can tell your agent to stop one club, and it never bids.
  - **Computer players change clubs** at each league's auction too. Squads stay consistent; this is tested.
- `src/career/story/agent.js` (new) holds 18 moments:
  - **The agent (§9.13):** the agency's letter; the meeting (the agencies as cards on the table); paperwork; the agent's calls (paid exhibitions or coaching days, which tire you); the agent pushing back after three noes; a bad lead (big money, a flight before a tournament: fatigue and injury risk); the new-season renewal (carry on, go up a tier, or stop); leaving the agency.
  - **The auction (§9.15):** the auction calendar letter; the base price meeting; rumours the week before (the clubs asking about you); auction day (the paddles ready; let it run, or stop a club); a bidding war; sold; the owner's call and your family; bought back by your old club; unsold (the agent's talk and the paper; three choices); unsold veteran (age 31 and over).
- **Wiring:**
  - The league whose auction is this week runs at the end of the week. If you are in its pool and have not played auction day, your lot is settled there and the follow-up scenes are queued.
  - Before transfers open, a staged career gets no direct club offers, trials or end-of-season offers; the auction is the only way in. This is tested.
  - The story API gains `signAgent` and `joinClub(club, salary, seasons)`, which signs the contract (with `salary` on it), moves you to stage 4 (Pro) and sends the welcome message.
  - The agents gate needs the last 16 of the National Championship or a cap. The design said a quarter-final (†). In autopilot careers that came about two seasons late, so I tuned it.
- **The home:** the results card gains an agent line: the agent, the tier, the next league auction and the base price. With no agent it shows "Meet the agents". The ranking trims to the rows around you when the national and agent lines are shown.
- **The scene:** a live auction panel shows the lot, the base, the paddles ready, then the bids one by one with the price climbing (650 ms each; a tap shows them all) and the SOLD stamp. It uses the existing auction hall set.
- **Tests:** `test/career-auction.mjs` covers:
  - the agent's leagues; base prices; rising bids; seeded lots; a stopped club; unsold at a high base; retention;
  - a league auction moving computer players with consistent squads;
  - an autopilot career from the agency's letter to being sold: salary, weekly pay, length, squad, scenes played, the club opening;
  - an unsold run back to the circuit and into the pool again next season;
  - no direct offers before the auction;
  - the scenes rendering.
- **Left for Slice 5:** the retention or renewal meeting before the auction (§9.16), and transfers between auctions (§9.14). Until then, after your first season the old end-of-season offers come back, because the `transfers` system opens.

## 17. Career progression, Slice 5: the Pro world (2026-12-12)

Bought at an auction, you are a club player. The Pro features open one at a time, each through its own scene, and stay invisible until then.

**Logic:**
- `src/career/pro.js` (new):
  - **Hidden traits:** eight seeded traits (backhand errors, forehand errors, low balls, high balls, lob defence, pace, stamina, nerves).
  - **The analyst's report:** `selfReport` reads your last 8 recorded matches: rallies won by length; errors by shot, side and height; your best and worst in numbers; what to work on first. In the Pro stage the autopilot attaches a real recorded match (`Sim.simMatch({full:true})` with your traits), so the analyst reads real rallies.
  - **The work:** you pick up to two things. A week with 2+ training days moves each one (never past a floor), and weak spots lower your win chance.
  - **The lineup board** (five rubbers with names, your status) and the club staff described in words with percentages.
  - **Sponsor days:** at most one a week is booked into your week (a photo shoot or a store appearance). Keep the day and it is done; change it and it is missed, and a scene follows.
  - Headlines and the spotlight in words.
- **Story files** (`src/career/story/club.js`, `pro-life.js`, `press.js`, gathered by `story/pro.js`), §9.14 and §9.16–9.23:
  - **Club:** the unveiling (your shirt in club colours); the manager; the club coach, who takes over from the academy (the academy fees and extras stop, with a goodbye); the lineup; benched; team talk; captain; a teammate's mistake; playing hurt; league title and its paper; relegation.
  - **Contracts:** retention (accept, ask for more, or go to the auction); refused; released.
  - **Transfers:** a club's pitch, the walk around, telling your manager, the farewell.
  - **Analyst and staff:** the analyst (a charts panel from your records, then the work you choose); scouting; arguing with the analyst; the staff's weekly words. Then the staff shortlist, the interview, the contract, a staff idea, and letting someone go.
  - **Body:** the physio's checklist; the pre-match check; the first massage; niggles; the injury plan; rushing back; rehab; the return; the ice bath; a body failing; ageing.
  - **Sponsors:** the first brand (a real offer from `sponsors.js`, through your agent); more offers; the shoot or appearance on the booked day; a missed day; clashing brands; the signature paddle.
  - **People:** friends, nightlife, coffee, a friend in need, gifts (birthdays, the handing-over, a gift remembered), an old friend; romance and break-ups (relationship cards); team dinner; mentoring; falling out; family days; fans; saying no.
  - **Rivals:** the rivalry begins; the net handshake and words (named rivals only, now and then); barbs in the press; revenge; the series; respect.
  - **Press:** the first press conference, tough questions, headlines, world number one and its pressure, the quiet pro, social posts, a misquote.
  - **Mind:** nerves before a final, a losing run, burnout, finding joy again.
- **Pacing:**
  - A staged career meets one new Pro feature a week, with a clear week between them.
  - In order, roughly: club → body (2 club weeks, or hurt) → analyst (3, or a league loss) → press (first league match) → relationships (4) → mind (a run of losses) → staff (8, or sponsor money) → nightlife and gifts (6 and 8, with a friend) → sponsors (press, an agent, and draw 30, a lead, or 14 weeks) → transfers (a whole season in the club).
  - The club pitch needs 16 club weeks.
- **Selection:** a player the club bought this season gets a selection bonus, and every tie on the bench adds weight (up to three) because managers rotate. Before this, a low-Level signing sat out every tie, so league matches and press never came.
- **Fixes found on the way:**
  - The league match, loss and losing-run counts the gates read were never kept. They are now.
  - The careful autopilot policies rest an injury until clearance: no hard days, no entries, withdrawals, and declined championships. Before this, a severe shoulder injury looped at the same return stage for 400 weeks.
  - A coach no longer enters a hurt player.
  - A broke player with no job and no club gets "No money left" (shifts at the café, a one-time family loan, or two days a week). Before this, a career could sit at $0 for ever.
  - Term renewal and money worries now also run in the National stage while you have no club.
- **The home in the Pro stage:**
  - The top row holds the club (division, place, the top of the table, the manager), this week's tie (the five rubbers, yours lit) and your contract (salary, weekly pay, end season, agent and the next auction).
  - Below is the club coach's plan for the week. Sponsor days are marked, and a day you changed away from one is flagged.
  - A card for each opened feature: body, the work, sponsors and this week's obligations, press, people, club staff.
- **The week report in the Pro stage:** a montage (a frame a day: training, sponsor days, each match with its score) beside the paper (a title won this week, else the latest headline, else the club's place) and "the rest" (body, money, messages).
- **Scenes and sets:** the lineup board, the analyst's bar charts (with sample sizes), the checklist panel, and the shirt in club colours. A club training-ground set (courts and banner). Board text now shrinks to fit narrow boards.
- **Tests:**
  - `test/career-pro.mjs` (new, in the test script) covers: traits from the seed; the report finding a weak backhand from 8 real matches; the work and its floor; one Pro feature a week, in order, with the academy fees stopping; the analyst's charts; the home cards; a five-rubber lineup; sponsor days kept and missed; every Pro moment rendering without holes (86 moments).
  - career-auction's week budgets were widened, because careful careers now rest injuries.
- **Checked:** a browser walk through the first Pro season in looks B and C, on desktop and phone (unveiling, lineup, analyst, body, sponsors, press, staff, retention, pitch, mind, romance, team talk, the home and the week report). No console errors.
- **Not done yet:** the reach-Pro rate across seeds (seed 12 no longer reaches Pro in 600 weeks) is for Slice 7's funnel tuning.

## 18. Career progression, Slice 6: the end and after (2026-12-12)

`src/career/story/end.js` (new) holds 33 scenes, built on the systems that already existed.

- **Ageing (§9.24):**
  - A younger player beats you (age 31+, an opponent of 23 or under).
  - The physio's talk about age: adapt, or push on.
  - Dropped from the national team for age (32+, with caps).
  - **The farewell season:** at the start of a season, at 33, or once the body is failing, the coach asks. Announce it (the paper carries it, and crowds say goodbye at every event), keep it quiet, or "not yet". In the last week of that season you retire, or take one more season.
  - **Forced retirement:** when the body ends the career, the doctor's word plays first, then the press.
- **Retirement as decided (§9.25):**
  - The Retire button now opens your statement (a letter) for staged careers. Then come the press (three articles side by side, the headline by career shape), the rest weeks (a montage), and "What next?" asked every week until you choose.
  - The choices are: an academy (offered only if you can afford a site), buying into a club, a new career in the same world, retiring for good, or nothing for now. There is no "who do you tell first" scene.
  - Retiring moves the stage to "retired". Scenes from the playing career are dropped from the queue and can no longer be queued (`Story.afterPlaying`; a moment marks `after: true` to belong to life after playing). Pro systems stop opening.
- **The owned academy (§9.26):**
  - A businessperson's approach is the gate-34 reveal while playing.
  - **Finding a site:** three sites as cards. The edge of town is 0.75× the cost with no name; the city park is 1×; the city centre is 1.45× and makes the academy known. `academy({ found: { site } })` uses `SITES` in academy.js.
  - Then opening day; trials (pick an applicant from cards); a student's hard week (the four advice topics); the one-on-one (choosing "feed" plays the existing feed mini-game and sends its score); graduation (place them with a club, or sign them for your club); a graduate passing your best Level.
- **Buying into a club (§9.27):**
  - A consortium meeting is the gate-34 reveal while playing.
  - **Investor lunches:** ask for $60k, $150k or $350k, or take a smaller offer; these use the real `Owners.pitch`.
  - **Clubs for sale:** cards with reserve and price; join the bidding.
  - **The club auction:** each round is a scene with the live auction panel: bid the next amount, pass, or drop out.
  - The handover; board meetings (each agenda item's real choices); buying a player from the pool for your club (replacing the weakest); an offer for your stake.
  - Ownership is now allowed before retirement once gate 34 has opened it (`Owners.canBuy`).
- **A new player in the same world (§9.28):**
  - `newCareerSameWorld(old, opts)` deep-copies the world. The old player becomes a legend person (name, look, titles, best Level, seasons, caps, academy, club), is removed from every squad, and their academy keeps running in `world.academies`; a club they owned keeps them as owner.
  - The new career starts at the coach's approach. The calendar starts again at season 1; the people, clubs and histories carry over.
  - The UI archives the old career (it can be reopened) when you choose "Start the new career".
  - Later scenes: a piece about the legend in the paper; the legend as a pundit with advice; the student of an old rival's academy.
- **Fixed on the way:**
  - My Slice 5 selection bonuses picked a player carrying an injury, which set the return back for 80 weeks in career-core. The bonuses now apply only to a fully fit player.
  - The local shop's gear deal no longer comes after you turn Pro (`until: 'pro'`).
  - The autopilot now plays retired weeks.
- **Scene engine:**
  - A `picks` panel: cards to choose one of, with the pick sent with the answer.
  - An `articles` panel: the three retirement articles.
  - Choices can name a mini-game (`mini: 'feed'`).
- **Tests:** `test/career-end.mjs` (new, in the test script) covers:
  - the farewell season from the question to retirement, at stage 5;
  - forced retirement: the doctor, then the press, with three articles and an injury headline;
  - after retiring, no playing scene can queue or play;
  - "What next?" to an academy at the best site the money buys, with opening day and trials;
  - the consortium path to an investor's answer;
  - gate 34 opening the academy and the consortium while playing;
  - the new career in the same world: the same clubs and players, the legend with their academy, nobody in a squad as "me", and 30 weeks run;
  - every Slice 6 scene rendering without holes, both while playing and retired.
- **Checked:**
  - A browser walk in looks B and C, desktop and phone: the farewell season, the paper, the last week, retiring, the press, rest, "What next?", the site, opening day, trials, the one-on-one, graduation, the forced scenes.
  - A second walk chose "Start a new career in the same world" in "What next?": the old career was archived, the new one opened at the coach's approach, the legend was in the world, and all 36 clubs carried over.
  - No console errors.

## 19. Career progression, Slice 7: the simulation, nothing visible early, the last walk (2026-12-12)

- **`test/career-funnel.mjs` (new): the career funnel (design §14.2).**
  - Simulated careers run from the academy to retirement under four styles: diligent, average, lazy and body-reckless. Every 7th career starts late, at 26–29.
  - It runs on worker threads and is seeded, so a run is repeatable. It prints the funnel table against the owner's ranges and counts the six written careers of §9.29.
  - `--quick` runs 25 careers a style with shape checks: diligent beats lazy, reckless bodies give up more often, somebody is bought, not everyone is a champion. It is in the default test script, at about 3 minutes.
  - The full run (1,000 a style, about 2 hours on 10 cores) asserts every cell. `--n=100` gives a 13-minute estimate. `--out=file.json` dumps each career for study.
- **`test/career-visibility.mjs` (new): nothing visible before its moment (§14.3).**
  - 50 careers, every week. Every player-facing string of the home, the week planner, the phone and every waiting scene is checked for 17 features that have not opened (agents, auction, clubs, sponsors, analyst, staff, body, relationships, gifts, nightlife, mind, press, transfers, national team, National Championship, owned academy, consortium).
  - Scenes waiting together play in order, so a reveal scene may name what it opens.
  - Two features cannot be shown without another: clubs, once agents are open (the agent finds you a club; clubs bid in the auction), and the psychologist, as one of the staff you hire.
  - Result: **zero leaks in 124,726 screens and scenes.** It is in the default test script, at about 3 minutes.
- **The leaks it found, all fixed:**
  - the paper's "people at the club" line in the circuit stage (now "the courts");
  - the base-price meeting could come before the auction reveal (it now needs the auction open);
  - "The club staff" title (now "From the coach");
  - the planner's "Physio:" advice (now plain);
  - the party hint promised "a sponsor";
  - the body warning scene could come before the body opened;
  - the retirement articles' title "The press" (now "The papers").
- **Bugs the funnel found, all fixed:**
  - a club that could not field a rubber crashed the week; it is now a walkover;
  - an academy match against a mate who had retired from the world crashed; a visitor now comes instead;
  - the national committee rebuilt the whole singles ranking for every player of a nation. It is now built once per pool, which makes a simulated week 4× faster.
- **Autopilot (the stand-in for a player in tests and the fast-forward):**
  - with no academy term it trains on its own (technical and footwork days), up to what its style trains;
  - seeded talent: players of one style differ by about ±0.2 Level;
  - playing on an unhealed injury costs it in matches;
  - every style but reckless rests early-stage injuries;
  - reckless answers the body's scenes the reckless way (ignore, rush, carry on, not yet), and only those;
  - average does the sensible thing about half the time.
- **Balance († values) changed by the funnel:**
  - **National Championship entry:** a regional final and a top-5 regional ranking at Level 3.4+, or a semi-final in a 4.5+ open division. Before, an open semi-final in any division counted, so winning a beginners' bracket qualified almost everyone. The federation's invitation uses the same open rule (`stats.bestTopStage`).
  - **The region:** it is made around a new player's Level (2.3–3.0), not a Level that jumped after early wins. Its amateurs level off (potential at most 0.35 above where they start), because they grew like young pros and ran away from every player.
  - **Ending a career:** one severe injury now has a 4% chance (two: 25%, three: 60%, four: 90%; Achilles 20% on its own).
- **The full funnel (1,000 careers a style, 2 h 44 min on 9 threads): 21 of 32 cells in range.**

  | Outcome | Diligent | Average | Lazy | Reckless |
  |---|---|---|---|---|
  | Leaves the academy in season 1 | 100 ✓ | 90.8 ✗ (70–90) | 33.7 ✓ | 100 ✓ |
  | Wins a regional title | 88 ✓ | 77.8 ✗ (50–70) | 8 ✗ (10–25) | 62.7 ✓ |
  | Reaches the National Championship | 95.4 ✗ (70–85) | 87.1 ✗ (35–55) | 7.8 ✓ | 75 ✗ (30–50) |
  | Signs with an agent | 69.7 ✓ | 38.5 ✓ | 0 ✓ | 33.4 ✓ |
  | Bought at an auction | 59.2 ✓ | 11.6 ✗ (20–40) | 0 ✓ | 25.5 ✓ |
  | Wins a big title | 39.7 ✓ | 7.5 ✓ | 0 ✓ | 19 ✗ (5–15) |
  | Forced retirement by injury | 7.8 ✗ (0–3) | 4.7 ✓ | 0.4 ✓ | 10.5 ✗ (20–35) |
  | Retires with no title above local | 3 ✓ | 12.1 ✗ (20–35) | 78.9 ✓ | 21.1 ✗ (30–50) |

  Diligent and lazy are nearly right. The rest of the misses have three causes:
  - The National Championship is reached about as often as a regional title is won: once you are a regional finalist near the top, the invitation follows.
  - Average players get into the championship but rarely get bought (an average player's Level is below what clubs need).
  - Bodies give up too rarely for the reckless and a little too often for the diligent, whose many Pro matches carry risk.

  Five of the six written careers of §9.29 happen: the legend 187, the solid number 5 178, the league earner 206, the body that gave up 119, the one who never won 1. **The late starter never does:** 319 of the 572 late starters play a National Championship, but none reaches a final. These ranges were proposed for the owner to approve, and pushing every cell in changes the world's balance, so it waits on the owner's view of which cells matter. `npm test` runs only `--quick`, which passes.
- **The last walk** (looks B and C, desktop and phone), with the fast-forward between stops: the locked card → the coach's approach → the academies → registration → the first tournament → the opens → the National Championship → the agent → the auction (clubs with a paddle ready, sold) → the unveiling → the manager → the analyst → the sponsor's offer → the retirement statement and press. Every stop was reached on both looks, with no console errors.
  - The fast-forward plays a reveal scene in the week it comes, so the walk re-shows each scene just after it fires. A career that ends early (one ended through injury at week 132) is replaced by the next seed's.
- **Fixed from the walk:**
  - the office board ("This term") and the physio room's body chart stood right behind the player's head, which hid their middle words. They moved clear of both people (the office window and board swapped sides; the chart is above the table).
  - The sponsor sheet's "What you wear: telecom" now reads "What they sell: phones and data", with plain words for every kind of brand.
- **Tests:** all Career tests pass. `match-career` (the golden byte-for-byte hash of the Match-B modules) was already failing before this work. Commands: `npm test`, or a single test with `node test/<name>.mjs`.

## 20. The frame-by-frame audit: what was shown versus what worked (2026-12-13)

The owner found that the first match could never be won (no point ever scored). The tests checked each feature's logic, not what a player sees, so this pass drives the real game in a headless Chrome from a fresh profile through every screen, in looks B and C, on desktop and phone, and looks at each frame.

- **How the walks run** (no waiting on real time):
  - `?test=1` in the page address turns on `window.__pbTest`: `pilot(on)` (hard bots play your side), `speed(n)` (1–32 game updates a frame), `point(side)` (that side wins the rally now; refused between points and after the end) and `state`. With `?test=1` a hidden tab no longer pauses the match (headless pages report hidden).
  - `PB_TEST=1 node server/index.js` turns on `/test/clock?advance=<ms>`: the crew service's clock jumps forward (rival replies, windows opening, loans ending) without waiting.
  - Neither does anything without its switch. The driver is a small Chrome DevTools script (Playwright is not installed), now kept in `scripts/walk/` with one script per journey (first launch, Quick Play, Career, Crew) and the backdrop renderer; `scripts/walk/README.md` says how to run them. Chrome runs headless and muted.
- **Fixed: things that looked like features but did nothing**
  - **The first match never ended.** It ran as practice, where no rally scores. It is now a real game to 5 against the easy bot. It no longer says "You won the toss" (there is no toss), only who serves. Test: `test/first-match.mjs`.
  - **Crew battles in looks B and C** showed battles but had no way to challenge a crew, answer a challenge, call a practice, say you can or can't play, pick the lines, or offer other times. Computer-run rivals' challenges expired unanswered. New shared module `ui2/core/crew-events.js` (`PB.cev`) does all of these against the crew service, in both looks: the Battles page (waiting for your answer, coming up, start something, finished), the challenge/tournament/member-match/practice sheet, the lines sheet (the Coach picks who plays which line), the other-times sheet (answer with your own windows, or offer new ones when no time suits both), and plain time choices ("Tonight, 7 to 10 pm").
  - **The treasury** listed what it can pay for, with no way to ask. It now has "Ask the treasury" (banner colours, training week, practice court, crew slot, locker, gear, prize bonus) and a gear locker with lending and recall. Test: `test/ui2-crew-actions.mjs` runs the module against the real crew service.
  - **Quest Claim, Claim all and the all-three bonus** added coins on screen only, with the wrong amounts (look B said 60, look C 80; the real bonus is 40 Coins and 20 season points). Quests pay when finished, so the buttons now only confirm, and the text shows the real amounts from `M.economy.QUESTS`.
  - **Crew scouting** (the Analyst's look at a rival: players, Levels, how their lines have done) sits in the challenge sheet once a rival is picked. Crew focus is stored and shown but nothing uses it (left as is).
  - **Placement could make a beginner a Pro in one game.** A 5-0 placement win in a short crew-battle game moved a Level from 2.50 to 6.01. Placement now never rates you more than one Level above the strongest side you have played († `RATING.placementAbove`, 1.0); beating stronger sides lifts the ceiling, so five placement matches can still reach the top. Quick Play never changes Level, so the first match never could. Tests: `test/meta-rating.mjs`.
  - **The menu backdrops showed venue names** ("Riverside Racquet Club", "Center Court Stadium", "Oak Hollow Pickleball Club", "Palm Cove Classic", "Harbor City Open") on old renders' banners, behind the results, rewards, play and pre-match screens. All 32 (`ui2/assets/img/arena-*`, `action-*`) are re-rendered from the current arenas, which carry only the game's name. Re-render after an arena changes: `scripts/walk/render-backdrops.js`, then `scripts/walk/install-backdrops.py`.
  - **Dead prototype Career tables** in `ui2/core/data.js` (with real city names) are removed.
- **Fixed: how it looked**
  - The close-up camera pointed into an overexposed sky; it is higher and looks down at the player's head.
  - The handshake camera sat behind the umpire's chair; it moves to the open side of the net.
  - The court loading cover faded in over a half-built court. It is now solid and appears at once, and the old court only comes down after the cover is painted.
  - The coin-toss shot stood just behind the near player: at the umpire's chair their back filled the frame and nobody else was in it. It now frames both players and the chair from the middle of the court.
  - Career rooms: the wall signs of the sports shop, classes, federation and team camp stood right behind the screen's title ("THE SPORTS SHOPDLES · SHOES · BAGS"); they moved clear of it (in these rooms screen right is −x). The check-in sign sits a little lower.
  - **Look C's results never showed "Victory" or "Defeat"**: the score row used class `sc`, which the story scene owns (`ui2/core/scene.css`: fills its parent, dark background), so a dark band covered the heading on every result, desktop and phone. Renamed `flr-sc`; `test/ui2.mjs` now fails if a screen reuses `class="sc"`.
  - First lesson on a phone: Coach Rae's card sat on top of the HUD's "Swipe toward the service box" hint, which says the same thing (now hidden while she talks: `html.mc-on`). The swipe demo for the serve played in a corner over the spectators; it now starts on your own player each frame (`MatchCoach.placeSwipe`), matching "put your finger on your player, then swipe up".
  - **Online play never reached the court from the menus (both looks).** Two bugs, found by walking two players into a ranked match:
    1. The search screen's `leave()` cancels the search unless `S.search.matched` is set, and nothing set it. When the server found a match, the game hid the menus, `leave()` ran and cancelled the match just found. Now `onMatched` (src/main.js) sends `online-matched` to the menus before hiding them; `ui2/core/state.js` marks the search. Guarded in `test/ui2.mjs`.
    2. The server's heartbeat dropped a connection after **one** unanswered ping (2 s). A browser answers pings only while its page runs, and opening the search screen loads the arena (2.6 s stall at phone size here, 14 s on headless CPU rendering), so the player was dropped before their join reached the server. Now three unanswered pings in a row (about 6 s); the disconnect grace still counts from the first. `createGameServer({ heartbeatMs })` exists for tests; new `test/online-heartbeat.mjs` fails on the old rule.
  - Online, the receiver was told "Swipe toward the service box to serve" under "BEN SERVING": every human counts as player-controlled online, so the hint now checks the server is the player on this screen (`game.js` → `hud.serveCall`).
  - Look B's top bar wrapped long screen names ("HOW TO / PLAY") into the page heading below; each line now stays on one line.
  - A crew match once froze between points in a "timeout" with no timeout (cause not found; Quick Play with the same timeouts runs clean). The phase now plays on instead of failing every frame. Test: `test/match-flow.mjs`.
  - Look B's Locker: a slot with more than 4 items overflowed its grid, and the "Your gear adds" strip drew over the gear. The grid now scrolls in its column and the strip stays under it.
  - Crew pages: the battles list ran under the corner button, the gear locker was cut off at the bottom of the treasury (it moved to the right column), battle times said "Sun 01:37" (they now say "Today 1:37 pm to 5:37 pm"), and lines with nobody showed "—" (now "Nobody free … Won (walkover)"). On a tournament fixture without your crew, the winner's name replaces Won/Lost.
- **Contact sheets** of the walks are in `docs/walk-2026-12-13/` (career, quick play and crew in look B; quick play, crew and first launch in look C; online with two players in both looks; the career rooms after the sign fix). Some were taken before the fix they led to: look C's results header and the online receiver's serve hint show the old bug there.
- **Tests at the end of this pass:** 57 of 59 pass one by one. `match-career` fails only on the athlete.js checksum (older than this pass; athlete.js untouched). `online-server` timed out once in the back-to-back run and passes 3 of 3 alone, like `online-prediction --quick` (7–8 s timeouts under load). `npm test` stops at `match-career` because the script chains with `&&`.
- **Still not real, or not reachable** (not fixed here; listed so nobody mistakes them for features):
  - The prototype toss and match screens (`ui2/b/24-toss.js`, `ui2/b/25-match.js`, `ui2/c/24-match.js`) are left out of the build. The toss screen inside `ui2/c/23-prematch.js` is still in the build but no route opens it.
  - The old menus (`src/ui/*`, `src/ui/career/*`, `src/ui-crew.js`) are no longer loaded by the game; only older tests import them.
  - ~~Crew focus is saved but nothing reads it~~: fixed 2026-12-13 (§22).
  - ~~Online has no serve clock~~: fixed 2026-12-13, the 10-second rule (§22).
  - ~~Online play has no test shortcut~~: fixed 2026-12-13 (§22).
  - Crew names use the place words of `src/social/world.js` (OAK HOLLOW…). These are made-up places, but tests depend on them.
  - Look B's home cards are mostly empty, by its own "minimal, no photos" design, and seven NEW tags show at once for a new player. The locked Career page is one line on a large panel. These are design calls for the owner.

## 21. The broadcast: umpire voice and commentary, recorded crowd and ambience (2026-12-13)

The owner: bring over from the pickleball-heroes build what is better there, starting with the AI voices (umpire and commentary), with switches. The menus stay as they are.

- **What came over** (from `~/pickeball-heroes`, branch `arena/a-scratch`; that build is Unreal C++, so code was ported, not copied):
  - The broadcast scripts: 54 commentary tags (about 650 lines, play-by-play man and colour woman), the umpire's calls in official words for every rule, crowd reactions by venue level. Copied into `src/broadcast/lines.js` by `tools/voice/build-lines.mjs` (do not edit that file; edit the scripts there and run the tool).
  - The rendered voice clips (Kokoro-82M, Apache-2.0): 2,338 for the four provisional voices and about 3,000 more for the other candidates. Clip keys are FNV-1a 64 of the text, the same in both builds (`src/broadcast/text.js`, checked by `test/broadcast.mjs`).
  - The director's rules (`PickleVoice/VoiceDirector.cpp` → `src/broadcast/director.js`): rallies silent; about 42% of routine points get a line, notable moments nearly always, big moments always within an excitement budget; no line again within 15 points, no tag within 4; umpire first, then play-by-play, colour answers 0.3 s later; nothing runs past the next serve.
  - Recorded crowd (CC0, Freesound) and venue ambience loops (CC0 / public domain) → `audio/sfx/` by `tools/voice/pack-sfx.mjs`. Sources and licences: `audio/CREDITS.md`.
- **New here:**
  - This game's names: every given name the career generator can make (461) plus 40 common ones, rendered in all 10 voices, and the umpire's coin-toss, break and retirement lines this game says (`src/broadcast/extra.js`). `tools/voice/pack.mjs plan` lists what is missing, `tools/voice/render.py` renders it (Kokoro in `~/.cache/pickleball/ttsenv`, cache in `~/.cache/pickleball/voice-web/`), `pack.mjs pack` writes `audio/voice/<voice>.js`. A name with no clip ("Zzyzx", or "You") is never half-said: lines naming that player are passed over.
  - Commentators speak given names only ("Isak Allman" → "Isak"); doubles teams are "Kai and Maya".
  - The umpire calls the score when the server is ready (`Sound.callScore` → `Broadcast.scoreCall`), not at a planned time, so a short or long gap never clips it. The commentators stop for it and fall silent when the serve starts. The umpire does not announce clean winners (the Unreal script called "Fault. Two bounces." after every winner).
  - Voice packs are script files (`window.PBVoice`) so the game still runs from `file://`; each holds one MP3 with a click at 0.1 s, which the player uses to measure the decoder's delay. A pack loads only when its voice is in use.
- **Switches** (Settings → new tab **Sound & voice**): Sound, Music, Umpire voice, Umpire accent (American / British; a man or a woman per match from the match seed, owner rule 2026-12-04), Commentary, Commentators (Pair 1 / 2 / 3, with **Hear them**), Voice volume. Accessibility → **Subtitles** shows what each voice says (`#caption` in the HUD). Settings keys: `voice`, `umpires`, `commentary`, `commentators`, `voiceVol`, `captions`.
- **Recorded crowd and ambience:** the crowd's "oh", cheers and applause play real recordings, each scaled at runtime to the loudness of the synthesised sound it replaces. Each venue has a recorded loop (park: playground and birds; club: hall voices and a fan; harbour: city traffic; night: nightingale and crickets; stadium: an echoing hall) in place of the synthesised wind, hum and birds. Ball and paddle sounds are unchanged. **No murmur bed** (owner, 2026-12-13: "horrible"): neither the synthesised chatter nor the recorded one plays; the crowd is quiet until it reacts to a point. **The menus play music only** (no venue sound, no ball sounds from the match behind them): `Sound.setQuiet` fades the effects bus and the new venue bus (`Sound.env`) to zero.
- **Wiring** (read-only on play; nothing in the simulation changed, so no `ONLINE_SIMULATION_VERSION` bump): `game.js` reports facts through `this.audio` (`matchStart`, `pointFact` from `src/broadcast/facts.js`, `umpire`, `rallyStart`), so online rollback replays are filtered like every other sound. Per-rally shot and special-move tracking lives in `game.fx.voice` (skipped by snapshots).
- **Not approved, said plainly:** none of the voices has been chosen by the owner by ear (the pickleball-heroes rule). Pair 1 and the American umpires are that build's provisional render. Open licence item carried over: Kokoro's English pronunciation uses espeak-ng (GPL) for unknown words; the game ships audio, not that code.
- **Checked:**
  - `test/broadcast.mjs` (new, in `npm test`): clip keys, number words, and over five headless matches no overlapping voices, nothing past the serve, 58% of routine points silent, no repeat within 15 points, same seed same broadcast, unrecorded names never said, toss and second-server calls.
  - Browser walk `scripts/walk/broadcast.js`: look B desktop and look C phone, real-time Quick Play with Settings → Sound & voice → Hear them, the toss, about 30 points. 7 minutes recorded: 79 umpire lines and 24 commentary lines, voices about 12 dB over the crowd. Recording and line log: `docs/walk-2026-12-13/broadcast-match-sample.mp3` and `broadcast-match-lines.json`. No console errors.
  - Fixed from the walk: the voices named nobody (the game keeps "You" and the opponent's surname; surnames are invented per player, so they have no clip). The scoreboard's full names now go to the broadcast (`audio.broadcast.voiceNames`, set in `startMatch`). Also fixed: a break's "back to play" line after an early "Time in", and the match-start line running into the first score call.
  - Tests: all pass one by one except `match-career` (the athlete.js checksum, older than this pass).
- **Sizes and memory:** voices 49 MB for all ten (32 kbps MP3 in base64); a match downloads four (about 17 MB, cached by the browser after the first match), the crowd 0.6 MB, one venue loop 0.8 MB. Each pack holds **one small MP3 per clip** (format 2): the player decodes only the clips it is about to say and keeps the last 160 per voice. The first version decoded whole voices at once, which at the browser's 48 kHz meant 300 to 600 MB of memory for four voices (a phone would have dropped the page).

## 22. The owner's sound notes, and the open problems (2026-12-13)

The owner: the crowd murmur is horrible and played even on the opening screen; the game should open to music. Look for open-source AI voice and music models. Then fix every problem recorded so far.

- **Sound:**
  - The murmur bed is gone (synthesised and recorded). The crowd only reacts to points.
  - The menus play music only. The venue loop and the match playing behind the menus are silent until a match starts (`Sound.env`, `setQuiet`).
  - The menu music now tries to start as soon as the game opens (`Music.play` before any press). A browser that allows sound before a press (an installed app, a site visited often) opens on the music; otherwise the first press starts it, as browsers require. Checked in Chrome: music at the title screen, venue and effects buses at 0 in the menus, back to 1 in the match.
  - The voice player was rebuilt to decode per clip (see §21, sizes and memory).
- **Online serve clock** (`SERVE_CLOCK = 10` in `constants.js`; `Game.serveClock`): online, the server has 10 seconds after the score call (USA Pickleball's 10-second rule). At 5 seconds their screen says "SERVE NOW · 5 SECONDS"; at 10 it is a fault ("FAULT · LATE SERVE", the umpire's "Fault. Late serve."), so a player who walks away cannot hold the match at the serve. Offline and in the warm-up nobody is kept waiting, so no clock. `ONLINE_SIMULATION_VERSION` 15 → 16. Test: `test/serve-clock.mjs` (in `npm test`).
- **Online test shortcut:** `__pbTest.point()` works online, as a `test-point` input that the server takes only when started with `PB_TEST=1` (`TEST_INPUTS` in `online-state.js`). `scripts/walk/online-pair.js` now plays two players to the result screen. That walk found two bugs, both fixed:
  - The online results said "Opponent" for the other player. Now `PB.matchOver({ opponent })` uses the real name (both looks).
  - Look C said "A close one" after a 0–5 defeat. It now says that only within two points; otherwise "Not your day. A rematch, or a drill first?".
- **Crew scouting focus counts:** the Analyst's focus (a style) makes the crew's computer-played lines a little stronger against players of that style: `SIM.FOCUS_EDGE` = 0.15 Level, about +2% of rallies, pro rata in doubles (`scoutEdge` in `src/social/battle.js`, used by `CrewService._simLine`). The battle sheet's scouting report shows the rival's styles and five buttons to set or clear the focus (it could not be set from the menus before). Test: the end of `test/crews-battle.mjs`.
- **`match-career`:** the athlete golden was re-recorded (e4ed635f → ff50affd). `src/athlete.js` last changed on 2026-12-09 at 01:19, six minutes before the simulation version went to 15, so this was a deliberate animation change made after the goldens. Every other check in that test passes. `npm test` no longer stops there.
- **`match-bots` and `career-funnel` "crashes" in §21's run were my loop's fault** (zsh passed "file --quick" as one file name); both pass. `online-server` passed 3 of 3 alone.
- **The crew-match timeout freeze:** not reproduced in 90 randomised matches (60 singles, 30 doubles, game to 11 with timeouts, with called timeouts, early resumes, replays and momentum reversals at random moments). The safeguard from §20 stays: a timeout phase without a clock plays on.
- **AI voice and music models (research only; nothing new downloaded, the disk is 97% full with 13 GB free):**
  - Whisper is speech recognition (speech to text), not a voice. The game's voices already come from an open-source text-to-speech model: Kokoro-82M (Apache-2.0).
  - The game's music already comes from an open-source music model: ACE-Step (the menu, intro and results tracks from the pickleball-heroes Godot build; its 1.5 weights are in `~/.cache/huggingface/hub`, and the repo copy is in the Trash).
  - More expressive voices worth an ear test for commentary energy: Chatterbox (MIT, has an emotion-exaggeration control; one source lists it as no longer maintained), Qwen3-TTS (Apache-2.0, voice cloning from a few seconds of audio), Ming-3.0-tts (MIT, top of one leaderboard). Avoid for a commercial game: F5-TTS (non-commercial weights), Fish Speech (revenue limit), Orpheus (licence unclear).
  - Music: ACE-Step remains the best fit (instrumental, long tracks, permissive licence; check the current licence file). YuE v1 is Apache-2.0, but YuE2's weights are non-commercial; HeartMuLa (Apache-2.0) is for songs with lyrics; Stable Audio Open has a revenue threshold.
  - Re-rendering all 10,250 voice clips with another model is about an hour per voice on this machine once a voice is picked. `tools/voice/render.py` is the place to swap the engine.
- **Tests:** the whole `npm test` chain passes end to end (exit 0), the first time since 2026-12-09.
- **Still the owner's call** (not changed): which voices (none approved by ear), which music takes, the career funnel's cells outside range (the late starter never happens), look B's empty home cards and NEW tags, and a legal view on espeak-ng (GPL) inside Kokoro's pronunciation step (the game ships audio only).

## 23. Owner decisions on voices and music (2026-12-13)

- **Commentators:** keep all three pairs (Pair 1, 2 and 3) for now. The umpire voices are still not confirmed.
- **Music:** the orchestral menu, intro and results tracks feel childish. The owner wants grown-up options; the reference is Justice's "Flower in a Hurricane" (French electro and disco, 126 BPM, C# minor). Ten instrumental options were generated with ACE-Step 1.5 (`tools/music/gen_options.py`; styles described in words only, nothing copied; fixed seeds, so a run repeats). It ran in place from `~/.Trash/ACE-Step-1.5` with `use_mlx_dit=False`, because the default setup ran out of memory on this 16 GB machine. The tracks are in `docs/music-options/` with a listening page, next to the three current tracks. Nothing in the game changes until the owner picks.

## 24. Rally prototypes (2026-12-13), `proto/rally/` (served at /proto/rally/)

A sandbox, not wired into the game. A planner picks the contact point and stroke clip for each incoming ball, runs the player there, and lands the clip's contact frame on the ball.
- Prototype 2 (current): running is Mixamo capture (`proto/rally/assets/mx/`, the owner's downloads) retargeted onto the pickleball-heroes hero rig (`motion.js`), feet lock to the floor with two-bone leg IK. Foot slide measured 37–55 cm/s without locking, 5–8 cm/s with it (button "Feet locked" compares).
- Strokes are still the hand-keyed hero clips: the weakest part. Owner: "good for now".
- Also fixed: the server crashed on a folder URL (EISDIR); folders now serve index.html.
- Walk: `scripts/walk/rally-proto.js` (FRAMES, STEP_S, CAMS).

## 25. Disk cleanup (2026-12-13)

Script and checklist in `../cleanup/`. The Trash was emptied, so the ACE-Step install that `tools/music/gen_options.py` pointed at is gone: making new tracks needs a fresh (free) download first. The 10 option tracks in `docs/music-options/` are kept. Owner: develop without spending money.
