// Mobile browser support: device classes on <html>, gesture suppression
// (pinch / double-tap zoom, pull-to-refresh, long-press menus), fullscreen,
// the add-to-home-screen hint, the web app manifest and a generated icon.
//
// Classes set on <html>:
//   is-touch      primary pointer is coarse (phones, tablets)
//   is-phone      a touch device with a small screen
//   is-ios        iPhone / iPad (incl. iPadOS that reports as a Mac)
//   is-standalone launched from the home screen
//   is-portrait   taller than wide
//
// Touch controls (added later) belong in #touch-layer in index.html: it is
// display:none on desktop and only shown with html.is-touch during play.

const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;

export function isTouchDevice() {
  if (typeof navigator === 'undefined') return false;
  return mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && mq('(hover: none)'));
}

export function isPhone() {
  if (!isTouchDevice() || typeof screen === 'undefined') return false;
  return Math.min(screen.width, screen.height) < 600;
}

const isIOS = () => typeof navigator !== 'undefined'
  && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () => mq('(display-mode: standalone)') || mq('(display-mode: fullscreen)') || navigator.standalone === true;
const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
const fsSupported = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

// scrollable areas where a one-finger drag must keep working
const SCROLLERS = '.menu-home, .menu-card, .panel.create, .ach-list, #over .card, textarea, #a2hs';

export function initMobile({ onPortraitPlay = () => {}, toast = null } = {}) {
  const root = document.documentElement;
  const body = document.body;

  const update = () => {
    const touch = isTouchDevice();
    root.classList.toggle('is-touch', touch);
    root.classList.toggle('is-phone', isPhone());
    root.classList.toggle('is-ios', isIOS());
    root.classList.toggle('is-standalone', isStandalone());
    const portrait = window.innerHeight > window.innerWidth;
    const was = root.classList.contains('is-portrait');
    root.classList.toggle('is-portrait', portrait);
    // turning a phone upright mid-point pauses the match behind the rotate overlay
    if (touch && portrait && !was && !body.classList.contains('menu-open')) onPortraitPlay();
    const start = document.getElementById('ld-start');
    if (start) start.textContent = touch ? 'TAP TO START' : 'PRESS ANY KEY TO START';
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => setTimeout(update, 120));
  for (const q of ['(pointer: coarse)', '(display-mode: standalone)']) {
    try { matchMedia(q).addEventListener('change', update); } catch { /* old Safari */ }
  }

  // no pinch zoom (iOS ignores user-scalable=no), no rubber-band / pull-to-refresh
  // outside the menu scrollers, no long-press callouts or double-tap zoom
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1 || !e.target.closest?.(SCROLLERS)) e.preventDefault();
  }, { passive: false });
  document.addEventListener('contextmenu', (e) => {
    if (root.classList.contains('is-touch') && !e.target.closest?.('input, textarea')) e.preventDefault();
  });

  // fullscreen where the browser allows it; on iPhone, explain Add to Home Screen
  const btn = document.getElementById('btn-fs');
  const hint = document.getElementById('a2hs');
  const syncFs = () => {
    const on = !!fsElement();
    root.classList.toggle('is-fullscreen', on);
    if (!btn) return;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    btn.querySelector('.fs-label').textContent = on ? 'Exit full screen' : 'Full screen';
    btn.hidden = isStandalone() || (!fsSupported() && !isIOS());
  };
  syncFs();
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btn?.addEventListener('click', async () => {
    if (fsElement()) {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
      return;
    }
    if (fsSupported()) {
      try {
        const req = root.requestFullscreen || root.webkitRequestFullscreen;
        await req.call(root, { navigationUI: 'hide' });
        await screen.orientation?.lock?.('landscape').catch(() => {});
      } catch { if (toast) toast('Full screen is not available here.'); }
      return;
    }
    hint?.classList.add('show');
  });
  hint?.addEventListener('click', (e) => { if (e.target === hint || e.target.closest('button')) hint.classList.remove('show'); });

  // the manifest can't be fetched from file:// (CORS), so only link it when served
  if (/^https?:$/.test(location.protocol) && !document.querySelector('link[rel="manifest"]')) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.json';
    document.head.appendChild(link);
  }
  addTouchIcon();
}

// A home-screen icon drawn on a canvas: a ball on a court-green tile.
function addTouchIcon() {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 180;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, 180);
    bg.addColorStop(0, '#1d4f43');
    bg.addColorStop(1, '#0b1a16');
    g.fillStyle = bg;
    g.fillRect(0, 0, 180, 180);
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 5;
    g.strokeRect(22, 112, 136, 46);
    g.beginPath(); g.moveTo(90, 112); g.lineTo(90, 158); g.stroke();
    const ball = g.createRadialGradient(76, 62, 6, 90, 74, 46);
    ball.addColorStop(0, '#f4ff8a');
    ball.addColorStop(0.55, '#d9f23a');
    ball.addColorStop(1, '#8fa316');
    g.fillStyle = ball;
    g.beginPath(); g.arc(90, 74, 42, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(60,70,8,0.55)';
    for (const [x, y] of [[74, 62], [102, 58], [96, 88], [72, 90], [110, 78], [86, 44]]) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    const link = document.createElement('link');
    link.rel = 'apple-touch-icon';
    link.href = c.toDataURL('image/png');
    document.head.appendChild(link);
  } catch { /* no canvas: the browser uses a screenshot */ }
}
