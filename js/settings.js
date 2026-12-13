// الإعدادات: العيادة، الخدمات والأسعار والخامات، المستخدمون والصلاحيات والتفويض، النسخ الاحتياطي، حسابي.
import * as db from './db.js';
import { S, can, on, audit } from './state.js';
import { ROLE, PERMS, ROLE_PERMS } from './perm.js';
import { $, ico, esc, ar, egp, num, toast, fail, openSheet, closeSheet, sheetHead, P, PL, EMPTY, field, inp, sel, area, today, confirmBox, download, norm } from './ui.js';

// ---------- clinic ----------
export function mountClinic(el, ctx) {
  const draw = () => {
    const c = S.clinic, ed = can('set'), d = ed ? '' : 'disabled';
    el.innerHTML = P('بيانات العيادة', `<div class="grid2">${field('kn', 'اسم العيادة', inp('kn', c.name || '', d))}${field('kp', 'تليفون العيادة', inp('kp', c.phone || '', 'dir="ltr" ' + d))}
      ${field('ka', 'العنوان', inp('ka', c.address || '', d))}${field('ks', 'مدة الموعد الافتراضية (دقيقة)', sel('ks', [15, 20, 30, 45, 60].map(m => [m, ar(m)]), c.slot || 30, d))}
      ${field('ko', 'بداية العمل', inp('ko', c.open || '10:00', 'type="time" ' + d))}${field('kc', 'نهاية العمل', inp('kc', c.close || '22:00', 'type="time" ' + d))}
      ${field('kal', 'تنبيه «لم يُغلق اليوم» بعد الساعة', inp('kal', c.closeAlert || '21:30', 'type="time" ' + d))}${field('kf', 'سطر أسفل الروشتة', inp('kf', c.rxFooter || '', d))}</div>
      ${field('kt', 'نص رسالة تذكير الموعد (واتساب) — {الاسم} {العيادة} {اليوم} {الوقت}', area('kt', c.reminderTpl || 'أهلًا {الاسم}، نذكّرك بموعدك في {العيادة} يوم {اليوم} الساعة {الوقت}. للتأكيد ردّ بكلمة «تمام». شكرًا.', d))}
      ${field('kr', 'نص رسالة الاستدعاء للمتابعة (التسويق) — {الاسم} {العيادة}', area('kr', c.recallTpl || 'أهلًا {الاسم}، مرّ وقت على آخر زيارة لك في {العيادة}. ننصح بكشف دوري وتنظيف. يسعدنا حجز موعد لك.', d))}
      ${ed ? '<div class="btns"><button class="btn primary" id="ksave">حفظ</button></div>' : '<p class="status">التعديل للمدير أو المالك.</p>'}`);
    if (!ed) return;
    $('ksave').addEventListener('click', async () => {
      try { await db.set('settings/clinic', { name: $('kn').value.trim(), phone: $('kp').value.trim(), address: $('ka').value.trim(), slot: Number($('ks').value), open: $('ko').value, close: $('kc').value, closeAlert: $('kal').value, rxFooter: $('kf').value.trim(), reminderTpl: $('kt').value.trim(), recallTpl: $('kr').value.trim() }, true); toast('تم الحفظ.'); } catch (e) { fail(e); }
    });
  };
  draw(); ctx.sub(on('clinic', () => { if (!document.activeElement || !el.contains(document.activeElement)) draw(); }));
}

