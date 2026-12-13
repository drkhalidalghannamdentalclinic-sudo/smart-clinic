// Shared state loaded once after sign-in, plus a tiny event bus so screens can refresh.
import * as db from './db.js';
import { can as canFor } from './perm.js';
import { today, addDays } from './ui.js';

export const S = {
  me: null, users: [], stockOrder: {}, stockExists: false, clinic: {}, services: [], suppliers: [], items: {},
  apptToday: [], apptTomorrow: [], tasks: [], closeToday: null, ready: false
};
const bus = {};
export function on(key, fn) { (bus[key] = bus[key] || new Set()).add(fn); return () => bus[key].delete(fn); }
export function emit(key) { (bus[key] || []).forEach(f => { try { f(); } catch (e) { console.error(e); } }); (bus['*'] || []).forEach(f => { try { f(key); } catch (e) { console.error(e); } }); }
export const can = p => canFor(S.me, p);
export const doctors = () => S.users.filter(u => u.active && (u.role === 'd' || u.doctor));
export const userName = email => { const u = S.users.find(x => x.id === email); return u ? u.name : (email || ''); };

let subs = [];
export function startState() {
  stopState();
  const d0 = today(), d1 = addDays(d0, 1);
  subs.push(db.watchDoc('users/' + db.DB.email, u => { S.me = u; emit('me'); }));
  subs.push(db.watch('users', {}, rows => { S.users = rows; emit('users'); }, () => {}));
  subs.push(db.watchDoc('settings/clinic', d => { S.clinic = d || {}; emit('clinic'); }));
  subs.push(db.watchDoc('settings/services', d => { S.services = (d && d.list) || []; emit('services'); }));
  subs.push(db.watchDoc('settings/suppliers', d => { S.suppliers = (d && d.list) || []; emit('suppliers'); }));
  subs.push(db.watchDoc('stock/items', d => { S.items = (d && d.items) || {}; S.stockOrder = (d && d.order) || {}; S.stockExists = !!d; emit('stock'); }));
  subs.push(db.watch('appointments', { where: [['date', '==', d0]] }, r => { S.apptToday = r.filter(a => a.status !== 'cancelled'); emit('appts'); }));
  subs.push(db.watch('appointments', { where: [['date', '==', d1]] }, r => { S.apptTomorrow = r.filter(a => a.status !== 'cancelled'); emit('appts'); }));
  subs.push(db.watch('tasks', { where: [['done', '==', false]] }, r => { S.tasks = r; emit('tasks'); }));
  subs.push(db.watchDoc('dayCloses/' + d0, d => { S.closeToday = d; emit('close'); }, () => {}));
}
export function stopState() { subs.forEach(u => { try { u(); } catch (e) {} }); subs = []; }

export async function audit(what, ref = '') {
  try { await db.add('audit', { by: db.DB.email, name: S.me ? S.me.name : '', what, ref, at: Date.now() }); } catch (e) { console.warn('audit', e); }
}

// navigation hooks, filled in by app.js (avoids circular imports)
export const NAV = { go: () => {}, openPatient: () => {}, refresh: () => {} };
