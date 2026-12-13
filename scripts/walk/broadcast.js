// The broadcast walk: a Quick Play match with the umpire voice, the commentary and subtitles on, played in real time
// (the match clock is driven at 60 updates a second, whatever the software renderer draws), while everything the
// speakers would play is recorded. Writes <out>/broadcast.webm (the match audio), <out>/lines.json (every line said,
// with who and when) and frames with the subtitles. Run like the other walks:
//   cat scripts/walk/prelude.js scripts/walk/broadcast.js | node scripts/walk/cdp.mjs "http://localhost:8095/?ui=b&test=1" out/broadcast 960 540
const SECONDS = typeof BROADCAST_SECONDS === 'number' ? BROADCAST_SECONDS : 150;
const OUT = typeof OUT_DIR === 'string' ? OUT_DIR : null;
await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='JO'; p.coins=4000; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; PBGame.commit();})()`);
await evaluate(`(()=>{const s=JSON.parse(localStorage.getItem('pickleball3d.settings')||'{}'); Object.assign(s,{captions:true, commentary:true, voice:true, gfx:'low', music:true}); localStorage.setItem('pickleball3d.settings', JSON.stringify(s));})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(2500);
await ensure();
// Settings, Sound & voice: the new switches
await evaluate(`PB.go('settings')`); await sleep(1500); await W.act('tab', 'sound'); await sleep(1200); await snap('01-settings-sound');
console.log('voices loading:', await evaluate(`JSON.stringify(Object.fromEntries(Object.entries(__pb.audio.broadcast.packs).map(([k,v])=>[k, typeof v==='object'?'ready':v])))`));
await waitFor(`__pb.audio.broadcast.ready('play') && __pb.audio.broadcast.ready('colour')`, 60000);
console.log('hear them:', await evaluate(`PBGame.hearCommentators()`)); await sleep(6000);
console.log('sample lines:', await evaluate(`JSON.stringify(__pb.audio.broadcast.log.map(l=>l.who+': '+l.text))`));
await evaluate(`PB.go('hub')`); await sleep(1500);
await W.act('hubMode', 'quick'); await sleep(2000);
await evaluate(`PB.acts.startMatch({kind:'quick'})`); await sleep(3000);
await evaluate(`PB.acts.vsGo?.()`);
await waitFor(`window.__pbTest?.state.mode==='play'`, 40000); await sleep(500);
// record the speakers and drive the match clock in real time
await evaluate(`(()=>{ const A=__pb.audio; A.broadcast.log.length=0; const dest=A.ctx.createMediaStreamDestination(); A.master.connect(dest);
  const rec=new MediaRecorder(dest.stream, {mimeType:'audio/webm;codecs=opus', audioBitsPerSecond: 96000}); const chunks=[]; rec.ondataavailable=(e)=>chunks.push(e.data); rec.start(1000);
  window.__rec={rec, chunks, t0: A.ctx.currentTime}; __pbTest.pilot(true);
  window.__drive=setInterval(()=>{ if (__pb.game.state!=='over' && !__pb.game.paused) for (let i=0;i<3;i++) __pb.game.update(1/60); }, 50); return true; })()`);
const t0 = Date.now();
let shots = 0;
while (Date.now() - t0 < SECONDS * 1000 && !(await evaluate(`__pbTest.state.over`))) {
  await tossAnswer();
  if (shots < 8 && await evaluate(`document.getElementById('caption')?.classList.contains('show')`)) { await snap(`02-caption-${++shots}`); }
  await sleep(700);
}
await sleep(4000);
const audioB64 = await evaluate(`new Promise((res)=>{ clearInterval(window.__drive); const R=window.__rec; R.rec.onstop=()=>{ const b=new Blob(R.chunks,{type:'audio/webm'}); const fr=new FileReader(); fr.onload=()=>res(fr.result.split(',')[1]); fr.readAsDataURL(b); }; R.rec.stop(); })`);
const lines = await evaluate(`JSON.stringify({ t0: __rec.t0, score: __pbTest.state.score, over: __pbTest.state.over, rallies: __pb.game.stats.rallies, lines: __pb.audio.broadcast.log })`);
const fs = await import('node:fs');
const dir = OUT || (await evaluate(`'.'`));
console.log('AUDIO_BYTES', audioB64?.length || 0);
console.log('LINES', lines);
globalThis.__walkOut = { audioB64, lines };
if (OUT) { fs.writeFileSync(`${OUT}/broadcast.webm`, Buffer.from(audioB64, 'base64')); fs.writeFileSync(`${OUT}/lines.json`, lines); }
await snap('03-end');
console.log('LOGS', JSON.stringify(logs.filter((l) => /EXC|rror/.test(l)).slice(0, 10)));