// ---------- services, prices, materials ----------
export function mountServices(el, ctx) {
  const draw = () => {
    const ed = can('setOwner'), cats = {};
    S.services.forEach(s => { (cats[s.cat || 'عام'] = cats[s.cat || 'عام'] || []).push(s); });
    el.innerHTML = `<section class="panel"><div class="ph"><h3>الخدمات والأسعار</h3>${ed ? `<button class="btn primary" id="vadd">${ico('plus')} خدمة جديدة</button>` : ''}</div>
      <p class="status">كل خدمة لها سعر، ويمكن ربطها بالخامات التي تُخصم من المخزن تلقائيًا عند «إنهاء الزيارة».${ed ? '' : ' التعديل للمالك فقط.'}</p>
      ${S.services.length ? Object.entries(cats).map(([c, list]) => `<p class="eyebrow">${esc(c)}</p><ul class="rows">${list.map(s => `<li><div class="rt"><b>${esc(s.name)}</b><span>${(s.mats || []).length ? 'الخامات: ' + s.mats.map(m => esc((S.items[m.id] || {}).n || '؟') + ' × ' + ar(m.q)).join('، ') : 'بدون خامات مربوطة'}</span></div><div class="rr"><b class="num">${egp(s.price)}</b>${ed ? `<button class="btn sm" data-sv="${s.id}">تعديل</button>` : ''}</div></li>`).join('')}</ul>`).join('') : EMPTY('لم تُضف خدمات بعد.')}
      ${ed && !S.services.length ? '<div class="btns"><button class="btn" id="vstart">إضافة قائمة خدمات مبدئية (بدون أسعار) لأعدّلها</button></div>' : ''}</section>`;
    el.onclick = e => { const b = e.target.closest('[data-sv]'); if (b) editService(b.dataset.sv); if (e.target.closest('#vadd')) editService(null); };
    if ($('vstart')) $('vstart').addEventListener('click', async () => {
      const base = [['كشف', 'تشخيص'], ['استشارة', 'تشخيص'], ['أشعة صغيرة', 'تشخيص'], ['حشو كومبوزيت', 'علاج تحفظي'], ['حشو أملغم/زجاجي', 'علاج تحفظي'], ['علاج عصب - أمامي', 'علاج الجذور'], ['علاج عصب - ضاحك', 'علاج الجذور'], ['علاج عصب - ضرس', 'علاج الجذور'], ['إعادة علاج عصب', 'علاج الجذور'], ['خلع عادي', 'جراحة'], ['خلع جراحي', 'جراحة'], ['ضرس عقل', 'جراحة'], ['تنظيف جير وتلميع', 'لثة'], ['تبييض', 'تجميل'], ['تاج زيركون', 'تركيبات'], ['تاج بورسلين', 'تركيبات'], ['بوست وكور', 'تركيبات'], ['طقم كامل', 'تركيبات'], ['طقم جزئي', 'تركيبات'], ['زرعة', 'زراعة'], ['حشو عصب لبني (Pulpotomy)', 'أطفال'], ['تاج أطفال', 'أطفال'], ['فلورايد', 'أطفال'], ['سد شقوق', 'أطفال']];
      try { await db.set('settings/services', { list: base.map(([name, cat], i) => ({ id: 's' + i + Date.now().toString(36), name, cat, price: 0, mats: [] })) }); toast('أُضيفت القائمة. عدّل الأسعار.'); } catch (er) { fail(er); }
    });
  };
  const editService = id => {
    const s = id ? JSON.parse(JSON.stringify(S.services.find(x => x.id === id))) : { name: '', cat: '', price: '', mats: [] };
    const items = Object.entries(S.items).sort((a, b) => a[1].n.localeCompare(b[1].n, 'ar'));
    const draw2 = () => {
      openSheet(`${sheetHead(id ? 'تعديل خدمة' : 'خدمة جديدة', 'money')}<div class="grid2">${field('sn', 'اسم الخدمة', inp('sn', s.name))}${field('sc', 'التصنيف', inp('sc', s.cat || '', 'list="scats"'))}${field('sp', 'السعر (ج.م)', inp('sp', s.price, 'inputmode="decimal"'))}</div>
        <datalist id="scats">${[...new Set(S.services.map(x => x.cat).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        <div class="panel"><div class="ph"><h3>الخامات المستخدمة (تُخصم من المخزن)</h3></div><div class="col" id="sm">${s.mats.map((m, i) => `<div class="field-row"><span style="flex:1">${esc((S.items[m.id] || {}).n || '؟')}</span><input class="inp" data-mq="${i}" value="${m.q}" inputmode="decimal" style="max-width:90px" aria-label="الكمية"><button class="x" data-mx="${i}" aria-label="حذف">${ico('close')}</button></div>`).join('') || '<p class="status">لا توجد.</p>'}</div>
        ${items.length ? `<div class="field-row"><input class="inp" id="smq" list="smlist" placeholder="اكتب اسم الصنف"><datalist id="smlist">${items.map(([, it]) => `<option value="${esc(it.n)}">`).join('')}</datalist><button class="btn" id="smadd">${ico('plus')} أضف</button></div>` : '<p class="status">ابدأ المخزن أولًا لربط الخامات.</p>'}</div>
        <div class="btns"><button class="btn primary" id="ssave">حفظ</button><button class="btn" data-close>إلغاء</button>${id ? '<button class="btn danger" id="sdel">حذف الخدمة</button>' : ''}</div>`, { narrow: true });
      const sync = () => { s.name = $('sn').value; s.cat = $('sc').value; s.price = $('sp').value; document.querySelectorAll('[data-mq]').forEach(x => { s.mats[+x.dataset.mq].q = num(x.value); }); };
      if ($('smadd')) $('smadd').addEventListener('click', () => { sync(); const n = norm($('smq').value); const hit = items.find(([, it]) => norm(it.n) === n) || items.find(([, it]) => norm(it.n).includes(n)); if (!n || !hit) return toast('اختر صنفًا من القائمة.', 'bad'); s.mats.push({ id: hit[0], q: 1 }); draw2(); });
      $('sm').addEventListener('click', e => { const x = e.target.closest('[data-mx]'); if (x) { sync(); s.mats.splice(+x.dataset.mx, 1); draw2(); } });
      const save = async list => { try { await db.set('settings/services', { list }); closeSheet(); toast('تم الحفظ.'); } catch (e) { fail(e); } };
      $('ssave').addEventListener('click', () => { sync(); if (!s.name.trim()) return toast('اكتب اسم الخدمة.', 'bad'); const rec = { ...s, name: s.name.trim(), cat: s.cat.trim(), price: num(s.price), id: id || 's' + Date.now().toString(36) }; save(id ? S.services.map(x => x.id === id ? rec : x) : [...S.services, rec]); if (id) audit(`تعديل سعر ${rec.name}: ${rec.price}`); });
      if ($('sdel')) $('sdel').addEventListener('click', async () => { if (await confirmBox('حذف الخدمة؟ (الزيارات السابقة لا تتأثر)', 'حذف')) save(S.services.filter(x => x.id !== id)); });
    };
    draw2();
  };
  draw(); ctx.sub(on('services', draw)); ctx.sub(on('stock', draw));
}

