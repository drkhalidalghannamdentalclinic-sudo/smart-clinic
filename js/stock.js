// المخزن: every item lives in one document (stock/items) to keep Firestore reads tiny.
// item: { n name, u usage, m minimum (text from the old app), min number, e essential, b: [{ e: 'YYYY-MM', q }], sup supplier id, nt note }
import * as db from './db.js';
import { S, can, on, audit } from './state.js';
import { SEED_ITEMS } from './seed-stock.js';
import { $, ico, esc, ar, num, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, norm, wa, today, confirmBox, KP } from './ui.js';

const DOC = 'stock/items';
const FR = { '¼': 0.25, '½': 0.5, '¾': 0.75 };
export const qtyOf = it => (it.b || []).reduce((s, b) => s + (Number(b.q) || 0), 0);
export function minOf(it) {
  if (typeof it.min === 'number') return it.min;
  const m = String(it.m || '').trim(); if (!m) return 0;
  if (/^نصف/.test(m)) return 0.5;
  const f = m.match(/^([¼½¾])/); if (f) return FR[f[1]];
  const n = m.match(/^(\d+(?:\.\d+)?)/); return n ? Number(n[1]) : 0;
}
const monthEnd = e => { if (!e) return null; const [y, m] = e.split('-').map(Number); return new Date(y, m, 0, 23, 59); };
export const nearestExp = it => (it.b || []).filter(b => b.e && Number(b.q) > 0).map(b => b.e).sort()[0] || '';
export function stockFlags(items) {
  const out = { expired: [], soon: [], outEss: [], low: [] }, now = new Date(), soonD = new Date(Date.now() + 60 * 864e5);
  Object.entries(items || {}).forEach(([id, it]) => {
    const x = { id, ...it }, counted = Array.isArray(it.b), q = qtyOf(it);
    const exps = (it.b || []).filter(b => b.e && Number(b.q) > 0).map(b => monthEnd(b.e));
    if (exps.some(d => d < now)) out.expired.push(x);
    else if (exps.some(d => d < soonD)) out.soon.push(x);
    if (!counted) return;
    if (q <= 0 && it.e) out.outEss.push(x);
    else if ((q <= 0) || (minOf(it) > 0 && q <= minOf(it))) out.low.push(x);
  });
  return out;
}
const canEdit = () => can('stock') || can('stockApprove');
const fmtQ = q => ar(Math.round(q * 100) / 100);
const fmtExp = e => e ? e.split('-').reverse().map(Number).map(ar).join('/') : '';
const supName = id => (S.suppliers.find(s => s.id === id) || {}).name || '';

// deduct used materials (from services) from the earliest-expiring batches; returns the update map for db.update
export function deductOps(mats) {
  const upd = {};
  (mats || []).forEach(({ id, q }) => {
    const it = S.items[id]; if (!it || !Array.isArray(it.b)) return;
    const b = (upd['items.' + id + '.b'] || it.b).map(x => ({ ...x }));
    let left = Number(q) || 0;
    b.slice().sort((x, y) => (x.e || '9999').localeCompare(y.e || '9999')).forEach(x => { const t = Math.min(left, Number(x.q) || 0); x.q = Math.round(((Number(x.q) || 0) - t) * 100) / 100; left -= t; });
    upd['items.' + id + '.b'] = b;
  });
  return upd;
}

// ---------- seeding ----------
function seedPanel(el) {
  el.innerHTML = P('ابدأ المخزن', `<p class="status">لا توجد أصناف بعد. اختر طريقة البدء (مرة واحدة فقط):</p>
    <div class="btns"><button class="btn primary" id="seed">ابدأ بقائمة أصناف العيادة (${ar(Object.keys(SEED_ITEMS).length)} صنف من تطبيق المخزن)</button><button class="btn" id="empty">ابدأ بقائمة فارغة</button></div>
    <p class="status">الكميات وتواريخ الصلاحية تُدخل بعد ذلك من «وضع الجرد».</p>`);
  const go = async items => { try { await db.set(DOC, { items, order: {} }); audit('بدء المخزن'); toast('تم إنشاء المخزن.'); } catch (e) { fail(e); } };
  $('seed').addEventListener('click', () => go(SEED_ITEMS));
  $('empty').addEventListener('click', () => go({}));
}

