// App shell: sign-in, first-run owner setup, header (search + urgent alerts), 9-tile home and tile workspaces.
import * as db from './db.js';
import { ROLE } from './perm.js';
import { S, startState, stopState, on, can, NAV } from './state.js';
import { $, ico, esc, ar, toast, fail, openSheet, closeSheet, sheetHead, norm, fmtDate, today } from './ui.js';
import { computeAlerts, openAlerts, startSound, stopSound } from './alerts.js';
import { TILES } from './tiles.js';

const VIEW = { tile: null, tab: null, arg: null };
let cleanups = [], shellSubs = [];
const cleanup = () => { cleanups.forEach(f => { try { f(); } catch (e) {} }); cleanups = []; };

// ---------- boot ----------
(async function boot() {
  try { await db.initDB(); } catch (e) { $('root').innerHTML = `<p class="empty">تعذّر الاتصال بقاعدة البيانات: ${esc(e.message)}</p>`; return; }
  db.onAuth(async email => {
    cleanup(); stopState(); stopSound(); closeSheet(); shellSubs.forEach(f => f()); shellSubs = [];
    if (!email) return renderLogin();
    let me = null;
    try { me = await db.get('users/' + email); } catch (e) { me = null; }
    if (!me) {
      let owner = null; try { owner = await db.get('meta/owner'); } catch (e) {}
      if (!owner) return renderClaimOwner(email);
      return renderNoAccess(email);
    }
    if (!me.active) return renderNoAccess(email, true);
    S.me = me; startState(); renderShell();
  });
})();

// ---------- sign-in ----------
function renderLogin() {
  const local = db.DB.mode === 'local';
  $('root').innerHTML = `<div class="login"><form class="login-card" id="lf" novalidate>
    <div class="brand"><div class="mark">${ico('tooth')}</div><div><h1>SmartClinic</h1><p>${local ? 'وضع التجربة: البيانات محفوظة على هذا الجهاز فقط' : 'سجّل الدخول بالبريد الإلكتروني وكلمة المرور'}</p></div></div>
    <label class="field" for="lu">البريد الإلكتروني<input id="lu" type="email" autocomplete="username" dir="ltr" required></label>
    ${local ? '' : '<label class="field" for="lp">كلمة المرور<input id="lp" type="password" autocomplete="current-password" required></label>'}
    <div class="err" id="lerr" role="alert"></div>
    <button class="btn primary" type="submit">دخول</button>
    ${local ? '<p class="banner info">لم يُربط البرنامج بقاعدة البيانات السحابية بعد. جرّبه بحرية؛ أول بريد يدخل يصبح «المالك». لا تُدخل بيانات مرضى حقيقية في وضع التجربة على جهاز مشترك.</p>' : '<button class="linkbtn" type="button" id="forgot">نسيت كلمة المرور؟</button>'}
  </form></div>`;
  $('lf').addEventListener('submit', async e => {
    e.preventDefault();
    const u = $('lu').value.trim(), p = local ? '' : $('lp').value;
    if (!u || (!local && !p)) { $('lerr').textContent = 'أدخل البريد الإلكتروني' + (local ? '.' : ' وكلمة المرور.'); return; }
    try { await db.signIn(u, p); if (local) location.reload(); }
    catch (err) { $('lerr').textContent = /invalid|wrong|user-not-found|credential/i.test(err.code || '') ? 'البريد أو كلمة المرور غير صحيحة.' : 'تعذّر الدخول: ' + (err.code || err.message); }
  });
  if ($('forgot')) $('forgot').addEventListener('click', async () => {
    const u = $('lu').value.trim(); if (!u) { $('lerr').textContent = 'اكتب بريدك أولًا ثم اضغط «نسيت كلمة المرور».'; return; }
    try { await db.sendReset(u); toast('أُرسل رابط تغيير كلمة المرور إلى بريدك.'); } catch (err) { $('lerr').textContent = 'تعذّر الإرسال: ' + (err.code || err.message); }
  });
}