// ---------- users, roles and delegation ----------
const grantText = g => g === 0 ? 'دائم' : 'حتى ' + new Date(g).toLocaleDateString('ar-EG');
export function mountUsers(el, ctx) {
  const draw = () => {
    const list = S.users.slice().sort((a, b) => 'omda'.indexOf(a.role) - 'omda'.indexOf(b.role));
    el.innerHTML = `<section class="panel"><div class="ph"><h3>المستخدمون</h3><button class="btn primary" id="uadd">${ico('plus')} مستخدم جديد</button></div>
      <ul class="rows">${list.map(u => { const gr = Object.entries(u.grants || {}).filter(([, g]) => g === 0 || g > Date.now());
        return `<li><div class="rt"><b>${esc(u.name)} <span class="badge r${u.role}">${ROLE[u.role]}${u.doctor && u.role !== 'd' ? ' · طبيب' : ''}</span>${u.active ? '' : ' ' + PL('موقوف', 'crit')}</b><span dir="ltr">${esc(u.id)}</span>${gr.length ? `<span>تفويض: ${gr.map(([p, g]) => esc(PERMS[p] || p) + ' (' + grantText(g) + ')').join('، ')}</span>` : ''}</div><div class="rr"><button class="btn sm" data-ue="${esc(u.id)}">تعديل</button></div></li>`; }).join('')}</ul></section>
      ${P('صلاحيات كل دور', `<div class="tbl-wrap"><table><thead><tr><th>الصلاحية</th>${Object.values(ROLE).map(r => `<th>${r}</th>`).join('')}</tr></thead><tbody>${Object.entries(PERMS).map(([k, v]) => `<tr><td>${v}</td>${Object.keys(ROLE).map(r => `<td>${ROLE_PERMS[r].includes(k) ? '✓' : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="status">المالك يستطيع تفويض أي صلاحية لأي شخص دائمًا أو حتى تاريخ معين من «تعديل».</p>`)}`;
    $('uadd').addEventListener('click', () => editUser(null));
    el.querySelectorAll('[data-ue]').forEach(b => b.addEventListener('click', () => editUser(b.dataset.ue)));
  };
  draw(); ctx.sub(on('users', draw));
}
function editUser(email) {
  const u = email ? JSON.parse(JSON.stringify(S.users.find(x => x.id === email))) : { id: '', name: '', role: 'a', doctor: false, active: true, grants: {} };
  const self = email === S.me.id, fbMode = db.DB.mode === 'firebase';
  openSheet(`${sheetHead(email ? 'تعديل مستخدم' : 'مستخدم جديد', 'lock')}
    <div class="grid2">${field('ue', 'البريد الإلكتروني (للدخول)', inp('ue', u.id, `dir="ltr" type="email" ${email ? 'disabled' : ''}`))}${field('un', 'الاسم', inp('un', u.name))}
    ${field('ur', 'الدور', sel('ur', Object.entries(ROLE), u.role, self ? 'disabled' : ''))}${!email && fbMode ? field('up', 'كلمة مرور مبدئية (٦ أحرف على الأقل)', inp('up', '', 'type="text" autocomplete="new-password"')) : ''}</div>
    <label class="check"><span>طبيب (يكتب الكشف والروشتة ويظهر في المواعيد)</span><input type="checkbox" id="udoc" ${u.doctor || u.role === 'd' ? 'checked' : ''}></label>
    ${self ? '' : `<label class="check"><span>الحساب مفعّل</span><input type="checkbox" id="uact" ${u.active ? 'checked' : ''}></label>`}
    <div class="panel"><div class="ph"><h3>تفويض صلاحيات إضافية</h3></div><p class="status">اختر «دائم» أو تاريخ انتهاء. الصلاحيات الأساسية للدور لا تحتاج تفويضًا.</p>
      <div class="col">${Object.entries(PERMS).map(([k, v]) => { const g = (u.grants || {})[k]; const mode = g === 0 ? 'perm' : typeof g === 'number' && g > Date.now() ? 'until' : '';
        return `<div class="field-row"><span style="flex:1">${v}</span>${sel('g_' + k, [['', '—'], ['perm', 'دائم'], ['until', 'حتى تاريخ']], mode, 'style="max-width:130px" data-g="' + k + '"')}<input type="date" class="inp" id="gd_${k}" style="max-width:160px" value="${mode === 'until' ? new Date(g).toISOString().slice(0, 10) : ''}" ${mode === 'until' ? '' : 'hidden'}></div>`; }).join('')}</div></div>
    ${!fbMode && !email ? '<p class="banner info">في وضع التجربة لا توجد كلمات مرور: الشخص يدخل ببريده فقط على هذا الجهاز.</p>' : ''}
    <div class="err" id="uerr" role="alert"></div>
    <div class="btns"><button class="btn primary" id="usave">حفظ</button><button class="btn" data-close>إلغاء</button></div>`, { narrow: true, label: 'مستخدم' });
  document.querySelectorAll('[data-g]').forEach(s => s.addEventListener('change', () => { $('gd_' + s.dataset.g).hidden = s.value !== 'until'; }));
  $('usave').addEventListener('click', async () => {
    const em = (email || $('ue').value).trim().toLowerCase(), name = $('un').value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { $('uerr').textContent = 'اكتب بريدًا صحيحًا.'; return; }
    if (!name) { $('uerr').textContent = 'اكتب الاسم.'; return; }
    if (!email && S.users.find(x => x.id === em)) { $('uerr').textContent = 'هذا البريد مضاف بالفعل.'; return; }
    const grants = {};
    for (const k of Object.keys(PERMS)) { const m = $('g_' + k).value; if (m === 'perm') grants[k] = 0; if (m === 'until') { const d = $('gd_' + k).value; if (!d) { $('uerr').textContent = 'اختر تاريخ انتهاء التفويض: ' + PERMS[k]; return; } grants[k] = new Date(d + 'T23:59:59').getTime(); } }
    const role = self ? u.role : $('ur').value;
    const rec = { name, role, doctor: role === 'd' || $('udoc').checked, active: self ? true : $('uact').checked, grants };
    try {
      if (!email && fbMode) {
        const pw = $('up').value; if (pw.length < 6) { $('uerr').textContent = 'كلمة المرور ٦ أحرف على الأقل.'; return; }
        try { await db.createAccount(em, pw); } catch (e) { if (e.code !== 'auth/email-already-in-use') throw e; }
      }
      if (email) await db.update('users/' + em, rec); else await db.set('users/' + em, { ...rec, createdBy: db.DB.email, createdAt: Date.now() });
      audit(`${email ? 'تعديل' : 'إضافة'} مستخدم ${name} (${ROLE[role]})`);
      closeSheet(); toast(email ? 'تم الحفظ.' : `أُضيف ${name}. أرسل له البريد وكلمة المرور ليدخل ويغيّرها.`);
    } catch (e) { $('uerr').textContent = 'تعذّر الحفظ: ' + (e.code || e.message); }
  });
}

// ---------- backup ----------
export function mountBackup(el, ctx) {
  const local = db.DB.mode === 'local';
  el.innerHTML = `${P('نسخة احتياطية', `<p class="status">تنزيل ملف فيه كل بيانات العيادة. احفظه في مكان آمن (مثل Google Drive الخاص بك). <b>لا ترفعه على GitHub أبدًا</b> لأنه يحتوي بيانات المرضى.</p>
      <div class="btns"><button class="btn primary" id="bexp">تنزيل نسخة احتياطية الآن</button></div><p class="status" id="blast"></p>`)}
    ${local ? P('وضع التجربة', `<p class="status">البيانات الآن على هذا المتصفح فقط. يمكنك استرجاع نسخة أو مسح كل شيء والبدء من جديد.</p>
      <div class="btns"><label class="btn">استرجاع من ملف<input type="file" id="bimp" accept="application/json" hidden></label><button class="btn danger" id="breset">مسح كل بيانات التجربة</button></div>`) : P('الاسترجاع', '<p class="status">في النسخة السحابية يتم الاسترجاع بمساعدة المطوّر لتجنّب الكتابة فوق بيانات حقيقية بالخطأ.</p>')}`;
  try { const l = localStorage.getItem('sc-last-backup'); if (l) $('blast').textContent = 'آخر نسخة من هذا الجهاز: ' + new Date(+l).toLocaleString('ar-EG'); } catch (e) {}
  $('bexp').addEventListener('click', async () => {
    try { const data = await db.exportAll(); download(`backup-smartclinic-${today()}.json`, JSON.stringify(data)); try { localStorage.setItem('sc-last-backup', String(Date.now())); } catch (e) {} audit('تنزيل نسخة احتياطية'); toast('تم التنزيل.'); } catch (e) { fail(e); }
  });
  if (local) {
    $('bimp').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); if (j.app !== 'SmartClinic') throw new Error('ملف غير صحيح'); if (!(await confirmBox('سيُستبدل كل ما على هذا الجهاز بمحتوى الملف. متابعة؟', 'استرجاع'))) return; db.importLocal(j); location.reload(); } catch (er) { toast('تعذّر الاسترجاع: ' + er.message, 'bad'); }
    });
    $('breset').addEventListener('click', async () => { if (await confirmBox('مسح كل بيانات التجربة على هذا الجهاز نهائيًا؟', 'مسح')) { db.resetLocal(); location.reload(); } });
  }
}

