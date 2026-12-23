// Dental chart: FDI for permanent teeth, Palmer letters (A–E in quadrants 1–4) for primary teeth (stored as FDI 51–85).
// clinical/{patientId} = { teeth: { '16': { w: ['rct','crown'], z: { O:'caries', M:'filling' }, n: 'note' } }, plan: [{ id, t, s, n, p, st }] }
import * as db from './db.js';
import { S, can, audit } from './state.js';
import { $, ico, esc, ar, egp, num, toast, fail, openSheet, closeSheet, sheetHead, EMPTY, sel, inp, area, field, confirmBox } from './ui.js';

let CL = (() => { try { return localStorage.getItem('sc-cl') || 'ar'; } catch (e) { return 'ar'; } })();
export const tc = (a, e) => CL === 'en' ? e : a;
export const clLang = () => CL;
export function langSwitch() { return `<div class="tabs langsw" role="group" aria-label="لغة البيانات السريرية"><button data-cl="ar" aria-pressed="${CL === 'ar'}">العربية</button><button data-cl="en" aria-pressed="${CL === 'en'}">English</button></div>`; }
export function bindLang(root, redraw) { root.querySelectorAll('[data-cl]').forEach(b => b.addEventListener('click', () => { CL = b.dataset.cl; try { localStorage.setItem('sc-cl', CL); } catch (e) {} redraw(); })); }

export const SURF = { O: ['إطباقي/قاطع', 'Occlusal/Incisal'], B: ['شدقي/شفوي', 'Buccal/Labial'], L: ['لساني/حنكي', 'Lingual/Palatal'], M: ['أنسي', 'Mesial'], D: ['وحشي', 'Distal'] };
export const ZCOND = { caries: ['تسوس', 'Caries'], filling: ['حشو', 'Filling'], sealant: ['سد شقوق', 'Sealant'], defective: ['حشو معيب', 'Defective filling'] };
export const WCOND = {
  rct: ['علاج عصب', 'Root canal'], crown: ['تاج', 'Crown'], bridge: ['جسر', 'Bridge'], implant: ['زرعة', 'Implant'], missing: ['مفقود', 'Missing'],
  extract: ['يحتاج خلع', 'For extraction'], fracture: ['كسر', 'Fracture'], mobile: ['متحرك', 'Mobile'], watch: ['متابعة', 'Watch'], unerupted: ['لم يبزغ', 'Unerupted']
};
const ZCOLOR = { caries: 'var(--crit)', filling: 'var(--accent)', sealant: 'var(--info)', defective: 'var(--warn)' };
const BLACK = [['I', ['O']], ['II MO', ['O', 'M']], ['II DO', ['O', 'D']], ['II MOD', ['O', 'M', 'D']], ['III M', ['M']], ['III D', ['D']], ['IV M', ['M', 'O']], ['IV D', ['D', 'O']], ['V', ['B']], ['VI', ['O']]];

const PERM_UP = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const PERM_LO = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const PRIM_UP = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65];
const PRIM_LO = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
export const toothLabel = t => { t = Number(t); return t > 50 ? `${t % 10 ? 'ABCDE'[t % 10 - 1] : ''}${CL === 'en' ? '' : ''}` : String(t); };
export const toothName = t => { t = Number(t); if (t > 50) return `${tc('لبني', 'Primary')} ${'ABCDE'[t % 10 - 1]} (${tc('ربع', 'Q')} ${Math.floor(t / 10) - 4})`; return String(t); };

