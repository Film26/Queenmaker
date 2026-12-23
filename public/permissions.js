// public/permissions.js
// What each user may use: ticked per user in Settings > จัดการผู้ใช้งานระบบ (add / edit user) and stored on the
// user (users.permissions, lib/userStore.js). A user without their own list uses their role's defaults (DEFAULTS,
// or the org's older role checklist, config key RolePermissions). Super Admin always has everything (no lockout),
// and only a Super Admin can open Settings beyond Import Data.
// Shared by the server (lib/permissions.js re-exports it; lib/session.js getAuthorizedUser attaches the live list
// to every request, so a change applies at once) and the Settings page (window.QMPermissions, for the checklist).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QMPermissions = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // group = the duty the function belongs to (Settings shows the checklist and the หน้าที่ column grouped by it)
  const FEATURES = [
    { id: 'dashboard', group: 'Dashboard', short: 'CRM Dashboard', label: 'CRM Dashboard (Overview / Executive / Migration / Retention / Cohort)' },
    { id: 'aiAnalytics', group: 'Dashboard', short: 'AI Analytics', label: 'AI Analytics' },
    { id: 'kpiSetting', group: 'Dashboard', short: 'KPI Setting', label: 'KPI Setting (แก้เป้า KPI)' },
    { id: 'membership', group: 'Membership', short: 'ดูทั้งหน้า', label: 'ดูทั้งหน้า (การ์ดระดับ ตัวเลขสรุป รายละเอียดลูกค้า อัปเดตชีต Membership)' },
    { id: 'membershipList', group: 'Membership', short: 'รายชื่อ + โน้ต/สถานะ', label: 'รายชื่อสมาชิก เพิ่มโน้ตและสถานะ' },
    { id: 'assign', group: 'Membership', short: 'Assign', label: 'Assign ย้ายลูกค้าให้แอดมินดูแล' },
    { id: 'import', group: 'ข้อมูล', short: 'Import', label: 'Import Data (นำเข้าไฟล์ / เชื่อม Google Sheet)' },
    { id: 'export', group: 'ข้อมูล', short: 'Export', label: 'Export Data' }
  ];
  const FEATURE_IDS = FEATURES.map(f => f.id);
  const ROLES = ['Super Admin', 'CEO', 'Manager', 'Sales Admin'];
  // Same access as before the checklist existed, except that a Sales Admin now works only in Membership.
  const DEFAULTS = {
    'Super Admin': FEATURE_IDS.slice(),
    CEO: ['dashboard', 'aiAnalytics', 'kpiSetting', 'membership', 'membershipList', 'import', 'export'],
    Manager: ['dashboard', 'aiAnalytics', 'kpiSetting', 'membership', 'membershipList', 'assign'],
    'Sales Admin': ['membershipList']
  };
  const CONFIG_KEY = 'RolePermissions';

  // saved: the org's RolePermissions object (or undefined) -> { role: [feature ids] } for every role
  function resolve(saved) {
    const out = {};
    ROLES.forEach(role => {
      const list = role !== 'Super Admin' && saved && Array.isArray(saved[role]) ? saved[role] : DEFAULTS[role];
      out[role] = FEATURE_IDS.filter(id => list.indexOf(id) !== -1);
    });
    return out;
  }

  // Validates what Settings sends; Super Admin is not stored (always everything).
  function clean(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(CONFIG_KEY + ' must be an object');
    const out = {};
    ROLES.filter(r => r !== 'Super Admin').forEach(role => {
      const list = input[role];
      if (!Array.isArray(list) || list.some(id => FEATURE_IDS.indexOf(id) === -1)) throw new Error('สิทธิ์ของ ' + role + ' ไม่ถูกต้อง');
      out[role] = FEATURE_IDS.filter(id => list.indexOf(id) !== -1);
    });
    return out;
  }

  // A user's own list as Settings sends it -> cleaned list (known ids, fixed order); null = use the role's defaults
  function cleanList(list) {
    if (list === null || list === undefined) return null;
    if (!Array.isArray(list) || list.some(id => FEATURE_IDS.indexOf(id) === -1)) throw new Error('สิทธิ์การเข้าถึงไม่ถูกต้อง');
    return FEATURE_IDS.filter(id => list.indexOf(id) !== -1);
  }

  // What a user may use: everything for Super Admin, else their own list, else their role's defaults
  function forUser(role, ownList, savedRoleConfig) {
    if (role === 'Super Admin') return FEATURE_IDS.slice();
    if (Array.isArray(ownList)) return FEATURE_IDS.filter(id => ownList.indexOf(id) !== -1);
    return resolve(savedRoleConfig)[role] || [];
  }

  // 'full' | 'list' | null - how much of the Membership page the permissions allow
  function membershipLevel(perms) {
    if (perms.indexOf('membership') !== -1) return 'full';
    if (perms.indexOf('membershipList') !== -1) return 'list';
    return null;
  }

  // Goes straight to Membership after logging in (no second login) and has no dashboard: a Sales Admin always,
  // any other user (not Super Admin) whose ticks are only in Membership.
  function membershipOnly(role, perms) {
    if (role === 'Super Admin' || membershipLevel(perms) === null) return false;
    return role === 'Sales Admin' || !['dashboard', 'aiAnalytics', 'kpiSetting', 'import'].some(id => perms.indexOf(id) !== -1);
  }

  return { FEATURES, FEATURE_IDS, ROLES, DEFAULTS, CONFIG_KEY, resolve, clean, cleanList, forUser, membershipLevel, membershipOnly };
});
