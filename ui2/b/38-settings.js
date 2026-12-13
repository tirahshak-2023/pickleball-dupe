// ROUTE B · Settings: four tabs, six settings at most each, every change shown live in the preview beside it.
S.mset = S.mset ?? { restore: '' };
{
  const apply = () => { const st = PB.$('#ui-stage'); if (st) st.classList.toggle('mt-reduce', !!S.settings.reduceMotion); };
  const tog0 = PB.acts.tog, set0 = PB.acts.set;
  PB.acts.tog = (a, el, e) => { const r = tog0(a, el, e); apply(); return r; };
  PB.acts.set = (a, el, e) => { const r = set0(a, el, e); if (a.k === 'sfx') PB.sfx('coin'); return r; };
  M_.applySettings = apply;
}
M_.sRow = (label, sub, ctrl) => `<div class="mt-srow"><span><b>${label}</b><small>${sub}</small></span>${ctrl}</div>`;
M_.sPills = (k, items) => `<div class="mt-pills big">${items.map(([v, l]) => `<button class="${S.settings[k] === v ? 'on' : ''}" aria-pressed="${S.settings[k] === v}" data-act="set" data-k="${k}" data-v="${v}"><span>${l}</span></button>`).join('')}</div>`;
M_.sToggle = (k, on = 'On', off = 'Off') => `<button class="mt-tg ${S.settings[k] ? 'on' : ''}" role="switch" aria-checked="${!!S.settings[k]}" data-act="tog" data-k="${k}"><i></i><span>${S.settings[k] ? on : off}</span></button>`;
M_.sMeter = (k) => `<div class="mt-meter" role="group" aria-label="${k} volume"><button class="z" data-act="set" data-k="${k}" data-v="0" aria-label="Off">0</button>${Array.from({ length: 10 }, (_, i) => `<button class="${(i + 1) * 10 <= S.settings[k] ? 'f' : ''}" data-act="set" data-k="${k}" data-v="${(i + 1) * 10}" aria-label="${(i + 1) * 10} percent"></button>`).join('')}<em>${S.settings[k]}</em></div>`;
// An abstract match mock (drawn court, no photo): the camera, HUD, subtitles and safe area settings act on it.
M_.mock = ({ cam = 'broadcast', filter = 'none', hud = false, subs = false, safe = false, server = 'dot' } = {}) => `<div class="mt-mock" style="filter:${filter}"><div class="mt-mcourt ${cam}"><i class="mt-mnet"></i><i class="mt-mline"></i></div>${safe ? '<i class="mt-safe"></i>' : ''}${hud ? `<div class="mt-sbx"><span>${esc(S.look.name)}</span><b>7</b>${server === 'dot' ? '<i class="d"></i>' : '<span class="mt-balls"><i></i><i></i></span>'}<span>BOT</span><b>5</b></div>` : ''}${subs ? '<p class="mt-cap2">Score call: 7, 5, 2</p>' : ''}</div>`;
M_.key = (k, l, cls = '') => `<span class="mt-key ${cls}"><b>${k}</b><small>${l}</small></span>`;

PB.act('mrestore', ({ value }) => { S.mset.restore = value; return false; });
PB.act('mrestorego', () => {
  const v = S.mset.restore.toUpperCase().replace(/\s+/g, '');
  if (!/^PH-[A-Z0-9]+-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v)) { PB.toast('That code does not look right. Check it and try again.', 'bad'); return false; }
  PB.toast('Backup restored (demo)'); S.mset.restore = ''; PB.sfx('win');
});
PB.act('mresetask', () => { M_.danger('mt-reset', 'Reset all progress?', '<p>This clears your Level, Coins, gear and crew in the prototype and starts again from the title screen.</p><p>Back up your code first if you want to come back.</p>', 'Reset progress', 'mresetok'); return false; });
PB.act('mresetok', () => { location.reload(); return false; });