// one tooth: five-surface diagram; mesial faces the midline
function toothSvg(t, d, big = false) {
  const q = Math.floor(t / 10) % 4 || 4, leftIsMesial = q === 2 || q === 3, upper = q === 1 || q === 2;
  const z = (d && d.z) || {}, w = (d && d.w) || [];
  const c = s => ZCOLOR[z[s]] || 'var(--surface)';
  const top = upper ? 'B' : 'L', bot = upper ? 'L' : 'B', left = leftIsMesial ? 'M' : 'D', right = leftIsMesial ? 'D' : 'M';
  const miss = w.includes('missing') || w.includes('unerupted');
  // on the big drawing every surface is a tap target (data-zs) with its letter on it
  const zp = k => big ? ` data-zs="${k}" class="zp" role="button" aria-label="${esc(tc(...SURF[k]))}"` : '';
  const lab = (k, x, y) => big ? `<text x="${x}" y="${y}" class="zl${z[k] ? ' on' : ''}">${k}</text>` : '';
  return `<svg viewBox="0 0 40 40" class="tsvg${big ? ' big' : ''}" ${big ? '' : 'aria-hidden="true"'}>
    <polygon points="2,2 38,2 28,12 12,12" fill="${c(top)}"${zp(top)}/><polygon points="12,28 28,28 38,38 2,38" fill="${c(bot)}"${zp(bot)}/>
    <polygon points="2,2 12,12 12,28 2,38" fill="${c(left)}"${zp(left)}/><polygon points="38,2 38,38 28,28 28,12" fill="${c(right)}"${zp(right)}/>
    <rect x="12" y="12" width="16" height="16" fill="${c('O')}"${zp('O')}/>
    <g class="ov" fill="none" stroke="var(--muted)" stroke-width="${big ? 0.6 : 1}"><rect x="2" y="2" width="36" height="36"/><rect x="12" y="12" width="16" height="16"/><path d="M2 2l10 10M38 2L28 12M2 38l10-10M38 38L28 28"/></g>
    <g class="ov">${lab(top, 20, 8.6)}${lab(bot, 20, 34.6)}${lab(left, 7, 21.6)}${lab(right, 33, 21.6)}${lab('O', 20, 21.6)}
    ${w.includes('crown') ? '<rect x="1" y="1" width="38" height="38" fill="none" stroke="var(--info)" stroke-width="3"/>' : ''}
    ${w.includes('rct') ? '<path d="M20 30v9" stroke="var(--lv-m)" stroke-width="4"/>' : ''}
    ${w.includes('implant') ? '<path d="M14 33h12M15 36h10" stroke="var(--info)" stroke-width="2"/>' : ''}
    ${miss || w.includes('extract') ? `<path d="M4 4l32 32M36 4L4 36" stroke="${w.includes('extract') ? 'var(--crit)' : 'var(--muted)'}" stroke-width="3"/>` : ''}</g>
  </svg>`;
}
// four quadrants with a vertical midline (right | left) and a horizontal one (upper / lower)
function quad(up, lo, teeth, plan) {
  const h = up.length / 2;
  return `<div class="quad" style="--cols:${h}">
    <div style="grid-area:1/1">${row(up.slice(0, h), teeth, plan)}</div><div style="grid-area:1/3">${row(up.slice(h), teeth, plan)}</div>
    <div class="hline" style="grid-area:2/1/3/4"></div><div class="vline" style="grid-area:1/2/4/3"></div>
    <div style="grid-area:3/1">${row(lo.slice(0, h), teeth, plan)}</div><div style="grid-area:3/3">${row(lo.slice(h), teeth, plan)}</div></div>`;
}
function row(ids, teeth, plan) {
  const planned = new Set(); (plan || []).filter(p => p.st !== 'done').forEach(p => String(p.t || '').split(/[,\s]+/).forEach(x => planned.add(x)));
  return `<div class="teeth" style="--cols:${ids.length}">${ids.map(t => { const d = teeth[t]; const has = d && ((d.w || []).length || Object.keys(d.z || {}).length || d.n);
    return `<button class="tbtn ${has ? 'has' : ''} ${planned.has(String(t)) ? 'planned' : ''}" data-tooth="${t}" title="${esc(toothName(t))}">${toothSvg(t, d)}<span>${toothLabel(t)}</span></button>`; }).join('')}</div>`;
}
export function dentFor(patient, choice) {
  if (choice && choice !== 'auto') return choice;
  const age = patient && patient.dob ? Math.floor((Date.now() - new Date(patient.dob)) / 31557600000) : null;
  return age == null ? 'perm' : age < 6 ? 'prim' : age < 13 ? 'mixed' : 'perm';
}

