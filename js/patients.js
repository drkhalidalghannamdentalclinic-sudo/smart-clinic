// بيانات المرضى: list/search, patient file (info, chart + plan, visits, prescriptions, account, X-ray links).
import * as db from './db.js';
import { S, can, on, NAV, audit, doctors, userName } from './state.js';
import { $, ico, esc, ar, egp, num, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, norm, wa, today, fmtDate, fmtShort, ageFrom, confirmBox, KP, TB } from './ui.js';
import { chartHtml, bindChart, planHtml, bindPlan, langSwitch, bindLang, tc, toothLabel, clLang } from './chart.js';
import { deductOps } from './stock.js';

export const MED = { dm: 'سكر', htn: 'ضغط', heart: 'قلب', anticoag: 'مسيّل للدم', allergy: 'حساسية', preg: 'حمل', asthma: 'ربو', liver: 'كبد', kidney: 'كلى', hep: 'فيروس كبدي' };
export const SOURCES = ['', 'معرفة/ترشيح', 'فيسبوك', 'إنستجرام', 'جوجل', 'لافتة العيادة', 'تأمين', 'أخرى'];

// ---------- search keys: every prefix (2+ letters) of each word of the name, plus phone prefixes ----------
export function searchKeys(p) {
  const out = new Set();
  norm(p.name).split(/\s+/).filter(Boolean).forEach(w => { for (let i = 1; i <= Math.min(w.length, 12); i++) out.add(w.slice(0, i)); });
  [p.phone, p.phone2].filter(Boolean).forEach(ph => { const d = String(ph).replace(/\D/g, ''); for (let i = 3; i <= d.length; i++) out.add(d.slice(0, i)); });
  if (p.fileNo) out.add(String(p.fileNo));
  return [...out];
}
export async function searchPatients(q, limit = 20) {
  const toks = norm(q).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  const digits = q.replace(/\D/g, '');
  const first = /^\d+$/.test(toks[0]) ? toks[0] : toks[0].slice(0, 12);
  const rows = await db.query('patients', { where: [['sk', 'array-contains', first]], limit: 60 });
  return rows.filter(p => toks.every(t => (p.sk || []).includes(t.slice(0, 12)) || (digits && String(p.phone || '').includes(digits)))).slice(0, limit);
}
const age = p => { const a = ageFrom(p.dob); return a == null ? '' : ar(a) + ' سنة'; };
const medPills = p => Object.keys(MED).filter(k => (p.med || {})[k]).map(k => PL(MED[k], 'crit')).join('') + (p.allergyText ? PL('حساسية: ' + esc(p.allergyText), 'crit') : '');