// ---------- items ----------
let filt = 'all', q = '', countMode = false;
export function mountItems(el, ctx) {
  const draw = () => {
    if (!S.items || (!Object.keys(S.items).length && !S.stockExists)) { if (canEdit()) return seedPanel(el); el.innerHTML = EMPTY('لم يبدأ المخزن بعد.'); return; }
    const f = stockFlags(S.items), flagged = { low: new Set(f.low.map(x => x.id)), out: new Set(f.outEss.map(x => x.id)), soon: new Set([...f.soon, ...f.expired].map(x => x.id)) };
    let rows = Object.entries(S.items).map(([id, it]) => ({ id, ...it }));
    const n = norm(q);
    if (n) rows = rows.filter(r => norm(r.n).includes(n) || norm(r.u).includes(n));
    if (filt === 'need') rows = rows.filter(r => flagged.low.has(r.id) || flagged.out.has(r.id));
    if (filt === 'exp') rows = rows.filter(r => flagged.soon.has(r.id));
    if (filt === 'ess') rows = rows.filter(r => r.e);
    if (filt === 'new') rows = rows.filter(r => !Array.isArray(r.b));
    rows.sort((a, b) => a.n.localeCompare(b.n, 'ar'));
    const counted = Object.values(S.items).filter(i => Array.isArray(i.b)).length, total = Object.keys(S.items).length;
    el.innerHTML = `${KP([['الأصناف', ar(total)], ['تم جردها', ar(counted)], ['ناقص', ar(f.low.length + f.outEss.length), f.outEss.length ? 'crit' : 'warn'], ['منتهي/قريب', ar(f.expired.length + f.soon.length), f.expired.length ? 'crit' : 'warn']])}
      <section class="panel"><div class="ph"><h3>الأصناف</h3><div class="btns">${canEdit() ? `<button class="btn sm ${countMode ? 'primary' : ''}" id="cm">${countMode ? 'إنهاء الجرد' : 'وضع الجرد'}</button><button class="btn sm primary" id="addit">${ico('plus')} صنف جديد</button>` : ''}</div></div>
      <label class="search" for="sq">${ico('search')}<input id="sq" type="search" placeholder="ابحث باسم الصنف أو الاستخدام" value="${esc(q)}"></label>
      <div class="filters" id="sf">${[['all', 'الكل'], ['need', 'الناقص'], ['exp', 'منتهي أو قريب'], ['ess', 'الأساسي'], ['new', 'لم يُجرد']].map(([k, t]) => `<button data-f="${k}" aria-pressed="${filt === k}">${t}</button>`).join('')}</div>
      ${countMode ? '<p class="banner info">وضع الجرد: اكتب الكمية الموجودة الآن لكل صنف واضغط Enter أو انتقل للتالي؛ تُحفظ فورًا. للأصناف ذات أكثر من تاريخ صلاحية افتح الصنف.</p>' : ''}
      <ul class="rows" id="sl">${rows.slice(0, 400).map(r => {
        const qq = qtyOf(r), ex = nearestExp(r);
        const pill = flagged.out.has(r.id) ? PL('نفد', 'crit') : flagged.low.has(r.id) ? PL('ناقص', 'warn') : !Array.isArray(r.b) ? PL('لم يُجرد', 'muted') : PL('متوفر', 'ok');
        return `<li><button class="rt linkish" data-it="${r.id}" style="all:unset;cursor:pointer;display:flex;flex-direction:column;min-width:0;flex:1"><b>${esc(r.n)}${r.e ? ' <span class="pill info">أساسي</span>' : ''}</b><span>${esc(r.u || '')}${r.m ? ' · الحد الأدنى: ' + esc(r.m) : ''}${ex ? ' · صلاحية ' + fmtExp(ex) : ''}${r.sup ? ' · ' + esc(supName(r.sup)) : ''}</span></button>
          <div class="rr">${countMode && (r.b || []).length <= 1 ? `<input class="inp cntin" data-cnt="${r.id}" inputmode="decimal" style="width:90px" value="${Array.isArray(r.b) ? fmtQ(qq) : ''}" aria-label="كمية ${esc(r.n)}">` : `<b class="num">${Array.isArray(r.b) ? fmtQ(qq) : '—'}</b>`}${pill}</div></li>`;
      }).join('') || '<li>' + EMPTY('لا توجد أصناف مطابقة.') + '</li>'}</ul></section>`;
    $('sq').addEventListener('input', e => { q = e.target.value; const pos = e.target.selectionStart; draw(); const i = $('sq'); i.focus(); i.setSelectionRange(pos, pos); });
    $('sf').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { filt = b.dataset.f; draw(); } });
    $('sl').addEventListener('click', e => { const b = e.target.closest('[data-it]'); if (b) openItem(b.dataset.it); });
    if ($('cm')) $('cm').addEventListener('click', () => { countMode = !countMode; draw(); });
    if ($('addit')) $('addit').addEventListener('click', () => openItem(null));
    el.querySelectorAll('[data-cnt]').forEach(i => {
      const save = async () => {
        const id = i.dataset.cnt, it = S.items[id]; if (i.value.trim() === '') return;
        const v = num(i.value); const b = (it.b && it.b[0]) ? [{ ...it.b[0], q: v }] : [{ e: '', q: v }];
        if (Array.isArray(it.b) && it.b.length === 1 && Number(it.b[0].q) === v) return;
        try { await db.update(DOC, { ['items.' + id + '.b']: b, ['items.' + id + '.ts']: Date.now() }); i.classList.add('saved'); } catch (e) { fail(e); }
      };
      i.addEventListener('change', save);
      i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const all = [...el.querySelectorAll('[data-cnt]')]; const nx = all[all.indexOf(i) + 1]; if (nx) nx.focus(); else i.blur(); } });
    });
  };
  draw();
  ctx.sub(on('stock', () => { if (!countMode && !document.activeElement?.matches('#sq')) draw(); }));
  ctx.sub(on('suppliers', draw));
  if (ctx.arg && S.items[ctx.arg]) setTimeout(() => openItem(ctx.arg), 0);
}