let dentChoice = 'auto';
export function chartHtml(clin, patient) {
  const teeth = (clin && clin.teeth) || {}, plan = (clin && clin.plan) || [], dent = dentFor(patient, dentChoice);
  const perm = `<div class="chartq"><div class="eyebrow">${tc('الأسنان الدائمة (FDI)', 'Permanent (FDI)')}</div>${quad(PERM_UP, PERM_LO, teeth, plan)}</div>`;
  const prim = `<div class="chartq prim"><div class="eyebrow">${tc('الأسنان اللبنية (Palmer)', 'Primary (Palmer)')}</div>${quad(PRIM_UP, PRIM_LO, teeth, plan)}</div>`;
  return `<div class="btns"><div class="tabs" role="group" aria-label="${tc('نوع الأسنان', 'Dentition')}">${[['auto', tc('حسب العمر', 'By age')], ['perm', tc('الدائمة', 'Permanent')], ['prim', tc('اللبنية', 'Primary')], ['mixed', tc('المختلطة', 'Mixed')]].map(d => `<button data-dent="${d[0]}" aria-pressed="${dentChoice === d[0]}">${d[1]}</button>`).join('')}</div></div>
    <div class="chart-wrap" dir="ltr"><div class="chart-side"><span>${tc('يمين المريض', "Patient's right")}</span><span>${tc('يسار المريض', "Patient's left")}</span></div>${dent === 'prim' ? prim : dent === 'mixed' ? perm + prim : perm}</div>
    <div class="legend">${Object.entries(ZCOND).map(([k, v]) => `<span><i class="sw" style="background:${ZCOLOR[k]}"></i>${tc(...v)}</span>`).join('')}<span><i class="sw" style="border:3px solid var(--info)"></i>${tc('تاج', 'Crown')}</span><span><i class="sw" style="background:var(--lv-m)"></i>${tc('علاج عصب', 'RCT')}</span><span><i class="sw planned-sw"></i>${tc('في الخطة', 'Planned')}</span></div>`;
}
export function bindChart(root, pid, getClin, getPatient, redraw) {
  root.querySelectorAll('[data-dent]').forEach(b => b.addEventListener('click', () => { dentChoice = b.dataset.dent; redraw(); }));
  root.querySelectorAll('[data-tooth]').forEach(b => b.addEventListener('click', () => openTooth(pid, +b.dataset.tooth, getClin(), getPatient())));
}

