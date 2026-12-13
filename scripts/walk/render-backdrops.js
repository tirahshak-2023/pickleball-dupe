// Re-render the menu backdrops from the live 3D arenas (no venue names: the arenas only carry the game's name).
// One Quick Play match with bots on both sides; everything but the 3D canvas hidden; the camera placed by hand.
await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='ALEX'; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; PBGame.commit();})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(2500);
await ensure(); await W.act('hubMode', 'quick'); await sleep(2000);
await evaluate(`PB.acts.startMatch({kind:'quick'})`); await sleep(3000); await evaluate(`PB.acts.vsGo?.()`);
await waitFor(`window.__pbTest?.state.mode==='play'`, 40000).catch(() => {});
await evaluate(`__pbTest.pilot(true); __pbTest.speed(4); 1`);
for (let w = 0; w < 120; w++) { await evaluate(`__pb.game.skipToss(); 1`); await tossAnswer(); if (await evaluate(`__pb.game.state==='rally'`)) break; await sleep(400); }
console.log('rally?', await evaluate(`__pb.game.state`));
await evaluate(`(()=>{ __pbTest.pilot(true); __pb.autoGfx.idle = () => true; __pb.world.setQuality('high');
  const s=document.createElement('style'); s.textContent='body *{visibility:hidden !important} #stage, #stage *{visibility:visible !important}'; document.head.appendChild(s); })()`);
console.log('stage', await evaluate(`document.getElementById('stage').tagName`));
const ARENAS = [['backyard','park','sunset'],['park','park','day'],['hall','club','indoor'],['members','beach','noon'],['city','night','evening'],['regional','harbor','sunset'],['national','stadium','evening'],['champ','stadium','night']];
const cam = (pos, look, fov) => evaluate(`__pb.world.debugCam = { pos: new __pb.world.camera.position.constructor(${pos}), look: new __pb.world.camera.position.constructor(${look}), fov: ${fov} }; 1`);
const rallyOn = async () => { await evaluate(`__pbTest.speed(3); 1`); for (let w = 0; w < 160; w++) { await evaluate(`__pb.game.skipToss(); 1`); await tossAnswer(); if (await evaluate(`__pb.game.state==='rally' && !!__pb.game.ball && __pb.game.ball.pos.y > 0.4`)) { await evaluate(`__pbTest.speed(1); 1`); return true; } await sleep(120); } await evaluate(`__pbTest.speed(1); 1`); return false; };
for (const [id, look, light] of ARENAS) {
  // full detail before the arena is built (auto-quality may have lowered it during the slow start)
  await evaluate(`__pb.world.setQuality('high'); __pb.world.arena = null; __pb.world.loadArena('${look}', { light: '${light}' }).then(() => 1)`); await sleep(2500);
  await evaluate(`for (const m of [__pb.world.trail, __pb.world.ring, __pb.world.landMark]) if (m && m.material) m.material.visible = false; 1`);
  // the court from just behind the near baseline, and the wide view a little higher
  await cam('1.6, 2.1, 10.6', '0, 0.55, -2', 50); await sleep(1800); await snap(`arena-${id}-court`);
  await cam('0, 4.3, 14.8', '0, 0.4, -1.2', 44); await sleep(1800); await snap(`arena-${id}-wide`);
  // two action frames from behind the near player during a rally
  for (const n of [0, 1]) {
    await evaluate(`__pb.world.debugCam = null; 1`);
    await rallyOn(); await sleep(n ? 700 : 250);
    await evaluate(`(()=>{ const g=__pb.game, p=g.athleteOf('near').pos, V=__pb.world.camera.position.constructor; __pb.world.debugCam = { pos: new V(p.x*0.8, 2.3, Math.min(p.z + 4.4, 12.5)), look: new V(p.x*0.35, 0.85, p.z - 9), fov: 54 }; g.paused = true; return 1; })()`);
    await sleep(900); await snap(`action-${id}-${n}`);
    await evaluate(`__pb.game.paused = false; 1`);
  }
}
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,5)));
