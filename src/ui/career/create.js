// Career athlete creator: name, gender, age, skin tone, face, nation and
// playing hand. CREATE asks for confirmation, then stores a fresh career at
// profile.career (career.newCareer) and hands over to onCreated().
import { Screen, injectStyle, btn, esc, head, card } from '../kit.js';
import { newCareer, CAREER } from '../../career/index.js';
import { NATIONS, NATION_CODES, nationName } from '../../career/world.js';
import { SKIN_TONES } from '../../looks.js';

const NAME_MAX = CAREER.NAME_MAX || 16;
const [AGE_MIN, AGE_MAX] = CAREER.AGE_RANGE || [16, 45];
const GENDERS = [['woman', 'Woman'], ['man', 'Man']];
const HANDS = [['right', 'Right-handed'], ['left', 'Left-handed']];
const FACES = 4;

export class CreateScreen extends Screen {
  constructor(ctx, onCreated) {
    super(ctx);
    this.onCreated = onCreated;
    this.s = { name: '', gender: 'woman', age: 21, skin: 2, face: 0, nation: 'USA', hand: 'right' };
    const pick = (key, num = false) => (d) => { this.grab(); this.s[key] = num ? Number(d.id) : d.id; this.render(); };
    this.on({
      back: () => this.ctx.go?.('hub'),
      'cc-gender': pick('gender'),
      'cc-hand': pick('hand'),
      'cc-skin': pick('skin', true),
      'cc-face': pick('face', true),
      'cc-nation': pick('nation'),
      'cc-age': (d) => {
        this.grab();
        this.s.age = Math.max(AGE_MIN, Math.min(AGE_MAX, this.s.age + (d.id === 'up' ? 1 : -1)));
        this.render();
      },
      'cc-create': () => this.create(),
    });
  }

  // The name lives in a text field; read it before every re-render.
  grab() {
    const el = this.root?.querySelector?.('#cc-name');
    if (el) this.s.name = String(el.value || '').slice(0, NAME_MAX);
  }

  choices(act, items, current, cls = '') {
    return `<div class="cc-opts ${cls}" role="group">${items.map(([id, label]) => btn(label, act, {
      kind: String(id) === String(current) ? 'info' : 'ghost', data: { id }, cls: `cc-opt${String(id) === String(current) ? ' on' : ''}`,
    }).replace('<button ', `<button aria-pressed="${String(id) === String(current)}" `)).join('')}</div>`;
  }

  summary() {
    const s = this.s;
    return `${esc(s.name.trim() || 'Your athlete')} · ${s.gender === 'woman' ? 'Woman' : 'Man'} · age ${s.age} · ${esc(nationName(s.nation))} · ${s.hand}-handed`;
  }

  create() {
    this.grab();
    const name = this.s.name.trim();
    if (!name) {
      this.ctx.toast?.('Type a name for your athlete first.', 2400);
      this.root?.querySelector?.('#cc-name')?.focus();
      return;
    }
    const p = this.ctx.profile();
    const replacing = p.career && !p.career.retired;
    const go = () => {
      const { gender, age, skin, face, nation, hand } = this.s;
      p.career = newCareer({ name, gender, age, skin, face, nation, hand });
      this.ctx.commit();
      this.onCreated?.(p.career);
    };
    if (!this.ctx.confirm) { go(); return; }
    this.ctx.confirm({
      title: 'Start this career?',
      html: `<p>${this.summary()}</p>${replacing ? '<p>This replaces the career you have now.</p>' : ''}`,
      ok: 'Create',
      onOk: go,
    });
  }

