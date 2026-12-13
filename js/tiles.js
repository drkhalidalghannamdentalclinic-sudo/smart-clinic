// The 9 home tiles and their tabs. Each tab: { id, n, show?, mount(el, ctx) }.
import * as db from './db.js';
import { S, can, on, NAV, userName, audit } from './state.js';
import { $, ico, esc, ar, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, today, addDays, fmtShort, fmtTime, wa, confirmBox } from './ui.js';
import * as A from './appointments.js';
import * as PT from './patients.js';
import * as F from './finance.js';
import * as ST from './stock.js';
import * as SE from './settings.js';
import { computeAlerts, alertRow } from './alerts.js';

const soon = (title, lines) => (el) => { el.innerHTML = P(title, `<p class="status">هذا الجزء في مرحلة قادمة. المخطط:</p><ul class="steps">${lines.map(l => `<li>${l}</li>`).join('')}</ul>`); };
const stockAny = () => can('stock') || can('stockApprove');

export const TILES = [
  { id: 'appointments', title: 'المواعيد', ic: 'cal', show: () => can('appt') || can('clin'),
    status: () => `اليوم ${ar(S.apptToday.length)} موعد · غدًا ${ar(S.apptTomorrow.length)}`,
    tabs: [{ id: 'day', n: 'اليوم', mount: A.mountDay }, { id: 'week', n: 'الأسبوع', mount: A.mountWeek }, { id: 'tomorrow', n: 'تأكيد مواعيد الغد', show: () => can('appt'), mount: A.mountTomorrow }] },
  { id: 'patients', title: 'بيانات المرضى', ic: 'file', status: () => 'الملفات، مخطط الأسنان، الزيارات، الروشتات، الأشعة',
    tabs: [{ id: 'list', n: 'المرضى', mount: PT.mountList }, { id: 'file', n: 'ملف المريض', mount: PT.mountFile }] },
  { id: 'channels', title: 'قنوات التواصل', ic: 'chat', status: () => 'واتساب سريع لمرضى اليوم والغد',
    tabs: [{ id: 'wa', n: 'واتساب سريع', mount: mountWa }, { id: 'later', n: 'قريبًا', mount: soon('قنوات التواصل', ['صندوق رسائل واتساب موحّد وتنبيه للرسائل غير المردود عليها', 'المكالمات الفائتة من موبايل العيادة (أندرويد)', 'قوالب رسائل جاهزة']) }] },
  { id: 'finance', title: 'الماليات', ic: 'money', show: () => can('cash') || can('fin'),
    status: () => S.closeToday ? 'تم إغلاق اليوم' : 'اليوم مفتوح',
    tabs: [{ id: 'cash', n: 'الخزينة', mount: F.mountCash }, { id: 'close', n: 'إغلاق اليوم', show: () => can('cash') || can('fin'), mount: F.mountClose },
      { id: 'debts', n: 'المستحقات', mount: F.mountDebts }, { id: 'expenses', n: 'المصروفات', show: () => can('fin'), mount: F.mountExpenses }, { id: 'reports', n: 'التقارير', show: () => can('fin'), mount: F.mountReports }] },
  { id: 'stock', title: 'المخزن', ic: 'box', show: () => stockAny() || can('clin'),
    status: () => { const f = ST.stockFlags(S.items); return S.stockExists ? `${ar(Object.keys(S.items).length)} صنف · ${ar(f.low.length + f.outEss.length)} ناقص` : 'لم يبدأ بعد'; },
    tabs: [{ id: 'items', n: 'الأصناف', mount: ST.mountItems }, { id: 'alerts', n: 'النواقص والصلاحية', mount: ST.mountAlerts }, { id: 'order', n: 'الطلبية', show: stockAny, mount: ST.mountOrder }, { id: 'suppliers', n: 'الموردون', show: stockAny, mount: ST.mountSuppliers }] },
  { id: 'alerts', title: 'التنبيهات', ic: 'bell', status: () => `${ar(S.tasks.length)} مهمة مفتوحة للفريق`,
    tabs: [{ id: 'now', n: 'التنبيهات الآن', mount: mountAlertsNow }, { id: 'tasks', n: 'مهام الفريق', mount: mountTasks }, { id: 'log', n: 'سجل النشاط', show: () => can('alerts'), mount: mountLog }] },
  { id: 'ai', title: 'الذكاء الاصطناعي (AI)', ic: 'ai', soon: true, status: () => 'المساعد «حمدي» — مرحلة قادمة',
    tabs: [{ id: 'plan', n: 'المخطط', mount: soon('الذكاء الاصطناعي (AI)', ['«حمدي»: قل «حمدي» ليبدأ الاستماع و«نفّذ» للتنفيذ', 'حجز وتعديل المواعيد بالصوت مع تأكيد قبل أي إرسال أو دفع', 'ملخص اليوم وتنبيهات ذكية', 'يحتاج اشتراكًا مدفوعًا في خدمة ذكاء اصطناعي، لذلك مؤجل حسب الميزانية']) }] },
  { id: 'marketing', title: 'التسويق', ic: 'mega', show: () => can('pat'), status: () => 'استدعاء المرضى للمتابعة الدورية',
    tabs: [{ id: 'recall', n: 'استدعاء للمتابعة', mount: mountRecall }, { id: 'later', n: 'قريبًا', mount: soon('التسويق', ['اقتراح طلب تقييم جوجل بعد الزيارة (يدوي وليس تلقائيًا)', 'مصادر المرضى الجدد (فيسبوك، ترشيح…)', 'حملات واتساب']) }] },
  { id: 'settings', title: 'الإعدادات', ic: 'gear', status: () => S.me && S.me.role === 'o' ? 'العيادة، الأسعار، المستخدمون، النسخ الاحتياطي' : 'حسابي وإعدادات الجهاز',
    tabs: [{ id: 'clinic', n: 'العيادة', show: () => can('set'), mount: SE.mountClinic }, { id: 'services', n: 'الخدمات والأسعار', show: () => can('set') || can('clin'), mount: SE.mountServices },
      { id: 'users', n: 'المستخدمون والصلاحيات', show: () => can('setOwner'), mount: SE.mountUsers }, { id: 'backup', n: 'النسخ الاحتياطي', show: () => can('setOwner'), mount: SE.mountBackup }, { id: 'me', n: 'حسابي', mount: SE.mountMe }] }
];

