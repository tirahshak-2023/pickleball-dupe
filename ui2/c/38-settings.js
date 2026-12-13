// ROUTE C · Settings: four tabs, six settings per tab. Every change applies at once and says so.
M_.apply = () => {
  const s = S.settings, root = document.documentElement;
  root.classList.toggle('mt-calm', !!s.reduceMotion);
  root.style.setProperty('--mt-ts', String((+s.textScale || 100) / 100));
  S.ui.mute = s.sfx === 0 && s.music === 0;
};
M_.NAMES = { preset: 'Control preset', movement: 'Movement', window: 'Timing window', gfx: 'Graphics', textScale: 'Text size', server: 'Server indicator', camera: 'Camera', ring: 'Timing display', controller: 'Controller', safeArea: 'Safe area', reduceMotion: 'Reduce motion', subtitles: 'Score call captions', rally: 'Rally counter', hints: 'Shot hints', music: 'Music', sfx: 'Sound effects', crowd: 'Crowd' };
PB.act('mset', ({ k, v }) => { PB.acts.set({ k, v }); M_.apply(); PB.toast(`${M_.NAMES[k]}: ${esc(String(v)).replace(/^(\w)/, (c) => c.toUpperCase())}${k === 'textScale' ? '%' : ''}`); });
PB.act('mtog', ({ k }) => { PB.acts.tog({ k }); M_.apply(); PB.toast(`${M_.NAMES[k]}: ${S.settings[k] ? 'On' : 'Off'}`); });
PB.act('mslide', ({ k, value }, el) => { S.settings[k] = +value; el.style.setProperty('--p', value + '%'); const o = el.parentElement.querySelector('.mt-sv'); if (o) o.textContent = value; M_.apply(); return false; });
PB.act('mcopy', () => { try { navigator.clipboard?.writeText(S.mt.backup); } catch (e) { /* offline file: toast is enough */ } PB.toast('Backup code copied'); PB.sfx('coin'); return false; });
PB.act('mrcode', ({ value }) => { S.mt.restore = (value || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14); return false; });
PB.act('mrestore', () => { const c = (S.mt.restore || '').trim(); if (c.length < 6) { PB.toast('Paste a backup code first', 'bad'); return false; } PB.toast(`Restore from ${esc(c)} is a demo: nothing was changed`); return false; });
PB.act('mresetpre', () => { M_.danger('mt-reset', 'Reset all progress?', '<p>This would erase your Level, gear and Coins. Your name stays.</p><p>This is a demo: nothing is really deleted.</p>', 'Reset progress', 'mreset'); return false; });
PB.act('mreset', () => { PB.toast('Demo: nothing was deleted'); return 'close'; });

M_.slider = (k, v) => `<span class="mt-sl"><input type="range" min="0" max="100" step="5" value="${v}" style="--p:${v}%" data-input="mslide" data-k="${k}" aria-label="${M_.NAMES[k]}"><b class="mt-sv">${v}</b></span>`;
M_.keysRow = () => `<span class="mt-keys">${D.SHOTS.map(([, k, n]) => `<span><span class="mt-kbd">${k}</span>${n}</span>`).join('')}<span><span class="mt-kbd">Shift</span>Attack</span></span>`;

