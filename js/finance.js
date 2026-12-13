// الماليات: الخزينة (payments), إغلاق اليوم, المصروفات, المستحقات, التقارير.
import * as db from './db.js';
import { S, can, on, NAV, audit, userName } from './state.js';
import { $, ico, esc, ar, egp, num, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, today, fmtDate, fmtShort, confirmBox, KP, TB, download } from './ui.js';
import { patientPicker, ensurePatient } from './patients.js';

export const METHODS = { cash: 'نقدي', card: 'بطاقة/فيزا', wallet: 'محفظة (فودافون كاش…)', instapay: 'إنستاباي', transfer: 'تحويل بنكي' };
export const EXP_CATS = ['خامات ومستلزمات', 'معمل', 'رواتب', 'إيجار', 'كهرباء ومياه وإنترنت', 'صيانة أجهزة', 'تسويق', 'نظافة وضيافة', 'أخرى'];

export function openPayment({ patient = null, apptId = null } = {}) {
  if (!can('cash')) return toast('ليس لديك صلاحية التحصيل.', 'bad');
  let picked = patient;
  openSheet(`${sheetHead('تحصيل مبلغ', 'money')}
    <div class="field"><span>المريض</span><div id="ypick"></div></div>
    <p class="status" id="ybal"></p>
    <div class="grid2">${field('ya', 'المبلغ (ج.م)', inp('ya', '', 'inputmode="decimal"'))}${field('ym', 'طريقة الدفع', sel('ym', Object.entries(METHODS), 'cash'))}</div>
    ${field('yn', 'ملاحظة', inp('yn', ''))}<div class="err" id="yerr" role="alert"></div>
    <div class="btns"><button class="btn primary" id="ysave">تسجيل التحصيل</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true, label: 'تحصيل' });
  const showBal = p => { $('ybal').textContent = p && p.id ? ((p.bal || 0) > 0 ? `المتبقي عليه: ${egp(p.bal)}` : 'لا توجد مستحقات مسجلة عليه.') : ''; if (p && (p.bal || 0) > 0 && !$('ya').value) $('ya').value = Math.round(p.bal); };
  const picker = patientPicker($('ypick'), p => { picked = p; showBal(p); });
  if (picked) picker.set(picked);
  $('ysave').addEventListener('click', async () => {
    const amount = num($('ya').value);
    if (!picked || !picked.name) { $('yerr').textContent = 'اختر المريض.'; return; }
    if (!(amount > 0)) { $('yerr').textContent = 'اكتب المبلغ.'; return; }
    try {
      const p = await ensurePatient(picked);
      const id = db.newDocId(), m = $('ym').value, d = today();
      const ops = [{ op: 'set', path: 'payments/' + id, data: { patientId: p.id, patientName: p.name, amount, method: m, methodName: METHODS[m], note: $('yn').value.trim(), date: d, month: d.slice(0, 7), createdBy: db.DB.email, createdAt: Date.now(), apptId: apptId || '' } },
        { op: 'update', path: 'patients/' + p.id, data: { paid: db.INC(amount), bal: db.INC(-amount) } }];
      if (apptId) ops.push({ op: 'update', path: 'appointments/' + apptId, data: { status: 'paid' } });
      await db.batch(ops);
      audit(`تحصيل ${amount} من ${p.name}`, id);
      closeSheet(); toast(`تم تحصيل ${egp(amount)}.`);
    } catch (e) { fail(e); }
  });
}

// ---------- cash desk ----------
let CDAY = null;
export function mountCash(el, ctx) {
  CDAY = CDAY || today();
  let rows = [], unsub = null;
  const draw = () => {
    const sum = k => rows.filter(r => !k || r.method === k).reduce((s, r) => s + (r.amount || 0), 0);
    el.innerHTML = `${KP([['إجمالي المحصّل', egp(sum())], ['نقدي', egp(sum('cash'))], ['غير نقدي', egp(sum() - sum('cash'))], ['عدد العمليات', ar(rows.length)]])}
      <section class="panel"><div class="gcal-bar"><h3>${fmtDate(CDAY)}</h3><input type="date" class="inp" id="cpick" value="${CDAY}" style="max-width:170px">${can('cash') ? `<button class="btn primary" id="cadd">${ico('plus')} تحصيل</button>` : ''}</div>
      ${rows.length ? TB(['الوقت', 'المريض', 'المبلغ', 'الطريقة', 'بواسطة', 'ملاحظة'], rows.sort((a, b) => b.createdAt - a.createdAt).map(r => [new Date(r.createdAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }), r.patientId ? `<button class="plink" data-pid="${r.patientId}">${esc(r.patientName)}</button>` : esc(r.patientName), `<b class="num">${egp(r.amount)}</b>`, esc(r.methodName || ''), esc(userName(r.createdBy)), esc(r.note || '')])) : EMPTY('لا توجد مدفوعات في هذا اليوم.')}</section>`;
    $('cpick').addEventListener('change', e => { if (e.target.value) { CDAY = e.target.value; load(); } });
    if ($('cadd')) $('cadd').addEventListener('click', () => openPayment({}));
    el.onclick = e => { const p = e.target.closest('[data-pid]'); if (p) NAV.openPatient(p.dataset.pid); };
  };
  const load = () => { if (unsub) unsub(); rows = []; unsub = db.watch('payments', { where: [['date', '==', CDAY]] }, r => { rows = r; draw(); }, fail); draw(); };
  ctx.sub(() => unsub && unsub()); load();
}

// ---------- day close ----------
export function mountClose(el, ctx) {
  const d = today(); let rows = [];
  const draw = () => {
    const cash = rows.filter(r => r.method === 'cash').reduce((s, r) => s + (r.amount || 0), 0), all = rows.reduce((s, r) => s + (r.amount || 0), 0);
    const c = S.closeToday;
    if (c) {
      el.innerHTML = P(`إغلاق ${fmtDate(d)}`, `${KP([['النقدية المتوقعة', egp(c.expected)], ['النقدية المعدودة', egp(c.counted)], ['الفرق', egp(c.counted - c.expected), c.counted - c.expected ? 'crit' : ''], ['إجمالي اليوم', egp(c.total)]])}
        <p class="status">أغلقه ${esc(userName(c.createdBy))} الساعة ${new Date(c.createdAt).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}${c.note ? ' · ' + esc(c.note) : ''}</p>
        ${c.reviewedBy ? PL('روجع بواسطة ' + esc(userName(c.reviewedBy)), 'ok') : can('fin') ? '<button class="btn" id="crev">تمت المراجعة</button>' : PL('بانتظار مراجعة المدير', 'warn')}
        ${rows.length !== c.count ? `<p class="banner">سُجلت ${ar(rows.length - (c.count || 0))} عملية بعد الإغلاق، راجعها في الخزينة.</p>` : ''}`);
      if ($('crev')) $('crev').addEventListener('click', async () => { try { await db.update('dayCloses/' + d, { reviewedBy: db.DB.email, reviewedAt: Date.now() }); } catch (e) { fail(e); } });
      return;
    }
    el.innerHTML = P(`إغلاق اليوم · ${fmtDate(d)}`, `${KP([['النقدية المتوقعة في الدرج', egp(cash)], ['غير نقدي', egp(all - cash)], ['إجمالي اليوم', egp(all)], ['عدد العمليات', ar(rows.length)]])}
      <div class="grid2">${field('cc', 'النقدية التي عددتها الآن (ج.م)', inp('cc', '', 'inputmode="decimal"'))}${field('cn', 'ملاحظة (سبب أي فرق)', inp('cn', ''))}</div>
      <p class="status" id="cdiff"></p>
      ${can('cash') ? '<div class="btns"><button class="btn primary" id="csave">إغلاق اليوم</button></div>' : ''}
      <p class="status">بعد الإغلاق لا يمكن حذفه، ويراجعه المدير أو المالك.</p>`);
    $('cc').addEventListener('input', () => { const v = num($('cc').value); $('cdiff').textContent = $('cc').value ? (v === cash ? 'مطابق ✓' : `الفرق: ${egp(v - cash)}`) : ''; });
    if ($('csave')) $('csave').addEventListener('click', async () => {
      if ($('cc').value.trim() === '') return toast('اكتب النقدية المعدودة.', 'bad');
      const counted = num($('cc').value);
      if (counted !== cash && !$('cn').value.trim() && !(await confirmBox(`يوجد فرق ${egp(counted - cash)}. إغلاق بدون كتابة السبب؟`, 'إغلاق'))) return;
      try { await db.set('dayCloses/' + d, { date: d, month: d.slice(0, 7), expected: cash, counted, total: all, count: rows.length, note: $('cn').value.trim(), createdBy: db.DB.email, createdAt: Date.now() }); audit(`إغلاق اليوم ${d}: متوقع ${cash} معدود ${counted}`); toast('تم إغلاق اليوم.'); } catch (e) { fail(e); }
    });
  };
  ctx.sub(db.watch('payments', { where: [['date', '==', d]] }, r => { rows = r; draw(); }, fail));
  ctx.sub(on('close', draw)); draw();
}

// ---------- expenses ----------
let EMONTH = null;
export function mountExpenses(el, ctx) {
  EMONTH = EMONTH || today().slice(0, 7);
  let rows = [], unsub = null;
  const draw = () => {
    const total = rows.reduce((s, r) => s + (r.amount || 0), 0), byCat = {};
    rows.forEach(r => { byCat[r.cat] = (byCat[r.cat] || 0) + (r.amount || 0); });
    el.innerHTML = `${KP([['مصروفات الشهر', egp(total)], ['عدد البنود', ar(rows.length)], ...Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => [k, egp(v)])])}
      <section class="panel"><div class="gcal-bar"><h3>المصروفات</h3><input type="month" class="inp" id="em" value="${EMONTH}" style="max-width:170px"><button class="btn primary" id="eadd">${ico('plus')} مصروف</button></div>
      ${rows.length ? TB(['التاريخ', 'البند', 'المبلغ', 'ملاحظة', 'بواسطة', ''], rows.sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(r => [fmtShort(r.date), esc(r.cat), `<b class="num">${egp(r.amount)}</b>`, esc(r.note || ''), esc(userName(r.createdBy)), S.me.role === 'o' ? `<button class="x" data-ex="${r.id}" aria-label="حذف">${ico('close')}</button>` : ''])) : EMPTY('لا توجد مصروفات في هذا الشهر.')}</section>`;
    $('em').addEventListener('change', e => { if (e.target.value) { EMONTH = e.target.value; load(); } });
    $('eadd').addEventListener('click', addExpense);
    el.onclick = async e => { const x = e.target.closest('[data-ex]'); if (x && await confirmBox('حذف هذا المصروف؟', 'حذف')) { try { await db.remove('expenses/' + x.dataset.ex); audit('حذف مصروف'); } catch (er) { fail(er); } } };
  };
  const load = () => { if (unsub) unsub(); unsub = db.watch('expenses', { where: [['month', '==', EMONTH]] }, r => { rows = r; draw(); }, fail); draw(); };
  ctx.sub(() => unsub && unsub()); load();
}
function addExpense() {
  openSheet(`${sheetHead('مصروف جديد', 'money')}<div class="grid2">${field('xd', 'التاريخ', inp('xd', today(), 'type="date"'))}${field('xc', 'البند', sel('xc', EXP_CATS, EXP_CATS[0]))}${field('xa', 'المبلغ (ج.م)', inp('xa', '', 'inputmode="decimal"'))}${field('xs', 'الجهة/المورد', inp('xs', '', 'list="xsup"'))}</div>
    <datalist id="xsup">${S.suppliers.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>${field('xn', 'ملاحظة', inp('xn', ''))}
    <div class="btns"><button class="btn primary" id="xsave">حفظ</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true });
  $('xsave').addEventListener('click', async () => {
    const amount = num($('xa').value), d = $('xd').value; if (!(amount > 0) || !d) return toast('اكتب المبلغ والتاريخ.', 'bad');
    try { await db.add('expenses', { date: d, month: d.slice(0, 7), cat: $('xc').value, amount, party: $('xs').value.trim(), note: $('xn').value.trim() }); audit(`مصروف ${$('xc').value} ${amount}`); closeSheet(); toast('تم الحفظ.'); } catch (e) { fail(e); }
  });
}

