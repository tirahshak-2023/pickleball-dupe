// ROUTE B · Career · PHONE (1280x592 landscape). Round 2: the same card hub and focused pages as desktop; only the Academy
// student row is re-cut here (name and readiness on one line, the 44px focus buttons on their own line). Runs only when PB.phone.
if (PB.phone) {
  const academy0 = C_TAB.academy;
  C_TAB.academy = (c) => {
    C_ensureWorld();
    const row = (s, i) => {
      const wks = Math.max(1, Math.ceil((100 - s.ready) / 10)), band = s.ready >= 90 ? 'Ready' : s.ready >= 55 ? 'Close' : 'Developing';
      return `<div class="cr-st2"><span class="cr-pf big">${PB.face(s.who)}</span><div class="nm2"><b>${esc(s.n)}</b><em>Age ${s.age} · Level ${s.level.toFixed(1)}</em></div>
        <div class="rd">${K.bar(s.ready, { cls: 'big', col: s.ready >= 90 ? 'var(--ok)' : 'var(--cy)', label: `${s.ready}%` })}<em>${band} · about ${wks} wk${wks > 1 ? 's' : ''}</em></div>
        <div class="cr-fcs">${C_FOCUS.map((f) => `<button class="${s.focus === f ? 'on' : ''}" data-act="cr_focus" data-i="${i}" data-v="${f}" aria-pressed="${s.focus === f}"><span>${f}</span></button>`).join('')}</div></div>`;
    };
    const html = academy0(c);
    const rows = c.acad.map(row).join('');
    return html.replace(/(<section class="panel cr-stu">[\s\S]*?<div class=")pbody(">)[\s\S]*?(<\/div><\/section>\s*<section class="panel cr-fac">)/, `$1pbody$2${rows}$3`);
  };
}
