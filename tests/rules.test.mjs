// Security-rules tests. Run: npm install && npm run test:rules  (needs Java for the Firestore emulator)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, writeBatch, deleteDoc } from 'firebase/firestore';

let env;
const OWNER = 'owner@clinic.test', MGR = 'manager@clinic.test', DOC = 'doctor@clinic.test', ASS = 'assistant@clinic.test', STRANGER = 'x@evil.test';
const ctx = email => env.authenticatedContext(email.split('@')[0], { email }).firestore();
const st = (email, extra = {}) => ({ createdBy: email, updatedBy: email, ...extra });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-smartclinic', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'meta/owner'), { email: OWNER });
    await setDoc(doc(db, 'users/' + OWNER), { role: 'o', active: true, grants: {} });
    await setDoc(doc(db, 'users/' + MGR), { role: 'm', active: true, grants: {} });
    await setDoc(doc(db, 'users/' + DOC), { role: 'd', active: true, doctor: true, grants: {} });
    await setDoc(doc(db, 'users/' + ASS), { role: 'a', active: true, grants: {} });
    await setDoc(doc(db, 'patients/p1'), { name: 'مريض', createdBy: ASS, updatedBy: ASS });
    await setDoc(doc(db, 'visits/v1'), { patientId: 'p1', closed: true, createdBy: DOC, updatedBy: DOC });
  });
});

test('first sign-in claims ownership once, a second claim fails', async () => {
  await env.clearFirestore();
  const a = ctx(OWNER), b = writeBatch(a);
  b.set(doc(a, 'users/' + OWNER), { role: 'o', active: true, grants: {} });
  b.set(doc(a, 'meta/owner'), { email: OWNER });
  await assertSucceeds(b.commit());
  const x = ctx(STRANGER), b2 = writeBatch(x);
  b2.set(doc(x, 'users/' + STRANGER), { role: 'o', active: true, grants: {} });
  b2.set(doc(x, 'meta/owner'), { email: STRANGER });
  await assertFails(b2.commit());
});

test('a signed-in stranger with no staff record reads nothing', async () => {
  await assertFails(getDoc(doc(ctx(STRANGER), 'patients/p1')));
});

test('staff cannot change their own role; only the owner edits users', async () => {
  await assertFails(updateDoc(doc(ctx(ASS), 'users/' + ASS), { role: 'o', updatedBy: ASS }));
  await assertFails(updateDoc(doc(ctx(MGR), 'users/' + ASS), { role: 'm', updatedBy: MGR }));
  await assertSucceeds(updateDoc(doc(ctx(OWNER), 'users/' + ASS), { role: 'm', updatedBy: OWNER }));
});

test('assistant can add patients but cannot write the dental chart or prescriptions', async () => {
  await assertSucceeds(setDoc(doc(ctx(ASS), 'patients/p2'), st(ASS, { name: 'جديد' })));
  await assertFails(setDoc(doc(ctx(ASS), 'clinical/p1'), st(ASS, { teeth: {} })));
  await assertFails(setDoc(doc(ctx(ASS), 'prescriptions/r1'), st(ASS, { doctorEmail: ASS })));
});

test('doctor writes the chart and only prescriptions in their own name', async () => {
  await assertSucceeds(setDoc(doc(ctx(DOC), 'clinical/p1'), st(DOC, { teeth: {} })));
  await assertSucceeds(setDoc(doc(ctx(DOC), 'prescriptions/r1'), st(DOC, { doctorEmail: DOC })));
  await assertFails(setDoc(doc(ctx(DOC), 'prescriptions/r2'), st(DOC, { doctorEmail: OWNER })));
});

test('a closed visit can be changed by the owner only', async () => {
  await assertFails(updateDoc(doc(ctx(DOC), 'visits/v1'), { notes: 'x', updatedBy: DOC }));
  await assertSucceeds(updateDoc(doc(ctx(OWNER), 'visits/v1'), { notes: 'x', updatedBy: OWNER }));
});

test('writes must carry the real author', async () => {
  await assertFails(setDoc(doc(ctx(ASS), 'patients/p3'), st(OWNER, { name: 'x' })));
});

test('doctor cannot read payments; assistant can; expenses are for the manager', async () => {
  await assertFails(getDoc(doc(ctx(DOC), 'payments/x')));
  await assertSucceeds(getDoc(doc(ctx(ASS), 'payments/x')));
  await assertFails(getDoc(doc(ctx(ASS), 'expenses/x')));
  await assertSucceeds(getDoc(doc(ctx(MGR), 'expenses/x')));
});

test('a delegation works until it expires (server time)', async () => {
  await env.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), 'users/' + ASS), { 'grants.fin': Date.now() + 3600e3 }); });
  await assertSucceeds(getDoc(doc(ctx(ASS), 'expenses/x')));
  await env.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), 'users/' + ASS), { 'grants.fin': Date.now() - 1000 }); });
  await assertFails(getDoc(doc(ctx(ASS), 'expenses/x')));
  await env.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), 'users/' + ASS), { 'grants.fin': 0 }); });
  await assertSucceeds(getDoc(doc(ctx(ASS), 'expenses/x')));
});

test('a deactivated account loses access', async () => {
  await env.withSecurityRulesDisabled(async c => { await updateDoc(doc(c.firestore(), 'users/' + ASS), { active: false }); });
  await assertFails(getDoc(doc(ctx(ASS), 'patients/p1')));
});

test('prices are owner-only; clinic settings for the manager; nobody deletes a day close or the audit log', async () => {
  await assertFails(setDoc(doc(ctx(MGR), 'settings/services'), st(MGR, { list: [] })));
  await assertSucceeds(setDoc(doc(ctx(OWNER), 'settings/services'), st(OWNER, { list: [] })));
  await assertSucceeds(setDoc(doc(ctx(MGR), 'settings/clinic'), st(MGR, { name: 'x' })));
  await assertSucceeds(setDoc(doc(ctx(ASS), 'dayCloses/2026-12-12'), st(ASS, { counted: 1 })));
  await assertFails(deleteDoc(doc(ctx(OWNER), 'dayCloses/2026-12-12')));
  await assertSucceeds(setDoc(doc(ctx(ASS), 'audit/a1'), { by: ASS, what: 'x' }));
  await assertFails(updateDoc(doc(ctx(OWNER), 'audit/a1'), { what: 'y' }));
});

test('stock: assistant starts it; a doctor may deduct materials but not create it; nobody deletes it', async () => {
  await assertFails(setDoc(doc(ctx(DOC), 'stock/items'), st(DOC, { items: {} })));
  await assertSucceeds(setDoc(doc(ctx(ASS), 'stock/items'), st(ASS, { items: { 1: { n: 'x', b: [{ q: 3 }] } } })));
  await assertSucceeds(updateDoc(doc(ctx(DOC), 'stock/items'), { 'items.1.b': [{ q: 2 }], updatedBy: DOC }));
  await assertFails(deleteDoc(doc(ctx(OWNER), 'stock/items')));
});