function renderClaimOwner(email) {
  $('root').innerHTML = `<div class="login"><form class="login-card" id="cf" novalidate>
    <div class="brand"><div class="mark">${ico('tooth')}</div><div><h1>أهلًا بك</h1><p>هذا أول دخول للبرنامج. ستصبح «المالك» وتتحكم في كل شيء.</p></div></div>
    <p class="status" dir="ltr">${esc(email)}</p>
    <label class="field" for="cn">اسمك كما سيظهر في البرنامج<input id="cn" required placeholder="مثال: د. خالد"></label>
    <label class="field" for="cc">اسم العيادة<input id="cc" placeholder="مثال: عيادة د. خالد لطب الأسنان"></label>
    <label class="check"><span>أنا طبيب أيضًا (أكتب الكشف والروشتة)</span><input type="checkbox" id="cd" checked></label>
    <div class="err" id="cerr" role="alert"></div>
    <button class="btn primary" type="submit">ابدأ</button>
    <button class="linkbtn" type="button" id="cout">دخول بحساب آخر</button>
  </form></div>`;
  $('cout').addEventListener('click', () => db.signOut().then(() => db.DB.mode === 'local' && location.reload()));
  $('cf').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('cn').value.trim(); if (!name) { $('cerr').textContent = 'اكتب اسمك.'; return; }
    try {
      await db.batch([
        { op: 'set', path: 'users/' + email, data: { name, role: 'o', active: true, doctor: $('cd').checked, grants: {}, createdBy: email, createdAt: Date.now() } },
        { op: 'set', path: 'meta/owner', data: { email, at: Date.now() } }
      ]);
      const clinic = $('cc').value.trim();
      if (clinic) await db.set('settings/clinic', { name: clinic }, true);
      location.reload();
    } catch (err) { $('cerr').textContent = 'تعذّر الحفظ: ' + (err.code || err.message); }
  });
}

function renderNoAccess(email, disabled) {
  $('root').innerHTML = `<div class="login"><div class="login-card">
    <div class="brand"><div class="mark">${ico('lock')}</div><div><h1>${disabled ? 'الحساب موقوف' : 'لا توجد صلاحية'}</h1><p>${disabled ? 'أوقف المالك هذا الحساب.' : 'هذا البريد غير مضاف في العيادة. اطلب من المالك إضافتك من الإعدادات ← المستخدمون.'}</p></div></div>
    <p class="status" dir="ltr">${esc(email)}</p>
    <button class="btn" id="nout">${ico('out')} خروج</button></div></div>`;
  $('nout').addEventListener('click', () => db.signOut().then(() => db.DB.mode === 'local' && location.reload()));
}

// ---------- shell ----------
function renderShell() {
  const me = S.me;
  $('root').innerHTML = `<div class="wrap">
    <header class="top">
      <div class="brand"><div class="mark">${ico('tooth')}</div><div><h1 id="cname">${esc(S.clinic.name || 'SmartClinic')}</h1><p>${fmtDate(today())}${db.DB.mode === 'local' ? ' · <b class="note">وضع التجربة</b>' : ''}</p></div></div>
      <div class="search-wrap"><label class="search" for="q">${ico('search')}<input id="q" type="search" placeholder="ابحث عن مريض بالاسم أو الهاتف، أو عن صنف أو قسم…" autocomplete="off"></label><div class="sres" id="sres" hidden></div></div>
      <button class="urgent calm" id="urgent" aria-label="تنبيهات عاجلة">${ico('bell')}<span>تنبيهات عاجلة</span><span class="count num" id="ucount">٠</span></button>
      <div class="me"><div><b id="mename">${esc(me.name)}</b> <span class="badge r${me.role}">${ROLE[me.role]}${me.doctor && me.role !== 'd' ? ' · طبيب' : ''}</span></div><button class="x" id="logout" aria-label="تسجيل الخروج" title="تسجيل الخروج">${ico('out')}</button></div>
    </header>
    <main id="main"></main>
  </div>`;
  $('q').addEventListener('input', runSearch);
  $('q').addEventListener('keydown', e => { if (e.key === 'Escape') { $('q').value = ''; runSearch(); } });
  $('urgent').addEventListener('click', openAlerts);
  $('logout').addEventListener('click', async () => { cleanup(); stopState(); stopSound(); VIEW.tile = null; try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} await db.signOut(); if (db.DB.mode === 'local') location.reload(); });
  shellSubs.push(on('clinic', () => { if ($('cname')) $('cname').textContent = S.clinic.name || 'SmartClinic'; }));
  shellSubs.push(on('me', () => {
    if (!S.me || !S.me.active) { toast('تم إيقاف حسابك.', 'bad'); db.signOut().then(() => location.reload()); return; }
    if ($('mename')) $('mename').textContent = S.me.name;
  }));
  shellSubs.push(on('*', key => { renderUrgent(); if (!VIEW.tile && ['appts', 'stock', 'tasks', 'close', 'me'].includes(key)) renderHome(); }));
  startSound();
  const h = decodeURIComponent(location.hash.slice(1)).split('/');
  if (TILES.find(t => t.id === h[0])) { VIEW.tile = h[0]; VIEW.tab = h[1] || null; VIEW.arg = h[2] || null; }
  renderMain();
}