// ---------- one tooth ----------
function openTooth(pid, t, clin, patient) {
  const ed = can('clin');
  const cur = JSON.parse(JSON.stringify(((clin && clin.teeth) || {})[t] || { w: [], z: {}, n: '' }));
  cur.w = cur.w || []; cur.z = cur.z || {};
  let cond = (() => { try { return localStorage.getItem('sc-zcond') ?? 'filling'; } catch (e) { return 'filling'; } })();
  const draw = () => {
    openSheet(`${sheetHead(`${tc('السن', 'Tooth')} ${esc(toothName(t))}`, 'tooth')}
      <div dir="${CL === 'en' ? 'ltr' : 'rtl'}" lang="${CL}" class="col">
      ${ed ? '' : `<p class="banner info">${tc('للعرض فقط: التعديل للطبيب.', 'View only: doctors edit the chart.')}</p>`}
      <div class="tooth-edit"><div class="big-tooth" dir="ltr" id="bigt">${toothSvg(t, cur, ed)}<p class="status">${ed ? tc('اضغط على السطح نفسه لتعليمه، واضغط مرة ثانية لمسحه.', 'Tap a surface to mark it; tap again to clear.') : ''}</p></div>
        <div class="col"><div class="eyebrow">${tc('الحالة التي ستُطبق على السطح', 'Condition to apply')}</div>
          <div class="filters" id="zc">${Object.entries(ZCOND).map(([k, v]) => `<button data-zc="${k}" aria-pressed="${cond === k}" ${ed ? '' : 'disabled'}>${tc(...v)}</button>`).join('')}<button data-zc="" aria-pressed="${cond === ''}" ${ed ? '' : 'disabled'}>${tc('سليم (مسح)', 'Sound (clear)')}</button></div>
          <div class="eyebrow">${tc('الأسطح', 'Surfaces')}</div>
          <div class="filters" id="zs">${Object.entries(SURF).map(([k, v]) => `<button data-zs="${k}" ${ed ? '' : 'disabled'} aria-pressed="${!!cur.z[k]}">${k} · ${tc(...v)}${cur.z[k] ? ' — ' + tc(...ZCOND[cur.z[k]]) : ''}</button>`).join('')}</div>
          <div class="eyebrow">${tc('تصنيف Black السريع', "Black's class")}</div>
          <div class="filters" id="bk">${BLACK.map(([n], i) => `<button data-bk="${i}" ${ed ? '' : 'disabled'}>${n}</button>`).join('')}</div>
        </div></div>
      <div class="eyebrow">${tc('حالة السن كله', 'Whole tooth')}</div>
      <div class="filters" id="wc">${Object.entries(WCOND).map(([k, v]) => `<button data-wc="${k}" aria-pressed="${cur.w.includes(k)}" ${ed ? '' : 'disabled'}>${tc(...v)}</button>`).join('')}</div>
      ${field('tn', tc('ملاحظات السن', 'Tooth notes'), area('tn', cur.n || '', ed ? '' : 'disabled'))}
      ${ed ? `<div class="panel"><div class="ph"><h3>${tc('إضافة علاج لخطة العلاج', 'Add to treatment plan')}</h3></div>
        <div class="field-row">${sel('psvc', [['', tc('— اختر الخدمة —', '— choose service —')], ...S.services.map(s => [s.id, `${s.name} · ${ar(s.price || 0)}`])], '')}<button class="btn" id="padd">${ico('plus')} ${tc('أضف للخطة', 'Add')}</button></div>
        ${S.services.length ? '' : `<p class="status">${tc('أضف الخدمات وأسعارها من الإعدادات أولًا.', 'Add services and prices in Settings first.')}</p>`}</div>` : ''}
      <div class="btns">${ed ? `<button class="btn primary" id="tsave">${tc('حفظ', 'Save')}</button>` : ''}<button class="btn" data-close>${tc('إغلاق', 'Close')}</button></div></div>`, { narrow: true, label: 'tooth' });
    if (!ed) return;
    const keepNote = () => { cur.n = $('tn').value; };
    $('zc').addEventListener('click', e => { const b = e.target.closest('[data-zc]'); if (b) { keepNote(); cond = b.dataset.zc; try { localStorage.setItem('sc-zcond', cond); } catch (er) {} draw(); } });
    $('bigt').addEventListener('click', e => { const b = e.target.closest('[data-zs]'); if (!b) return; keepNote(); const k = b.dataset.zs; if (!cond || cur.z[k] === cond) delete cur.z[k]; else cur.z[k] = cond; draw(); });
    $('zs').addEventListener('click', e => { const b = e.target.closest('[data-zs]'); if (!b) return; keepNote(); const k = b.dataset.zs; if (!cond || cur.z[k] === cond) delete cur.z[k]; else cur.z[k] = cond; draw(); });
    $('bk').addEventListener('click', e => { const b = e.target.closest('[data-bk]'); if (!b) return; keepNote(); BLACK[+b.dataset.bk][1].forEach(k => { if (cond) cur.z[k] = cond; else delete cur.z[k]; }); draw(); });
    $('wc').addEventListener('click', e => { const b = e.target.closest('[data-wc]'); if (!b) return; keepNote(); const k = b.dataset.wc; cur.w = cur.w.includes(k) ? cur.w.filter(x => x !== k) : [...cur.w, k]; draw(); });
    $('tsave').addEventListener('click', async () => {
      keepNote();
      const empty = !cur.w.length && !Object.keys(cur.z).length && !cur.n.trim();
      try { await saveClin(pid, clin, { ['teeth.' + t]: empty ? db.DELETE : cur }); closeSheet(); toast(tc('تم الحفظ.', 'Saved.')); } catch (e) { fail(e); }
    });
    $('padd').addEventListener('click', async () => {
      const s = S.services.find(x => x.id === $('psvc').value); if (!s) return toast(tc('اختر الخدمة.', 'Choose a service.'), 'bad');
      keepNote();
      const plan = [...((clin && clin.plan) || []), { id: Date.now().toString(36), t: String(t), s: s.id, n: s.name, p: Number(s.price) || 0, st: 'planned', at: Date.now() }];
      try { await saveClin(pid, clin, { plan }); clin = { ...(clin || {}), plan }; toast(tc('أُضيف للخطة.', 'Added to plan.')); } catch (e) { fail(e); }
    });
  };
  draw();
}
export async function saveClin(pid, clin, data) {
  if (clin) return db.update('clinical/' + pid, data);
  // first write: turn dot paths into a nested document
  const doc = { teeth: {}, plan: [] };
  Object.entries(data).forEach(([k, v]) => { if (v === db.DELETE) return; const ks = k.split('.'); if (ks.length === 2) doc[ks[0]][ks[1]] = v; else doc[k] = v; });
  return db.set('clinical/' + pid, { ...doc, createdBy: db.DB.email, createdAt: Date.now() });
}