// ---------- outstanding balances ----------
export function mountDebts(el, ctx) {
  ctx.sub(db.watch('patients', { where: [['bal', '>', 0]], orderBy: ['bal', 'desc'], limit: 100 }, rows => {
    const total = rows.reduce((s, p) => s + (p.bal || 0), 0);
    el.innerHTML = `${KP([['إجمالي المستحقات', egp(total), total ? 'warn' : ''], ['عدد المرضى', ar(rows.length)]])}
      ${P('مرضى عليهم مبالغ', rows.length ? `<ul class="rows">${rows.map(p => `<li><div class="rt"><button class="plink" data-pid="${p.id}"><b>${esc(p.name)}</b></button><span>${p.lastVisit ? 'آخر زيارة ' + fmtShort(p.lastVisit) : ''}</span></div><div class="rr"><b class="num">${egp(p.bal)}</b>${can('cash') ? `<button class="btn sm" data-pay="${p.id}">تحصيل</button>` : ''}</div></li>`).join('')}</ul>` : EMPTY('لا توجد مستحقات.'))}`;
    el.onclick = e => { const p = e.target.closest('[data-pid]'); if (p) return NAV.openPatient(p.dataset.pid); const y = e.target.closest('[data-pay]'); if (y) openPayment({ patient: rows.find(r => r.id === y.dataset.pay) }); };
  }, fail));
}