M_.setControls = () => {
  const st = S.settings, win = { wide: 36, normal: 24, tight: 14 }[st.window] || 24;
  const mv = { auto: 'You run automatically. You only choose and time your shots.', hybrid: 'You run automatically to the ball and steer the last step.', manual: 'You run everywhere yourself with W A S D.' }[st.movement];
  return `<div class="mt-sgrid">${K.panel('Controls', `${M_.sRow('Control preset', 'Sets movement for you', M_.sPills('preset', [['casual', 'Casual'], ['standard', 'Standard'], ['pro', 'Pro']]))}
    ${M_.sRow('Movement', 'Applied by the preset, change it if you like', M_.sPills('movement', [['auto', 'Auto'], ['hybrid', 'Hybrid'], ['manual', 'Manual']]))}
    ${M_.sRow('Timing window', 'How forgiving the timing ring is', M_.sPills('window', [['wide', 'Forgiving'], ['normal', 'Normal'], ['tight', 'Tight']]))}
    ${M_.sRow('Controller', 'Use a gamepad instead of the keyboard', M_.sToggle('controller', 'Connected', 'Off'))}`, { cls: 'mt-cs' })}
    ${K.panel(st.controller ? 'Controller map' : 'Key map', `<div class="mt-keys">${st.controller ? [['A', 'Drive'], ['X', 'Soft'], ['Y', 'Lob'], ['B', 'Chop'], ['RT', 'Attack'], ['LS', 'Move'], ['RS', 'Aim']].map(([k, l]) => M_.key(k, l)).join('') : `${D.SHOTS.map(([, k, n]) => M_.key(k, n)).join('')}${M_.key('Shift', 'Attack', 'wide')}${M_.key('← ↑ ↓ →', 'Aim', 'wide')}${M_.key('W A S D', 'Move', 'wide')}`}</div>
      <div class="mt-tw"><small>Timing ring · ${{ wide: 'Forgiving', normal: 'Normal', tight: 'Tight' }[st.window]}</small><div class="mt-twb"><i style="width:${win}%;left:${50 - win / 2}%"></i><b></b></div><div class="mt-twl"><span>Early</span><span>Perfect</span><span>Late</span></div></div>
      <p class="mt-mvn">${ic('info')}${mv}</p>`, { cls: 'mt-sp flat' })}</div>`;
};
M_.setVideo = () => {
  const st = S.settings, fl = { Cinematic: 'saturate(1.25) contrast(1.06)', High: 'none', Standard: 'blur(2px) saturate(.65) brightness(.92)' }[st.gfx];
  const desc = { Cinematic: 'Full shadows, crowd detail and bloom. Best on a gaming PC.', High: 'Sharp and smooth on most computers.', Standard: 'Lighter effects for older machines.' }[st.gfx];
  return `<div class="mt-sgrid">${K.panel('Video and audio', `${M_.sRow('Graphics', desc, M_.sPills('gfx', [['Cinematic', 'Cinematic'], ['High', 'High'], ['Standard', 'Standard']]))}
    ${M_.sRow('Music', 'Menu and between points', M_.sMeter('music'))}${M_.sRow('Sound effects', 'Hits, UI and footsteps', M_.sMeter('sfx'))}${M_.sRow('Crowd', 'Cheers and murmur', M_.sMeter('crowd'))}
    ${M_.sRow('Reduce motion', 'Calms every animation in the game', M_.sToggle('reduceMotion'))}
    ${M_.sRow('Text size', 'Scores and captions', M_.sPills('textScale', [[100, '100%'], [115, '115%'], [130, '130%']]))}`, { cls: 'mt-cs tight' })}
    ${K.panel('Preview', `${M_.mock({ filter: fl })}
      <div class="mt-mix">${[['music', 'Music'], ['sfx', 'Effects'], ['crowd', 'Crowd']].map(([k, l]) => `<div><span style="height:${Math.max(4, st[k] * 1.1)}px"></span><small>${l}</small></div>`).join('')}
      <div class="mt-sample" style="font-size:${22 * st.textScale / 100}px"><b>Score call: 7, 5, 2</b><small style="font-size:${17 * st.textScale / 100}px">Sample caption at ${st.textScale}%</small></div></div>`, { cls: 'mt-sp flat' })}</div>`;
};
M_.setMatch = () => {
  const st = S.settings;
  return `<div class="mt-sgrid">${K.panel('Match', `${M_.sRow('Server indicator', 'How you see who serves', M_.sPills('server', [['dot', 'Dot'], ['balls', 'Ball count']]))}
    ${M_.sRow('Camera', 'Where the match is filmed from', M_.sPills('camera', [['broadcast', 'Broadcast'], ['low', 'Low'], ['overhead', 'Overhead']]))}
    ${M_.sRow('Subtitles', 'The umpire’s score call as text', M_.sToggle('subtitles'))}
    ${M_.sRow('Safe area', 'Keep the score inside a TV-safe frame', M_.sToggle('safeArea'))}`, { cls: 'mt-cs' })}
    ${K.panel('Preview', `${M_.mock({ cam: st.camera, hud: true, subs: st.subtitles, safe: st.safeArea, server: st.server })}
      <p class="mt-mvn">${ic('info')}Camera: ${{ broadcast: 'the TV view from the side', low: 'close to the court, behind you', overhead: 'high above the court' }[st.camera]}. ${st.server === 'dot' ? 'A dot marks the serving side.' : 'The serving side shows a ball count.'}</p>`, { cls: 'mt-sp flat' })}</div>`;
};
M_.setAccount = () => `<div class="mt-sgrid one">${K.panel('Account', `${M_.sRow('Player name', 'Capitals only, up to 12 characters', `<input class="field mt-nm" data-input="nameinput" name="player-name" value="${esc(S.look.name)}" maxlength="12" autocomplete="off" spellcheck="false" aria-label="Player name">`)}
    ${M_.sRow('Backup code', 'Keep it to restore this player later', `<div class="mt-code"><b>PH-AVA-7K2Q-91XD</b>${K.btn('Copy', { k: 'sec', size: 'sm', icon: 'copy', act: 'mcopy', d: { v: 'PH-AVA-7K2Q-91XD' } })}</div>`)}
    ${M_.sRow('Restore from code', 'Any case, spaces are fine', `<div class="mt-code"><input class="field mt-rs" data-input="mrestore" name="backup-code" placeholder="PH-NAME-0000-0000" value="${esc(S.mset.restore)}" autocomplete="off" spellcheck="false" aria-label="Backup code to restore">${K.btn('Restore', { k: 'sec', size: 'sm', act: 'mrestorego' })}</div>`)}
    ${M_.sRow('How to play', 'Ten short drills, the shot keys and the timing ring', K.btn('Open the academy', { k: 'sec', size: 'sm', icon: 'help', go: 'howto' }))}
    ${M_.sRow('Reset progress', 'Starts this prototype again. Back up your code first.', K.btn('Reset progress', { k: 'danger', size: 'sm', act: 'mresetask' }))}`, { cls: 'mt-cs' })}</div>`;