function openItem(id) {
  const it = id ? S.items[id] : { n: '', u: '', m: '', e: false, b: [] };
  let batches = (it.b || []).map(b => ({ ...b }));
  const ed = canEdit();
  const dis = ed ? '' : 'disabled';
  const bRows = () => batches.map((b, i) => `<div class="field-row"><input class="inp" data-bq="${i}" inputmode="decimal" placeholder="الكمية" value="${b.q === '' || b.q == null ? '' : b.q}" ${dis}><input class="inp" type="month" data-be="${i}" value="${esc(b.e || '')}" aria-label="شهر انتهاء الصلاحية" ${dis}>${ed ? `<button class="x" data-bx="${i}" aria-label="حذف">${ico('close')}</button>` : ''}</div>`).join('') || '<p class="status">لا توجد كميات مسجلة.</p>';
  openSheet(`${sheetHead(id ? esc(it.n) : 'صنف جديد', 'box')}
    <div class="grid2">${field('in', 'اسم الصنف', inp('in', it.n, dis))}${field('iu', 'الاستخدام', inp('iu', it.u, dis))}
    ${field('im', 'الحد الأدنى (رقم يُنبه عنده)', inp('im', typeof it.min === 'number' ? it.min : (minOf(it) || ''), `inputmode="decimal" ${dis}`))}
    ${field('isup', 'الشركة المورّدة', sel('isup', [['', '—'], ...S.suppliers.map(s => [s.id, s.name])], it.sup || '', dis))}</div>
    ${it.m ? `<p class="status">الحد الأدنى في التطبيق القديم: ${esc(it.m)}</p>` : ''}
    <label class="check"><span>صنف أساسي (تنبيه عاجل عند نفاده)</span><input type="checkbox" id="ie" ${it.e ? 'checked' : ''} ${dis}></label>
    <div class="panel"><div class="ph"><h3>الكميات وتواريخ الصلاحية</h3>${ed ? `<button class="btn sm" id="badd">${ico('plus')} إضافة دفعة</button>` : ''}</div><div id="bl" class="col">${bRows()}</div></div>
    ${field('int', 'ملاحظات', area('int', it.nt || '', dis))}
    <div class="btns">${ed ? '<button class="btn primary" id="isave">حفظ</button>' : ''}${id && ed ? '<button class="btn" id="iord">أضف للطلبية</button>' : ''}<button class="btn" data-close>إغلاق</button>${id && can('stockApprove') ? '<button class="btn danger" id="idel">حذف الصنف</button>' : ''}</div>`, { narrow: true, label: 'صنف' });
  if (!ed) return;
  const sync = () => { $('bl').querySelectorAll('[data-bq]').forEach(i => { batches[+i.dataset.bq].q = i.value; }); $('bl').querySelectorAll('[data-be]').forEach(i => { batches[+i.dataset.be].e = i.value; }); };
  $('badd').addEventListener('click', () => { sync(); batches.push({ q: '', e: '' }); $('bl').innerHTML = bRows(); });
  $('bl').addEventListener('click', e => { const x = e.target.closest('[data-bx]'); if (x) { sync(); batches.splice(+x.dataset.bx, 1); $('bl').innerHTML = bRows(); } });
  $('isave').addEventListener('click', async () => {
    sync();
    const name = $('in').value.trim(); if (!name) return toast('اكتب اسم الصنف.', 'bad');
    const obj = { ...it, n: name, u: $('iu').value.trim(), e: $('ie').checked, sup: $('isup').value, nt: $('int').value.trim(), b: batches.filter(b => String(b.q).trim() !== '' || b.e).map(b => ({ e: b.e || '', q: num(b.q) })), ts: Date.now() };
    const mv = $('im').value.trim(); if (mv !== '') obj.min = num(mv); else delete obj.min;
    const key = id || 'c' + Date.now().toString(36);
    try { await db.update(DOC, { ['items.' + key]: obj }); if (!id) audit('صنف جديد: ' + name); closeSheet(); toast('تم الحفظ.'); } catch (e) { fail(e); }
  });
  if ($('iord')) $('iord').addEventListener('click', () => addToOrder(id));
  if ($('idel')) $('idel').addEventListener('click', async () => { if (!(await confirmBox(`حذف «${esc(it.n)}» نهائيًا من المخزن؟`, 'حذف'))) return; try { await db.update(DOC, { ['items.' + id]: db.DELETE, ['order.' + id]: db.DELETE }); audit('حذف صنف: ' + it.n); toast('تم الحذف.'); } catch (e) { fail(e); } });
}