// ---------- alerts now ----------
function mountAlertsNow(el, ctx) {
  const draw = () => { const all = computeAlerts(); el.innerHTML = `<div class="al-list" id="aln">${all.length ? all.map(alertRow).join('') : EMPTY('لا توجد تنبيهات الآن.')}</div>`; $('aln').onclick = e => { const b = e.target.closest('[data-al]'); if (b) all[+b.dataset.al].go(); }; };
  draw(); ctx.sub(on('*', draw));
}

// ---------- team tasks (sterilization, requests, reminders); urgent ones ring on every device ----------
const TPL = ['تعقيم الأدوات', 'تجهيز الكرسي للحالة التالية', 'تنظيف وتعقيم العيادة آخر اليوم', 'تجهيز الأشعة', 'طلب خامات', 'الاتصال بمريض'];
function mountTasks(el, ctx) {
  const draw = () => {
    const list = S.tasks.slice().sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || (a.due || '9').localeCompare(b.due || '9'));
    el.innerHTML = `<section class="panel"><div class="ph"><h3>مهام الفريق المفتوحة</h3><button class="btn primary" id="tadd">${ico('plus')} مهمة</button></div>
      <ul class="rows">${list.map(t => `<li><div class="rt"><b>${t.urgent ? PL('عاجل', 'crit') + ' ' : ''}${esc(t.title)}</b><span>${['إلى ' + (t.to && t.to !== 'all' ? esc(userName(t.to)) : 'الجميع'), 'من ' + esc(userName(t.createdBy)), t.due ? 'موعدها ' + fmtShort(t.due) : '', t.note ? esc(t.note) : ''].filter(Boolean).join(' · ')}</span></div><div class="rr"><button class="btn sm primary" data-td="${t.id}">تمت</button></div></li>`).join('') || '<li>' + EMPTY('لا توجد مهام مفتوحة.') + '</li>'}</ul></section>`;
    $('tadd').addEventListener('click', addTask);
    el.onclick = async e => { const b = e.target.closest('[data-td]'); if (b) { try { await db.update('tasks/' + b.dataset.td, { done: true, doneBy: db.DB.email, doneAt: Date.now() }); toast('تم.'); } catch (er) { fail(er); } } };
  };
  draw(); ctx.sub(on('tasks', draw));
}
function addTask() {
  openSheet(`${sheetHead('مهمة جديدة', 'bell')}${field('tt', 'المهمة', inp('tt', '', 'list="ttpl"'))}<datalist id="ttpl">${TPL.map(t => `<option value="${t}">`).join('')}</datalist>
    <div class="grid2">${field('tto', 'إلى', sel('tto', [['all', 'الجميع'], ...S.users.filter(u => u.active).map(u => [u.id, u.name])], 'all'))}${field('tdue', 'الموعد (اختياري)', inp('tdue', '', 'type="date"'))}</div>
    ${field('tn', 'ملاحظة', inp('tn', ''))}<label class="check"><span>عاجل (يرن على كل الأجهزة حتى يُفتح)</span><input type="checkbox" id="tu"></label>
    <div class="btns"><button class="btn primary" id="tsave">إضافة</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true });
  $('tsave').addEventListener('click', async () => {
    const title = $('tt').value.trim(); if (!title) return toast('اكتب المهمة.', 'bad');
    try { await db.add('tasks', { title, to: $('tto').value, due: $('tdue').value, note: $('tn').value.trim(), urgent: $('tu').checked, done: false }); closeSheet(); toast('أُضيفت المهمة.'); } catch (e) { fail(e); }
  });
}

// ---------- activity log ----------
function mountLog(el, ctx) {
  ctx.sub(db.watch('audit', { orderBy: ['at', 'desc'], limit: 100 }, rows => {
    el.innerHTML = P('آخر ١٠٠ نشاط', rows.length ? `<ul class="rows">${rows.map(r => `<li><div class="rt"><b>${esc(r.what)}</b><span>${esc(r.name || userName(r.by))} · ${new Date(r.at).toLocaleString('ar-EG')}</span></div></li>`).join('')}</ul>` : EMPTY('لا يوجد نشاط مسجل.'));
  }, fail));
}

// ---------- quick WhatsApp for today / tomorrow ----------
function mountWa(el, ctx) {
  const draw = () => {
    const row = a => `<li><div class="rt"><b>${fmtTime(a.time)} · ${esc(a.patientName)}</b><span dir="ltr">${esc(a.phone || 'لا يوجد رقم')}</span></div><div class="rr">${a.phone ? `<a class="btn sm primary" target="_blank" rel="noopener" href="${wa(a.phone, (S.clinic.reminderTpl || 'أهلًا {الاسم}، نذكّرك بموعدك في {العيادة} يوم {اليوم} الساعة {الوقت}.').replace(/{الاسم}/g, a.patientName).replace(/{العيادة}/g, S.clinic.name || 'العيادة').replace(/{اليوم}/g, a.date === today() ? 'اليوم' : 'غدًا').replace(/{الوقت}/g, fmtTime(a.time)))}">رسالة تذكير</a><a class="btn sm" target="_blank" rel="noopener" href="${wa(a.phone)}">فتح المحادثة</a>` : ''}</div></li>`;
    const sort = l => l.slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    el.innerHTML = `<div class="grid2">${P('مرضى اليوم', `<ul class="rows">${sort(S.apptToday).map(row).join('') || '<li>' + EMPTY('لا مواعيد.') + '</li>'}</ul>`)}${P('مرضى الغد', `<ul class="rows">${sort(S.apptTomorrow).map(row).join('') || '<li>' + EMPTY('لا مواعيد.') + '</li>'}</ul>`)}</div>
      <p class="status">الأزرار تفتح واتساب على هذا الجهاز برسالة جاهزة؛ الإرسال يتم منك (مجاني، بدون اشتراك).</p>`;
  };
  draw(); ctx.sub(on('appts', draw));
}

// ---------- recall: patients not seen for N months ----------
let RM = 6;
function mountRecall(el, ctx) {
  const draw = async () => {
    const cut = addDays(today(), -Math.round(RM * 30.4));
    el.innerHTML = `<section class="panel"><div class="gcal-bar"><h3>مرضى لم يزوروا العيادة منذ</h3>${sel('rmn', [[3, '٣ شهور'], [6, '٦ شهور'], [12, 'سنة'], [24, 'سنتين']], RM, 'style="max-width:150px"')}</div><div id="rl">${EMPTY('جارٍ البحث…')}</div></section>`;
    $('rmn').addEventListener('change', e => { RM = +e.target.value; draw(); });
    try {
      const rows = await db.query('patients', { where: [['lastVisit', '<=', cut]], orderBy: ['lastVisit', 'desc'], limit: 100 });
      const txt = p => (S.clinic.recallTpl || 'أهلًا {الاسم}، مرّ وقت على آخر زيارة لك في {العيادة}. ننصح بكشف دوري وتنظيف. يسعدنا حجز موعد لك.').replace(/{الاسم}/g, p.name).replace(/{العيادة}/g, S.clinic.name || 'العيادة');
      $('rl').innerHTML = rows.length ? `<ul class="rows">${rows.map(p => `<li><div class="rt"><button class="plink" data-pid="${p.id}"><b>${esc(p.name)}</b></button><span>آخر زيارة ${fmtShort(p.lastVisit)}${p.recalledAt ? ' · رُوسل ' + new Date(p.recalledAt).toLocaleDateString('ar-EG') : ''}</span></div><div class="rr">${p.phone ? `<a class="btn sm primary" data-rc="${p.id}" target="_blank" rel="noopener" href="${wa(p.phone, txt(p))}">رسالة واتساب</a>` : PL('لا يوجد رقم', 'muted')}</div></li>`).join('')}</ul>` : EMPTY('لا يوجد مرضى في هذه الفترة.');
      $('rl').onclick = e => { const p = e.target.closest('[data-pid]'); if (p) return NAV.openPatient(p.dataset.pid); const r = e.target.closest('[data-rc]'); if (r) db.update('patients/' + r.dataset.rc, { recalledAt: Date.now() }).catch(() => {}); };
    } catch (e) { $('rl').innerHTML = EMPTY('تعذّر البحث: ' + esc(e.message)); }
  };
  draw();
}