PB.screen('settings', {
  title: 'Settings',
  laws: [
    ['chunking', 'One row of four tabs and never more than six settings in one. Each tab is a task (play, see and hear, the match view, my account); Account is a single panel, not three.'],
    ['doherty', 'Every control changes the preview beside it in the same frame: the timing window widens, the camera moves, the server dot becomes balls. The preview is a drawn court, not a photo.'],
    ['tesler', 'The control preset sets movement for you. Casual, Standard or Pro covers what would be five separate choices.'],
    ['postel', 'The name and backup-code fields accept any case and stray spaces, and tidy them up before they are used.'],
    ['restorff', 'Reset progress is the only red button, tucked in its own panel away from "Done", the one orange action.'],
    ['working', 'Controls show their current value as a word (Connected, Forgiving, 70) and the key map stays on screen while you change keys-related settings.'],
  ],
  render() {
    const tab = PB.tab('settings', 'controls');
    const tabs = K.tabs([['controls', 'Controls'], ['video', 'Video and audio'], ['match', 'Match'], ['account', 'Account']], tab);
    const body = { controls: M_.setControls, video: M_.setVideo, match: M_.setMatch, account: M_.setAccount }[tab]();
    return `<div class="mt-wrap"><div class="mt-head">${K.ribbon('Settings', 'Changes apply instantly')}</div><div class="mt-tabrow">${tabs}</div><div class="mt-cbody">${body}</div></div>
      <div class="mt-foot">${K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true })}</div>`;
  },
  after() { M_.applySettings(); },
});
