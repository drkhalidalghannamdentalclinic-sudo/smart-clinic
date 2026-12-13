// Data layer with two back ends that share one small API:
//  - Firebase (Firestore + Auth) when FIREBASE_CONFIG is set: shared by every device, roles enforced by firestore.rules.
//  - Local trial mode otherwise: everything is kept in this browser's localStorage.
// Paths are always "collection/docId" (no sub-collections). Query: { where: [[field, op, value]], orderBy: [field, 'asc'|'desc'], limit }.
import { FIREBASE_CONFIG } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const DB = { mode: FIREBASE_CONFIG ? 'firebase' : 'local', email: null, uid: null };
let fb = null; // loaded Firebase modules and instances

// ---------- shared helpers ----------
const now = () => Date.now();
const newId = () => now().toString(36) + Math.random().toString(36).slice(2, 8);
function match(doc, where = []) {
  return where.every(([f, op, v]) => {
    const x = f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), doc);
    switch (op) {
      case '==': return x === v;
      case '!=': return x !== v;
      case '>=': return x >= v;
      case '<=': return x <= v;
      case '>': return x > v;
      case '<': return x < v;
      case 'in': return v.includes(x);
      case 'array-contains': return Array.isArray(x) && x.includes(v);
      default: return false;
    }
  });
}
function sortLimit(list, q = {}) {
  if (q.orderBy) { const [f, dir] = q.orderBy; list.sort((a, b) => (a[f] > b[f] ? 1 : a[f] < b[f] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
  return q.limit ? list.slice(0, q.limit) : list;
}
// "items.27.batches" → nested set on a plain object (local mode and optimistic updates)
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  ks.slice(0, -1).forEach(k => { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; });
  const k = ks[ks.length - 1];
  if (val === DELETE) delete o[k]; else if (isInc(val)) o[k] = (Number(o[k]) || 0) + val.__inc; else o[k] = val;
}
export const DELETE = { __delete: true };
// INC(n) adds n to a number field (atomic on Firestore)
export const INC = n => ({ __inc: Number(n) || 0 });
const isInc = v => v && typeof v === 'object' && '__inc' in v;

// ---------- local trial mode ----------
const LKEY = 'smartclinic-local-db-v1';
let LDB = null;
const listeners = new Set();
function lload() { try { LDB = JSON.parse(localStorage.getItem(LKEY)) || {}; } catch (e) { LDB = {}; } }
function lsave() { try { localStorage.setItem(LKEY, JSON.stringify(LDB)); } catch (e) { console.warn('local save failed', e); } }
function lnotify(col) { listeners.forEach(l => { if (!col || l.col === col) l.run(); }); }
function lcol(col) { return (LDB[col] = LDB[col] || {}); }
function split(path) { const i = path.indexOf('/'); return [path.slice(0, i), path.slice(i + 1)]; }
window.addEventListener('storage', e => { if (e.key === LKEY) { lload(); lnotify(); } });

// ---------- init ----------
export async function initDB() {
  if (DB.mode === 'local') { lload(); return; }
  const [app, auth, fs] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
  const a = app.initializeApp(FIREBASE_CONFIG);
  const db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  fb = { app, auth, fs, a, db, au: auth.getAuth(a) };
  // local test only: talk to the Firebase emulators
  if (FIREBASE_CONFIG.__emulator) { auth.connectAuthEmulator(fb.au, 'http://127.0.0.1:9099', { disableWarnings: true }); fs.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
}

// ---------- auth ----------
// Local mode has no passwords: the person picks who they are on this device.
export function onAuth(cb) {
  if (DB.mode === 'local') { const e = sessionStorage.getItem('smartclinic-local-me'); DB.email = e; setTimeout(() => cb(e), 0); return; }
  fb.auth.onAuthStateChanged(fb.au, u => { DB.email = u ? (u.email || '').toLowerCase() : null; DB.uid = u ? u.uid : null; cb(DB.email); });
}
export async function signIn(email, password) {
  email = email.trim().toLowerCase();
  if (DB.mode === 'local') { sessionStorage.setItem('smartclinic-local-me', email); DB.email = email; return; }
  await fb.auth.signInWithEmailAndPassword(fb.au, email, password);
}
export async function signOut() {
  if (DB.mode === 'local') { sessionStorage.removeItem('smartclinic-local-me'); DB.email = null; return; }
  await fb.auth.signOut(fb.au);
}
export async function changePassword(newPass) { if (DB.mode === 'firebase') await fb.auth.updatePassword(fb.au.currentUser, newPass); }
// Creates a sign-in account for a staff member without signing the owner out (uses a second app instance).
export async function createAccount(email, password) {
  email = email.trim().toLowerCase();
  if (DB.mode === 'local') return;
  const second = fb.app.initializeApp(FIREBASE_CONFIG, 'staff-' + now());
  const sa = fb.auth.getAuth(second);
  if (FIREBASE_CONFIG.__emulator) fb.auth.connectAuthEmulator(sa, 'http://127.0.0.1:9099', { disableWarnings: true });
  try { await fb.auth.createUserWithEmailAndPassword(sa, email, password); await fb.auth.signOut(sa); }
  finally { await fb.app.deleteApp(second); }
}
export async function sendReset(email) { if (DB.mode === 'firebase') await fb.auth.sendPasswordResetEmail(fb.au, email.trim().toLowerCase()); }

// ---------- reads ----------
function fbQuery(col, q = {}) {
  const { fs, db } = fb; const parts = [];
  (q.where || []).forEach(([f, op, v]) => parts.push(fs.where(f, op, v)));
  if (q.orderBy) parts.push(fs.orderBy(q.orderBy[0], q.orderBy[1] || 'asc'));
  if (q.limit) parts.push(fs.limit(q.limit));
  return fs.query(fs.collection(db, col), ...parts);
}
const fbDocs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

export function watch(col, q, cb, onErr) {
  if (DB.mode === 'local') {
    const l = { col, run: () => cb(sortLimit(Object.entries(lcol(col)).map(([id, d]) => ({ id, ...d })).filter(d => match(d, q.where)), q)) };
    listeners.add(l); setTimeout(l.run, 0); return () => listeners.delete(l);
  }
  return fb.fs.onSnapshot(fbQuery(col, q), s => cb(fbDocs(s)), e => { console.error(col, e); onErr && onErr(e); });
}
export function watchDoc(path, cb, onErr) {
  if (DB.mode === 'local') {
    const [col, id] = split(path);
    const l = { col, run: () => { const d = lcol(col)[id]; cb(d ? { id, ...d } : null); } };
    listeners.add(l); setTimeout(l.run, 0); return () => listeners.delete(l);
  }
  return fb.fs.onSnapshot(fb.fs.doc(fb.db, path), s => cb(s.exists() ? { id: s.id, ...s.data() } : null), e => { console.error(path, e); onErr && onErr(e); });
}
export async function get(path) {
  if (DB.mode === 'local') { const [col, id] = split(path); const d = lcol(col)[id]; return d ? { id, ...d } : null; }
  const s = await fb.fs.getDoc(fb.fs.doc(fb.db, path)); return s.exists() ? { id: s.id, ...s.data() } : null;
}
export async function query(col, q = {}) {
  if (DB.mode === 'local') return sortLimit(Object.entries(lcol(col)).map(([id, d]) => ({ id, ...d })).filter(d => match(d, q.where)), q);
  return fbDocs(await fb.fs.getDocs(fbQuery(col, q)));
}

// ---------- writes ----------
const stamp = d => ({ ...d, updatedAt: now(), updatedBy: DB.email });
const fbVal = v => v === DELETE ? fb.fs.deleteField() : isInc(v) ? fb.fs.increment(v.__inc) : v;
const fbOut = d => { const o = {}; Object.entries(d).forEach(([k, v]) => { o[k] = fbVal(v); }); return o; };
export const newDocId = newId;
export async function add(col, data) {
  const id = newId();
  await set(col + '/' + id, { ...data, createdAt: now(), createdBy: DB.email });
  return id;
}
export async function set(path, data, merge = false) {
  const d = stamp(data);
  if (DB.mode === 'local') { const [col, id] = split(path); const c = lcol(col); const base = merge ? { ...(c[id] || {}) } : {}; Object.entries(d).forEach(([k, v]) => { if (v === DELETE) delete base[k]; else if (isInc(v)) base[k] = (Number(base[k]) || 0) + v.__inc; else base[k] = v; }); c[id] = base; lsave(); lnotify(col); return; }
  await fb.fs.setDoc(fb.fs.doc(fb.db, path), fbOut(d), { merge });
}
// data keys may be dot paths ("items.27.qty"); value DELETE removes the field
export async function update(path, data) {
  const d = stamp(data);
  if (DB.mode === 'local') { const [col, id] = split(path); const c = lcol(col); if (!c[id]) throw new Error('not found: ' + path); Object.entries(d).forEach(([k, v]) => setPath(c[id], k, v)); lsave(); lnotify(col); return; }
  await fb.fs.updateDoc(fb.fs.doc(fb.db, path), fbOut(d));
}
export async function remove(path) {
  if (DB.mode === 'local') { const [col, id] = split(path); delete lcol(col)[id]; lsave(); lnotify(col); return; }
  await fb.fs.deleteDoc(fb.fs.doc(fb.db, path));
}
// ops: [{ op: 'set'|'update'|'delete', path, data, merge }] — all succeed or none
export async function batch(ops) {
  if (DB.mode === 'local') {
    const snapshot = JSON.stringify(LDB);
    try { for (const o of ops) { if (o.op === 'set') await set(o.path, o.data, o.merge); else if (o.op === 'update') await update(o.path, o.data); else await remove(o.path); } }
    catch (e) { LDB = JSON.parse(snapshot); lsave(); lnotify(); throw e; }
    return;
  }
  const b = fb.fs.writeBatch(fb.db);
  ops.forEach(o => {
    const ref = fb.fs.doc(fb.db, o.path);
    if (o.op === 'set') b.set(ref, fbOut(stamp(o.data)), { merge: !!o.merge });
    else if (o.op === 'update') b.update(ref, fbOut(stamp(o.data)));
    else b.delete(ref);
  });
  await b.commit();
}

// ---------- backup ----------
export const COLLECTIONS = ['users', 'meta', 'settings', 'patients', 'clinical', 'visits', 'prescriptions', 'appointments', 'payments', 'dayCloses', 'expenses', 'stock', 'tasks', 'audit'];
export async function exportAll() {
  const out = { app: 'SmartClinic', version: 1, exportedAt: new Date().toISOString(), mode: DB.mode, data: {} };
  for (const c of COLLECTIONS) { try { out.data[c] = await query(c, {}); } catch (e) { out.data[c] = { error: String(e.code || e.message) }; } }
  return out;
}
// Restore is only offered in trial mode, where it replaces this device's data.
export function importLocal(json) {
  if (DB.mode !== 'local') throw new Error('restore is only available in trial mode');
  const next = {};
  Object.entries(json.data || {}).forEach(([c, rows]) => { if (Array.isArray(rows)) { next[c] = {}; rows.forEach(r => { const { id, ...d } = r; next[c][id] = d; }); } });
  LDB = next; lsave(); lnotify();
}
export function resetLocal() { if (DB.mode !== 'local') return; LDB = {}; lsave(); sessionStorage.removeItem('smartclinic-local-me'); }