// ---------- patient form ----------
export function openPatientForm(p, onSaved) {
  const isNew = !p || !p.id; p = p || {};
  if (!can('pat')) return toast('ليس لديك صلاحية تعديل بيانات المرضى.', 'bad');
  openSheet(`${sheetHead(isNew ? 'مريض جديد' : 'تعديل بيانات المريض', 'file')}
    <div class="grid2">${field('pn', 'الاسم بالكامل *', inp('pn', p.name || '', 'autocomplete="off"'))}${field('pp', 'رقم الموبايل (واتساب)', inp('pp', p.phone || '', 'dir="ltr" inputmode="tel"'))}
    ${field('pp2', 'رقم آخر', inp('pp2', p.phone2 || '', 'dir="ltr" inputmode="tel"'))}${field('pg', 'النوع', sel('pg', [['', '—'], ['m', 'ذكر'], ['f', 'أنثى']], p.gender || ''))}
    ${field('pd', 'تاريخ الميلاد', inp('pd', p.dob || '', 'type="date"'))}${field('pa', 'أو العمر بالسنوات', inp('pa', '', 'inputmode="numeric" placeholder="مثال: 35"'))}
    ${field('pf', 'رقم الملف (اختياري)', inp('pf', p.fileNo || ''))}${field('ps', 'عرفنا عن طريق', sel('ps', SOURCES.map(s => [s, s || '—']), p.source || ''))}
    ${field('pad', 'العنوان', inp('pad', p.address || ''))}${field('pj', 'المهنة', inp('pj', p.job || ''))}</div>
    <div class="panel"><div class="ph"><h3>التاريخ المرضي</h3></div><div class="days">${Object.entries(MED).map(([k, v]) => `<label><input type="checkbox" data-med="${k}" ${(p.med || {})[k] ? 'checked' : ''}> ${v}</label>`).join('')}</div>
    ${field('pal', 'الحساسية من (أدوية/بنج…)', inp('pal', p.allergyText || ''))}${field('pmd', 'أدوية يتناولها', inp('pmd', p.meds || ''))}</div>
    ${field('pno', 'ملاحظات', area('pno', p.notes || ''))}
    <div class="err" id="perr" role="alert"></div>
    <div class="btns"><button class="btn primary" id="psave">حفظ</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true, label: 'بيانات المريض' });
  $('psave').addEventListener('click', async () => {
    const name = $('pn').value.trim().replace(/\s+/g, ' ');
    if (!name) { $('perr').textContent = 'اكتب اسم المريض.'; return; }
    let dob = $('pd').value; const a = num($('pa').value); if (!dob && a > 0 && a < 120) dob = `${new Date().getFullYear() - Math.round(a)}-07-01`;
    const med = {}; document.querySelectorAll('[data-med]').forEach(c => { if (c.checked) med[c.dataset.med] = true; });
    const d = { name, phone: $('pp').value.trim(), phone2: $('pp2').value.trim(), gender: $('pg').value, dob, fileNo: $('pf').value.trim(), source: $('ps').value, address: $('pad').value.trim(), job: $('pj').value.trim(), med, allergyText: $('pal').value.trim(), meds: $('pmd').value.trim(), notes: $('pno').value.trim() };
    d.sk = searchKeys(d);
    try {
      if (isNew && d.phone) {
        const dup = await db.query('patients', { where: [['phone', '==', d.phone]], limit: 3 });
        if (dup.length && !(await confirmBox(`يوجد مريض بنفس الرقم: «${esc(dup[0].name)}». هل تريد إضافة مريض جديد رغم ذلك؟`, 'إضافة'))) { NAV.openPatient(dup[0].id); return; }
        openPatientForm.reopen = null;
      }
      let id = p.id;
      if (isNew) { id = await db.add('patients', { ...d, bal: 0, due: 0, paid: 0 }); audit('مريض جديد: ' + name, id); }
      else await db.update('patients/' + id, d);
      closeSheet(); toast('تم الحفظ.');
      if (onSaved) onSaved({ id, ...p, ...d }); else if (isNew) NAV.openPatient(id);
    } catch (e) { fail(e); }
  });
}

// ---------- patient picker used by booking / payments ----------
export function patientPicker(box, onPick, { allowNew = true } = {}) {
  box.innerHTML = `<label class="search" for="ppq">${ico('search')}<input id="ppq" type="search" placeholder="اكتب اسم المريض أو رقمه" autocomplete="off"></label><div id="ppr" class="pick-res"></div>`;
  let seq = 0, picked = null;
  const run = async () => {
    const q = $('ppq').value.trim(), my = ++seq;
    if (q.length < 2) { $('ppr').innerHTML = ''; return; }
    const rows = await searchPatients(q, 8).catch(() => []);
    if (my !== seq) return;
    $('ppr').innerHTML = rows.map(p => `<button type="button" class="pick" data-pk="${p.id}"><b>${esc(p.name)}</b><span dir="ltr">${esc(p.phone || '')}</span></button>`).join('') + (allowNew ? `<button type="button" class="pick new" data-pnew="1">${ico('plus')} مريض جديد باسم «${esc(q)}»</button>` : '') || EMPTY('لا توجد نتائج');
    $('ppr').onclick = e => {
      const b = e.target.closest('[data-pk]'); if (b) { picked = rows.find(r => r.id === b.dataset.pk); onPick(picked); show(); return; }
      if (e.target.closest('[data-pnew]')) { picked = { id: null, name: q, phone: /^\d+$/.test(q.replace(/\s/g, '')) ? q : '' }; onPick(picked); show(); }
    };
  };
  const show = () => { box.innerHTML = `<div class="picked"><b>${esc(picked.name)}</b>${picked.id ? '' : ' <span class="pill info">جديد</span>'}<button type="button" class="linkbtn" id="ppch">تغيير</button></div>`; $('ppch').addEventListener('click', () => { onPick(null); patientPicker(box, onPick, { allowNew }); }); };
  $('ppq').addEventListener('input', run);
  return { set(p) { picked = p; onPick(p); show(); } };
}
// create the patient record on the fly when booking/collecting for a new name
export async function ensurePatient(p, phone) {
  if (p.id) return p;
  const d = { name: p.name.trim(), phone: (phone || p.phone || '').trim(), med: {}, bal: 0, due: 0, paid: 0 };
  d.sk = searchKeys(d);
  const id = await db.add('patients', d); return { id, ...d };
}

// ---------- list ----------
export function mountList(el, ctx) {
  el.innerHTML = `<section class="panel"><div class="ph"><h3>المرضى</h3>${can('pat') ? `<button class="btn primary" id="padd">${ico('plus')} مريض جديد</button>` : ''}</div>
    <label class="search" for="plq">${ico('search')}<input id="plq" type="search" placeholder="ابحث بالاسم أو رقم الموبايل أو رقم الملف" autocomplete="off"></label>
    <div id="plist"></div></section>`;
  if ($('padd')) $('padd').addEventListener('click', () => openPatientForm(null));
  const render = (rows, title) => {
    $('plist').innerHTML = `<p class="eyebrow">${title}</p>` + (rows.length ? `<ul class="rows">${rows.map(p => `<li><button class="rt" data-p="${p.id}" style="all:unset;cursor:pointer;display:flex;flex-direction:column;flex:1;min-width:0"><b>${esc(p.name)}</b><span>${[p.phone ? `<span dir="ltr">${esc(p.phone)}</span>` : '', age(p), p.lastVisit ? 'آخر زيارة ' + fmtShort(p.lastVisit) : ''].filter(Boolean).join(' · ')}</span></button><div class="rr">${medPills(p)}${(p.bal || 0) > 0 && (can('cash') || can('fin')) ? PL('عليه ' + egp(p.bal), 'warn') : ''}</div></li>`).join('')}</ul>` : EMPTY('لا يوجد مرضى بعد. اضغط «مريض جديد».'));
  };
  let seq = 0;
  const recent = () => ctx.sub(db.watch('patients', { orderBy: ['updatedAt', 'desc'], limit: 25 }, rows => { if (!$('plq') || !$('plq').value.trim()) render(rows, 'آخر المرضى'); }));
  recent();
  $('plq').addEventListener('input', async () => {
    const q = $('plq').value.trim(), my = ++seq;
    if (q.length < 2) { const rows = await db.query('patients', { orderBy: ['updatedAt', 'desc'], limit: 25 }); if (my === seq) render(rows, 'آخر المرضى'); return; }
    const rows = await searchPatients(q, 30).catch(e => { fail(e); return []; });
    if (my === seq) render(rows, `نتائج البحث (${ar(rows.length)})`);
  });
  $('plist').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) NAV.openPatient(b.dataset.p); });
}

// ---------- patient file ----------
const RECENT_KEY = 'sc-recent-patients';
const pushRecent = (id, name) => { try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter(x => x.id !== id); r.unshift({ id, name }); localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 10))); } catch (e) {} };
let FSEC = 'info';
export function mountFile(el, ctx) {
  const pid = ctx.arg;
  if (!pid) {
    let r = []; try { r = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) {}
    el.innerHTML = P('ملف المريض', `<p class="status">افتح ملف مريض من القائمة أو من البحث في الأعلى.</p>${r.length ? `<p class="eyebrow">فُتحت مؤخرًا على هذا الجهاز</p><div class="chips">${r.map(x => `<button class="btn sm" data-p="${x.id}">${esc(x.name)}</button>`).join('')}</div>` : ''}`);
    el.addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) NAV.openPatient(b.dataset.p); });
    return;
  }
  let p = null, clin = null, visits = [], rxs = [], pays = [];
  const SECS = [['info', 'البيانات', 'Info'], ['chart', 'مخطط الأسنان والخطة', 'Chart & plan'], ['visits', 'الزيارات', 'Visits'], ['rx', 'الروشتات', 'Prescriptions'], ['acct', 'الحساب', 'Account', () => can('cash') || can('fin')], ['img', 'الأشعة والصور', 'X-rays & photos']];
  const draw = () => {
    if (p === null) { el.innerHTML = EMPTY('جارٍ التحميل…'); return; }
    if (!p) { el.innerHTML = EMPTY('هذا المريض غير موجود.'); return; }
    const secs = SECS.filter(s => !s[3] || s[3]());
    if (!secs.find(s => s[0] === FSEC)) FSEC = 'info';
    const clinical = ['chart', 'visits', 'rx'].includes(FSEC);
    const appt = can('appt'), cash = can('cash'), clinW = can('clin');
    el.innerHTML = `<section class="panel phead"><div class="now"><div class="rt"><span class="eyebrow">ملف المريض${p.fileNo ? ' · رقم ' + esc(p.fileNo) : ''}</span><b class="big">${esc(p.name)}</b>
      <span>${[age(p), p.gender === 'm' ? 'ذكر' : p.gender === 'f' ? 'أنثى' : '', p.phone ? `<span dir="ltr">${esc(p.phone)}</span>` : '', p.lastVisit ? 'آخر زيارة ' + fmtShort(p.lastVisit) : 'لم يزر بعد'].filter(Boolean).join(' · ')}</span>
      <div class="chips">${medPills(p) || '<span class="pill ok">لا أمراض مسجلة</span>'}${(cash || can('fin')) ? ((p.bal || 0) > 0 ? PL('عليه ' + egp(p.bal), 'warn') : (p.bal || 0) < 0 ? PL('له ' + egp(-p.bal), 'info') : PL('لا مستحقات', 'ok')) : ''}</div></div>
      <div class="btns">${p.phone ? `<a class="btn sm" href="tel:${esc(p.phone)}">اتصال</a><a class="btn sm" target="_blank" rel="noopener" href="${wa(p.phone)}">واتساب</a>` : ''}
        ${appt ? '<button class="btn sm" id="fbook">حجز موعد</button>' : ''}${clinW ? '<button class="btn sm primary" id="fvisit">زيارة جديدة</button><button class="btn sm" id="frx">روشتة</button>' : ''}${cash ? '<button class="btn sm" id="fpay">تحصيل</button>' : ''}</div></div></section>
      <div class="btns"><div class="tabs" id="fsec">${secs.map(s => `<button data-fs="${s[0]}" aria-pressed="${s[0] === FSEC}">${clinical && clLang() === 'en' ? s[2] : s[1]}</button>`).join('')}</div>${clinical ? langSwitch() : ''}</div>
      <div id="fbody" class="col" ${clinical ? `dir="${clLang() === 'en' ? 'ltr' : 'rtl'}" lang="${clLang()}"` : ''}></div>`;
    $('fsec').addEventListener('click', e => { const b = e.target.closest('[data-fs]'); if (b) { FSEC = b.dataset.fs; draw(); } });
    if (clinical) bindLang(el, draw);
    if ($('fbook')) $('fbook').addEventListener('click', async () => (await import('./appointments.js')).openBooking({ patient: p }));
    if ($('fpay')) $('fpay').addEventListener('click', async () => (await import('./finance.js')).openPayment({ patient: p }));
    if ($('fvisit')) $('fvisit').addEventListener('click', () => openVisit(p, clin, null));
    if ($('frx')) $('frx').addEventListener('click', () => openRx(p));
    const body = $('fbody');
    if (FSEC === 'info') body.innerHTML = infoHtml(p), bindInfo(body, p);
    if (FSEC === 'chart') { body.innerHTML = `<section class="panel">${chartHtml(clin, p)}</section>${planHtml(clin)}`; bindChart(body, pid, () => clin, () => p, draw); bindPlan(body, pid, () => clin); }
    if (FSEC === 'visits') body.innerHTML = visitsHtml(visits), bindVisits(body, p, () => clin, visits);
    if (FSEC === 'rx') body.innerHTML = rxHtml(rxs), body.onclick = e => { const b = e.target.closest('[data-rxp]'); if (b) printRx(p, rxs.find(r => r.id === b.dataset.rxp)); };
    if (FSEC === 'acct') body.innerHTML = acctHtml(p, visits, pays);
    if (FSEC === 'img') body.innerHTML = imgHtml(p), bindImg(body, p);
  };
  ctx.sub(db.watchDoc('patients/' + pid, d => { const first = p === null; p = d || false; if (d && first) pushRecent(pid, d.name); draw(); }));
  ctx.sub(db.watchDoc('clinical/' + pid, d => { clin = d; if (['chart'].includes(FSEC)) draw(); }));
  ctx.sub(db.watch('visits', { where: [['patientId', '==', pid]] }, r => { visits = r.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0)); if (['visits', 'acct'].includes(FSEC)) draw(); }));
  ctx.sub(db.watch('prescriptions', { where: [['patientId', '==', pid]] }, r => { rxs = r.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); if (FSEC === 'rx') draw(); }));
  if (can('cash') || can('fin')) ctx.sub(db.watch('payments', { where: [['patientId', '==', pid]] }, r => { pays = r.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); if (FSEC === 'acct') draw(); }, () => {}));
  draw();
}

function infoHtml(p) {
  const r = (k, v) => v ? `<li><div class="rt"><span>${k}</span><b>${v}</b></div></li>` : '';
  return `<div class="grid2">${P('البيانات الأساسية', `<ul class="rows">${r('الاسم', esc(p.name))}${r('الموبايل', p.phone ? `<span dir="ltr">${esc(p.phone)}</span>` : '')}${r('رقم آخر', p.phone2 ? `<span dir="ltr">${esc(p.phone2)}</span>` : '')}${r('تاريخ الميلاد', p.dob ? esc(p.dob) + ' (' + age(p) + ')' : '')}${r('العنوان', esc(p.address || ''))}${r('المهنة', esc(p.job || ''))}${r('عرفنا عن طريق', esc(p.source || ''))}${r('أُضيف', p.createdAt ? new Date(p.createdAt).toLocaleDateString('ar-EG') + ' بواسطة ' + esc(userName(p.createdBy)) : '')}</ul>`, can('pat') ? '<button class="btn sm" id="pedit">تعديل</button>' : '')}
    ${P('التاريخ المرضي', `<div class="chips">${medPills(p) || '<span class="pill ok">لا أمراض مسجلة</span>'}</div><ul class="rows">${r('أدوية يتناولها', esc(p.meds || ''))}${r('ملاحظات', esc(p.notes || ''))}</ul>`)}</div>`;
}
function bindInfo(root, p) { const b = root.querySelector('#pedit'); if (b) b.addEventListener('click', () => openPatientForm(p)); }

// ---------- visits ----------
function visitsHtml(visits) {
  if (!visits.length) return P(tc('الزيارات', 'Visits'), EMPTY(tc('لا توجد زيارات بعد.', 'No visits yet.')));
  return visits.map(v => P(`${fmtDate(v.date)} · ${esc(userName(v.doctor))} ${v.closed ? `<span class="pill ok">${tc('منتهية', 'Closed')}</span>` : `<span class="pill warn">${tc('مفتوحة', 'Open')}</span>`}`,
    `${(v.items || []).length ? TB([tc('الإجراء', 'Procedure'), tc('السن', 'Tooth'), tc('السعر', 'Price')], v.items.map(i => [esc(i.n), esc(i.t ? String(i.t).split(',').map(toothLabel).join('، ') : '—'), egp((i.p || 0) * (i.q || 1))])) : ''}
     ${v.notes ? `<p>${esc(v.notes)}</p>` : ''}<p class="num"><b>${tc('الإجمالي', 'Total')}: ${egp(v.total)}</b>${v.discount ? ` · ${tc('خصم', 'Discount')} ${egp(v.discount)}` : ''}</p>`,
    (!v.closed && can('clin')) || (v.closed && S.me.role === 'o') ? `<button class="btn sm" data-ve="${v.id}">${tc('تعديل', 'Edit')}</button>` : '')).join('');
}
function bindVisits(root, p, getClin, visits) { root.onclick = e => { const b = e.target.closest('[data-ve]'); if (b) openVisit(p, getClin(), visits.find(v => v.id === b.dataset.ve)); }; }

export function openVisit(p, clin, visit, apptId) {
  if (!can('clin')) return toast('الكشف للطبيب فقط.', 'bad');
  const isNew = !visit; visit = visit || { date: today(), doctor: (S.me.role === 'd' || S.me.doctor) ? S.me.id : (doctors()[0] || {}).id || S.me.id, items: [], discount: 0, notes: '' };
  let items = (visit.items || []).map(x => ({ ...x }));
  const plan = ((clin && clin.plan) || []).filter(x => x.st !== 'done');
  const wasClosed = !!visit.closed;
  const draw = () => {
    const total = items.reduce((s, i) => s + (Number(i.p) || 0) * (Number(i.q) || 1), 0);
    openSheet(`${sheetHead(`${isNew ? tc('زيارة جديدة', 'New visit') : tc('تعديل الزيارة', 'Edit visit')} · ${esc(p.name)}`, 'tooth')}
      <div class="col" dir="${clLang() === 'en' ? 'ltr' : 'rtl'}">
      <div class="grid2">${field('vd', tc('التاريخ', 'Date'), inp('vd', visit.date, 'type="date"'))}${field('vdoc', tc('الطبيب', 'Doctor'), sel('vdoc', doctors().map(d => [d.id, d.name]), visit.doctor))}</div>
      ${plan.length ? `<div class="panel"><div class="ph"><h3>${tc('من خطة العلاج', 'From treatment plan')}</h3></div><div class="chips">${plan.map(x => `<button class="btn sm" data-plan="${x.id}" ${items.some(i => i.planId === x.id) ? 'disabled' : ''}>${esc(x.n)} · ${esc(String(x.t || '').split(',').map(toothLabel).join('، '))}</button>`).join('')}</div></div>` : ''}
      <div class="panel"><div class="ph"><h3>${tc('ما تم في الزيارة', 'Procedures done')}</h3></div>
        <div class="col" id="vitems">${items.map((i, k) => `<div class="field-row vline"><input class="inp" data-in="${k}" value="${esc(i.n)}" aria-label="الإجراء"><input class="inp" data-it="${k}" value="${esc(i.t || '')}" placeholder="${tc('السن', 'Tooth')}" style="max-width:90px" dir="ltr"><input class="inp" data-ip="${k}" value="${i.p}" inputmode="decimal" style="max-width:110px" aria-label="السعر"><button class="x" data-ix="${k}" aria-label="حذف">${ico('close')}</button></div>`).join('') || `<p class="status">${tc('أضف الإجراءات من القائمة.', 'Add procedures from the list.')}</p>`}</div>
        <div class="field-row">${sel('vsvc', [['', tc('— خدمة من قائمة الأسعار —', '— service from price list —')], ...S.services.map(s => [s.id, `${s.name} · ${ar(s.price || 0)}`]), ['__free', tc('إجراء آخر (اكتب يدويًا)', 'Other (type it)')]], '')}<button class="btn" id="vadd">${ico('plus')} ${tc('أضف', 'Add')}</button></div></div>
      <div class="grid2">${field('vdis', tc('خصم (ج.م)', 'Discount (EGP)'), inp('vdis', visit.discount || '', 'inputmode="decimal"'))}<div class="kpi"><span class="k">${tc('الإجمالي بعد الخصم', 'Total after discount')}</span><b class="v" id="vtot">${egp(total - (Number(visit.discount) || 0))}</b></div></div>
      ${field('vn', tc('ملاحظات الكشف', 'Visit notes'), area('vn', visit.notes || ''))}
      <p class="status">${tc('«إنهاء الزيارة» يضيف المبلغ لحساب المريض ويخصم الخامات من المخزن. بعدها التعديل للمالك فقط.', '"Close visit" charges the patient and deducts materials from stock. After that only the owner can edit.')}</p>
      <div class="btns"><button class="btn primary" id="vclose">${wasClosed ? tc('حفظ التعديل', 'Save changes') : tc('إنهاء الزيارة', 'Close visit')}</button>${wasClosed ? '' : `<button class="btn" id="vdraft">${tc('حفظ كمسودة', 'Save draft')}</button>`}<button class="btn" data-close>${tc('إلغاء', 'Cancel')}</button></div></div>`, { label: 'زيارة' });
    const sync = () => { document.querySelectorAll('[data-in]').forEach(x => { items[+x.dataset.in].n = x.value; }); document.querySelectorAll('[data-it]').forEach(x => { items[+x.dataset.it].t = x.value.trim(); }); document.querySelectorAll('[data-ip]').forEach(x => { items[+x.dataset.ip].p = num(x.value); }); visit.date = $('vd').value; visit.doctor = $('vdoc').value; visit.discount = num($('vdis').value); visit.notes = $('vn').value; };
    $('vadd').addEventListener('click', () => { sync(); const v = $('vsvc').value; if (!v) return; if (v === '__free') items.push({ n: '', t: '', p: 0, q: 1 }); else { const s = S.services.find(x => x.id === v); items.push({ s: s.id, n: s.name, t: '', p: Number(s.price) || 0, q: 1 }); } draw(); });
    document.querySelectorAll('[data-plan]').forEach(b => b.addEventListener('click', () => { sync(); const x = plan.find(y => y.id === b.dataset.plan); items.push({ s: x.s, n: x.n, t: x.t, p: x.p, q: 1, planId: x.id }); draw(); }));
    $('vitems').addEventListener('click', e => { const x = e.target.closest('[data-ix]'); if (x) { sync(); items.splice(+x.dataset.ix, 1); draw(); } });
    $('vitems').addEventListener('input', () => { sync(); const t = items.reduce((s, i) => s + (Number(i.p) || 0) * (Number(i.q) || 1), 0); $('vtot').textContent = egp(t - (Number(visit.discount) || 0)); });
    $('vdis').addEventListener('input', () => { sync(); const t = items.reduce((s, i) => s + (Number(i.p) || 0) * (Number(i.q) || 1), 0); $('vtot').textContent = egp(t - (Number(visit.discount) || 0)); });
    const save = async close => {
      sync(); items = items.filter(i => i.n.trim());
      if (close && !items.length && !visit.notes.trim()) return toast(tc('أضف إجراءً أو ملاحظة.', 'Add a procedure or a note.'), 'bad');
      const total = Math.max(0, items.reduce((s, i) => s + (Number(i.p) || 0) * (Number(i.q) || 1), 0) - (Number(visit.discount) || 0));
      const id = visit.id || db.newDocId();
      const data = { patientId: p.id, patientName: p.name, date: visit.date, month: visit.date.slice(0, 7), doctor: visit.doctor, items, discount: Number(visit.discount) || 0, total, notes: visit.notes.trim(), closed: close || wasClosed };
      if (apptId) data.apptId = apptId;
      const ops = [{ op: 'set', path: 'visits/' + id, data: isNew ? { ...data, createdBy: db.DB.email, createdAt: Date.now() } : { ...visit, ...data } }];
      try {
        if (close && !wasClosed) {
          ops.push({ op: 'update', path: 'patients/' + p.id, data: { due: db.INC(total), bal: db.INC(total), lastVisit: data.date > (p.lastVisit || '') ? data.date : (p.lastVisit || data.date) } });
          const mats = []; items.forEach(i => { const s = S.services.find(x => x.id === i.s); (s && s.mats || []).forEach(m => mats.push({ id: m.id, q: (Number(m.q) || 0) * (Number(i.q) || 1) })); });
          const su = deductOps(mats); if (Object.keys(su).length) ops.push({ op: 'update', path: 'stock/items', data: su });
          const doneIds = items.filter(i => i.planId).map(i => i.planId);
          if (doneIds.length && clin) ops.push({ op: 'update', path: 'clinical/' + p.id, data: { plan: clin.plan.map(x => doneIds.includes(x.id) ? { ...x, st: 'done', visitId: id } : x) } });
          if (apptId) ops.push({ op: 'update', path: 'appointments/' + apptId, data: { status: 'done', visitId: id } });
        } else if (wasClosed && visit.total !== total) {
          ops.push({ op: 'update', path: 'patients/' + p.id, data: { due: db.INC(total - visit.total), bal: db.INC(total - visit.total) } });
        }
        await db.batch(ops);
        if (close && !wasClosed) audit(`إنهاء زيارة ${p.name} (${total})`, id);
        closeSheet(); toast(close ? tc('تم إنهاء الزيارة.', 'Visit closed.') : tc('حُفظت المسودة.', 'Draft saved.'));
      } catch (e) { fail(e); }
    };
    $('vclose').addEventListener('click', () => save(true));
    if ($('vdraft')) $('vdraft').addEventListener('click', () => save(false));
  };
  draw();
}

// ---------- prescriptions ----------
const DRUGS = ['Amoxicillin 500mg', 'Augmentin 1g', 'Augmentin 625mg', 'Azithromycin 500mg', 'Clindamycin 300mg', 'Metronidazole 500mg', 'Ibuprofen 400mg', 'Ibuprofen 600mg', 'Diclofenac potassium 50mg', 'Paracetamol 500mg', 'Ketorolac 10mg', 'Chlorhexidine 0.12% mouthwash', 'Dexamethasone 8mg', 'Omeprazole 20mg', 'Esomeprazole 40mg', 'Benzocaine gel', 'Miconazole oral gel'];
function rxHtml(rxs) {
  return P(tc('الروشتات', 'Prescriptions'), rxs.length ? `<ul class="rows">${rxs.map(r => `<li><div class="rt"><b>${new Date(r.createdAt).toLocaleDateString('ar-EG')} · ${esc(userName(r.doctorEmail))}</b><span dir="ltr">${(r.lines || []).map(l => esc(l.d)).join(' · ')}</span></div><div class="rr"><button class="btn sm" data-rxp="${r.id}">${tc('طباعة', 'Print')}</button></div></li>`).join('')}</ul>` : EMPTY(tc('لا توجد روشتات.', 'No prescriptions.')));
}
export function openRx(p) {
  if (!can('clin')) return toast('الروشتة للطبيب فقط.', 'bad');
  let lines = [{ d: '', s: '', u: '' }];
  const draw = () => {
    openSheet(`${sheetHead('روشتة · ' + esc(p.name), 'file')}
      <datalist id="drugs">${DRUGS.map(d => `<option value="${d}">`).join('')}</datalist>
      <div class="col" id="rxl">${lines.map((l, i) => `<div class="field-row"><input class="inp" list="drugs" dir="ltr" data-rd="${i}" value="${esc(l.d)}" placeholder="Drug"><input class="inp" data-rs="${i}" value="${esc(l.s)}" placeholder="الجرعة: قرص كل ٨ ساعات"><input class="inp" data-ru="${i}" value="${esc(l.u)}" placeholder="المدة: ٥ أيام" style="max-width:140px"><button class="x" data-rx="${i}" aria-label="حذف">${ico('close')}</button></div>`).join('')}</div>
      <div class="btns"><button class="btn" id="rxadd">${ico('plus')} دواء آخر</button></div>
      ${field('rxn', 'تعليمات إضافية', area('rxn', ''))}
      ${(p.allergyText || (p.med || {}).allergy) ? `<p class="banner">تنبيه: المريض لديه حساسية ${esc(p.allergyText || '')}</p>` : ''}${(p.med || {}).preg ? '<p class="banner">تنبيه: حامل</p>' : ''}${(p.med || {}).anticoag ? '<p class="banner">تنبيه: يتناول مسيّلًا للدم</p>' : ''}
      <div class="btns"><button class="btn primary" id="rxsave">حفظ وطباعة</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true });
    const sync = () => { document.querySelectorAll('[data-rd]').forEach(x => { lines[+x.dataset.rd].d = x.value; }); document.querySelectorAll('[data-rs]').forEach(x => { lines[+x.dataset.rs].s = x.value; }); document.querySelectorAll('[data-ru]').forEach(x => { lines[+x.dataset.ru].u = x.value; }); };
    $('rxadd').addEventListener('click', () => { sync(); lines.push({ d: '', s: '', u: '' }); draw(); });
    $('rxl').addEventListener('click', e => { const x = e.target.closest('[data-rx]'); if (x) { sync(); lines.splice(+x.dataset.rx, 1); if (!lines.length) lines.push({ d: '', s: '', u: '' }); draw(); } });
    $('rxsave').addEventListener('click', async () => {
      sync(); const ls = lines.filter(l => l.d.trim()); if (!ls.length) return toast('اكتب دواءً واحدًا على الأقل.', 'bad');
      const r = { patientId: p.id, patientName: p.name, doctorEmail: db.DB.email, lines: ls, note: $('rxn').value.trim(), date: today() };
      const w = window.open('', '_blank');
      try { const id = await db.add('prescriptions', r); closeSheet(); toast('حُفظت الروشتة.'); printRx(p, { id, ...r, createdAt: Date.now() }, w); } catch (e) { if (w) w.close(); fail(e); }
    });
  };
  draw();
}
function printRx(p, r, w) {
  w = w || window.open('', '_blank');
  if (!w) return toast('اسمح بالنوافذ المنبثقة للطباعة.', 'bad');
  const c = S.clinic || {};
  w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>روشتة ${esc(p.name)}</title><style>body{font-family:'Segoe UI',Tahoma,sans-serif;padding:32px;max-width:720px;margin:auto;color:#111}header{border-bottom:2px solid #0e7468;padding-bottom:12px;display:flex;justify-content:space-between;gap:12px}h1{margin:0;font-size:22px}p{margin:4px 0}.rx{font-size:34px;font-weight:700;color:#0e7468;margin:18px 0 6px}ol{font-size:17px;line-height:1.9}li span{color:#444;font-size:15px}footer{margin-top:48px;display:flex;justify-content:space-between;color:#444}@media print{button{display:none}}</style></head><body>
    <header><div><h1>${esc(c.name || 'عيادة الأسنان')}</h1><p>${esc(userName(r.doctorEmail))}</p></div><div><p>${esc(c.address || '')}</p><p dir="ltr">${esc(c.phone || '')}</p></div></header>
    <p style="margin-top:14px"><b>الاسم:</b> ${esc(p.name)} ${p.dob ? ' · <b>السن:</b> ' + esc(age(p)) : ''} · <b>التاريخ:</b> ${new Date(r.createdAt || Date.now()).toLocaleDateString('ar-EG')}</p>
    <div class="rx" dir="ltr">℞</div><ol dir="ltr">${r.lines.map(l => `<li><b>${esc(l.d)}</b><br><span dir="rtl">${esc(l.s)}${l.u ? ' — ' + esc(l.u) : ''}</span></li>`).join('')}</ol>
    ${r.note ? `<p>${esc(r.note)}</p>` : ''}<footer><span>توقيع الطبيب: ____________</span><span>${esc(c.rxFooter || '')}</span></footer>
    <button onclick="print()" style="margin-top:24px;padding:10px 18px">طباعة</button></body></html>`);
  w.document.close(); setTimeout(() => { try { w.print(); } catch (e) {} }, 300);
}

// ---------- account ----------
function acctHtml(p, visits, pays) {
  const closed = visits.filter(v => v.closed);
  const due = closed.reduce((s, v) => s + (v.total || 0), 0), paid = pays.reduce((s, x) => s + (x.amount || 0), 0);
  return `${KP([['إجمالي العلاج', egp(due)], ['المدفوع', egp(paid)], ['المتبقي عليه', egp(due - paid), due - paid > 0 ? 'warn' : ''], ['عدد الزيارات', ar(closed.length)]])}
    ${Math.round(due - paid) !== Math.round(p.bal || 0) ? `<p class="banner">الرصيد المحفوظ (${egp(p.bal || 0)}) مختلف عن الحساب من السجلات. سيُصحَّح عند المراجعة.</p>` : ''}
    <div class="grid2">${P('الزيارات المنتهية', closed.length ? TB(['التاريخ', 'المبلغ'], closed.map(v => [fmtShort(v.date), egp(v.total)])) : EMPTY('لا توجد.'))}
    ${P('المدفوعات', pays.length ? TB(['التاريخ', 'المبلغ', 'الطريقة'], pays.map(x => [fmtShort(x.date), egp(x.amount), esc(x.methodName || x.method || '')])) : EMPTY('لا توجد.'))}</div>`;
}

// ---------- X-ray and photo links (Google Drive for now) ----------
const IMGCAT = ['بانوراما', 'أشعة صغيرة (PA)', 'Bitewing', 'CBCT', 'سيفالوميتريك', 'صور فوتوغرافية', 'مقاسات/سكان', 'تقارير', 'أخرى'];
function imgHtml(p) {
  const links = p.links || [];
  const groups = {}; links.forEach((l, i) => { (groups[l.cat] = groups[l.cat] || []).push({ ...l, i }); });
  return `${can('pat') ? `<section class="panel"><div class="ph"><h3>إضافة أشعة أو صورة</h3></div>
    <p class="status">ارفع الملف على Google Drive، ثم «مشاركة ← نسخ الرابط» والصقه هنا. (رفع الصور داخل البرنامج نفسه في مرحلة قادمة.)</p>
    <div class="grid3">${field('lc', 'النوع', sel('lc', IMGCAT, IMGCAT[0]))}${field('lu', 'الرابط', inp('lu', '', 'dir="ltr" placeholder="https://drive.google.com/…"'))}${field('ld', 'التاريخ', inp('ld', today(), 'type="date"'))}</div>
    ${field('lno', 'ملاحظة (السن، الحالة…)', inp('lno', ''))}<div class="btns"><button class="btn primary" id="ladd">إضافة</button></div></section>` : ''}
    ${links.length ? Object.entries(groups).map(([cat, arr]) => P(esc(cat), `<ul class="rows">${arr.map(l => `<li><div class="rt"><b>${fmtShort(l.date)}${l.note ? ' · ' + esc(l.note) : ''}</b><span dir="ltr">${esc(l.url.slice(0, 60))}</span></div><div class="rr"><a class="btn sm primary" target="_blank" rel="noopener" href="${esc(l.url)}">فتح</a>${can('pat') ? `<button class="x" data-lx="${l.i}" aria-label="حذف">${ico('close')}</button>` : ''}</div></li>`).join('')}</ul>`)).join('') : P('الأشعة والصور', EMPTY('لا توجد أشعة أو صور مسجلة.'))}`;
}
function bindImg(root, p) {
  const add = root.querySelector('#ladd');
  if (add) add.addEventListener('click', async () => {
    const url = $('lu').value.trim(); if (!/^https?:\/\//.test(url)) return toast('الصق رابطًا يبدأ بـ https://', 'bad');
    try { await db.update('patients/' + p.id, { links: [...(p.links || []), { cat: $('lc').value, url, date: $('ld').value, note: $('lno').value.trim(), by: db.DB.email }] }); toast('تمت الإضافة.'); } catch (e) { fail(e); }
  });
  root.querySelectorAll('[data-lx]').forEach(b => b.addEventListener('click', async () => {
    if (!(await confirmBox('حذف هذا الرابط من الملف؟ (الملف نفسه يبقى على Drive)', 'حذف'))) return;
    try { await db.update('patients/' + p.id, { links: (p.links || []).filter((_, i) => i !== +b.dataset.lx) }); } catch (e) { fail(e); }
  }));
}
