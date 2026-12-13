// The Gallery: the clips you saved from replays, kept in the game on this device (src/gallery.js, IndexedDB).
// A wall of vertical thumbnails; pick one to watch it, share it, download it or delete it. Drawn with the
// route's own kit (panels, buttons, ribbon) so it looks like Route B or Route C.
(() => {
  const S = PB.S, A = PB.acts;
  const SEC = ROUTE === 'b' ? 'sec' : 'ghost';
  const GL = (S.gallery = { list: null, sel: null, url: null, busy: false });
  const when = (t) => { const d = new Date(t), days = Math.floor((Date.now() - t) / 864e5); return days < 1 ? `Today, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : days < 2 ? 'Yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
  const mb = (b) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
  const load = async () => {
    GL.busy = true;
    GL.list = await G.gallery.list();
    if (!GL.list.some((c) => c.id === GL.sel)) GL.sel = GL.list[0]?.id || null;
    GL.busy = false;
    if (PB.cur === 'gallery') { await pick(GL.sel); PB.refresh(); }
  };
  const pick = async (id) => {
    if (GL.url) { URL.revokeObjectURL(GL.url); GL.url = null; }
    GL.sel = id;
    const c = id && (await G.gallery.get(id));
    if (c?.blob) GL.url = URL.createObjectURL(c.blob);
  };
  const cur = () => (GL.list || []).find((c) => c.id === GL.sel);
  const fileOf = async () => { const c = await G.gallery.get(GL.sel); return c?.blob ? new File([c.blob], c.name, { type: c.blob.type }) : null; };

  A.galPick = ({ id }) => { pick(id).then(() => PB.refresh()); return false; };
  A.galShare = () => {
    fileOf().then((f) => {
      if (!f) return PB.toast('That clip is gone.', 'bad');
      if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f], title: 'Pickleball Heroes clip' }).catch(() => {});
      else { A.galSave(); PB.toast('This browser can’t share files, so it downloaded instead.'); }
    });
    return false;
  };
  A.galSave = () => {
    const c = cur(); if (!c || !GL.url) return false;
    const a = Object.assign(document.createElement('a'), { href: GL.url, download: c.name });
    document.body.appendChild(a); a.click(); a.remove();
    return false;
  };
  A.galDel = () => { const c = cur(); if (!c) return false; PB.confirm('Delete this clip?', `<p><b>${esc(c.title || c.headline || 'Clip')}</b> leaves your Gallery for good.</p>`, 'Delete', 'galDelNow'); return false; };
  A.galDelNow = () => { G.gallery.remove(GL.sel).then(() => { PB.closeOverlay(true); PB.toast('Clip deleted'); load(); }); return false; };

  const tile = (c) => `<button class="gl-t ${c.id === GL.sel ? 'on' : ''}" data-act="galPick" data-id="${c.id}" aria-pressed="${c.id === GL.sel}" aria-label="${esc(c.headline || 'Clip')}">
    <span class="im" style="${c.thumb ? `background-image:url(${c.thumb})` : ''}">${c.thumb ? '' : ic('camera')}<em>${c.secs ? `${Math.round(c.secs)}s` : ''}</em></span>
    <b>${esc(c.title || c.headline || 'Clip')}</b><small>${when(c.at)}</small></button>`;

  PB.screen('gallery', {
    title: 'Gallery', nav: 'profile',
    laws: [
      ['jakobs', 'Clips sit as vertical thumbnails like a phone’s camera roll, newest first: the layout people already know.'],
      ['proximity', 'Share, Download and Delete sit right under the clip they act on.'],
      ['restorff', 'Share is the one bright button; Delete asks first.'],
      ['doherty', 'The wall shows grey placeholders while clips load, so the page never sits blank.'],
      ['zeigarnik', 'With no clips yet, the page says how to make the first one: V for the replay, G to save it.'],
    ],
    enter() { load(); },
    leave() { if (GL.url) { URL.revokeObjectURL(GL.url); GL.url = null; } },
    render() {
      const head = `<div class="rc-head">${K.ribbon('Gallery', 'Your clips, kept on this device')}</div>`;
      if (!G.gallery.available()) return `<div class="mt-wrap rx rx-${ROUTE} gl">${head}<div class="rc-body">${K.empty('No Gallery in this browser', 'This browser can’t keep clips. Clips you save will download to your device instead.')}</div></div>`;
      if (!GL.list) return `<div class="mt-wrap rx rx-${ROUTE} gl">${head}<div class="rc-body gl-load" aria-busy="true">${'<i class="gl-sk"></i>'.repeat(6)}</div></div>`;
      if (!GL.list.length) {
        return `<div class="mt-wrap rx rx-${ROUTE} gl">${head}<div class="rc-body">${K.empty('No clips yet', `Great point? In a match, press <kbd>V</kbd> for the replay, then <kbd>G</kbd> to save it here as a vertical video. ${PB.touch ? 'On a phone, tap Replay, then Clip.' : ''}`, K.btn('Play a match', { k: 'primary', act: 'hubMode', v: 'quick' }))}</div></div>`;
      }
      const c = cur();
      const player = c ? `<div class="gl-view">
          ${GL.url ? `<video src="${GL.url}" controls playsinline loop autoplay muted></video>` : `<div class="gl-vid-load">${c.thumb ? `<img src="${c.thumb}" alt="">` : ''}</div>`}
          <div class="gl-meta"><small>${when(c.at)} · ${c.secs ? `${c.secs}s · ` : ''}${mb(c.size || 0)}</small><b>${esc(c.title || c.headline || 'Clip')}</b>${c.score ? `<span>${esc(c.near || '')} ${esc(c.score)} ${esc(c.far || '')}</span>` : ''}
          <div class="gl-acts">${K.btn('Share', { k: 'primary', icon: 'share', act: 'galShare' })}${K.btn('Download', { k: SEC, icon: 'download', act: 'galSave' })}${K.btn('Delete', { k: SEC, icon: 'trash', act: 'galDel' })}</div></div></div>` : '';
      return `<div class="mt-wrap rx rx-${ROUTE} gl">${head}<div class="rc-body gl-body">
        ${K.panel('Watch', player, { cls: 'gl-p' })}
        ${K.panel(`Clips <small>${GL.list.length}</small>`, `<div class="gl-grid">${GL.list.map(tile).join('')}</div><p class="rc-note">Kept on this device only. The oldest go once you have 60.</p>`, { cls: 'gl-list' })}
      </div></div>`;
    },
  });
})();
