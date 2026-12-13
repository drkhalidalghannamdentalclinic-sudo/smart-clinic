// المواعيد: day list with the visit flow (حضر → على الكرسي → انتهت → تحصيل), week view, tomorrow's confirmations, booking.
import * as db from './db.js';
import { S, can, on, NAV, audit, doctors, userName } from './state.js';
import { $, ico, esc, ar, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, wa, today, addDays, fmtDate, fmtShort, fmtTime, toMin, fromMin, dayName, confirmBox, KP } from './ui.js';
import { patientPicker, ensurePatient, openVisit } from './patients.js';

export const ST = {
  booked: ['محجوز · غير مؤكد', 'warn'], confirmed: ['مؤكد', 'info'], arrived: ['حضر · في الانتظار', 'ok'], chair: ['على الكرسي', 'ok'],
  done: ['انتهت الزيارة · بانتظار التحصيل', 'warn'], paid: ['تم التحصيل', 'ok'], noshow: ['لم يحضر', 'crit'], cancelled: ['ملغي', 'muted']
};
const sortT = list => list.slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
const reminderText = a => (S.clinic.reminderTpl || 'أهلًا {الاسم}، نذكّرك بموعدك في {العيادة} يوم {اليوم} الساعة {الوقت}. للتأكيد ردّ بكلمة «تمام». شكرًا.')
  .replace(/{الاسم}/g, a.patientName || '').replace(/{العيادة}/g, S.clinic.name || 'العيادة').replace(/{اليوم}/g, fmtDate(a.date)).replace(/{الوقت}/g, fmtTime(a.time));

function apptRow(a, all) {
  const doc = userName(a.doctor), s = ST[a.status] || ST.booked, ed = can('appt');
  const clash = all.filter(b => b.id !== a.id && b.doctor === a.doctor && !['cancelled', 'noshow'].includes(b.status) && toMin(b.time) < toMin(a.time) + (a.dur || 30) && toMin(a.time) < toMin(b.time) + (b.dur || 30)).length;
  const next = [];
  if (ed && a.status === 'booked') next.push(['confirmed', 'تأكيد']);
  if (ed && ['booked', 'confirmed'].includes(a.status)) next.push(['arrived', 'حضر'], ['noshow', 'لم يحضر']);
  if (ed && a.status === 'arrived') next.push(['chair', 'على الكرسي']);
  if (a.status === 'chair' && (can('clin') || ed)) next.push(['done', 'انتهت الزيارة']);
  if (a.status === 'done' && can('cash')) next.push(['pay', 'تحصيل']);
  return `<li><div class="rt"><b><span class="num">${fmtTime(a.time)}</span> · ${a.patientId ? `<button class="plink" data-pid="${a.patientId}">${esc(a.patientName)}</button>` : esc(a.patientName)}</b>
    <span>${[doc, a.reason, ar(a.dur || 30) + ' دقيقة', a.notes].filter(Boolean).map(esc).join(' · ')}</span>
    <span>${PL(s[0], s[1])}${clash ? ' ' + PL('تعارض مع موعد آخر لنفس الطبيب', 'crit') : ''}</span></div>
    <div class="rr">${next.map(([k, t], i) => `<button class="btn sm ${i === 0 ? 'primary' : ''}" data-st="${k}" data-a="${a.id}">${t}</button>`).join('')}
      ${a.phone && ['booked', 'confirmed'].includes(a.status) ? `<a class="btn sm" target="_blank" rel="noopener" href="${wa(a.phone, reminderText(a))}">تذكير واتساب</a>` : ''}
      ${ed ? `<button class="btn sm" data-edit="${a.id}">تعديل</button>` : ''}</div></li>`;
}
async function setStatus(a, st) {
  if (st === 'pay') { const { openPayment } = await import('./finance.js'); const p = a.patientId ? await db.get('patients/' + a.patientId) : null; return openPayment({ patient: p || { id: null, name: a.patientName }, apptId: a.id }); }
  if (st === 'done' && can('clin') && a.patientId) {
    const [p, clin] = await Promise.all([db.get('patients/' + a.patientId), db.get('clinical/' + a.patientId)]);
    if (p) return openVisit(p, clin, null, a.id);
  }
  if (st === 'noshow' && !(await confirmBox(`تسجيل «${esc(a.patientName)}» كغائب؟`, 'تسجيل'))) return;
  const upd = { status: st }; if (st === 'arrived') upd.arrivedAt = Date.now(); if (st === 'chair') upd.chairAt = Date.now();
  try { await db.update('appointments/' + a.id, upd); } catch (e) { fail(e); }
}
function bindList(root, getAll) {
  root.onclick = e => {
    const p = e.target.closest('[data-pid]'); if (p) return NAV.openPatient(p.dataset.pid);
    const s = e.target.closest('[data-st]'); if (s) return setStatus(getAll().find(a => a.id === s.dataset.a), s.dataset.st);
    const ed = e.target.closest('[data-edit]'); if (ed) return openBooking({ appt: getAll().find(a => a.id === ed.dataset.edit) });
  };
}

