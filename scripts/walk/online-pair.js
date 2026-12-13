// two players queue for a ranked singles match on the same server; NAME is set per player below
await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='${NAME}'; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; PBGame.commit();})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(2500);
await ensure();
await evaluate(`(()=>{ const p=PB.S.prefs; p.mode='online'; p.ofmt='ranked'; p.oformat='singles'; PB.go('play'); })()`); await sleep(1500); await snap('setup-online');
await evaluate(`PB.acts.startMatch ? PB.acts.startMatch({}) : null`); await sleep(1200); await snap('search');
await waitFor(`window.__pbTest?.state.mode==='online'`, 60000);
console.log('matched', await evaluate(`__pbTest.state.mode + ' ' + PB.cur + ' ' + (__pb.onlineClient.phase||'')`));
await sleep(2500); await snap('vs'); await sleep(4000); await snap('warmup'); await evaluate(`PBGame.online.ready(); 1`);
for (let i = 0; i < 40; i++) {
  await sleep(6000);
  const st = await evaluate(`(()=>{ const g=__pb.game, m=g.match; return JSON.stringify({mode:__pbTest.state.mode, cur:PB.cur, ph:__pb.onlineClient.phase, st:g.state, b:g.between?.phase||null, sc:m&&[m.score.near,m.score.far], over:__pbTest.state.over, toss:!document.getElementById('toss-panel')?.hidden && document.getElementById('toss-panel')?.innerText.slice(0,80)}) })()`);
  console.log('t' + i, st); await snap('m' + String(i).padStart(2, '0'));
  // answer the toss and the ready check when asked; otherwise do nothing (nobody serves)
  await evaluate(`(()=>{ const b=[...document.querySelectorAll('#toss-buttons button, #toss-panel button')].find(x=>x.offsetParent&&/Serve|Heads|This end|Receive|Ready|Resume/.test(x.textContent)); b&&b.click(); })()`);
  // ANA wins the point that is on (the server must run with PB_TEST=1), so the match reaches its result screen
  if (NAME === 'ANA') await evaluate(`__pbTest.point(); 1`);
  if (/"over":true|results/.test(st)) break;
}
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,6)));