  render() {
    if (!this.root) return;
    const s = this.s;
    const ages = `<div class="cc-step">${btn('−', 'cc-age', { kind: 'ghost', data: { id: 'down' }, disabled: s.age <= AGE_MIN, title: 'Younger' })}`
      + `<b class="cc-age" aria-live="polite">${s.age}</b>${btn('+', 'cc-age', { kind: 'ghost', data: { id: 'up' }, disabled: s.age >= AGE_MAX, title: 'Older' })}</div>`;
    const skins = `<div class="cc-opts" role="group">${SKIN_TONES.slice(0, 6).map((c, i) => `<button type="button" class="k-btn k-ghost cc-sw${i === s.skin ? ' on' : ''}" data-act="cc-skin" data-id="${i}" aria-pressed="${i === s.skin}" aria-label="Skin tone ${i + 1}" style="--sw:${esc(c)}"><i></i></button>`).join('')}</div>`;
    const faces = this.choices('cc-face', Array.from({ length: FACES }, (_, i) => [i, `Face ${i + 1}`]), s.face);
    const nations = `<div class="cc-nations" role="group">${NATION_CODES.map((code) => {
      const on = code === s.nation;
      const [a, b] = NATIONS[code].colors || ['#888', '#ccc'];
      return `<button type="button" class="k-btn ${on ? 'k-info on' : 'k-ghost'} cc-nat" data-act="cc-nation" data-id="${esc(code)}" aria-pressed="${on}">`
        + `<span class="k-btn-l"><i class="cc-flag" style="--a:${esc(a)};--b:${esc(b)}"></i>${esc(NATIONS[code].name)}</span></button>`;
    }).join('')}</div>`;
    const field = (label, body) => `<div class="cc-field"><small>${label}</small>${body}</div>`;
    this.paint('<div class="k-screen cc">'
      + head('New career', 'Create your athlete. You start as an unknown amateur: plan your weeks, train, and enter the opens.', btn('‹ Back', 'back', { kind: 'ghost' }))
      + '<div class="k-cols cc-cols">'
      + card({ title: 'Athlete', body:
        field('Name', `<input id="cc-name" class="cc-name" type="text" maxlength="${NAME_MAX}" value="${esc(s.name)}" placeholder="Up to ${NAME_MAX} letters" autocomplete="off" spellcheck="false" aria-label="Athlete name">`)
        + field('Gender', this.choices('cc-gender', GENDERS, s.gender))
        + field(`Age (${AGE_MIN}–${AGE_MAX})`, ages)
        + field('Playing hand', this.choices('cc-hand', HANDS, s.hand)) })
      + card({ title: 'Look and nation', body:
        field('Skin tone', skins)
        + field('Face', faces)
        + field(`Nation: ${esc(nationName(s.nation))}`, nations) })
      + '</div>'
      + `<div class="cc-foot"><p>${this.summary()}</p>${btn('Create', 'cc-create', { kind: 'primary', cls: 'cc-go' })}</div>`
      + '</div>');
  }
}

injectStyle('ui-career-create', `
.cc-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.cc-field > small { font-size: 9.5px; letter-spacing: 0.16em; text-transform: uppercase; color: #9fb2a7; }
.cc-name { min-height: 44px; padding: 8px 12px; border: 0; border-radius: 10px; background: rgba(0,0,0,0.35); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.25); color: #fff9e7; font: 800 16px/1.2 inherit; }
.cc-name:focus { outline: 2px solid var(--k-accent, #dce86a); }
.cc-opts { display: flex; flex-wrap: wrap; gap: 6px; }
.cc-opts .k-btn, .cc-step .k-btn, .cc-nat, .cc-go { min-height: 44px; min-width: 44px; }
.cc-opt.on { box-shadow: inset 0 0 0 2px #fff, 0 3px 0 #0a3aa8; }
.cc-step { display: flex; align-items: center; gap: 10px; }
.cc-age { min-width: 36px; text-align: center; font-size: 22px; font-variant-numeric: tabular-nums; }
.cc-sw { width: 44px; padding: 0; }
.cc-sw i { display: block; width: 28px; height: 28px; border-radius: 50%; background: var(--sw); box-shadow: 0 0 0 1px rgba(0,0,0,0.4); }
.cc-sw.on { box-shadow: inset 0 0 0 3px var(--k-accent, #dce86a); }
.cc-nations { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 6px; max-height: 240px; overflow-y: auto; scrollbar-width: thin; }
.cc-nat { align-items: flex-start; text-transform: none; letter-spacing: 0.02em; }
.cc-nat .k-btn-l { display: inline-flex; align-items: center; gap: 8px; }
.cc-flag { width: 18px; height: 12px; border-radius: 2px; background: linear-gradient(90deg, var(--a) 50%, var(--b) 50%); box-shadow: 0 0 0 1px rgba(0,0,0,0.4); }
.cc-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.cc-foot p { margin: 0; color: #dfe7da; font-size: 13px; }
.cc-go { min-width: 180px; font-size: 14px; }
@media (max-height: 520px) {
  .cc-field { margin-bottom: 6px; gap: 4px; }
  .cc-nations { max-height: 140px; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
  .cc-cols { grid-template-columns: 1fr 1.2fr; }
  .cc-foot p { font-size: 12px; }
}
`);