// ---------- day ----------
let DAY = null, DOC = '';
export function mountDay(el, ctx) {
  DAY = DAY || today();
  let rows = [], unsub = null;
  const draw = () => {
    const vis = sortT(rows.filter(a => (!DOC || a.doctor === DOC) && a.status !== 'cancelled'));
    const cnt = k => rows.filter(a => k.includes(a.status)).length;
    el.innerHTML = `${KP([['المواعيد', ar(vis.length)], ['حضروا', ar(cnt(['arrived', 'chair', 'done', 'paid']))], ['في الانتظار', ar(cnt(['arrived']))], ['لم يحضروا', ar(cnt(['noshow'])), cnt(['noshow']) ? 'crit' : '']])}
      <section class="panel"><div class="gcal-bar"><button class="btn sm" id="dprev" aria-label="اليوم السابق">→</button><h3>${fmtDate(DAY)}${DAY === today() ? ' · اليوم' : ''}</h3><button class="btn sm" id="dnext" aria-label="اليوم التالي">←</button>
        <input type="date" class="inp" id="dpick" value="${DAY}" style="max-width:170px">${DAY !== today() ? '<button class="btn sm" id="dtoday">اليوم</button>' : ''}
        ${sel('ddoc', [['', 'كل الأطباء'], ...doctors().map(d => [d.id, d.name])], DOC, 'style="max-width:180px"')}
        ${can('appt') ? `<button class="btn primary" id="dadd">${ico('plus')} حجز موعد</button>` : ''}</div>
      <ul class="rows" id="dl">${vis.map(a => apptRow(a, rows)).join('') || '<li>' + EMPTY('لا توجد مواعيد في هذا اليوم.') + '</li>'}</ul>
      ${rows.some(a => a.status === 'cancelled') ? `<details><summary class="status">الملغاة (${ar(rows.filter(a => a.status === 'cancelled').length)})</summary><ul class="rows">${rows.filter(a => a.status === 'cancelled').map(a => `<li><div class="rt"><b>${fmtTime(a.time)} · ${esc(a.patientName)}</b></div></li>`).join('')}</ul></details>` : ''}</section>
      <p class="status">الربط مع Google Calendar في المرحلة القادمة (البرنامج سيكون المرجع ويُنبه عند التعارض).</p>`;
    $('dprev').addEventListener('click', () => { DAY = addDays(DAY, -1); load(); });
    $('dnext').addEventListener('click', () => { DAY = addDays(DAY, 1); load(); });
    $('dpick').addEventListener('change', e => { if (e.target.value) { DAY = e.target.value; load(); } });
    if ($('dtoday')) $('dtoday').addEventListener('click', () => { DAY = today(); load(); });
    $('ddoc').addEventListener('change', e => { DOC = e.target.value; draw(); });
    if ($('dadd')) $('dadd').addEventListener('click', () => openBooking({ date: DAY }));
    bindList($('dl'), () => rows);
  };
  const load = () => { if (unsub) unsub(); rows = []; draw(); unsub = db.watch('appointments', { where: [['date', '==', DAY]] }, r => { rows = r; draw(); }); };
  ctx.sub(() => unsub && unsub());
  load();
}