function renderUrgent() {
  const b = $('urgent'); if (!b) return;
  const all = computeAlerts(), n = all.filter(a => a.sev !== 'info').length;
  $('ucount').textContent = ar(n);
  b.classList.toggle('calm', n === 0);
}

const visibleTiles = () => TILES.filter(t => !t.show || t.show());
const visibleTabs = t => t.tabs.filter(x => !x.show || x.show());

function renderMain() {
  cleanup(); closeSheet();
  const tile = VIEW.tile && visibleTiles().find(t => t.id === VIEW.tile);
  if (!tile) { VIEW.tile = null; return renderHome(); }
  const tabs = visibleTabs(tile);
  const cur = tabs.find(t => t.id === VIEW.tab) || tabs[0];
  VIEW.tab = cur ? cur.id : null;
  $('main').innerHTML = `<div class="screen">
    <div class="ws-head"><button class="btn sm" id="back">${ico('back')} الرئيسية</button><div class="tile-ico">${ico(tile.ic)}</div><h2>${tile.title}</h2></div>
    ${tabs.length > 1 ? `<div class="tabs" id="tabs">${tabs.map(t => `<button data-tab="${t.id}" aria-pressed="${t === cur}">${t.n}</button>`).join('')}</div>` : ''}
    <div id="tabbody" class="screen"></div></div>`;
  $('back').addEventListener('click', () => go(null));
  if ($('tabs')) $('tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go(tile.id, b.dataset.tab); });
  const ctx = { sub: f => cleanups.push(f), arg: VIEW.arg, refresh: renderMain };
  if (cur) { try { cur.mount($('tabbody'), ctx); } catch (e) { console.error(e); $('tabbody').innerHTML = `<p class="empty">حدث خطأ في هذه الشاشة: ${esc(e.message)}</p>`; } }
  else $('tabbody').innerHTML = '<p class="empty">لا توجد شاشات متاحة لصلاحيتك هنا.</p>';
  try { history.replaceState(null, '', '#' + [tile.id, VIEW.tab, VIEW.arg].filter(Boolean).join('/')); } catch (e) {}
}

function renderHome() {
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  const alerts = computeAlerts();
  const tiles = visibleTiles().map(t => {
    const al = alerts.filter(a => a.tile === t.id || t.id === 'alerts');
    const soon = t.soon;
    const pill = soon ? '<span class="pill muted">قريبًا</span>' : al.length ? `<span class="pill ${al.some(a => a.sev === 'crit') ? 'crit' : al.some(a => a.sev === 'warn') ? 'warn' : 'info'}">${ar(al.length)} يتطلب انتباهًا</span>` : '<span class="pill ok">لا ملاحظات</span>';
    let status = ''; try { status = t.status ? t.status() : ''; } catch (e) {}
    return `<button class="tile" data-id="${t.id}">
      <div class="tile-head"><div class="tile-ico">${ico(t.ic)}</div><h2>${t.title}</h2>${pill}</div>
      <p class="status">${status}</p>
      <div class="chips">${visibleTabs(t).map(x => `<span class="chip">${x.n}</span>`).join('')}</div>
      <div class="tile-foot"><span></span><span>فتح ←</span></div></button>`;
  }).join('');
  $('main').innerHTML = `<div class="wrap">${nextBar()}<div class="board" id="board">${tiles}</div>
    <p class="status" style="text-align:center">SmartClinic · المرحلة الأولى${db.DB.mode === 'local' ? ' · وضع التجربة (هذا الجهاز فقط)' : ''}</p></div>`;
  $('board').addEventListener('click', e => { const t = e.target.closest('.tile'); if (t) go(t.dataset.id); });
}

function nextBar() {
  if (!can('appt')) return '';
  const list = S.apptToday.slice().sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const chair = list.find(a => a.status === 'chair'), waiting = list.filter(a => a.status === 'arrived');
  const next = list.find(a => ['booked', 'confirmed'].includes(a.status));
  const nm = a => `<button class="plink" data-pid="${esc(a.patientId || '')}">${esc(a.patientName || '')}</button>`;
  const html = `<div class="nextbar" id="nextbar">
    <div><span class="eyebrow">على الكرسي</span><b>${chair ? nm(chair) : '—'}</b></div>
    <div><span class="eyebrow">في الانتظار</span><b class="num">${ar(waiting.length)}${waiting[0] ? ' · ' + nm(waiting[0]) : ''}</b></div>
    <div><span class="eyebrow">الموعد التالي</span><b>${next ? nm(next) + ` <span class="status">· ${esc(next.time || '')}</span>` : '—'}</b></div>
    <button class="btn sm" data-go="appointments">فتح المواعيد ←</button></div>`;
  setTimeout(() => { const nb = $('nextbar'); if (nb) nb.addEventListener('click', e => { const p = e.target.closest('[data-pid]'); if (p && p.dataset.pid) return openPatient(p.dataset.pid); const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go); }); }, 0);
  return html;
}