async function addToOrder(id, qty = 1) {
  try { await db.update(DOC, { ['order.' + id]: { q: qty, at: Date.now() } }); toast('أُضيف للطلبية.'); } catch (e) { fail(e); }
}

// ---------- shortages & expiry ----------
export function mountAlerts(el, ctx) {
  const draw = () => {
    const f = stockFlags(S.items), ord = S.stockOrder || {};
    const list = (title, arr, tone) => P(`${title} <span class="num">(${ar(arr.length)})</span>`, arr.length ? `<ul class="rows">${arr.map(x => `<li><div class="rt"><b>${esc(x.n)}</b><span>الكمية ${fmtQ(qtyOf(x))}${nearestExp(x) ? ' · صلاحية ' + fmtExp(nearestExp(x)) : ''}</span></div><div class="rr">${PL(tone[0], tone[1])}${canEdit() ? (ord[x.id] ? PL('في الطلبية', 'info') : `<button class="btn sm" data-ord="${x.id}">أضف للطلبية</button>`) : ''}<button class="btn sm" data-it="${x.id}">فتح</button></div></li>`).join('')}</ul>` : EMPTY('لا شيء.'));
    el.innerHTML = `<div class="grid2">${list('منتهي الصلاحية', f.expired, ['منتهي', 'crit'])}${list('أساسي نفد', f.outEss, ['نفد', 'crit'])}${list('تنتهي خلال ٦٠ يومًا', f.soon, ['قريب', 'warn'])}${list('وصل للحد الأدنى', f.low, ['ناقص', 'warn'])}</div>`;
    el.onclick = e => { const o = e.target.closest('[data-ord]'); if (o) return addToOrder(o.dataset.ord); const b = e.target.closest('[data-it]'); if (b) openItem(b.dataset.it); };
  };
  draw(); ctx.sub(on('stock', draw));
}

