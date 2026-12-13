// Settings, on the game's real settings (PBGame.uiSettings / setSetting). Shared by both routes, drawn with the
// route's kit; loaded after the route files so it replaces the prototype's demo settings. The Interface tab
// switches between Route B (Pro Tour) and Route C (Night Series); the menus reload in the other one.
(() => {
  const S = PB.S, A = PB.acts;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const pills = (k, items, cur = S.settings[k]) => `<div class="rs-pills" role="group">${items.map(([v, l]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" aria-pressed="${String(cur) === String(v)}" data-act="rsSet" data-k="${k}" data-v="${v}"><span>${l}</span></button>`).join('')}</div>`;
  PB.rsPills = pills;
  const tog = (k, cur = S.settings[k]) => `<button class="rs-tog ${cur ? 'on' : ''}" role="switch" aria-checked="${!!cur}" data-act="rsTog" data-k="${k}"><i></i><span>${cur ? 'On' : 'Off'}</span></button>`;
  // a row in the route's own style: Route B's skewed rows, Route C's glass rows
  const row = (label, hint, ctrl) => (ROUTE === 'b' ? `<div class="mt-srow"><span><b>${label}</b><small>${hint}</small></span><div class="rs-c">${ctrl}</div></div>` : `<div class="mt-set"><div class="l"><b>${label}</b><small>${hint}</small></div><div class="c rs-c">${ctrl}</div></div>`);
  PB.rsRow = row;
  A.rsSet = ({ k, v }) => { G.setSetting(k, /^-?\d+(\.\d+)?$/.test(v) ? +v : v === 'true' ? true : v === 'false' ? false : v); };
  A.rsTog = ({ k }) => { G.setSetting(k, !S.settings[k]); };
  A.rsMute = () => { G.setMuted(!S.settings.muted); };
  // "Hear them": a short exchange in the chosen pair's voices
  A.rsHear = () => { if (!G.hearCommentators?.()) PB.toast('The voices are still loading. Try again in a moment.'); return false; };

  const TABS = [['controls', 'Controls'], ['video', 'Video'], ['sound', 'Sound & voice'], ['access', 'Accessibility'], ['interface', 'Interface'], ['coach', 'Coach'], ['account', 'Account']];
  const body = {
    controls: () => {
      const st = S.settings, touch = st.touch;
      return row('Difficulty preset', { casual: 'Your player runs the ball down; wide timing window.', standard: 'You move between shots; normal timing window.', pro: 'You move yourself; tight window, no safety net.' }[st.preset] || 'Your own mix of the options below.', pills('preset', [['casual', 'Casual'], ['standard', 'Standard'], ['pro', 'Pro']], st.preset))
        + row('Movement', touch ? 'On touch screens your player always moves between shots for you.' : 'Who moves your feet during a rally.', pills('movement', [['auto', 'Automatic'], ['hybrid', 'Hybrid'], ['manual', 'Manual']]))
        + row('Timing window', 'How close to the perfect moment a shot must be.', pills('window', [['wide', 'Wide'], ['normal', 'Normal'], ['tight', 'Tight']]))
        + row('Safety net', 'A badly timed shot still goes over, softly.', tog('safe'))
        + row('Aim assist', 'Nudges your aim back inside the lines.', tog('assist'))
        + row('Doubles: you stack on', 'Which side you start on when your team stacks.', pills('stackSide', [['right', 'Right'], ['left', 'Left']]));
    },
    video: () => {
      const st = S.settings;
      return row('Graphics', st.gfx === 'auto' ? `Automatic: now ${esc(st.gfxNow || 'high')}. Lower it if the court stutters.` : 'Fixed quality.', pills('gfx', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]))
        + row('Frame rate counter', 'Shows frames per second in a corner.', tog('fps'))
        + row('Instant replays', 'Replays a great point automatically.', tog('replays'));
    },
    sound: () => {
      const st = S.settings, com = st.commentary !== false, ump = st.voice !== false;
      return row('Sound', 'Everything: crowd, ball, voices. M also toggles it.', `<button class="rs-tog ${!st.muted ? 'on' : ''}" role="switch" aria-checked="${!st.muted}" data-act="rsMute"><i></i><span>${st.muted ? 'Off' : 'On'}</span></button>`)
        + row('Music', 'Menus, the coin toss and the results. Rallies stay quiet.', tog('music'))
        + row('Umpire voice', 'Faults, side outs, the score before each serve, and the coin toss.', tog('voice', ump))
        + (ump ? row('Umpire accent', 'A man or a woman each match, in this accent.', pills('umpires', [['us', 'American'], ['uk', 'British']], st.umpires || 'us')) : '')
        + row('Commentary', 'Two commentators after points and in breaks. Rallies stay silent.', tog('commentary', com))
        + (com ? row('Commentators', 'Three pairs to choose from. Hear them before you pick.', `${pills('commentators', [['a', 'Pair 1'], ['b', 'Pair 2'], ['c', 'Pair 3']], st.commentators || 'a')}${K.btn('Hear them', { k: SEC, size: 'sm', icon: 'play', act: 'rsHear' })}`) : '')
        + ((ump || com) ? row('Voice volume', 'How loud the umpire and the commentators are.', pills('voiceVol', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], st.voiceVol || 'normal')) : '');
    },
    access: () => row('Ball colour', 'Pick the one you see best against the court.', pills('ballColor', [['optic', 'Optic yellow'], ['white', 'White'], ['orange', 'Orange'], ['pink', 'Pink']]))
      + row('Team colours', 'Colour-blind friendly swaps red and teal for orange and blue.', pills('palette', [['classic', 'Classic'], ['cvd', 'Colour-blind friendly']]))
      + row('High-contrast lines', 'Brighter, thicker court lines.', tog('hiLines'))
      + row('Subtitles', 'Shows what the umpire and the commentators say.', tog('captions')),
    interface: () => {
      const r = G.route;
      const card = (k, name, line) => `<button class="rs-route ${r === k ? 'on' : ''}" data-act="route" data-v="${k}" aria-pressed="${r === k}"><small>${r === k ? 'In use' : 'Switch to'}</small><b>${name}</b><span>${line}</span></button>`;
      return `<p class="rc-note">Two complete looks for the same game. Your player, progress and settings stay the same; only the menus change.</p>
        <div class="rs-routes">${card('b', 'Pro Tour', 'Bright broadcast look: orange and cyan, skewed cards, 3D players on every screen.')}${card('c', 'Night Series', 'Dark arena look: teal and plum glass, monogram plates, calm and compact.')}</div>`;
    },
    coach: () => (PB.coachTab ? PB.coachTab() : ''),
    account: () => {
      const code = S.friends?.code || '';
      return row('Player code', 'Friends follow you with this code.', `<b class="rs-code">${esc(code || '…')}</b>${code ? K.btn('Copy', { k: SEC, size: 'sm', icon: 'copy', act: 'rsCopy', v: code }) : ''}`)
        + row('Back up this player', 'A code that holds your whole save. Keep it somewhere safe.', `${K.btn('Copy backup code', { k: SEC, size: 'sm', icon: 'copy', act: 'exportSave' })}${S.saveCode && S.saveCode.length > 40 ? '<small class="rs-ok">Copied</small>' : ''}`)
        + row('Restore from a backup', 'Replaces everything on this device.', `<input class="rc-sel" data-input="saveCodeInput" placeholder="Paste a backup code" value="${esc(S.saveCode && S.saveCode.length <= 40 ? S.saveCode : '')}">${K.btn('Restore', { k: SEC, size: 'sm', act: 'importSave' })}`)
        + row('Erase this player', 'Deletes your player, Coins, gear, Level and Career from this device.', K.btn('Erase everything', { k: 'danger', size: 'sm', act: 'resetSave' }));
    },
  };
  A.rsCopy = ({ v }) => { try { navigator.clipboard.writeText(v); PB.toast(`Copied ${esc(v)}`); } catch (e) { PB.toast('Copy blocked by the browser', 'bad'); } return false; };

  // ---- drawn in each route's own style --------------------------------------------------------------------
  // Route B (Pro Tour): the settings panel beside a live preview (key map and timing window, the ball colour,
  // Coach Rae), skewed pills and toggles, one orange Done. Route C (Night Series): glass rows with a teal edge,
  // segmented controls and switches, and a bottom bar that says what the tab does.
  const preview = (t) => {
    const st = S.settings;
    if (t === 'controls') {
      const win = { wide: 36, normal: 24, tight: 14 }[st.window] || 24;
      return `<div class="mt-keys">${D.SHOTS.map(([, k, n]) => `<span class="mt-key"><b>${k}</b><small>${n}</small></span>`).join('')}<span class="mt-key wide"><b>Shift</b><small>Attack</small></span><span class="mt-key wide"><b>Esc</b><small>Pause</small></span></div>
        <div class="mt-tw"><small>Timing window · ${{ wide: 'Wide', normal: 'Normal', tight: 'Tight' }[st.window] || 'Normal'}</small><div class="mt-twb"><i style="width:${win}%;left:${50 - win / 2}%"></i><b></b></div><div class="mt-twl"><span>Early</span><span>Perfect</span><span>Late</span></div></div>`;
    }
    if (t === 'access') {
      const c = { optic: '#d9f23a', white: '#f4f4f0', orange: '#ff8a1f', pink: '#ff5fa2' }[st.ballColor] || '#d9f23a';
      return `<div class="rs-ballpv"><i style="background:radial-gradient(circle at 35% 30%,#fff 0,${c} 35%,${c} 70%,rgba(0,0,0,.35))"></i><p>The ball you will see in every match.</p></div>`;
    }
    if (t === 'coach') return `<div class="rs-raepv"><canvas id="rs-rae" width="300" height="360"></canvas><p>Rae shows you around the first time you open anything. The round <b>Ask Rae</b> button replays the tour of the screen you are on.</p></div>`;
    if (t === 'video') return `<p class="mt-mvn">${ic('info')}${st.gfx === 'auto' ? 'Automatic picks the quality your device can hold at a smooth frame rate.' : 'A fixed quality. Choose Low if the court stutters.'}</p>`;
    if (t === 'sound') return `<p class="mt-mvn">${ic('info')}The umpire calls every point. The commentators speak only between points: after a good rally, at game point, in the breaks. Most points they let the crowd do the talking.</p>`;
    return '';
  };

  PB.screen('settings', {
    title: 'Settings',
    laws: [
      ['chunking', 'Seven tabs, each one task: controls, video, sound and voices, accessibility, the look, Coach Rae, your account.'],
      ['tesler', 'The difficulty preset sets movement, timing window and safety net for you; most people change one row.'],
      ['doherty', 'Every change applies at once; in Route B the preview beside it changes in the same frame.'],
      ['proximity', 'Each row keeps its name, its hint and its control on one line.'],
      ['restorff', 'Erase everything is the only red button, alone in Account; Done is the one primary button.'],
      ['working', 'The key map stays on screen beside the controls, so nobody has to remember J K L I.'],
    ],
    render() {
      const t = TABS.some(([k]) => k === PB.tab('settings', 'controls')) ? PB.tab('settings', 'controls') : 'controls';
      const rows = body[t]();
      const tabs = K.tabs(TABS, t), name = TABS.find(([k]) => k === t)[1];
      if (ROUTE === 'b') {
        const pv = preview(t);
        return `<div class="mt-wrap rs rs-b"><div class="mt-head">${K.ribbon('Settings', 'Saved as you change them')}</div><div class="mt-tabrow">${tabs}</div>
          <div class="mt-cbody"><div class="mt-sgrid ${pv ? '' : 'one'}">${K.panel(name, `<div class="rs-list">${rows}</div>`, { cls: 'mt-cs' })}${pv ? K.panel('Preview', pv, { cls: 'mt-sp flat' }) : ''}</div></div></div>
          <div class="mt-foot">${K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true })}</div>`;
      }
      const line = { controls: 'How you move and hit. The preset sets the rest for you.', video: 'How the game looks.', sound: 'Music, the umpire and the commentators.', access: 'Colours and lines you can see best.', interface: 'Two looks for the same game.', coach: 'Coach Rae, her lessons, and Try everything.', account: 'Your player code and your backups.' }[t];
      return `<div class="mt-pg stg rs rs-night">${M_.head('Settings', 'Saved as you change them', '')}<div class="mt-tabrow">${tabs}</div>
        <div class="mt-main tp"><div class="mt-sets mt-in">${rows}</div>${t === 'coach' ? `<div class="rs-side">${preview('coach')}</div>` : ''}</div>
        ${M_.bar(`<div class="mt-bt"><b>${name}</b><span>${line}</span></div>`, K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true }))}</div>`;
    },
    after() {
      const c = PB.$('#rs-rae');
      if (c && window.PB3D) try { PB.mounts.push(PB3D.mount(c, PB.rae || { look: {} }, { view: 'half', pose: 'bounce', w: 300, h: 360 })); } catch (e) { /* the picture is optional */ }
    },
  });
})();
