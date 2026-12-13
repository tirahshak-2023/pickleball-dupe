await boot();
await evaluate(`document.querySelector('#app [data-act=start]')?.click() || document.getElementById('ld-start')?.click()`);
await waitFor(`window.__pbTest?.state.mode==='play'`, 30000); await sleep(2500);
await snap('match-start');
await film('lesson', 15000, 1500);
await evaluate(`document.querySelector('.mc-skip')?.click(); 1`);
await playOut('first', 4, 99);
await evaluate(`__pbTest.speed(1)`); await sleep(5000);
await snap('results');
for (let step = 0; step < 40; step++) {
  const n = await W.rae('s' + step);
  const cur = await W.cur();
  const b = JSON.parse(await W.btns());
  console.log('step', step, 'cur', cur, 'rae', n, 'btns', b.slice(0, 12).join(' | '));
  await snap('s' + step + '-' + cur);
  // move on: created / continue / done / next
  let moved = false;
  for (const a of ['created', 'resContinue', 'rskip', 'next']) if (!moved && await W.act(a)) { console.log('  act', a); moved = true; }
  if (!moved) for (const t of ['Continue', 'Done', 'Next', 'Let']) if (!moved && await W.text(t)) { console.log('  text', t); moved = true; }
  if (!moved) break;
  await sleep(2500);
  if ((await W.cur()) === 'hub' && step > 2) break;
}
console.log('at', await W.cur());
await W.rae('hub');
await snap('hub');
for (const tab of ['home', 'career', 'crew', 'locker', 'store', 'profile', 'settings', 'tips']) {
  const ok = await evaluate(`(()=>{ try { PB.go(${JSON.stringify(tab === 'home' ? 'hub' : tab)}); return true; } catch(e) { return e.message; } })()`);
  await sleep(2500);
  console.log('tab', tab, ok, await W.cur());
  await snap('tab-' + tab);
  const n = await W.rae('tab-' + tab);
  if (n) await snap('tab-' + tab + '-after');
}
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,10)));