// ---------- treatment plan ----------
export function planHtml(clin) {
  const plan = ((clin && clin.plan) || []);
  const open = plan.filter(p => p.st !== 'done'), done = plan.filter(p => p.st === 'done');
  const total = open.reduce((s, p) => s + (Number(p.p) || 0), 0);
  const li = p => `<li><div class="rt"><b>${esc(p.n)}</b><span>${tc('السن', 'Tooth')} ${esc(p.t ? String(p.t).split(',').map(toothLabel).join('، ') : '—')}</span></div><div class="rr"><b class="num">${egp(p.p)}</b>${p.st === 'done' ? `<span class="pill ok">${tc('تم', 'Done')}</span>` : can('clin') ? `<button class="x" data-pdel="${p.id}" aria-label="${tc('حذف', 'Delete')}">${ico('close')}</button>` : ''}</div></li>`;
  return `<section class="panel"><div class="ph"><h3>${tc('خطة العلاج', 'Treatment plan')}</h3><b class="num">${tc('المتبقي', 'Remaining')}: ${egp(total)}</b></div>
    ${open.length ? `<ul class="rows">${open.map(li).join('')}</ul>` : EMPTY(tc('لا توجد علاجات مخططة. اضغط على السن لإضافة علاج.', 'No planned treatment. Tap a tooth to add one.'))}
    ${done.length ? `<details><summary class="status">${tc('ما تم تنفيذه', 'Completed')} (${ar(done.length)})</summary><ul class="rows">${done.map(li).join('')}</ul></details>` : ''}</section>`;
}
export function bindPlan(root, pid, getClin) {
  root.querySelectorAll('[data-pdel]').forEach(b => b.addEventListener('click', async () => {
    if (!(await confirmBox(tc('حذف هذا العلاج من الخطة؟', 'Remove from plan?'), tc('حذف', 'Remove')))) return;
    const clin = getClin(); try { await db.update('clinical/' + pid, { plan: clin.plan.filter(p => p.id !== b.dataset.pdel) }); } catch (e) { fail(e); }
  }));
}