// ---------- week ----------
let WEEK0 = null;
export function mountWeek(el, ctx) {
  const start = () => { const d = new Date(today() + 'T12:00:00'); const back = (d.getDay() + 1) % 7; return addDays(today(), -back); }; // week starts Saturday
  WEEK0 = WEEK0 || start();
  let rows = [], unsub = null;
  const draw = () => {
    const days = [...Array(7)].map((_, i) => addDays(WEEK0, i));
    el.innerHTML = `<section class="panel"><div class="gcal-bar"><button class="btn sm" id="wprev">→</button><h3>أسبوع ${fmtShort(days[0])} – ${fmtShort(days[6])}</h3><button class="btn sm" id="wnext">←</button>${can('appt') ? `<button class="btn primary" id="wadd">${ico('plus')} حجز موعد</button>` : ''}</div>
      <div class="week">${days.map(d => { const list = sortT(rows.filter(a => a.date === d && a.status !== 'cancelled')); return `<div class="wday ${d === today() ? 'today' : ''}"><button class="wh" data-day="${d}"><b>${dayName(d)}</b><span>${fmtShort(d)}</span><span class="pill ${list.length ? 'info' : 'muted'}">${ar(list.length)}</span></button>${list.map(a => `<button class="wev ${a.status}" data-edit="${a.id}"><span class="num">${fmtTime(a.time)}</span> ${esc(a.patientName)}</button>`).join('')}</div>`; }).join('')}</div></section>`;
    $('wprev').addEventListener('click', () => { WEEK0 = addDays(WEEK0, -7); load(); });
    $('wnext').addEventListener('click', () => { WEEK0 = addDays(WEEK0, 7); load(); });
    if ($('wadd')) $('wadd').addEventListener('click', () => openBooking({}));
    el.querySelector('.week').onclick = e => {
      const d = e.target.closest('[data-day]'); if (d) { DAY = d.dataset.day; return NAV.go('appointments', 'day'); }
      const a = e.target.closest('[data-edit]'); if (a && can('appt')) openBooking({ appt: rows.find(x => x.id === a.dataset.edit) });
    };
  };
  const load = () => { if (unsub) unsub(); unsub = db.watch('appointments', { where: [['date', '>=', WEEK0], ['date', '<=', addDays(WEEK0, 6)]] }, r => { rows = r; draw(); }); draw(); };
  ctx.sub(() => unsub && unsub());
  load();
}

// ---------- tomorrow: confirmations ----------
export function mountTomorrow(el, ctx) {
  const draw = () => {
    const list = sortT(S.apptTomorrow), unconf = list.filter(a => a.status === 'booked');
    el.innerHTML = `${KP([['مواعيد الغد', ar(list.length)], ['غير مؤكدة', ar(unconf.length), unconf.length ? 'warn' : ''], ['مؤكدة', ar(list.filter(a => a.status === 'confirmed').length)]])}
      ${P(`${fmtDate(addDays(today(), 1))}`, `<p class="status">اضغط «تذكير واتساب» ليفتح واتساب برسالة جاهزة، وبعد رد المريض اضغط «تأكيد». نص الرسالة يُعدّل من الإعدادات.</p><ul class="rows" id="tl">${list.map(a => apptRow(a, list)).join('') || '<li>' + EMPTY('لا توجد مواعيد غدًا.') + '</li>'}</ul>`)}`;
    bindList($('tl'), () => list);
  };
  draw(); ctx.sub(on('appts', draw));
}