// ---------- reports ----------
let RMONTH = null;
export function mountReports(el, ctx) {
  RMONTH = RMONTH || today().slice(0, 7);
  const draw = async () => {
    el.innerHTML = EMPTY('جارٍ الحساب…');
    try {
      const [pays, exps, visits] = await Promise.all([db.query('payments', { where: [['month', '==', RMONTH]] }), db.query('expenses', { where: [['month', '==', RMONTH]] }), db.query('visits', { where: [['month', '==', RMONTH]] })]);
      const closed = visits.filter(v => v.closed);
      const inc = pays.reduce((s, x) => s + (x.amount || 0), 0), billed = closed.reduce((s, v) => s + (v.total || 0), 0), ex = exps.reduce((s, x) => s + (x.amount || 0), 0);
      const byDoc = {}, bySvc = {}, byM = {};
      closed.forEach(v => { byDoc[v.doctor] = (byDoc[v.doctor] || 0) + (v.total || 0); (v.items || []).forEach(i => { const k = i.n; bySvc[k] = bySvc[k] || [0, 0]; bySvc[k][0]++; bySvc[k][1] += (i.p || 0) * (i.q || 1); }); });
      pays.forEach(x => { byM[x.method] = (byM[x.method] || 0) + (x.amount || 0); });
      const owner = can('finOwner');
      el.innerHTML = `<section class="panel"><div class="gcal-bar"><h3>تقرير الشهر</h3><input type="month" class="inp" id="rm" value="${RMONTH}" style="max-width:170px"><button class="btn sm" id="rcsv">تنزيل Excel (CSV)</button></div></section>
        ${KP([['المحصّل', egp(inc)], ['قيمة العلاج المنفذ', egp(billed)], ['المصروفات', egp(ex)], owner ? ['صافي (محصّل − مصروفات)', egp(inc - ex), inc - ex < 0 ? 'crit' : ''] : ['عدد الزيارات', ar(closed.length)]])}
        <div class="grid2">${P('حسب الطبيب', Object.keys(byDoc).length ? TB(['الطبيب', 'قيمة العلاج'], Object.entries(byDoc).map(([k, v]) => [esc(userName(k)), egp(v)])) : EMPTY('لا توجد زيارات.'))}
        ${P('حسب طريقة الدفع', Object.keys(byM).length ? TB(['الطريقة', 'المبلغ'], Object.entries(byM).map(([k, v]) => [METHODS[k] || k, egp(v)])) : EMPTY('لا توجد مدفوعات.'))}</div>
        ${P('أكثر الخدمات', Object.keys(bySvc).length ? TB(['الخدمة', 'العدد', 'القيمة'], Object.entries(bySvc).sort((a, b) => b[1][1] - a[1][1]).slice(0, 15).map(([k, v]) => [esc(k), ar(v[0]), egp(v[1])])) : EMPTY('لا توجد.'))}`;
      $('rm').addEventListener('change', e => { if (e.target.value) { RMONTH = e.target.value; draw(); } });
      $('rcsv').addEventListener('click', () => {
        const lines = [['النوع', 'التاريخ', 'الاسم/البند', 'المبلغ', 'الطريقة/الطبيب']];
        pays.forEach(x => lines.push(['تحصيل', x.date, x.patientName, x.amount, x.methodName || x.method]));
        closed.forEach(v => lines.push(['زيارة', v.date, v.patientName, v.total, userName(v.doctor)]));
        exps.forEach(x => lines.push(['مصروف', x.date, x.cat + (x.note ? ' - ' + x.note : ''), -x.amount, x.party || '']));
        download(`report-${RMONTH}.csv`, '﻿' + lines.map(l => l.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
      });
    } catch (e) { el.innerHTML = EMPTY('تعذّر حساب التقرير: ' + esc(e.message)); }
  };
  draw();
}
