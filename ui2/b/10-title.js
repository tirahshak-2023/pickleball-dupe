// ROUTE B · Title: a broadcast opening sequence.
PB.act('start', () => { if (!PB.bootReady?.()) return false; if (PB.needsFirst()) return PB.acts.firstMatch(); PB.go(S.created ? 'hub' : 'create'); return false; });
PB.screen('title', {
  title: 'Title', chrome: false, noBack: true, wash: 'clear',
  laws: [
    ['occam', 'One instruction on screen: press Enter. A first-time player cannot get lost.'],
    ['doherty', 'The progress bar starts immediately; the prompt appears the moment it finishes, so nobody waits on a blank screen.'],
    ['aesthetic', 'The first frame is a clean wordmark on a quiet background. No art to decode, so the one prompt is the only thing to read.'],
    ['jakobs', 'Sports-sim players expect exactly this: wordmark top-left, key prompt bottom-left, athletes in the arena behind.'],
  ],
  keys: { ' ': ['start'] },
  render() {
    const c = PB.titleCast();
    return `<div class="ttlb">
      ${c ? `<div class="floor"></div><div class="cast l"><img src="${c.rv}" alt=""></div><div class="cast r"><img src="${c.me}" alt=""></div>` : ''}
      <div class="mark"><small>The real sport, in a game</small><h1><span>Pickleball</span><b>Heroes</b></h1><i class="stripe"></i></div>
      <div class="boot"><div class="bar big tb-bar"><i></i></div><small class="tb-st">Preparing the court</small><p class="tb-tip"></p></div>
      <div class="cta">${K.btn(PB.needsFirst() ? (PB.touch ? 'Tap to play' : 'Press Enter to play') : (PB.touch ? 'Tap to start' : 'Press Enter to start'), { k: 'pri', size: 'lg', icon: 'play', act: 'start', primary: true })}
        ${PB.needsFirst() ? '<p class="cta-sub">Your first match starts right away. You make your player after it.</p>' : ''}</div>
    </div>`;
  },
  after() { PB.titleBoot('#app .ttlb'); },
});
