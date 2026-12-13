// Urgent alerts computed live from shared state, with a repeating sound for critical ones.
import { S, can, NAV, userName } from './state.js';
import { $, ico, esc, ar, openSheet, closeSheet, sheetHead, today, nowHHMM, toMin, fmtTime, EMPTY } from './ui.js';
import { stockFlags } from './stock.js';

const TILE_IC = { appointments: 'cal', patients: 'file', finance: 'money', stock: 'box', alerts: 'bell', settings: 'gear' };

export function computeAlerts() {
  if (!S.me) return [];
  const out = [], nowM = toMin(nowHHMM()), me = S.me.id;
  if (can('appt')) {
    const unconf = S.apptTomorrow.filter(a => a.status === 'booked');
    if (unconf.length) out.push({ key: 'unconf', sev: 'warn', tile: 'appointments', t: `${ar(unconf.length)} موعد غدًا غير مؤكد`, d: 'أرسل تذكير واتساب أو اتصل للتأكيد.', act: 'تأكيد المواعيد', go: () => NAV.go('appointments', 'tomorrow') });
    S.apptToday.filter(a => a.status === 'arrived' && a.arrivedAt && (Date.now() - a.arrivedAt) > 20 * 60000).forEach(a =>
      out.push({ key: 'wait' + a.id, sev: 'warn', tile: 'appointments', t: `${a.patientName} ينتظر منذ ${ar(Math.round((Date.now() - a.arrivedAt) / 60000))} دقيقة`, d: 'في الانتظار', act: 'فتح المواعيد', go: () => NAV.go('appointments', 'day') }));
    const late = S.apptToday.filter(a => ['booked', 'confirmed'].includes(a.status) && a.time && toMin(a.time) + 15 < nowM);
    if (late.length) out.push({ key: 'late', sev: 'info', tile: 'appointments', t: `${ar(late.length)} موعد تأخر أصحابها اليوم`, d: late.slice(0, 3).map(a => a.patientName + ' ' + fmtTime(a.time)).join('، '), act: 'تسجيل حضور أو غياب', go: () => NAV.go('appointments', 'day') });
  }
  if (can('stock') || can('stockApprove')) {
    const f = stockFlags(S.items);
    if (f.expired.length) out.push({ key: 'exp', sev: 'crit', tile: 'stock', t: `${ar(f.expired.length)} صنف منتهي الصلاحية`, d: f.expired.slice(0, 3).map(x => x.n).join('، '), act: 'مراجعة', go: () => NAV.go('stock', 'alerts') });
    if (f.outEss.length) out.push({ key: 'oute', sev: 'crit', tile: 'stock', t: `${ar(f.outEss.length)} صنف أساسي نفد`, d: f.outEss.slice(0, 3).map(x => x.n).join('، '), act: 'إضافة للطلبية', go: () => NAV.go('stock', 'alerts') });
    if (f.soon.length) out.push({ key: 'soon', sev: 'warn', tile: 'stock', t: `${ar(f.soon.length)} صنف تنتهي صلاحيته خلال ٦٠ يومًا`, d: f.soon.slice(0, 3).map(x => x.n).join('، '), act: 'مراجعة', go: () => NAV.go('stock', 'alerts') });
    if (f.low.length) out.push({ key: 'low', sev: 'info', tile: 'stock', t: `${ar(f.low.length)} صنف وصل للحد الأدنى`, d: f.low.slice(0, 3).map(x => x.n).join('، '), act: 'الطلبية', go: () => NAV.go('stock', 'alerts') });
  }
  const mine = S.tasks.filter(t => !t.to || t.to === me || t.to === 'all');
  mine.filter(t => t.urgent).forEach(t => out.push({ key: 'task' + t.id, sev: 'crit', tile: 'alerts', t: t.title, d: 'مهمة عاجلة من ' + userName(t.createdBy), act: 'فتح المهام', go: () => NAV.go('alerts', 'tasks') }));
  const overdue = mine.filter(t => !t.urgent && t.due && t.due < today());
  if (overdue.length) out.push({ key: 'overdue', sev: 'warn', tile: 'alerts', t: `${ar(overdue.length)} مهمة متأخرة`, d: overdue.slice(0, 3).map(t => t.title).join('، '), act: 'فتح المهام', go: () => NAV.go('alerts', 'tasks') });
  if (can('cash') && !S.closeToday && nowM >= toMin(S.clinic.closeAlert || '21:30'))
    out.push({ key: 'close', sev: 'warn', tile: 'finance', t: 'لم يُغلق اليوم بعد', d: 'عُدّ النقدية وسجّل إغلاق اليوم.', act: 'إغلاق اليوم', go: () => NAV.go('finance', 'close') });
  const order = { crit: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.sev] - order[b.sev]);
}

export const alertRow = (a, i) => `<div class="al ${a.sev}"><div class="tile-ico">${ico(TILE_IC[a.tile] || 'bell')}</div>
  <div class="al-body"><b>${esc(a.t)}</b><span>${esc(a.d || '')}</span></div>
  <div class="al-actions"><button class="btn sm primary" data-al="${i}">${esc(a.act)}</button></div></div>`;

export function openAlerts() {
  const all = computeAlerts();
  all.forEach(a => ACK.add(a.key));
  openSheet(`${sheetHead(`تنبيهات عاجلة <span class="num">(${ar(all.length)})</span>`, 'bell')}
    <div class="btns"><button class="btn sm" id="sndtog">${ico(soundOn() ? 'vol' : 'mute')} ${soundOn() ? 'الصوت يعمل على هذا الجهاز' : 'الصوت مكتوم على هذا الجهاز'}</button></div>
    <div class="al-list" id="allist">${all.length ? all.map(alertRow).join('') : EMPTY('لا توجد تنبيهات الآن.')}</div>`, { narrow: true, label: 'تنبيهات عاجلة' });
  $('allist').addEventListener('click', e => { const b = e.target.closest('[data-al]'); if (b) { closeSheet(); all[+b.dataset.al].go(); } });
  $('sndtog').addEventListener('click', () => { setSound(!soundOn()); closeSheet(); openAlerts(); });
}

// ---------- sound ----------
const ACK = new Set();
let timer = null, actx = null;
const soundOn = () => { try { return localStorage.getItem('sc-sound') !== 'off'; } catch (e) { return true; } };
const setSound = v => { try { localStorage.setItem('sc-sound', v ? 'on' : 'off'); } catch (e) {} };
function beep() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, actx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.3, actx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + t + 0.2);
      o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.22);
    });
  } catch (e) {}
}
function tick() {
  const pending = computeAlerts().filter(a => a.sev === 'crit' && !ACK.has(a.key));
  const u = $('urgent'); if (u) u.classList.toggle('ringing', pending.length > 0);
  if (pending.length && soundOn()) beep();
}
export function startSound() { stopSound(); timer = setInterval(tick, 20000); setTimeout(tick, 1500); document.addEventListener('pointerdown', unlock, { once: true }); }
function unlock() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {} }
export function stopSound() { if (timer) clearInterval(timer); timer = null; }
