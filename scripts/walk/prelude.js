// ---- shared walker helpers (prepended to each journey) ----
const WALK_DEF = `window.__walk = {
  rae() { const r=document.getElementById('rae'); if(!r || !r.classList.contains('on') || !r.querySelector('.rae-bub')) return null;
    const vis=(e)=>e && e.offsetParent && getComputedStyle(e).display!=='none' && getComputedStyle(e).visibility!=='hidden';
    const t=(r.querySelector('.rae-bub b')?.textContent||'').trim(); const n=r.querySelector('.rae-next');
    if (vis(n)) { n.click(); return 'next: '+t; }
    const s=r.querySelector('.rae-spot')?.getBoundingClientRect(); if(!s||!s.width) return 'stuck: '+t;
    const blk=r.querySelector('.rae-block'); const pe=blk?.style.pointerEvents; if(blk) blk.style.pointerEvents='none';
    const el=document.elementFromPoint(s.x+s.width/2, s.y+s.height/2); if(blk) blk.style.pointerEvents=pe||'';
    const b=el?.closest('button,[data-act],a'); if(b){ b.click(); return 'target: '+t+' -> '+(b.dataset.act||b.textContent.trim().slice(0,20)); } return 'no target: '+t; },
  btns() { return [...document.querySelectorAll('#ui button, #app button, #ui [data-act], #app [data-act]')].filter(b=>b.offsetParent && !b.disabled).map(b=>(b.dataset.act||'')+':'+b.textContent.trim().replace(/\\s+/g,' ').slice(0,28)).filter((x,i,a)=>a.indexOf(x)===i).slice(0,40); },
  act(a, v) { const b=[...document.querySelectorAll('[data-act="'+a+'"]')].find(x=>x.offsetParent && (v==null || x.dataset.v==v)); if(!b) return false; b.click(); return true; },
  text(t) { const all=[...document.querySelectorAll('#ui button, #app button, #ui [data-act], #app [data-act]')].filter(x=>x.offsetParent && x.textContent.trim().toLowerCase().startsWith(t.toLowerCase())); const b=all.find(x=>x.dataset.act)||all[0]; if(!b) return false; b.click(); return true; },
}; true`;
const ensure = async () => { if (!(await evaluate(`!!window.__walk`))) await evaluate(WALK_DEF); };
const W = {
  rae: async (tag, max = 24) => { await ensure(); for (let i = 0; i < max; i++) { const r = await evaluate(`__walk.rae()`); if (!r) return i; console.log('  rae', r); if (tag) await snap(tag + '-rae' + i); await sleep(900); } return max; },
  btns: async () => { await ensure(); return evaluate(`JSON.stringify(__walk.btns())`); },
  act: async (a, v) => { await ensure(); return evaluate(`__walk.act(${JSON.stringify(a)}, ${JSON.stringify(v ?? null)})`); },
  text: async (t) => { await ensure(); return evaluate(`__walk.text(${JSON.stringify(t)})`); },
  cur: () => evaluate(`window.PB?.cur || null`),
};
const boot = async (url) => {
  await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
};
// finish the match on court: answer the coin toss if asked, then win points (every `lose`-th goes to the other side)
const tossAnswer = () => evaluate(`(()=>{const p=document.getElementById('toss-panel'); if(!p||p.hidden||!window.__pb||__pb.game.between?.phase!=='toss') return false; const b=[...document.querySelectorAll('#toss-buttons button')].find(x=>/Serve|Heads|This end|Receive/.test(x.textContent)); b&&b.click(); return !!b})()`);
async function playOut(tag, lose = 4, filmAt = 6) {
  await evaluate(`__pbTest.pilot(true); __pbTest.speed(16)`);
  for (let i = 0; i < 80 && !(await evaluate(`__pbTest.state.over`)); i++) {
    for (let w = 0; w < 60; w++) { if (await tossAnswer()) { await snap(tag + '-toss'); await sleep(500); } if (await evaluate(`!__pb.game.between || __pbTest.state.over`)) break; await sleep(250); }
    await evaluate("__pbTest.point('" + (i % lose === lose - 1 ? 'far' : 'near') + "')");
    await sleep(150);
    if (i === filmAt) { await evaluate(`__pbTest.speed(1)`); await film(tag + '-between', 5000, 900); await evaluate(`__pbTest.speed(16)`); }
  }
  await evaluate(`__pbTest.speed(1)`);
}
