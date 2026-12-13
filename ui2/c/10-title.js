// ROUTE C · Title: a quiet wordmark and one prompt.
PB.act('start', () => { if (!PB.bootReady?.()) return false; if (PB.needsFirst()) return PB.acts.firstMatch(); PB.go(S.created ? 'hub' : 'create'); return false; });
PB.screen('title', {
  title: 'Title', chrome: false, noBack: true,
  laws: [
    ['occam', 'One wordmark, one prompt. Nothing else is on the page, so a first-time player cannot be lost.'],
    ['doherty', 'The thin loading line starts at once and the prompt appears the moment it fills.'],
    ['aesthetic', 'Dark glass, a single teal light and generous space say "premium" before any control is pressed.'],
    ['jakobs', 'Sports-sim players expect a press-start screen; this one behaves exactly like theirs.'],
  ],
  keys: { ' ': ['start'] },
  render() {
    const c = PB.titleCast(), first = PB.needsFirst();
    return `<div class="ttlc">${c ? `<div class="cast l"><img src="${c.rv}" alt=""></div><div class="cast r"><img src="${c.me}" alt=""></div>` : ''}
      <div class="mk"><small>The real sport</small><h1><span>Pickleball</span><b>Heroes</b></h1><i class="ln"></i></div>
      <div class="ld"><div class="tb-bar"><i></i></div><small class="tb-st">Preparing the court</small></div>
      <div class="go">${K.btn(first ? (PB.touch ? 'Tap to play' : 'Press Enter to play') : (PB.touch ? 'Tap to start' : 'Press Enter to start'), { k: 'pri', size: 'lg', icon: 'play', act: 'start', primary: true })}
        ${first ? '<p class="go-sub">Your first match starts right away. You make your player after it.</p>' : ''}</div>
      <p class="tb-tip"></p></div>`;
  },
  after() { PB.titleBoot('#app .ttlc'); },
});
