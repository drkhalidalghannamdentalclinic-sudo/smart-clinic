// Roles and permissions. The same table is enforced on the server in firestore.rules — keep both in step.
export const ROLE = { o: 'المالك', m: 'المدير', d: 'الطبيب', a: 'المساعد' };
export const PERMS = {
  appt: 'المواعيد والحجز',
  pat: 'بيانات المرضى',
  clin: 'الكشف والروشتة ومخطط الأسنان',
  cash: 'الخزينة والتحصيل وإغلاق اليوم',
  fin: 'المصروفات ومراجعة الإغلاق والتقارير',
  finOwner: 'الأرباح والخسائر',
  stock: 'المخزن',
  stockApprove: 'موافقة الطلبيات وحسابات الموردين',
  set: 'إعدادات العيادة',
  setOwner: 'الأسعار والمستخدمون والنسخ الاحتياطي',
  alerts: 'سجل النشاط'
};
export const ROLE_PERMS = {
  o: Object.keys(PERMS),
  m: ['appt', 'pat', 'cash', 'fin', 'stock', 'stockApprove', 'set', 'alerts'],
  d: ['appt', 'pat', 'clin'],
  a: ['appt', 'pat', 'cash', 'stock']
};
// grants: { perm: 0 (permanent) | expiry time in ms }
export function can(user, p) {
  if (!user || !user.active) return false;
  if (user.role === 'o') return true;
  if ((ROLE_PERMS[user.role] || []).includes(p)) return true;
  if (p === 'clin' && user.doctor) return true;
  const g = (user.grants || {})[p];
  return g === 0 || (typeof g === 'number' && g > Date.now());
}
