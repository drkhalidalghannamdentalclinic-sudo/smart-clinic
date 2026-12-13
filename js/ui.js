// Small UI helpers shared by every screen.
const IC = {
  cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h2M14 14h2M8 18h2"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><circle cx="12" cy="13" r="2.2"/><path d="M8.5 18.5a3.8 3.8 0 0 1 7 0"/>',
  box: '<path d="M21 8 12 3 3 8l9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  money: '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6 10v5M18 10v5"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  ai: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  mega: '<path d="M3 10v4a1 1 0 0 0 1 1h3l6 4V5L7 9H4a1 1 0 0 0-1 1z"/><path d="M17 8.5a5 5 0 0 1 0 7"/><path d="M20 5.5a9 9 0 0 1 0 13"/>',
  gear: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  tooth: '<path d="M7 3c-2.5 0-4 2-4 4.5 0 3 1.5 4.5 2 7.5.4 2.6 1 6 2.5 6s1.6-3.5 2.5-5.5c.4-1 1.6-1 2 0 .9 2 1 5.5 2.5 5.5s2.1-3.4 2.5-6c.5-3 2-4.5 2-7.5C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3z"/>',
  out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  vol: '<path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  mute: '<path d="M4 10v4h3l5 4V6L7 10H4z"/><path d="M16 9l5 6M21 9l-5 6"/>'
};
export const ico = (k, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const ar = n => Number(n || 0).toLocaleString('ar-EG');
export const egp = n => ar(Math.round(Number(n || 0))) + ' ج.م';
export const $ = id => document.getElementById(id);
export const num = v => { const n = parseFloat(String(v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(',', '.')); return isNaN(n) ? 0 : n; };

// ---- dates (local time) ----
const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => isoDate(new Date());
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return isoDate(d); };
export const dayName = iso => new Date(iso + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long' });
export const fmtDate = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
export const fmtShort = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }) : '';
export const fmtTime = hhmm => { if (!hhmm) return ''; const [h, m] = hhmm.split(':').map(Number); const h12 = h % 12 || 12; return `${ar(h12)}:${m < 10 ? '٠' + ar(m) : ar(m)} ${h < 12 ? 'ص' : 'م'}`; };
export const nowHHMM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const toMin = hhmm => { const [h, m] = (hhmm || '0:0').split(':').map(Number); return h * 60 + m; };
export const fromMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const ageFrom = dob => { if (!dob) return null; const d = new Date(dob), n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };

// ---- building blocks (strings) ----
export const PL = (t, tone = 'ok') => `<span class="pill ${tone}">${t}</span>`;
export const P = (title, body, extra = '') => `<section class="panel"><div class="ph"><h3>${title}</h3>${extra}</div>${body}</section>`;
export const L = rows => rows.length ? `<ul class="rows">${rows.map(r => `<li><div class="rt"><b>${r[0]}</b>${r[1] ? `<span>${r[1]}</span>` : ''}</div><div class="rr">${r[2] || ''}</div></li>`).join('')}</ul>` : '';
export const TB = (h, rows, cls = '') => `<div class="tbl-wrap"><table class="${cls}"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
export const COLS = (a, b, rev) => `<div class="cols ${rev ? 'rev' : ''}"><div class="col">${a}</div><div class="col">${b}</div></div>`;
export const KP = arr => `<div class="kpis">${arr.map(k => `<div class="kpi"><span class="k">${k[0]}</span><b class="v ${k[2] || ''}">${k[1]}</b></div>`).join('')}</div>`;
export const EMPTY = t => `<p class="empty">${t}</p>`;
export const field = (id, label, input) => `<label class="field" for="${id}">${label}${input}</label>`;
export const inp = (id, val = '', attrs = '') => `<input id="${id}" class="inp" value="${esc(val)}" ${attrs}>`;
export const sel = (id, opts, val, attrs = '') => `<select id="${id}" class="inp" ${attrs}>${opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
export const area = (id, val = '', attrs = '') => `<textarea id="${id}" class="inp" ${attrs}>${esc(val)}</textarea>`;

// ---- toast ----
export function toast(msg, tone) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast' + (tone ? ' ' + tone : ''); t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3200);
}
export function fail(e) { console.error(e); const c = e && e.code; toast(c === 'permission-denied' ? 'ليس لديك صلاحية لهذا الإجراء.' : c === 'unavailable' ? 'لا يوجد اتصال الآن؛ سيُحفظ عند عودة الإنترنت.' : 'تعذّر الحفظ: ' + (e && e.message || e), 'bad'); }

// ---- dialog ----
let onCloseCb = null;
export function openSheet(html, { wide = false, narrow = false, label = '', onClose } = {}) {
  const s = $('sheet');
  s.className = 'sheet' + (wide ? ' wide' : '') + (narrow ? ' narrow' : '');
  s.setAttribute('aria-label', label);
  s.innerHTML = html; $('scrim').hidden = false; onCloseCb = onClose || null;
  const f = s.querySelector('input,select,textarea,button:not([data-close])'); if (f) f.focus();
  return s;
}
export function closeSheet() { $('scrim').hidden = true; $('sheet').innerHTML = ''; const cb = onCloseCb; onCloseCb = null; if (cb) cb(); }
export const sheetHead = (title, icon = 'file') => `<div class="sheet-head"><div class="tile-ico">${ico(icon)}</div><h2>${title}</h2><button class="x" data-close aria-label="إغلاق">${ico('close')}</button></div>`;
export function confirmBox(msg, yesLabel = 'تأكيد') {
  // separate layer so it can sit on top of an open sheet without replacing it
  return new Promise(res => {
    const w = document.createElement('div');
    w.className = 'scrim confirm-layer'; w.dir = 'rtl'; w.lang = 'ar';
    w.innerHTML = `<div class="sheet narrow" role="alertdialog" aria-modal="true"><div class="sheet-head"><div class="tile-ico">${ico('bell')}</div><h2>تأكيد</h2></div><p>${msg}</p><div class="btns"><button class="btn primary" data-y>${yesLabel}</button><button class="btn" data-n>إلغاء</button></div></div>`;
    const done = v => { w.remove(); document.removeEventListener('keydown', key, true); res(v); };
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    w.addEventListener('click', e => { if (e.target.closest('[data-y]')) done(true); else if (e.target.closest('[data-n]') || e.target === w) done(false); e.stopPropagation(); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(w); w.querySelector('[data-y]').focus();
  });
}
// download a file through a link (works outside the claude.ai viewer, e.g. on GitHub Pages)
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const wa = (phone, text) => `https://wa.me/${String(phone || '').replace(/\D/g, '').replace(/^0/, '20')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
export const norm = t => String(t || '').replace(/[ً-ْـ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().trim();