// ---------- my account ----------
export function mountMe(el, ctx) {
  const fbMode = db.DB.mode === 'firebase';
  el.innerHTML = `${P('حسابي', `<ul class="rows"><li><div class="rt"><span>الاسم</span><b>${esc(S.me.name)}</b></div></li><li><div class="rt"><span>البريد</span><b dir="ltr">${esc(S.me.id)}</b></div></li><li><div class="rt"><span>الدور</span><b>${ROLE[S.me.role]}</b></div></li></ul>`)}
    ${fbMode ? P('تغيير كلمة المرور', `<div class="grid2">${field('np', 'كلمة المرور الجديدة', inp('np', '', 'type="password" autocomplete="new-password"'))}${field('np2', 'تأكيدها', inp('np2', '', 'type="password" autocomplete="new-password"'))}</div><div class="btns"><button class="btn primary" id="npsave">تغيير</button></div>`) : ''}
    ${P('هذا الجهاز', `<label class="check"><span>صوت التنبيهات العاجلة</span><input type="checkbox" id="snd" ${localStorage.getItem('sc-sound') !== 'off' ? 'checked' : ''}></label>
      <label class="check"><span>المظهر</span>${sel('theme', [['', 'حسب الجهاز'], ['light', 'فاتح'], ['dark', 'داكن']], localStorage.getItem('sc-theme') || '', 'style="max-width:160px"')}</label>`)}`;
  $('snd').addEventListener('change', e => { try { localStorage.setItem('sc-sound', e.target.checked ? 'on' : 'off'); } catch (er) {} });
  $('theme').addEventListener('change', e => { try { localStorage.setItem('sc-theme', e.target.value); } catch (er) {} applyTheme(); });
  if ($('npsave')) $('npsave').addEventListener('click', async () => {
    const a = $('np').value; if (a.length < 6) return toast('٦ أحرف على الأقل.', 'bad'); if (a !== $('np2').value) return toast('التأكيد غير مطابق.', 'bad');
    try { await db.changePassword(a); toast('تم تغيير كلمة المرور.'); $('np').value = $('np2').value = ''; } catch (e) { toast(e.code === 'auth/requires-recent-login' ? 'سجّل الخروج والدخول مرة أخرى ثم غيّرها.' : 'تعذّر: ' + (e.code || e.message), 'bad'); }
  });
}
export function applyTheme() { let t = ''; try { t = localStorage.getItem('sc-theme') || ''; } catch (e) {} if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
applyTheme();