// ---------- navigation ----------
function go(tile, tab = null, arg = null) { VIEW.tile = tile; VIEW.tab = tab; VIEW.arg = arg; renderMain(); window.scrollTo(0, 0); }
function openPatient(pid) { if (pid) go('patients', 'file', pid); }
NAV.go = go; NAV.openPatient = openPatient; NAV.refresh = () => renderMain();
NAV.home = () => { if (!VIEW.tile) renderMain(); };

// ---------- global search ----------
let searchSeq = 0;
async function runSearch() {
  const q = ($('q').value || '').trim(), box = $('sres');
  if (!q) { box.hidden = true; return; }
  const seq = ++searchSeq, n = norm(q), hit = s => norm(s).includes(n);
  const res = [];
  visibleTiles().forEach(t => { if (hit(t.title)) res.push([t.ic, t.title, 'قسم', () => go(t.id)]); visibleTabs(t).forEach(x => { if (hit(x.n)) res.push([t.ic, x.n, 'في ' + t.title, () => go(t.id, x.id)]); }); });
  Object.entries(S.items).filter(([, i]) => hit(i.n)).slice(0, 5).forEach(([id, i]) => res.push(['box', i.n, 'صنف في المخزن', () => go('stock', 'items', id)]));
  const show = () => {
    box.innerHTML = res.length ? res.slice(0, 14).map((r, i) => `<button data-sr="${i}">${ico(r[0])}<span class="rt"><b>${esc(r[1])}</b><span>${esc(r[2])}</span></span></button>`).join('') : '<p class="empty">لا توجد نتائج.</p>';
    box.hidden = false;
    box.onclick = e => { const r = e.target.closest('[data-sr]'); if (!r) return; const fn = res[+r.dataset.sr][3]; $('q').value = ''; box.hidden = true; fn(); };
  };
  show();
  if (n.length >= 2) {
    try {
      const { searchPatients } = await import('./patients.js');
      const ps = await searchPatients(q, 6);
      if (seq !== searchSeq) return;
      res.unshift(...ps.map(p => ['file', p.name, 'ملف مريض' + (p.phone ? ' · ' + p.phone : ''), () => openPatient(p.id)]));
      show();
    } catch (e) { console.warn(e); }
  }
}
document.addEventListener('click', e => { const b = $('sres'); if (b && !b.hidden && !e.target.closest('.search-wrap')) b.hidden = true; });

// ---------- dialogs ----------
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) return closeSheet();
  if (e.target === $('scrim')) return closeSheet();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('scrim').hidden) closeSheet(); });
window.addEventListener('unhandledrejection', e => { if (e.reason && e.reason.code) fail(e.reason); });
export { go, openPatient, openSheet, sheetHead };