// ---------- booking ----------
export function openBooking({ patient = null, date = null, appt = null } = {}) {
  if (!can('appt')) return toast('ليس لديك صلاحية الحجز.', 'bad');
  const a = appt || { date: date || today(), time: '', dur: Number(S.clinic.slot) || 30, doctor: (S.me.role === 'd' || S.me.doctor) ? S.me.id : (doctors()[0] || {}).id || '', reason: '', notes: '', status: 'booked' };
  let picked = appt ? { id: appt.patientId, name: appt.patientName, phone: appt.phone } : patient;
  const times = []; const [o, c] = [toMin(S.clinic.open || '10:00'), toMin(S.clinic.close || '22:00')];
  for (let m = o; m < c; m += 15) times.push(fromMin(m));
  openSheet(`${sheetHead(appt ? 'تعديل موعد' : 'حجز موعد', 'cal')}
    <div class="field"><span>المريض</span><div id="bpick"></div></div>
    <div id="bphone" ${picked && picked.id ? 'hidden' : ''}>${field('bph', 'رقم الموبايل (للمريض الجديد)', inp('bph', (picked && picked.phone) || '', 'dir="ltr" inputmode="tel"'))}</div>
    <div class="grid2">${field('bd', 'اليوم', inp('bd', a.date, 'type="date"'))}${field('bt', 'الساعة', `<input id="bt" class="inp" type="time" step="300" value="${esc(a.time)}" list="btimes"><datalist id="btimes">${times.map(t => `<option value="${t}">`).join('')}</datalist>`)}
    ${field('bdur', 'المدة', sel('bdur', [15, 30, 45, 60, 90, 120].map(m => [m, ar(m) + ' دقيقة']), a.dur))}${field('bdoc', 'الطبيب', sel('bdoc', doctors().map(d => [d.id, d.name]), a.doctor))}</div>
    ${field('br', 'سبب الزيارة', inp('br', a.reason, 'list="breasons"'))}<datalist id="breasons">${['كشف', 'استكمال علاج', 'حشو', 'علاج عصب', 'خلع', 'تنظيف', 'تركيبات', 'زراعة', 'تقويم', 'متابعة', 'طوارئ/ألم'].map(x => `<option value="${x}">`).join('')}</datalist>
    ${field('bn', 'ملاحظات', area('bn', a.notes))}
    <div id="bfree" class="status"></div><div class="err" id="berr" role="alert"></div>
    <div class="btns"><button class="btn primary" id="bsave">${appt ? 'حفظ' : 'حجز'}</button><button class="btn" data-close>إلغاء</button>${appt ? '<button class="btn danger" id="bcancel">إلغاء الموعد</button>' : ''}</div>`, { narrow: true, label: 'حجز' });
  const picker = patientPicker($('bpick'), p => { picked = p; $('bphone').hidden = !!(p && p.id); });
  if (picked) picker.set(picked);
  const showFree = async () => {
    const d = $('bd').value, doc = $('bdoc').value; if (!d) return;
    const list = (await db.query('appointments', { where: [['date', '==', d]] })).filter(x => x.doctor === doc && !['cancelled', 'noshow'].includes(x.status) && (!appt || x.id !== appt.id));
    $('bfree').textContent = list.length ? `مواعيد ${userName(doc)} في هذا اليوم: ` + sortT(list).map(x => fmtTime(x.time) + ' (' + (x.dur || 30) + 'د)').join('، ') : 'لا توجد مواعيد أخرى لهذا الطبيب في هذا اليوم.';
    return list;
  };
  $('bd').addEventListener('change', showFree); $('bdoc').addEventListener('change', showFree); showFree();
  $('bsave').addEventListener('click', async () => {
    if (!picked || !picked.name) { $('berr').textContent = 'اختر المريض أو اكتب اسم مريض جديد.'; return; }
    const time = $('bt').value, d = $('bd').value; if (!d || !time) { $('berr').textContent = 'اختر اليوم والساعة.'; return; }
    const dur = Number($('bdur').value), doc = $('bdoc').value;
    const others = await showFree();
    const clash = (others || []).find(x => toMin(x.time) < toMin(time) + dur && toMin(time) < toMin(x.time) + (x.dur || 30));
    if (clash && !(await confirmBox(`يتعارض مع موعد «${esc(clash.patientName)}» الساعة ${fmtTime(clash.time)} لنفس الطبيب. حجز رغم ذلك؟`, 'حجز'))) return;
    try {
      const p = await ensurePatient(picked, $('bph') ? $('bph').value : '');
      const data = { date: d, time, dur, doctor: doc, reason: $('br').value.trim(), notes: $('bn').value.trim(), patientId: p.id, patientName: p.name, phone: p.phone || '' };
      if (appt) await db.update('appointments/' + appt.id, data);
      else { await db.add('appointments', { ...data, status: 'booked' }); audit(`حجز موعد ${p.name} ${d} ${time}`); }
      closeSheet(); toast(appt ? 'تم الحفظ.' : 'تم الحجز.');
    } catch (e) { fail(e); }
  });
  if ($('bcancel')) $('bcancel').addEventListener('click', async () => { if (!(await confirmBox('إلغاء هذا الموعد؟', 'إلغاء الموعد'))) return; try { await db.update('appointments/' + appt.id, { status: 'cancelled' }); closeSheet(); toast('أُلغي الموعد.'); } catch (e) { fail(e); } });
}