PB.screen('settings', {
  title: 'Settings', nav: 'settings',
  laws: [
    ['chunking', 'Four tabs and six rows each. Controls, Video and audio, Match and Account never share a screen.'],
    ['tesler', 'The control preset sets movement for you: Casual, Standard or Pro each pick sensible defaults, so most people touch one row.'],
    ['doherty', 'Every row applies the moment you press it and answers with a toast. Reduce motion and text size change this page at once.'],
    ['proximity', 'Each row keeps its name, its hint and its control on one line, so no one has to match a label to a switch across the screen.'],
    ['restorff', 'The only danger-red control is Reset progress, tucked in Account, far from Done; Done is the only teal button.'],
    ['working', 'The key map is shown beside the controls it belongs to, so you do not need to remember J K L I.'],
  ],
  render() {
    const T = PB.tab('settings', 'controls'), s = S.settings;
    const tabs = K.tabs([['controls', 'Controls'], ['av', 'Video & audio'], ['match', 'Match'], ['account', 'Account']], T);
    const R = M_.set;
    const rows = {
      controls: [
        R('Control preset', 'Casual, Standard or Pro sets the rest for you', M_.seg([['casual', 'Casual'], ['standard', 'Standard'], ['pro', 'Pro']], s.preset, 'mset', 'preset')),
        R('Movement', 'Who steps to the ball', M_.seg([['auto', 'Auto'], ['hybrid', 'Hybrid'], ['manual', 'Manual']], s.movement, 'mset', 'movement')),
        R('Timing window', 'How forgiving a perfect press is', M_.seg([['wide', 'Wide'], ['normal', 'Normal'], ['tight', 'Tight']], s.window, 'mset', 'window')),
        R('Key map', 'Arrows aim · WASD move', M_.keysRow()),
        R('Controller', 'Use a gamepad instead of the keyboard', M_.sw(s.controller, 'mtog', 'controller', 'Controller')),
        R('Safe area', 'Keep the UI away from screen edges', M_.sw(s.safeArea, 'mtog', 'safeArea', 'Safe area')),
      ],
      av: [
        R('Graphics', 'Higher looks better and needs a stronger PC', M_.seg([['Cinematic', 'Cinematic'], ['High', 'High'], ['Standard', 'Standard']], s.gfx, 'mset', 'gfx')),
        R('Music', 'Menu and match music', M_.slider('music', s.music)),
        R('Sound effects', 'Hits, bounces, menus', M_.slider('sfx', s.sfx)),
        R('Crowd', 'Cheers and murmurs', M_.slider('crowd', s.crowd)),
        R('Reduce motion', 'Stops sweeps, pulses and slides', M_.sw(s.reduceMotion, 'mtog', 'reduceMotion', 'Reduce motion')),
        R('Text size', 'Makes hints and notes bigger', M_.seg([[100, '100%'], [115, '115%'], [130, '130%']], s.textScale, 'mset', 'textScale')),
      ],
      match: [
        R('Server indicator', 'How you see who serves', M_.seg([['dot', 'Dot'], ['count', 'Ball count']], s.server, 'mset', 'server')),
        R('Camera', 'The view during a rally', M_.seg([['broadcast', 'Broadcast'], ['low', 'Low'], ['other', 'Sideline']], s.camera, 'mset', 'camera')),
        R('Score call captions', 'Shows the umpire call as text', M_.sw(s.subtitles, 'mtog', 'subtitles', 'Score call captions')),
        R('Rally counter', 'Counts shots in the rally', M_.sw(s.rally, 'mtog', 'rally', 'Rally counter')),
        R('Shot hints', 'Shows J K L I on the shot bar', M_.sw(s.hints, 'mtog', 'hints', 'Shot hints')),
        R('Timing display', 'Closing ring or sliding bar', M_.seg([['ring', 'Ring'], ['bar', 'Bar']], s.ring, 'mset', 'ring')),
      ],
      account: [
        R('Player name', 'Changed in Create', `<span class="mt-val">${esc(S.look.name)}</span>${K.btn('Edit', { k: 'ghost', size: 'sm', icon: 'user', go: 'create' })}`),
        R('Backup code', 'Keep it safe to move your progress', `<span class="mt-val code">${S.mt.backup}</span>${K.btn('Copy', { k: 'ghost', size: 'sm', icon: 'copy', act: 'mcopy' })}`),
        R('Restore', 'Paste a backup code', `<input class="field mt-rf" data-input="mrcode" placeholder="PH-XXXX-XXXX" value="${esc(S.mt.restore || '')}" maxlength="14" aria-label="Backup code to restore" autocomplete="off">${K.btn('Restore', { k: 'ghost', size: 'sm', act: 'mrestore' })}`),
        R('How to play', 'Drills, keys and timing', K.btn('Open', { k: 'ghost', size: 'sm', icon: 'help', go: 'howto' })),
        R('Reset progress', 'Starts again from the beginning', K.btn('Reset…', { k: 'danger', size: 'sm', act: 'mresetpre' })),
      ],
    }[T];
    return `<div class="mt-pg stg">
      ${M_.head('Settings', 'Changes apply at once', '')}
      <div class="mt-tabrow">${tabs}</div>
      <div class="mt-main tp"><div class="mt-sets mt-in">${rows.join('')}</div></div>
      ${M_.bar(`<div class="mt-bt"><b>${{ controls: 'Controls', av: 'Video & audio', match: 'Match', account: 'Account' }[T]}</b><span>${T === 'account' ? 'Your progress is demo data and is never saved to a server.' : 'Everything here is remembered for next time.'}</span></div>`, K.btn('Done', { k: 'pri', size: 'lg', icon: 'check', back: true, primary: true }))}
    </div>`;
  },
  after() { M_.apply(); },
});
