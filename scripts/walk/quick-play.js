await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='JO'; p.coins=4000; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; PBGame.commit();})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await snap('00-title');
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(3000);
await ensure(); await snap('01-hub');
await W.act('hubMode', 'quick'); await sleep(2500); await snap('02-setup'); console.log('setup', await W.btns());
// play: setup -> VS -> court
await evaluate(`PB.acts.startMatch({kind:'quick'})`); await sleep(3500); await snap('03-vs'); console.log('vs', await W.cur(), await W.btns());
await evaluate(`PB.acts.vsGo?.()`);
await waitFor(`window.__pbTest?.state.mode==='play'`, 40000).catch(() => {}); await sleep(1000);
await film('04-match-open', 14000, 1000);
await waitFor(`!document.getElementById('toss-panel')?.hidden`, 20000).catch(() => {}); await snap('04b-toss');
await evaluate(`[...document.querySelectorAll('#toss-buttons button')].find(x=>/Serve/.test(x.textContent))?.click()`); await sleep(1500); await snap('04c-after-toss');
await playOut('05', 3, 6);
await film('06-ending', 12000, 900);
await snap('07-results'); console.log('results', await W.cur(), await W.btns());
for (let k = 0; k < 6 && (await W.cur()) !== 'hub'; k++) { if (!(await W.act('toRewards')) && !(await W.act('rnext')) && !(await W.text('Continue')) && !(await W.text('Next')) && !(await W.text('Done'))) break; await sleep(2500); await snap('08-post' + k + '-' + await W.cur()); }
// chests and shop
await evaluate(`PB.go('hub')`); await sleep(2500); await snap('09-hub-after');
if (await W.act('freeChest')) { await sleep(2500); await snap('10-chest-a'); await sleep(2500); await snap('10-chest-b'); for (let k = 0; k < 6; k++) { if (!(await W.text('Next')) && !(await W.text('Continue')) && !(await W.text('Collect')) && !(await W.text('Done'))) break; await sleep(1800); await snap('10-chest-' + k); } }
for (const [scr, tag] of [['shop', '11-shop'], ['season', '12-season'], ['quests', '13-quests'], ['friends', '14-friends'], ['profile', '15-profile'], ['locker', '16-locker'], ['gallery', '17-gallery'], ['howto', '18-howto']]) {
  await evaluate(`PB.go(${JSON.stringify(scr)})`); await sleep(2500); await snap(tag);
  const tabs = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('#app [data-act=tab]')].filter(b=>b.offsetParent).map(b=>b.dataset.v))`));
  for (const t of tabs.slice(1, 5)) { await W.act('tab', t); await sleep(1500); await snap(tag + '-' + t); }
}
// buy something in the shop
await evaluate(`PB.go('shop')`); await sleep(2000);
console.log('shop buttons', await W.btns());
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,10)));
