await waitFor(`!!document.getElementById('ld-start') && !document.getElementById('ld-start').hidden`, 90000);
await evaluate(`(()=>{const p=PBGame.profile(); p.created=true; p.name='JORDAN'; p.tryAll=false; p.seen=Object.assign(p.seen||{}, {first:true, coach:{match:'done'}}); const g={}; for (const k of Object.keys(PB.tours||{})) g[k]=true; Object.assign(g,{welcome:true,results:true,hub2:true,create:true}); p.seen.guide=g; p.career=null; PBGame.commit();})()`);
await evaluate(`location.reload()`); await sleep(1500);
await waitFor(`!!document.querySelector('#app [data-act=start]')`, 90000);
await evaluate(`document.querySelector('#app [data-act=start]').click()`); await sleep(2500);
await ensure();
const tap = (sel) => evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return false; e.click(); return true;})()`);
const playScenes = async (tag, max = 6) => {
  for (let k = 0; k < max && await evaluate(`PB.cur`) === 'scene'; k++) {
    const id = await evaluate(`PB.S.sc.id`);
    await snap(tag + '-' + id + '-a');
    for (let j = 0; j < 8; j++) { if (!(await tap('.sc [data-act=scNext]'))) break; await sleep(250); } await sleep(900);
    await snap(tag + '-' + id + '-b');
    if (!(await tap('.sc [data-act=scPick]'))) break;
    await sleep(700); for (let j = 0; j < 6; j++) { if (!(await tap('.sc [data-act=scNext]'))) break; await sleep(200); } await sleep(2200);
  }
};
// every button on the Career home that opens something: open it, snap, close
const tour = async (tag) => {
  await evaluate(`PB.go('career')`); await sleep(3500);
  if (await evaluate(`PB.cur`) === 'scene') await playScenes(tag + '-pending', 4);
  await evaluate(`PB.go('career')`); await sleep(2500);
  await snap(tag + '-home');
  await evaluate(`document.querySelector('.rc-body')?.scrollTo?.(0, 99999); document.querySelector('.mt-wrap')?.scrollTo?.(0,99999)`); await sleep(500); await snap(tag + '-home-bottom');
  await evaluate(`document.querySelector('.rc-body')?.scrollTo?.(0, 0); document.querySelector('.mt-wrap')?.scrollTo?.(0,0)`);
  const acts = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('#app .rc-body [data-act], #app .rx [data-act]')].filter(b=>b.offsetParent && !b.disabled).map(b=>({a:b.dataset.act, v:b.dataset.v||b.dataset.id||'', t:b.textContent.trim().replace(/\\s+/g,' ').slice(0,30)})).filter((x,i,a)=>a.findIndex(y=>y.a===x.a&&y.v===x.v)===i))`));
  console.log(tag, 'acts', acts.map(x => x.a + (x.v ? '=' + x.v : '') + ' "' + x.t + '"').join(' | '));
  let n = 0;
  for (const x of acts) {
    if (/rcStart|rcRetire|rcPlay|rcSkip|rcAdvance|rcNextDay|rcSession|rcWithdraw|rcEnter|rcClear|rcPickUse|rcSlot|rcFood|rcHire|rcRelease|rcAgent|rcGive|rcDecide|rcCirc|tab$|^go$|back|rcTab/.test(x.a)) continue;
    if (n++ > 10) break;
    const ok = await evaluate(`(()=>{const b=[...document.querySelectorAll('#app [data-act="${x.a}"]')].find(e=>e.offsetParent && ((e.dataset.v||e.dataset.id||'')===${JSON.stringify(x.v)})); if(!b) return false; b.click(); return true;})()`);
    if (!ok) continue;
    await sleep(1800);
    const where = await evaluate(`PB.overlay ? 'overlay' : PB.cur`);
    await snap(tag + '-' + x.a + (x.v ? '-' + x.v : ''));
    if (where === 'scene') { await playScenes(tag + '-' + x.a, 3); }
    await evaluate(`PB.closeOverlay?.(true)`); await sleep(400);
    if (await evaluate(`PB.cur`) !== 'career') { await evaluate(`PB.go('career')`); await sleep(2000); }
  }
};
const ff = async (ids, tag, max = 700) => {
  const r = await evaluate(`(()=>{const p=PBGame.profile(), A=PBGame.careerAuto, ids=${JSON.stringify(ids)}; let c=p.career, w=0; window.__seeds=window.__seeds||[4*7919+17, 11*7919+17, 32*7919+17, 30*7919+17, 18*7919+17]; const hit=()=>ids.find(id=>c.moments.seen[id]!==undefined || c.moments.q.some(x=>x.id===id));
    while(!hit() && w<${max}){ if (c.retired) { const s=window.__seeds.shift(); if (s==null) break; c=p.career=PBGame.career.newCareer({story:true,name:'Jordan Avery',gender:'m',age:19,nation:'AUS',look:p.look,seed:s}); PBGame.career.storyAuto(c); } A.week(c,'diligent',{holdEnd:true}); w++; }
    const id=hit(); if (id && !c.moments.q.some(x=>x.id===id)) c.moments.q.unshift({id, ctx:{}, week:c.week, n:999}); PBGame.commit(); return JSON.stringify({seed:c.seed, week:c.week, stage:c.stage, level:c.player?.level, w, id, q:c.moments.q.map(x=>x.id)});})()`);
  console.log(tag, r);
  await evaluate(`PB.go('career')`); await sleep(4000); await playScenes(tag, 3);
};
// a real week in the UI: coach's plan, start, the days, the match in the engine, the report
const realWeek = async (tag) => {
  await evaluate(`PB.go('career')`); await sleep(3000);
  if (await evaluate(`PB.cur`) === 'scene') await playScenes(tag + '-pre', 4);
  await evaluate(`PB.go('career')`); await sleep(2500);
  console.log(tag, 'pick', await W.act('rcPickUse')); await sleep(1500); await snap(tag + '-planned');
  console.log(tag, 'start', await W.act('rcStart')); await sleep(1200); await snap(tag + '-confirm');
  console.log(tag, 'ok', await W.act('rcStartOk')); await sleep(2500); await snap(tag + '-day1');
  for (let d = 0; d < 14; d++) {
    if (await evaluate(`PB.cur`) === 'scene') await playScenes(tag + '-d' + d, 3);
    if (await evaluate(`PB.cur`) !== 'career') { await evaluate(`PB.go('career')`); await sleep(2000); }
    const b = JSON.parse(await W.btns()).filter(x => /^rc/.test(x)); console.log(tag, 'day', d, b.join(' | '));
    if (await W.act('rcPlay')) {
      console.log(tag, 'playing a career match');
      await waitFor(`window.__pbTest?.state.mode==='play'`, 30000).catch(() => {}); await sleep(3000); await snap(tag + '-match-start');
      await playOut(tag + '-m' + d, 4, d === 0 ? 4 : 99);
      await sleep(6000); await snap(tag + '-match-results');
      console.log(tag, 'after match', await W.cur(), (await W.btns()));
      for (let k = 0; k < 6 && (await W.cur()) !== 'career'; k++) { if (!(await W.act('toRewards')) && !(await W.act('resContinue')) && !(await W.text('Continue')) && !(await W.text('Done'))) break; await sleep(2500); await snap(tag + '-post' + k); }
      continue;
    }
    if (await W.act('rcNextDay')) { await sleep(2200); await snap(tag + '-d' + d); continue; }
    if (await W.act('rcAdvance')) { await sleep(3000); await snap(tag + '-report'); for (let k = 0; k < 8; k++) { if (!(await W.act('rcCer'))) break; await sleep(1200); await snap(tag + '-report' + k); } await W.act('rcContinue'); await sleep(2500); await snap(tag + '-after-report'); break; }
    if (await W.act('rcSession')) { await sleep(2500); await snap(tag + '-session' + d); continue; }
    break;
  }
};
// 1. locked
await evaluate(`PB.go('career')`); await sleep(3000); await snap('01-locked');
// 2. the coach's approach
await evaluate(`(()=>{const p=PBGame.profile(); p.career=PBGame.career.newCareer({story:true,name:'Jordan Avery',gender:'m',age:19,nation:'AUS',look:p.look,seed:31693}); PBGame.commit();})()`);
await evaluate(`PB.go('career')`); await sleep(4000); await playScenes('02-coach', 8);
await tour('03-student');
await realWeek('04-week');
await ff(['name-down', 'first-day'], '05-first-tournament'); await tour('05-circuit');
await ff(['open-opens'], '06-opens'); await tour('06-opens');
await ff(['open-nc'], '07-nc'); await tour('07-nc');
await ff(['open-agents', 'agent-meeting'], '08-agent'); await tour('08-agent');
await ff(['auction-day'], '09-auction');
await ff(['open-clubs', 'meet-manager'], '10-unveiling'); await tour('10-pro');
await realWeek('11-pro-week');
await ff(['analyst-meeting', 'open-analyst'], '12-analyst', 80);
await ff(['open-sponsors'], '13-sponsor', 120); await tour('13-pro-late');
// retirement and after
await evaluate(`PB.go('career')`); await sleep(2500);
console.log('retire', await evaluate(`(()=>{const c=PBGame.profile().career; c.moments.q=[]; const r=PBGame.career.storyAsk(c,'retire-letter'); PBGame.commit(); return JSON.stringify(r);})()`));
await evaluate(`PB.go('career')`); await sleep(4000); await playScenes('14-retire', 6);
await evaluate(`(()=>{const c=PBGame.profile().career; for (let i=0;i<60 && !c.retired;i++) PBGame.careerAuto.week(c,'diligent'); PBGame.commit();})()`);
await evaluate(`PB.go('career')`); await sleep(4000); await playScenes('15-end', 6);
await evaluate(`PB.go('career')`); await sleep(3000); await snap('16-after');
const tabs = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('[data-act=rcTab]')].map(b=>b.dataset.v))`));
for (const t of tabs) { await W.act('rcTab', t); await sleep(2000); await snap('16-after-' + t); }
console.log('end', await evaluate(`JSON.stringify({stage:PBGame.profile().career.stage, retired:PBGame.profile().career.retired, tabs:${JSON.stringify(tabs)}})`));
console.log('LOGS', JSON.stringify(logs.filter(l=>/EXC|rror/.test(l)).slice(0,10)));