// ---------- order list → WhatsApp per supplier ----------
export function mountOrder(el, ctx) {
  const draw = () => {
    const ord = S.stockOrder || {}, ids = Object.keys(ord).filter(id => S.items[id]);
    const groups = {};
    ids.forEach(id => { const s = S.items[id].sup || ''; (groups[s] = groups[s] || []).push(id); });
    el.innerHTML = ids.length ? Object.entries(groups).map(([sid, list]) => {
      const sup = S.suppliers.find(s => s.id === sid);
      const text = `طلبية ${S.clinic.name || 'العيادة'} — ${today()}\n` + list.map((id, i) => `${i + 1}. ${S.items[id].n} — ${ord[id].q}`).join('\n');
      return P(sup ? esc(sup.name) : 'بدون شركة محددة', `<ul class="rows">${list.map(id => `<li><div class="rt"><b>${esc(S.items[id].n)}</b><span>المتوفر ${fmtQ(qtyOf(S.items[id]))}</span></div><div class="rr">${canEdit() ? `<input class="inp" data-oq="${id}" inputmode="decimal" style="width:80px" value="${ord[id].q}" aria-label="الكمية المطلوبة"><button class="x" data-orx="${id}" aria-label="إزالة">${ico('close')}</button>` : ar(ord[id].q)}</div></li>`).join('')}</ul>
        <div class="btns">${sup && sup.phone ? `<a class="btn primary" target="_blank" rel="noopener" href="${wa(sup.phone, text)}">إرسال الطلبية على واتساب</a>` : '<span class="status">أضف رقم واتساب للشركة من تبويب الموردين لإرسال الطلبية.</span>'}<button class="btn" data-copy="${esc(text)}">نسخ النص</button>${canEdit() ? `<button class="btn" data-done="${list.join(',')}">تم الطلب (مسح القائمة)</button>` : ''}</div>`);
    }).join('') : P('الطلبية', EMPTY('الطلبية فارغة. أضف الأصناف من «النواقص والصلاحية» أو من صفحة الصنف.'));
    el.onclick = async e => {
      const x = e.target.closest('[data-orx]'); if (x) { try { await db.update(DOC, { ['order.' + x.dataset.orx]: db.DELETE }); } catch (er) { fail(er); } return; }
      const c = e.target.closest('[data-copy]'); if (c) { try { await navigator.clipboard.writeText(c.dataset.copy); toast('تم النسخ.'); } catch (er) { toast('تعذّر النسخ.'); } return; }
      const d = e.target.closest('[data-done]'); if (d) { const upd = {}; d.dataset.done.split(',').forEach(id => { upd['order.' + id] = db.DELETE; }); try { await db.update(DOC, upd); audit('تم إرسال طلبية'); toast('تم.'); } catch (er) { fail(er); } }
    };
    el.querySelectorAll('[data-oq]').forEach(i => i.addEventListener('change', async () => { try { await db.update(DOC, { ['order.' + i.dataset.oq + '.q']: num(i.value) }); } catch (er) { fail(er); } }));
  };
  draw(); ctx.sub(on('stock', draw)); ctx.sub(on('suppliers', draw));
}

// ---------- suppliers ----------
export function mountSuppliers(el, ctx) {
  const draw = () => {
    el.innerHTML = P('الشركات المورّدة', `${S.suppliers.length ? `<ul class="rows">${S.suppliers.map(s => `<li><div class="rt"><b>${esc(s.name)}</b><span dir="ltr">${esc(s.phone || '')}</span>${s.note ? `<span>${esc(s.note)}</span>` : ''}</div><div class="rr">${s.phone ? `<a class="btn sm" target="_blank" rel="noopener" href="${wa(s.phone)}">واتساب</a>` : ''}${canEdit() ? `<button class="btn sm" data-se="${s.id}">تعديل</button>` : ''}</div></li>`).join('')}</ul>` : EMPTY('لا توجد شركات بعد.')}
      ${canEdit() ? `<div class="btns"><button class="btn primary" id="sadd">${ico('plus')} شركة جديدة</button></div>` : ''}
      <p class="status">حسابات الموردين (الفواتير والمدفوعات) ستكون في «الماليات» في مرحلة قادمة.</p>`);
    el.onclick = e => { const b = e.target.closest('[data-se]'); if (b) edit(b.dataset.se); if (e.target.closest('#sadd')) edit(null); };
  };
  const edit = id => {
    const s = id ? S.suppliers.find(x => x.id === id) : { name: '', phone: '', note: '' };
    openSheet(`${sheetHead(id ? 'تعديل شركة' : 'شركة جديدة', 'box')}${field('sn', 'الاسم', inp('sn', s.name))}${field('sp', 'رقم الواتساب', inp('sp', s.phone, 'dir="ltr" inputmode="tel"'))}${field('so', 'ملاحظات', area('so', s.note))}
      <div class="btns"><button class="btn primary" id="ss">حفظ</button><button class="btn" data-close>إلغاء</button>${id ? '<button class="btn danger" id="sdel">حذف</button>' : ''}</div>`, { narrow: true });
    const save = async list => { try { await db.set('settings/suppliers', { list }); closeSheet(); toast('تم الحفظ.'); } catch (e) { fail(e); } };
    $('ss').addEventListener('click', () => {
      const name = $('sn').value.trim(); if (!name) return toast('اكتب الاسم.', 'bad');
      const rec = { id: id || Date.now().toString(36), name, phone: $('sp').value.trim(), note: $('so').value.trim() };
      save(id ? S.suppliers.map(x => x.id === id ? rec : x) : [...S.suppliers, rec]);
    });
    if ($('sdel')) $('sdel').addEventListener('click', async () => { if (await confirmBox('حذف الشركة؟', 'حذف')) save(S.suppliers.filter(x => x.id !== id)); });
  };
  draw(); ctx.sub(on('suppliers', draw));
}
