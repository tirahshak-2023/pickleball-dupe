const clock = (ms) => evaluate(`fetch('/test/clock?advance=${ms}').then(r=>r.json()).then(j=>JSON.stringify(j))`);
await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='SAM'; p.coins=5000; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; PBGame.commit();})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(3000);
await ensure();
await evaluate(`PB.go('crew')`); await sleep(4000); await snap('01-no-crew');
await evaluate(`PB.S.crew.form={name:'NIGHT SHIFT',tag:'NSX',code:''}; PB.acts.crewCreate()`); await sleep(4000);
await evaluate(`PB.go('crew')`); await sleep(2500); await snap('02-crew-home');
for (const t of ['members', 'battles', 'treasury', 'settings']) { await W.act('tab', t) || await evaluate(`PB.S.tab.crew='${t}'; PB.refresh()`); await sleep(2000); await snap('03-' + t); }
// a computer crew challenges a new crew after a minute: move the crew clock on
console.log('clock', await clock(70000)); await evaluate(`PB.socialLoad(true)`); await sleep(3000);
await evaluate(`PB.S.tab.crew='battles'; PB.refresh()`); await sleep(2000); await snap('04-challenged');
console.log('waiting', await evaluate(`PB.cev.waiting()`), await evaluate(`JSON.stringify(PB.D.CREW.battles.map(b=>[b.vs,b.ev.status,b.ev.kind]))`));
// send our own challenge
await evaluate(`PB.acts.cevNew({v:'battle'})`); await sleep(3500); await snap('05-challenge-sheet');
console.log('rivals', await evaluate(`JSON.stringify((PB.S.cev.rivals||[]).slice(0,5).map(c=>[c.name,c.level]))`));
await evaluate(`(()=>{const r=PB.S.cev.rivals||[]; const near=r.slice().sort((a,b)=>Math.abs((a.level||2.5)-2.5)-Math.abs((b.level||2.5)-2.5))[0]; PB.acts.cevForm({k:'rival',v:near.id}); PB.acts.cevForm({k:'size',v:'small'}); PB.acts.cevForm({k:'length',v:'short'});})()`); await sleep(1200); await snap('06-challenge-filled');
await evaluate(`PB.acts.cevSend()`); await sleep(3500); await snap('07-sent');
// answer the challenge that came in
const ans = await evaluate(`(()=>{const b=PB.D.CREW.battles.find(x=>PB.cev.needsMe(x.ev)); if(!b) return false; PB.acts.cevAnswer({id:b.ev.id, ok:'true'}); return b.vs;})()`); console.log('answered', ans);
await sleep(3000);
console.log('clock', await clock(15000)); await evaluate(`PB.socialLoad(true)`); await sleep(3500);
await evaluate(`PB.S.tab.crew='battles'; PB.refresh()`); await sleep(2000); await snap('08-agreed');
console.log('events', await evaluate(`JSON.stringify(PB.D.CREW.battles.map(b=>[b.vs,b.ev.status,b.playable,b.ev.agreed&&new Date(b.ev.agreed.start).toTimeString().slice(0,5)]))`));
// play our line when one is live
const live = await evaluate(`!!PB.D.CREW.battles.find(b=>b.playable)`);
if (!live) { console.log('clock', await clock(5 * 3600e3)); await evaluate(`PB.socialLoad(true)`); await sleep(3500); }
console.log('playable', await evaluate(`JSON.stringify(PB.D.CREW.battles.map(b=>[b.vs,b.ev.status,b.playable]))`));
if (await evaluate(`!!PB.D.CREW.battles.find(b=>b.playable)`)) {
  await evaluate(`PB.S.tab.crew='battles'; PB.refresh()`); await sleep(2000); await snap('09-live');
  await evaluate(`PB.acts.mcrewplay()`); await sleep(4000); await snap('10-vs');
  await evaluate(`PB.acts.vsGo?.()`);
  await waitFor(`window.__pbTest?.state.mode==='play'`, 40000).catch(() => {}); await sleep(3000); await snap('11-match'); await waitFor(`!document.getElementById('toss-panel')?.hidden`, 20000).catch(() => {}); await snap('11b-toss'); await evaluate(`[...document.querySelectorAll('#toss-buttons button')].find(x=>/Serve/.test(x.textContent))?.click()`);
  await playOut('11c', 99, 99);

  await sleep(7000); await snap('12-results');
  for (let k = 0; k < 5 && (await W.cur()) !== 'crew'; k++) { console.log('post', await W.cur(), await W.btns()); if (!(await W.act('toRewards')) && !(await W.text('Continue')) && !(await W.act('rnext')) && !(await W.text('Next')) && !(await W.text('Done')) && !(await W.act('rnext'))) break; await sleep(3000); await snap('13-post' + k); }
  await evaluate(`PB.go('crew')`); await sleep(2500); await evaluate(`PB.S.tab.crew='battles'; PB.socialLoad(true).then(()=>PB.refresh())`); await sleep(3000); await snap('14-after-line');
}
// practice
await evaluate(`PB.acts.cevNew({v:'practice'})`); await sleep(2000); await snap('15-practice-sheet');
await evaluate(`PB.acts.cevSend()`); await sleep(3000);
console.log('clock', await clock(15000)); await evaluate(`PB.socialLoad(true)`); await sleep(3500);
await evaluate(`PB.S.tab.crew='battles'; PB.refresh()`); await sleep(2000); await snap('16-practice-live');
// treasury: pay in, ask for a banner
await evaluate(`PB.S.tab.crew='treasury'; PB.refresh()`); await sleep(1500);
for (let i = 0; i < 3; i++) { await W.act('deposit', '250'); await sleep(1500); }
await evaluate(`PB.acts.cevSpend()`); await sleep(1500); await evaluate(`PB.acts.cevSpendKind({v:'banner'}); PB.acts.cevSpendSet({k:'primary',v:'#1fb8a4'})`); await sleep(1200); await snap('17-spend-sheet');
await evaluate(`PB.acts.cevSpendSend()`); await sleep(3000); await snap('18-treasury');
await evaluate(`PB.acts.cevSpend()`); await sleep(1500); await evaluate(`PB.acts.cevSpendKind({v:'gear'})`); await sleep(1000); await snap('19-spend-gear');
await evaluate(`PB.closeOverlay(true)`);
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,10)));
