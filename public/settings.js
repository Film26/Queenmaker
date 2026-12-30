// public/settings.js

// Older versions kept the Settings lists in this localStorage key (per browser, shared by every
// account using that browser). They now live on the server per organization (/api/config); this
// key is only read once, by settingsMaybeImportLegacy(), to offer carrying that data over.
const SETTINGS_STORAGE_KEY = 'qm_settings_v1';

const SETTINGS_CATEGORIES = [
  { key: 'Channel', label: 'Channel', sub: 'ช่องทางการขาย', icon: 'fa-bullhorn' },
  { key: 'SubChannel', label: 'Sub Channel', sub: 'ช่องทางการขายย่อย', icon: 'fa-code-branch' },
  { key: 'Product', label: 'Product', sub: 'สินค้าหลัก', icon: 'fa-box' },
  { key: 'SubProduct', label: 'Sub Product', sub: 'สินค้าย่อย', icon: 'fa-boxes-stacked' },
  { key: 'Admin', label: 'Admin', sub: 'ผู้ดูแลระบบ/แอดมิน', icon: 'fa-user-shield' }
];

// เกณฑ์จัดกลุ่ม Sub-Channel ในหน้า Migration (เปอร์เซ็นต์) - เก็บใน config ขององค์กรภายใต้คีย์ MigrationRules
// (เป็น object เดียว ไม่ใช่รายการแบบหมวดอื่น) ลูกค้าปรับเองได้ในแท็บ Migration ของหน้า Settings
//   Vanguard      : % New > vanguardNewMin
//   Migration Hub : (% New + % Migration) > migrationInflowMin และสัดส่วนลูกค้าเดิม (% Migration / (% New + % Migration)) >= migrationExistingMin
//   Cash Cow      : (% New + % Migration) < retentionInflowMin
//   Retention Hub : นอกนั้น ((% New + % Migration) >= retentionInflowMin)
const MIGRATION_RULES_KEY = 'MigrationRules';
const DEFAULT_MIGRATION_RULES = { vanguardNewMin: 70, migrationInflowMin: 70, migrationExistingMin: 80, retentionInflowMin: 30 };

// ค่าเกณฑ์ที่ใช้จริง: ค่าที่องค์กรบันทึกไว้ (ถ้ามี) ทับค่า default ทีละฟิลด์
function stgGetMigrationRules() {
  const saved = (window.AppData && window.AppData.config && window.AppData.config[MIGRATION_RULES_KEY]) || {};
  const out = Object.assign({}, DEFAULT_MIGRATION_RULES);
  Object.keys(DEFAULT_MIGRATION_RULES).forEach(k => {
    const n = Number(saved[k]);
    if (saved[k] !== undefined && saved[k] !== null && saved[k] !== '' && Number.isFinite(n)) out[k] = n;
  });
  return out;
}
window.getMigrationRules = stgGetMigrationRules;

// เกณฑ์แบ่งกลุ่มลูกค้าตามวันที่ซื้อล่าสุด (วัน) - เก็บใน config ขององค์กรภายใต้คีย์ SegmentRules ใช้ใน InsightHub และ Membership
// (คำนวณที่ getCustomerSegments ใน insighthub.js) s1* = นับจากวันซื้อล่าสุด, s2* = บวกเพิ่มจากรอบเติมสินค้า rw (ยกเว้น s2New)
const SEGMENT_RULES_KEY = 'SegmentRules';
const DEFAULT_SEGMENT_RULES = { s1New: 30, s1Active: 90, s1Risk: 120, s2New: 7, s2Active: -8, s2Refill: 3, s2Risk: 59, refillBuffer: 1.1 };
window.getSegmentRules = function() {
  const saved = window.AppData && window.AppData.config && window.AppData.config[SEGMENT_RULES_KEY];
  return Object.assign({}, DEFAULT_SEGMENT_RULES, saved || {});
};

// รอบเติมสินค้า (วันที่สินค้าใช้หมด) ทีละ SKU - Segment 2 ของ InsightHub/Membership (getProductDays ใน insighthub.js)
// เก็บใน config ขององค์กรภายใต้คีย์ RefillDays = { items: [{ key, days }], excluded: [key] } ยังไม่เคยบันทึก = ค่าเริ่มต้นใน insighthub.js
// ตารางแสดงทุก SKU ที่ขายตั้งแต่ STG_REFILL_SKU_SINCE (คอลัมน์ Product Set แยกด้วย |) อัตโนมัติ ไม่รวมของแถม (qmIsGiftProduct)
// และ SKU ที่ลบออกจากตาราง (excluded) - SKU ใหม่ที่ยังไม่ได้ตั้ง เดารอบเติมจาก SKU กลุ่มเดียวกัน (เช่น PLUS = 4 -> 7 วัน/ชิ้น)
// สินค้าที่ไม่มีรอบเติม (ของแถม/ยังไม่ได้ตั้ง) ไม่นำมาคิด Segment 2
const REFILL_DAYS_KEY = 'RefillDays';
const STG_REFILL_SKU_SINCE = window.QM_REFILL_SKU_SINCE || 20260101;
const stgRefillKey = (s) => String(s || '').trim().toUpperCase().replace(/\s+/g, ' ');
// ของแถม เช่น แก้วน้ำ ขวดเชค ผ้าปิดตา ถุงผ้า กระเป๋า
const QM_GIFT_PATTERN = /แก้ว|ขวด|เชค|เชก|เขย่า|ผ้าปิดตา|ถุงผ้า|ถุง|กระเป๋า|ของแถม|แถม|ของขวัญ|ร่ม|พวงกุญแจ|สติ๊กเกอร์|สติกเกอร์|โปสการ์ด|การ์ด|กล่องเปล่า|TUMBLER|GLASS|\bCUP\b|BOTTLE|SHAKER|\bBAG\b|TOTE|EYE ?MASK|GIFT|FREE|PREMIUM/i;
window.qmIsGiftProduct = (name) => QM_GIFT_PATTERN.test(String(name || ''));
const stgRefillFamily = (key) => { const m = key.match(/^(.*?)\s*=\s*(\d+(?:\.\d+)?)\s*$/); return m ? { family: m[1].trim(), qty: Number(m[2]) } : null; };
function stgSavedRefillDays() {
  const saved = window.AppData && window.AppData.config && window.AppData.config[REFILL_DAYS_KEY];
  return saved && Array.isArray(saved.items) ? saved : null;
}
function stgDefaultRefillItems() {
  const defaults = window.QM_DEFAULT_REFILL_DAYS || {};
  return Object.keys(defaults).map(k => ({ key: stgRefillKey(k), days: defaults[k] })).filter((it, i, a) => a.findIndex(x => x.key === it.key) === i);
}
// SKU ที่ขายตั้งแต่ STG_REFILL_SKU_SINCE (ไม่รวมของแถม) -> [key]
let __stgSkuCache = { src: undefined, value: [] };
function stgRefillDataSkus() {
  const data = (typeof rawData !== 'undefined') ? rawData : (window.rawData || []);
  if (__stgSkuCache.src === data) return __stgSkuCache.value;
  const found = new Set();
  data.forEach(row => {
    const d = typeof parseDate === 'function' && typeof window.getRowDateStr === 'function' ? parseDate(window.getRowDateStr(row)) : null;
    if (!d || d.y * 10000 + d.m * 100 + d.d < STG_REFILL_SKU_SINCE) return;
    const v = typeof getRowValue === 'function' ? getRowValue(row, ['Product Set', 'ชื่อสินค้า', 'Product', 'รายการขาย']) : '';
    String(v || '').split('|').map(stgRefillKey).forEach(k => { if (k && !window.qmIsGiftProduct(k)) found.add(k); });
  });
  __stgSkuCache = { src: data, value: Array.from(found).sort() };
  return __stgSkuCache.value;
}
// เดารอบเติมของ SKU จาก SKU กลุ่มเดียวกันที่รู้แล้ว (วันต่อชิ้น x จำนวน) - เดาไม่ได้ = null
function stgGuessRefillDays(key, items) {
  const me = stgRefillFamily(key);
  if (!me || !me.qty) return null;
  const perUnit = items.map(it => ({ f: stgRefillFamily(it.key), days: Number(it.days) }))
    .filter(x => x.f && x.f.family === me.family && x.f.qty > 0 && x.days > 0).map(x => x.days / x.f.qty).sort((a, b) => a - b);
  if (!perUnit.length) return null;
  const days = Math.round(perUnit[Math.floor(perUnit.length / 2)] * me.qty);
  return Math.min(3650, Math.max(1, days));
}
// แถวของตาราง: SKU ที่ตั้งไว้ + SKU ในข้อมูลตั้งแต่ปี 2026 ที่ยังไม่มี (auto, days เดาไว้หรือว่าง)
// -> [{ key, days (number|null), auto }]
function stgRefillRows() {
  const saved = stgSavedRefillDays();
  const base = saved ? saved.items : stgDefaultRefillItems();
  const excluded = new Set(((saved && saved.excluded) || []).map(stgRefillKey));
  const rows = base.filter(it => !window.qmIsGiftProduct(it.key)).map(it => ({ key: stgRefillKey(it.key), days: Number(it.days), auto: false }));
  const known = new Set(rows.map(r => r.key));
  const known2 = rows.concat(stgDefaultRefillItems());
  stgRefillDataSkus().forEach(k => {
    if (known.has(k) || excluded.has(k)) return;
    known.add(k);
    rows.push({ key: k, days: stgGuessRefillDays(k, known2), auto: true });
  });
  return rows;
}
let __stgRefillCache = { src: undefined, data: undefined, value: null };
// -> { version, map: { KEY: days } } (version เปลี่ยนเมื่อแก้/ข้อมูลเปลี่ยน ใช้ล้างแคชของหน้าที่คำนวณ Segment)
window.getRefillDaysConfig = function() {
  const saved = window.AppData && window.AppData.config && window.AppData.config[REFILL_DAYS_KEY];
  const data = (typeof rawData !== 'undefined') ? rawData : window.rawData;
  if (__stgRefillCache.src !== saved || __stgRefillCache.data !== data || !__stgRefillCache.value) {
    const map = {};
    stgRefillRows().forEach(r => { if (r.days > 0) map[r.key] = r.days; });
    __stgRefillCache = { src: saved, data, value: { version: JSON.stringify(map), map } };
  }
  return __stgRefillCache.value;
};

// สิทธิ์เริ่มต้นของแต่ละ Role (public/permissions.js ใช้ร่วมกับเซิร์ฟเวอร์) - ใช้ติ๊กให้ก่อนตอนเพิ่มผู้ใช้/เปลี่ยน Role
// สิทธิ์จริงของแต่ละคนติ๊กเองได้ในหน้าเพิ่ม/แก้ไขผู้ใช้งาน (เก็บที่ผู้ใช้ users.permissions)
function stgRolePermissionsResolved() {
  const P = window.QMPermissions;
  const saved = window.AppData && window.AppData.config && window.AppData.config[P.CONFIG_KEY];
  return P.resolve(saved);
}

// Product/SubProduct เป็น "กลุ่ม" ที่ต้อง Mapping กับค่าดิบจากคอลัมน์สินค้าในไฟล์ที่ import เข้ามาจริง
// (แต่ละ item จะมี rawValues: string[] เพิ่มจากหมวดอื่นๆ ที่เป็นแค่รายชื่อเฉยๆ) ต่างจาก Channel/SubChannel/Admin
// ซึ่งยังเป็นแค่รายชื่อ dropdown ธรรมดา ไม่มี mapping - เพราะ dashboard.html จับ Channel/SubChannel/Admin จาก
// คอลัมน์จริงตรงๆ อยู่แล้ว (ดู getNormalizedChannel/getNormalizedSubChannel/getNormalizedAdmin) มีแค่ Product/
// SubProduct เท่านั้นที่เดิมเคยเดาหมวดหมู่จากคำในชื่อสินค้าแบบ hardcode แล้วผู้ใช้อยากให้เปลี่ยนมาเป็นตั้งค่าเอง
const STG_MAPPED_CATEGORIES = ['Product', 'SubProduct'];
function stgIsMappedCategory(category) {
  return STG_MAPPED_CATEGORIES.indexOf(category) !== -1;
}
// คอลัมน์ดิบในไฟล์ import ที่แต่ละหมวด mapping จับข้อมูลมา (ต้องตรงกับ getNormalizedProduct/
// getNormalizedSubProduct ใน dashboard.html ไม่งั้นค่าดิบที่เห็นในหน้า Settings จะไม่ตรงกับที่ Filter ใช้จริง)
const STG_RAW_COLUMN_KEYS = {
  Product: ['Product', 'ชื่อสินค้า'],
  SubProduct: ['Product Set', 'Sub Product', 'SubProduct', 'รายการขาย']
};

// ดึงค่าดิบที่พบจริงในข้อมูลที่ import เข้ามา (rawData/getRowValue/isSaleOrder ประกาศอยู่ใน dashboard.html
// แต่ share scope เดียวกันเพราะโหลดในหน้าเดียวกัน - เช็ค typeof กันพังตอนถูกโหลดในบริบทอื่น)
function stgGetRawProductValues(category) {
  const keys = STG_RAW_COLUMN_KEYS[category];
  if (!keys) return [];
  const values = new Set();
  const data = (typeof rawData !== 'undefined') ? rawData : [];
  data.forEach(row => {
    if (typeof isSaleOrder === 'function' && !isSaleOrder(row)) return;
    const v = typeof getRowValue === 'function' ? getRowValue(row, keys) : '';
    if (v) values.add(v.toString().trim());
  });
  return Array.from(values).sort();
}

// ค่าดิบไหนถูกผูก (map) กับกลุ่มไหนอยู่แล้วบ้าง คืนเป็น { rawValueตัวพิมพ์เล็ก: groupId }
function stgGetRawValueOwnerMap(category) {
  const items = window.AppData.config[category] || [];
  const map = {};
  items.forEach(item => {
    (item.rawValues || []).forEach(rv => { map[(rv || '').toString().trim().toLowerCase()] = item.id; });
  });
  return map;
}

function stgGroupNameById(category, id) {
  const it = (window.AppData.config[category] || []).find(x => x.id === id);
  return it ? it.name : '';
}

const SETTINGS_ROLES = ['Super Admin', 'CEO', 'Manager', 'Sales Admin'];

// หน้าที่ (สิทธิ์การเข้าถึง) ของแต่ละ Role — อิงตามสิทธิ์จริงที่ระบบบังคับใช้อยู่ตอนนี้:
// เมนู Settings ถูกจำกัดให้ Super Admin เห็น/เข้าถึงได้เท่านั้น (ดู checkSessionOrRedirect ใน dashboard.html)
// Import/Export ข้อมูลได้เฉพาะ Super Admin/CEO (บังคับที่เซิร์ฟเวอร์: lib/datasetStore.js IMPORT_ROLES) ส่วน
// Sales Admin ได้รับจากเซิร์ฟเวอร์เฉพาะแถวที่ชื่อแอดมินตรงกับ adminName ที่ตั้งไว้ตอนสร้าง/แก้ไขผู้ใช้งาน
// (ดู handleData ใน api/config/index.js) - Role อื่นเห็นข้อมูลทั้งหมด
const SETTINGS_ROLE_PERMISSIONS = {
  'Super Admin': 'เข้าถึงข้อมูลทั้งหมด จัดการระบบ (Settings) และ Import/Export ข้อมูล',
  'CEO': 'เข้าถึงข้อมูลทั้งหมด และ Import/Export ข้อมูล ยกเว้นหน้า Settings',
  'Manager': 'ดูข้อมูลทั้งหมดได้อย่างเดียว (Import/Export ไม่ได้) ยกเว้นหน้า Settings',
  'Sales Admin': 'ดูเฉพาะข้อมูลของตัวเอง (ตามชื่อแอดมิน) ได้อย่างเดียว (Import/Export ไม่ได้)'
};

// สิทธิ์ของผู้ใช้คนหนึ่ง: Super Admin ได้ทุกอย่าง, ติ๊กไว้เอง = ตามนั้น, ยังไม่เคยติ๊ก = ค่าเริ่มต้นของ Role
function stgUserPermissions(user) {
  const P = window.QMPermissions;
  const saved = window.AppData && window.AppData.config && window.AppData.config[P.CONFIG_KEY];
  return P.forUser(user.role, user.permissions, saved);
}
function stgDutyGroups(perms) {
  const groups = [];
  window.QMPermissions.FEATURES.forEach(f => {
    if (perms.indexOf(f.id) === -1) return;
    let g = groups.find(x => x.name === f.group);
    if (!g) groups.push(g = { name: f.group, items: [] });
    g.items.push(f.short);
  });
  return groups;
}
// ข้อความสรุปหน้าที่ (เก็บไว้ในช่อง permission ของผู้ใช้)
function stgPermissionText(perms) {
  const groups = stgDutyGroups(perms);
  return groups.length ? groups.map(g => g.name + ': ' + g.items.join(', ')).join(' · ') : 'ไม่มีสิทธิ์ใช้งาน';
}
function stgRolePermission(role) {
  if (!window.QMPermissions) return SETTINGS_ROLE_PERMISSIONS[role] || '-';
  return stgPermissionText(stgRolePermissionsResolved()[role] || []);
}
// หน้าที่ในตารางผู้ใช้งาน: ฟังก์ชันที่ใช้ได้ จัดกลุ่มตามหน้าที่ (Dashboard / Membership / ข้อมูล)
function stgPermissionHtml(perms) {
  const groups = stgDutyGroups(perms);
  if (!groups.length) return '<span class="stg-mig-sub">ไม่มีสิทธิ์ใช้งาน</span>';
  return groups.map(g => `<div class="stg-duty"><b>${stgEscapeHtml(g.name)}</b> ${g.items.map(i => `<span>${stgEscapeHtml(i)}</span>`).join('')}</div>`).join('');
}

// --- Demo default data (ใช้ตอนยังไม่เคยบันทึกอะไรเลย) ---
function settingsDefaultState() {
  const mk = (names) => names.map(name => ({ id: stgUid(), name, active: true }));
  return {
    config: {
      Channel: mk(['Call', 'CRM', 'Facebook', 'Instagram', 'Lazada', 'Line', 'Shopee', 'Tiktok']),
      SubChannel: mk(['FB', 'IG', 'Line', 'Lazada', 'Shopee', 'Tiktok', 'Website', 'Telesale']),
      Product: mk(['Plus', 'Gold', 'Wiss', 'Kides', 'Collagen']),
      SubProduct: mk(['Plus', 'Gold', 'Wiss', 'Kides original', 'Kidesส้ม', 'Kides แตงโม', 'Callagen']),
      Admin: mk(['May', 'บี', 'มิ้ว', 'แอน', 'แอล'])
    },
    users: [
      { id: stgUid(), username: 'admin', password: 'admin123', name: 'ผู้ดูแลระบบ', role: 'Super Admin', permission: SETTINGS_ROLE_PERMISSIONS['Super Admin'], active: true, createdAt: new Date().toISOString() }
    ]
  };
}

function stgUid() {
  return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
}

function stgEscapeHtml(str) {
  return (str === null || str === undefined ? '' : String(str))
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// --- Local (demo) persistence ---
function settingsLoadLocal() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return settingsDefaultState();
    const parsed = JSON.parse(raw);
    const def = settingsDefaultState();
    if (!parsed.config) parsed.config = def.config;
    SETTINGS_CATEGORIES.forEach(c => { if (!Array.isArray(parsed.config[c.key])) parsed.config[c.key] = def.config[c.key]; });
    if (!Array.isArray(parsed.users) || parsed.users.length === 0) parsed.users = def.users;
    return parsed;
  } catch (e) {
    console.error('[Settings] โหลดข้อมูลไม่สำเร็จ', e);
    return settingsDefaultState();
  }
}

function settingsSaveLocal(state) {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(state));
}

// --- Async API layer: เรียก CrmApi จริงถ้ามี ไม่งั้น fallback เป็น Demo Mode (localStorage) ---
function settingsApiGetConfig() {
  if (window.CrmApi && typeof window.CrmApi.getConfigState === 'function') {
    return Promise.resolve(window.CrmApi.getConfigState()).then(settingsResolveConfig);
  }
  return Promise.resolve(settingsLoadLocal().config);
}

// Every category the org has saved comes from the server as-is; a category it never saved falls
// back to the built-in demo list only for the default organization (state.useDemoDefaults) and
// to an empty list for every other org, so a new customer never starts with someone else's names.
function settingsResolveConfig(state) {
  const saved = (state && state.config) || {};
  const defaults = (state && state.useDemoDefaults) ? settingsDefaultState().config : {};
  const out = {};
  SETTINGS_CATEGORIES.forEach(c => {
    out[c.key] = Array.isArray(saved[c.key]) ? saved[c.key] : (defaults[c.key] || []);
  });
  if (saved[MIGRATION_RULES_KEY] && typeof saved[MIGRATION_RULES_KEY] === 'object') out[MIGRATION_RULES_KEY] = saved[MIGRATION_RULES_KEY];
  if (saved[SEGMENT_RULES_KEY] && typeof saved[SEGMENT_RULES_KEY] === 'object') out[SEGMENT_RULES_KEY] = saved[SEGMENT_RULES_KEY];
  if (saved[REFILL_DAYS_KEY] && typeof saved[REFILL_DAYS_KEY] === 'object') out[REFILL_DAYS_KEY] = saved[REFILL_DAYS_KEY];
  if (window.QMPermissions && saved[window.QMPermissions.CONFIG_KEY] && typeof saved[window.QMPermissions.CONFIG_KEY] === 'object') out[window.QMPermissions.CONFIG_KEY] = saved[window.QMPermissions.CONFIG_KEY];
  return out;
}

function settingsApiSaveConfig(category, items) {
  if (window.CrmApi && typeof window.CrmApi.saveConfig === 'function') {
    // Send every category (not just the edited one) so lists still showing built-in defaults get
    // saved with stable ids the first time anything is saved, same as the old localStorage save.
    const full = Object.assign({}, window.AppData.config);
    full[category] = items;
    return Promise.resolve(window.CrmApi.saveConfig(full)).then(() => items);
  }
  const state = settingsLoadLocal();
  state.config[category] = items;
  settingsSaveLocal(state);
  return Promise.resolve(items);
}

function settingsApiGetUsers() {
  if (window.CrmApi && typeof window.CrmApi.getUsers === 'function') {
    return Promise.resolve(window.CrmApi.getUsers());
  }
  return Promise.resolve(settingsLoadLocal().users);
}

function settingsApiSaveUsers(users) {
  if (window.CrmApi && typeof window.CrmApi.saveUsers === 'function') {
    return Promise.resolve(window.CrmApi.saveUsers(users));
  }
  const state = settingsLoadLocal();
  state.users = users;
  settingsSaveLocal(state);
  return Promise.resolve(users);
}

// --- Pending "request access" rows (Google sign-in from an email with no user account yet -
// see api/auth/google/[action].js) - Super Admin only, backed by api/users/index.js's
// ?resource=access-requests branch (see that file's header comment for why it isn't its own
// endpoint file). No Demo Mode fallback: this only makes sense against the real backend.
function settingsApiGetAccessRequests() {
  return fetch('/api/access-requests', { credentials: 'same-origin' })
    .then(res => { if (!res.ok) throw new Error('โหลดคำขอเข้าถึงระบบไม่สำเร็จ'); return res.json(); });
}
function settingsApiDecideAccessRequest(id, decision, extra) {
  return fetch('/api/access-requests', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ id, decision }, extra || {}))
  }).then(res => res.json().then(data => {
    if (!res.ok) throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
    return data;
  }));
}

// --- Export Log (Super Admin only) - backed by api/audit/log.js's GET branch (same file as the POST
// that the dashboard's Export Data button calls before every download). No Demo Mode fallback:
// only meaningful against the real backend.
function settingsApiGetExportLog() {
  return fetch('/api/audit/log?limit=500', { credentials: 'same-origin' })
    .then(res => res.json().then(data => {
      if (!res.ok) throw new Error(data.error || 'โหลดบันทึกการ Export ไม่สำเร็จ');
      return data.entries || [];
    }));
}

// --- Shared app state ---
window.DEFAULT_STATUS_OPTIONS = window.DEFAULT_STATUS_OPTIONS || ["คุยแล้ว", "ยังไม่รับสาย", "ไม่สะดวกให้โทร", "ไม่ได้ทานแล้ว", "สนใจซื้อซ้ำ", "รอโปรโมชั่น", "ขอคิดดูก่อน", "ปิดการขายแล้ว", "เปลี่ยนไปใช้ยี่ห้ออื่น", "ติดต่อไม่ได้", "เบอร์ผิด/ไม่ใช่ลูกค้า"];
// Mirrors google-apps-script/InsightHub-Code.gs's DEFAULT_APP_CONFIG so InsightHub has sensible
// values before the first successful fetch.
window.DEFAULT_APP_CONFIG = window.DEFAULT_APP_CONFIG || {
  loyaltyIndex: { seedlingMaxDays: 45, regularMaxDays: 180, veteranMaxDays: 365 },
  adminPriorityMatrix: {
    "NEW|NEW": "Medium", "NEW|ACTIVE": "Medium", "NEW|REFILL": "High", "NEW|RISK": "Medium", "NEW|CHURN": "Medium",
    "ACTIVE|NEW": "Medium", "ACTIVE|ACTIVE": "Low", "ACTIVE|REFILL": "High", "ACTIVE|RISK": "Low", "ACTIVE|CHURN": "Win-back",
    "RISK|NEW": "Medium", "RISK|ACTIVE": "Low", "RISK|REFILL": "High", "RISK|RISK": "Medium", "RISK|CHURN": "Win-back",
    "CHURN|NEW": "Medium", "CHURN|ACTIVE": "Low", "CHURN|REFILL": "High", "CHURN|RISK": "Win-back", "CHURN|CHURN": "Win-back"
  },
  trendVisual: { neutralBandPercent: 0, interpolateCurrentYear: true },
  refillBuffer: 1.1
};
window.AppData = window.AppData || {};
window.AppData.config = window.AppData.config || {};
window.AppData.statusOptions = window.AppData.statusOptions || window.DEFAULT_STATUS_OPTIONS.slice();
window.AppData.appConfig = window.AppData.appConfig || JSON.parse(JSON.stringify(window.DEFAULT_APP_CONFIG));
window.AppData.insightHubScriptUrl = window.AppData.insightHubScriptUrl || '';
window.AppData.users = window.AppData.users || [];
window.AppData.accessRequests = window.AppData.accessRequests || [];

let __settingsUi = { mainTab: 'config', configTab: 'Channel' };

// --- Real-time propagation: แจ้งหน้าอื่น (dashboard/insighthub ฯลฯ) ทุกครั้งที่ AppData เปลี่ยนแปลงสำเร็จ ---
// type: 'config' (Channel/SubChannel/Product/SubProduct/Admin) หรือ 'users'
// ฟังก์ชันนี้แค่ dispatch event เฉยๆ ไม่เรียก render ใดๆ กลับมาเอง จึงไม่มีทางเกิด infinite loop
function stgNotifyChange(type, extra) {
  try {
    window.dispatchEvent(new CustomEvent('appDataChanged', Object.assign({}, { detail: Object.assign({ type: type }, extra || {}) })));
  } catch (e) {
    console.error('[Settings] แจ้งเตือนการเปลี่ยนแปลงข้อมูลไม่สำเร็จ', e);
  }
}

// โหลดข้อมูล config/users เข้า window.AppData ทันทีที่ไฟล์นี้ถูกโหลด (ไม่ต้องรอให้ผู้ใช้เปิดหน้า Settings ก่อน)
// เพื่อให้หน้าอื่น (เช่น Filter Dropdown บน Dashboard) มีข้อมูลล่าสุดพร้อมใช้ตั้งแต่ต้น
// และยิง appDataChanged อีกครั้งเผื่อกรณีมีการโหลดข้อมูลจาก CrmApi จริงที่เป็น async (ช้ากว่าตอนสคริปต์อื่น attach listener)
(function settingsPreload() {
  // รายชื่อผู้ใช้โหลดได้เฉพาะ Super Admin (Role อื่นได้ 403) - ต้องไม่ทำให้ config ซึ่งทุก Role ใช้ โหลดไม่สำเร็จไปด้วย
  Promise.all([settingsApiGetConfig(), settingsApiGetUsers().catch(() => [])]).then(([config, users]) => {
    window.AppData.config = config;
    window.AppData.users = users;
    stgNotifyChange('config', { source: 'preload' });
    stgNotifyChange('users', { source: 'preload' });
  }).catch(err => {
    console.error('[Settings] โหลดข้อมูลเริ่มต้นไม่สำเร็จ', err);
  });
})();

// --- Toast notifications ---
function stgToast(message, type) {
  type = type || 'success';
  let box = document.getElementById('stg-toast-container');
  if (!box) {
    box = document.createElement('div');
    box.id = 'stg-toast-container';
    box.className = 'stg-toast-container';
    document.body.appendChild(box);
  }
  const icons = { success: 'fa-circle-check', error: 'fa-circle-exclamation', info: 'fa-circle-info' };
  const el = document.createElement('div');
  el.className = 'stg-toast stg-toast-' + type;
  el.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i><span>${stgEscapeHtml(message)}</span>`;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, 2600);
}

// Offers to carry the lists an older version saved in this browser over to the signed-in
// organization. Only when the org has nothing saved yet, and only after asking - that local copy
// may have been made by a different account that used this browser, so it is never applied silently.
// The local copy is removed either way: nothing reads it anymore. Resolves true if something was imported.
async function settingsMaybeImportLegacy() {
  if (!window.CrmApi || typeof window.CrmApi.getConfigState !== 'function') return false;
  let legacy = null;
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    legacy = raw ? JSON.parse(raw) : null;
  } catch (e) {
    return false;
  }
  if (!legacy || !legacy.config) return false;

  let imported = false;
  try {
    const state = await window.CrmApi.getConfigState();
    const orgHasSettings = state && state.config && Object.keys(state.config).length > 0;
    if (!orgHasSettings) {
      const importable = {};
      SETTINGS_CATEGORIES.forEach(c => { if (Array.isArray(legacy.config[c.key])) importable[c.key] = legacy.config[c.key]; });
      if (Object.keys(importable).length > 0 &&
          confirm('พบค่า Settings (Channel / Product / Admin ฯลฯ) ที่เคยบันทึกไว้ในเบราว์เซอร์นี้ (ระบบเวอร์ชันเก่า)\n\nต้องการนำมาใช้เป็นค่าขององค์กรนี้หรือไม่?\n- ตกลง: นำเข้าและบันทึกลงระบบทันที\n- ยกเลิก: ไม่ใช้ค่านั้น\n\nไม่ว่าเลือกแบบใด ค่าเก่าในเบราว์เซอร์จะถูกลบออก')) {
        await window.CrmApi.saveConfig(importable);
        imported = true;
      }
    }
  } catch (e) {
    console.error('[Settings] นำเข้าค่าเดิมไม่สำเร็จ', e);
    return false; // keep the local copy so the offer comes back next time
  }
  try { localStorage.removeItem(SETTINGS_STORAGE_KEY); } catch (e) { /* storage blocked - nothing to clear */ }
  return imported;
}

// --- Entry point (called by dashboard.html switchTab('settings')) ---
// CEO เปิด Settings ได้เฉพาะแท็บ Import Data (Super Admin เห็นทุกแท็บ) - API ส่วนอื่น (ผู้ใช้/ตัวเลือก ฯลฯ) ยังเป็นของ
// Super Admin เท่านั้นที่เซิร์ฟเวอร์ จึงไม่โหลดเลยสำหรับ CEO
function stgIsImportOnly() {
  const u = window.currentUser;
  return !!(u && u.role !== 'Super Admin' && typeof window.qmCan === 'function' && window.qmCan('import'));
}

function renderSettings() {
  const container = document.getElementById('view-settings');
  if (!container) return;

  stgInjectStyles();
  if (stgIsImportOnly()) {
    __settingsUi.mainTab = 'import';
    stgRenderAll(container);
    stgLoadSheetSources();
    return;
  }
  container.innerHTML = stgLoadingSkeleton();

  let importedLegacy = false;
  settingsMaybeImportLegacy().then(r => { importedLegacy = !!r; }, () => {}).then(() => Promise.all([settingsApiGetConfig(), settingsApiGetUsers(), settingsApiGetAccessRequests().catch(() => [])])).then(([config, users, accessRequests]) => {
    window.AppData.config = config;
    window.AppData.users = users;
    window.AppData.accessRequests = accessRequests;
    stgRenderAll(container);
    if (__settingsUi.mainTab === 'import') stgLoadSheetSources();
    // tell the Dashboard (Product/SubProduct mapping, filters) only now that AppData holds the imported lists
    if (importedLegacy) stgNotifyChange('config', { source: 'legacy-import' });
  }).catch(err => {
    console.error('[Settings] โหลดข้อมูลไม่สำเร็จ', err);
    container.innerHTML = `<div class="stg-card"><p style="color:#b91c1c;">โหลดข้อมูลการตั้งค่าไม่สำเร็จ กรุณาลองใหม่อีกครั้ง</p></div>`;
  });
}

function stgLoadingSkeleton() {
  return `<div class="stg-card" style="text-align:center; padding:60px 20px; color:#94a3b8;">
    <i class="fas fa-circle-notch fa-spin" style="font-size:26px;"></i>
    <p style="margin-top:12px; font-size:13px;">กำลังโหลดข้อมูลการตั้งค่า...</p>
  </div>`;
}

function stgRenderAll(container) {
  container.innerHTML = `
    <div class="stg-header">
      <div>
        <h2><i class="fas fa-cog"></i> Settings</h2>
        <p>จัดการข้อมูลตัวเลือก (Dropdown Options) และผู้ใช้งานระบบ</p>
      </div>
    </div>

    <div class="stg-maintabs${stgIsImportOnly() ? ' stg-import-only' : ''}">
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'config' ? 'active' : ''}" data-tab="config" onclick="stgSwitchMainTab('config')">
        <i class="fas fa-list-check"></i> จัดการข้อมูลตัวเลือก
      </button>
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'users' ? 'active' : ''}" data-tab="users" onclick="stgSwitchMainTab('users')">
        <i class="fas fa-users-gear"></i> จัดการผู้ใช้งานระบบ
        ${(window.AppData.accessRequests || []).length > 0 ? `<span class="stg-tab-badge">${window.AppData.accessRequests.length}</span>` : ''}
      </button>
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'migration' ? 'active' : ''}" data-tab="migration" onclick="stgSwitchMainTab('migration')">
        <i class="fas fa-route"></i> Migration
      </button>
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'segment' ? 'active' : ''}" data-tab="segment" onclick="stgSwitchMainTab('segment')">
        <i class="fas fa-user-group"></i> แบ่งกลุ่มลูกค้า
      </button>
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'import' ? 'active' : ''}" data-tab="import" onclick="stgSwitchMainTab('import')">
        <i class="fas fa-file-import"></i> Import Data
      </button>
      <button class="stg-maintab-btn ${__settingsUi.mainTab === 'exportlog' ? 'active' : ''}" data-tab="exportlog" onclick="stgSwitchMainTab('exportlog')">
        <i class="fas fa-file-export"></i> Export Log
        ${(window.qmExportUnseen || 0) > 0 ? `<span class="stg-tab-badge" id="stg-exportlog-tab-badge">${window.qmExportUnseen}</span>` : ''}
      </button>
    </div>

    <div id="stg-maintab-body">
      ${stgBuildMainTabBody(__settingsUi.mainTab)}
    </div>

    <div id="stg-modal-overlay" class="stg-modal-overlay" style="display:none;" onclick="if(event.target===this) stgCloseModal()">
      <div class="stg-modal">
        <div class="stg-modal-header">
          <h3 id="stg-modal-title">-</h3>
          <button class="stg-modal-close" onclick="stgCloseModal()"><i class="fas fa-times"></i></button>
        </div>
        <div class="stg-modal-body" id="stg-modal-body"></div>
        <div class="stg-modal-footer">
          <button class="stg-btn stg-btn-ghost" onclick="stgCloseModal()">ยกเลิก</button>
          <button class="stg-btn stg-btn-primary" id="stg-modal-save-btn">บันทึก</button>
        </div>
      </div>
    </div>
  `;
}

function stgBuildMainTabBody(tab) {
  if (tab === 'users') return stgBuildUsersSection();
  if (tab === 'exportlog') return stgBuildExportLogSection();
  if (tab === 'migration') return stgBuildMigrationSection();
  if (tab === 'segment') return stgBuildSegmentSection();
  if (tab === 'import') return stgBuildImportSection();
  return stgBuildConfigSection();
}

window.stgSwitchMainTab = function(tab) {
  __settingsUi.mainTab = tab;
  const body = document.getElementById('stg-maintab-body');
  document.querySelectorAll('.stg-maintab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if (!body) return;
  if (tab === 'exportlog') {
    stgOpenExportLog();
    return;
  }
  if (tab === 'users') {
    // Pending access requests can change from another admin's session at any time - fetch
    // fresh every time this tab is opened rather than relying on the preload snapshot.
    body.innerHTML = stgLoadingSkeleton();
    settingsApiGetAccessRequests().then(list => {
      window.AppData.accessRequests = list;
      if (__settingsUi.mainTab === 'users') body.innerHTML = stgBuildMainTabBody(tab);
    }).catch(err => {
      console.error('[Settings] โหลดคำขอเข้าถึงระบบไม่สำเร็จ', err);
      if (__settingsUi.mainTab === 'users') body.innerHTML = stgBuildMainTabBody(tab);
    });
    return;
  }
  body.innerHTML = stgBuildMainTabBody(tab);
  if (tab === 'import') stgLoadSheetSources();
};

// =====================================================
// Import Data: ไฟล์ (แทนที่ข้อมูลชุดนั้นทั้งหมด - window.qmImportData ใน dashboard.html ตัวเดียวกับป๊อปอัพนำเข้า) หรือ
// ลิงก์ Google Sheet ที่ระบบจำไว้และดึงข้อมูลล่าสุดให้เองทุกนาที (window.qmLinkSheet ฯลฯ - ดู lib/sheetSource.js)
// ข้อมูลบันทึกบนเซิร์ฟเวอร์ขององค์กร ทุกคนเห็นชุดเดียวกัน - นำเข้าไฟล์ = ยกเลิกการเชื่อมชีตของชุดนั้น
// =====================================================
const STG_IMPORT_TARGETS = [
  { id: 'main', icon: 'fa-file-import', label: 'Import data : CRM' },
  { id: 'retention', icon: 'fa-rotate', label: 'Import data : For Retention' }
];

function stgImportCountText(target) {
  const count = typeof window.qmImportedRowCount === 'function' ? window.qmImportedRowCount(target) : 0;
  return 'ตอนนี้มีข้อมูล ' + count.toLocaleString() + ' แถว';
}

function stgBuildImportSection() {
  const block = t => `
    <div class="stg-import-row">
      <span class="stg-import-icon"><i class="fas ${t.icon}"></i></span>
      <div class="stg-import-text">
        <div class="stg-import-label">${t.label}</div>
        <div class="stg-subtitle" id="stg-import-status-${t.id}">${stgImportCountText(t.id)} · รองรับไฟล์ .csv, .xlsx, .xls</div>
      </div>
      <button class="stg-btn stg-btn-primary" onclick="document.getElementById('stg-import-file-${t.id}').click()">
        <i class="fas fa-folder-open"></i> Choose file
      </button>
      <input type="file" id="stg-import-file-${t.id}" accept=".csv,.xlsx,.xls" hidden onchange="stgImportFile('${t.id}', this)">
      <div class="stg-import-link">
        <i class="fas fa-table stg-import-link-icon" title="Google Sheet"></i>
        <input type="url" id="stg-sheet-link-${t.id}" class="stg-input" placeholder="หรือวางลิงก์ Google Sheet ให้ระบบดึงข้อมูลอัตโนมัติ" aria-label="ลิงก์ Google Sheet สำหรับ ${t.label}" onkeydown="if(event.key==='Enter') stgLinkSheet('${t.id}')">
        <button class="stg-btn stg-btn-primary" onclick="stgLinkSheet('${t.id}')"><i class="fas fa-link"></i> เชื่อมลิงก์</button>
        <button class="stg-btn stg-btn-ghost" id="stg-sheet-unlink-${t.id}" onclick="stgUnlinkSheet('${t.id}')" hidden><i class="fas fa-link-slash"></i> ยกเลิกการเชื่อมต่อ</button>
      </div>
      <div class="stg-subtitle stg-sheet-status" id="stg-sheet-status-${t.id}"></div>
    </div>`;
  return `
    <div class="stg-card">
      <div class="stg-section-toolbar">
        <div>
          <h3>นำเข้าข้อมูล</h3>
          <p class="stg-subtitle">เลือกไฟล์ (แทนที่ข้อมูลเดิมของชุดนั้นทั้งหมด) หรือเชื่อมลิงก์ Google Sheet ให้ระบบดึงข้อมูลล่าสุดให้เองทุก 1 นาที</p>
          <p class="stg-subtitle" id="stg-sheet-share-hint"></p>
        </div>
      </div>
      ${STG_IMPORT_TARGETS.map(block).join('')}
    </div>`;
}

function stgFormatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
}

// ลิงก์ที่เชื่อมอยู่ของแต่ละชุด และบัญชี Google ที่ใช้ดึงข้อมูล (โหลดหลังวาดแท็บ Import Data)
function stgLoadSheetSources() {
  if (typeof window.qmGetSheetSources !== 'function') return;
  window.qmGetSheetSources().then(data => {
    const hint = document.getElementById('stg-sheet-share-hint');
    if (hint) hint.innerHTML = '<i class="fas fa-circle-info"></i> ลิงก์ชีตปกติ: ระบบจะให้เข้าสู่ระบบ Google ด้วยบัญชีที่เปิดชีตนั้นได้ แล้วดึงข้อมูลด้วยสิทธิ์ของบัญชีนั้น (ชีตไม่ต้องเปิดสาธารณะ)';
    STG_IMPORT_TARGETS.forEach(t => stgShowSheetSource(t.id, data.sources && data.sources[t.id]));
    // ผลการเชื่อมลิงก์ตอนกลับมาจากหน้า Google (ดู showSheetLinkResult ใน dashboard.html)
    const notice = window.qmSheetLinkNotice;
    if (notice) {
      window.qmSheetLinkNotice = null;
      const status = document.getElementById('stg-sheet-status-' + (notice.dataset || 'main'));
      if (status) { status.textContent = notice.text; status.style.color = notice.ok ? '#15803d' : '#b91c1c'; }
    }
  }).catch(err => console.error('[Settings] โหลดลิงก์ Google Sheet ไม่สำเร็จ', err));
}

function stgShowSheetSource(target, src) {
  const input = document.getElementById('stg-sheet-link-' + target);
  const unlink = document.getElementById('stg-sheet-unlink-' + target);
  const status = document.getElementById('stg-sheet-status-' + target);
  if (!input || !status) return;
  if (unlink) unlink.hidden = !src;
  if (!src) { status.textContent = ''; return; }
  if (document.activeElement !== input) input.value = src.url;
  if (src.lastError) {
    status.textContent = 'เชื่อมลิงก์อยู่ แต่ดึงข้อมูลครั้งล่าสุดไม่สำเร็จ: ' + src.lastError;
    status.style.color = '#b91c1c';
  } else {
    status.textContent = 'เชื่อมลิงก์อยู่' + (src.googleEmail ? ' (ดึงด้วยบัญชี ' + src.googleEmail + ')' : '') + ' · อัปเดตล่าสุด ' + (stgFormatTime(src.lastSyncedAt) || '-') + ' · ระบบดึงข้อมูลใหม่ให้อัตโนมัติทุก 1 นาที';
    status.style.color = '#15803d';
  }
}

function stgRunImport(source, target, statusId, sourceName) {
  return window.qmImportData(source, target).then(result => {
    const message = sourceName + ' · นำเข้าแล้ว ' + result.total.toLocaleString() + ' แถว';
    const status = document.getElementById(statusId);
    if (status) { status.textContent = message; status.style.color = '#15803d'; }
    stgToast('นำเข้าข้อมูลสำเร็จ', 'success');
    stgLoadSheetSources(); // นำเข้าไฟล์ = ยกเลิกการเชื่อมชีตของชุดนั้น
    return true;
  }).catch(err => {
    console.error('[Settings] นำเข้าข้อมูลไม่สำเร็จ', err);
    const status = document.getElementById(statusId);
    if (status) { status.textContent = sourceName + ' · ' + err.message; status.style.color = '#b91c1c'; }
    stgToast('นำเข้าข้อมูลไม่สำเร็จ', 'error');
    return false;
  });
}

window.stgImportFile = function(target, input) {
  const file = input.files[0];
  if (file) stgRunImport({ file }, target, 'stg-import-status-' + target, file.name);
  input.value = '';
};

window.stgLinkSheet = function(target) {
  const input = document.getElementById('stg-sheet-link-' + target);
  const status = document.getElementById('stg-sheet-status-' + target);
  if (!input.value.trim()) { input.focus(); return; }
  window.qmLinkSheet(target, input.value, 'settings').then(result => {
    const count = document.getElementById('stg-import-status-' + target);
    if (count) { count.textContent = 'Google Sheet · นำเข้าแล้ว ' + result.total.toLocaleString() + ' แถว'; count.style.color = '#15803d'; }
    stgToast('เชื่อมลิงก์ Google Sheet สำเร็จ', 'success');
    stgLoadSheetSources();
  }).catch(err => {
    console.error('[Settings] เชื่อมลิงก์ไม่สำเร็จ', err);
    if (status) { status.textContent = err.message; status.style.color = '#b91c1c'; }
    stgToast('เชื่อมลิงก์ไม่สำเร็จ', 'error');
  });
};

window.stgUnlinkSheet = function(target) {
  if (!confirm('ยกเลิกการเชื่อมลิงก์ Google Sheet? ข้อมูลที่มีอยู่จะยังอยู่ แต่จะไม่อัปเดตตามชีตอีก')) return;
  window.qmUnlinkSheet(target).then(() => {
    const input = document.getElementById('stg-sheet-link-' + target);
    if (input) input.value = '';
    stgToast('ยกเลิกการเชื่อมต่อแล้ว', 'success');
    stgLoadSheetSources();
  }).catch(err => stgToast('ยกเลิกการเชื่อมต่อไม่สำเร็จ: ' + err.message, 'error'));
};

// =====================================================
// Migration: เกณฑ์จัดกลุ่ม Sub-Channel (Vanguard / Migration Hub / Retention Hub / Cash Cow)
// =====================================================
function stgBuildMigrationSection() {
  const r = stgGetMigrationRules();
  const field = (key, value) => `<input type="number" id="stg-mig-${key}" class="stg-input stg-mig-input" min="0" max="100" step="1" value="${stgEscapeHtml(value)}"> %`;
  const row = (dot, title, sub, rule, meaning) => `
    <tr>
      <td style="text-align:left;"><span class="stg-mig-dot" style="background:${dot};"></span><b>${title}</b><div class="stg-mig-sub">${sub}</div></td>
      <td style="text-align:left;">${rule}</td>
      <td style="text-align:left;" class="stg-mig-sub">${meaning}</td>
    </tr>`;
  return `
    <div class="stg-card">
      <div class="stg-section-toolbar">
        <div>
          <h3>เกณฑ์จัดกลุ่ม Migration</h3>
          <p class="stg-mig-sub">ใช้จัดหมวด Sub-Channel ในหน้า Migration &middot; % New = ลูกค้าใหม่ / Buyers &middot; % Migration = ลูกค้าเดิมที่ซื้อ Sub-Channel นี้ครั้งแรก / Buyers &middot; ตรวจตามลำดับจากบนลงล่าง</p>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="stg-btn stg-btn-ghost" onclick="stgResetMigrationRules()"><i class="fas fa-rotate-left"></i> คืนค่าเริ่มต้น</button>
          <button class="stg-btn stg-btn-primary" id="stg-mig-save-btn" onclick="stgSaveMigrationRules()"><i class="fas fa-save"></i> บันทึก</button>
        </div>
      </div>
      <div class="stg-table-wrapper">
        <table class="stg-table">
          <thead><tr><th style="text-align:left;">กลุ่ม</th><th style="text-align:left;">เงื่อนไข</th><th style="text-align:left;">ความหมายเชิงกลยุทธ์</th></tr></thead>
          <tbody>
            ${row('#3b82f6', 'Vanguard (ทัพหน้า)', 'หาคนใหม่เก่งมาก',
              `% New &gt; ${field('vanguardNewMin', r.vanguardNewMin)}`,
              'ยิงแอดหาคนใหม่ (Pure New) แล้วได้ผลดีเยี่ยม')}
            ${row('#22c55e', 'Migration Hub', 'จุดรับแขกเก่า',
              `% New + % Migration &gt; ${field('migrationInflowMin', r.migrationInflowMin)}<br>และเป็นลูกค้าเดิม (% Migration ÷ (% New + % Migration)) ≥ ${field('migrationExistingMin', r.migrationExistingMin)}`,
              'ลูกค้าเก่าจากเพจอื่น "ไหล" มาลองซื้อที่เพจนี้เยอะ')}
            ${row('#f97316', 'Retention Hub', 'ถังเก็บลูกค้า',
              `% New + % Migration ≥ เกณฑ์ Cash Cow (${stgEscapeHtml(r.retentionInflowMin)}%) และไม่เข้ากลุ่มด้านบน`,
              'ลูกค้าเดิมของเพจนั้นกลับมาซื้อซ้ำต่อเนื่อง (เน้นกำไร)')}
            ${row('#ef4444', 'Cash Cow', 'เสือนอนกิน',
              `% New + % Migration &lt; ${field('retentionInflowMin', r.retentionInflowMin)}`,
              'แทบไม่มีคนใหม่เลย แต่ลูกค้าเก่าแก่ยังซื้ออยู่ (ไม่ต้องลงแอด)')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function stgReadMigrationRulesForm() {
  const out = {};
  for (const key of Object.keys(DEFAULT_MIGRATION_RULES)) {
    const el = document.getElementById('stg-mig-' + key);
    const raw = el ? String(el.value).trim() : '';
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n) || n < 0 || n > 100) {
      stgToast('กรุณากรอกตัวเลข 0-100 ให้ครบทุกช่อง', 'error');
      if (el) el.focus();
      return null;
    }
    out[key] = n;
  }
  return out;
}

function stgPersistMigrationRules(rules, successMessage) {
  const btn = document.getElementById('stg-mig-save-btn');
  if (btn) btn.disabled = true;
  settingsApiSaveConfig(MIGRATION_RULES_KEY, rules).then(saved => {
    window.AppData.config[MIGRATION_RULES_KEY] = saved;
    stgNotifyChange('config', { category: MIGRATION_RULES_KEY });
    const body = document.getElementById('stg-maintab-body');
    if (body && __settingsUi.mainTab === 'migration') body.innerHTML = stgBuildMigrationSection();
    stgToast(successMessage, 'success');
  }).catch(err => {
    console.error('[Settings] บันทึกเกณฑ์ Migration ไม่สำเร็จ', err);
    stgToast('บันทึกไม่สำเร็จ: ' + (err && err.message ? err.message : err), 'error');
    if (btn) btn.disabled = false;
  });
}

window.stgSaveMigrationRules = function() {
  const rules = stgReadMigrationRulesForm();
  if (rules) stgPersistMigrationRules(rules, 'บันทึกเกณฑ์ Migration แล้ว');
};

window.stgResetMigrationRules = function() {
  const d = DEFAULT_MIGRATION_RULES;
  if (!confirm(`คืนค่าเกณฑ์ Migration เป็นค่าเริ่มต้น (Vanguard ${d.vanguardNewMin}% / Migration Hub ${d.migrationInflowMin}% + ลูกค้าเดิม ${d.migrationExistingMin}% / Cash Cow ${d.retentionInflowMin}%) ใช่หรือไม่?`)) return;
  stgPersistMigrationRules(Object.assign({}, d), 'คืนค่าเริ่มต้นแล้ว');
};

// =====================================================
// แบ่งกลุ่มลูกค้า: Segment 1 (วันคงที่) และ Segment 2 (อิงรอบเติมสินค้า)
// =====================================================
function stgBuildSegmentSection() {
  const r = window.getSegmentRules();
  const colors = { NEW: '#2563eb', ACTIVE: '#15803d', REFILL: '#7c3aed', RISK: '#b45309', CHURN: '#dc2626' };
  const row = (seg, text, key) => `
    <div class="stg-seg-row">
      <span class="stg-seg-badge" style="background:${colors[seg]};">${seg}</span>
      <label ${key ? `for="stg-seg-${key}"` : ''}>${text}</label>
      ${key ? `<span class="stg-seg-value"><input type="number" id="stg-seg-${key}" class="stg-input stg-mig-input" step="1" value="${stgEscapeHtml(r[key])}"> วัน</span>` : '<span class="stg-seg-value stg-mig-sub">เกินกว่า RISK</span>'}
    </div>`;
  return `
    <div class="stg-card">
      <div class="stg-section-toolbar">
        <div>
          <h3>Segment 1 &amp; 2 (แบ่งกลุ่มลูกค้าตามวันที่ซื้อล่าสุด)</h3>
          <p class="stg-mig-sub">Segment 1 ใช้เกณฑ์วันคงที่ &middot; Segment 2 อิงรอบเติมของสินค้าที่ลูกค้าซื้อล่าสุด (Dynamic Refill) &middot; ใช้ในหน้า Customer InsightHub และ Membership</p>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="stg-btn stg-btn-ghost" onclick="stgResetSegmentRules()"><i class="fas fa-rotate-left"></i> คืนค่าเริ่มต้น</button>
          <button class="stg-btn stg-btn-primary" id="stg-seg-save-btn" onclick="stgSaveSegmentRules()"><i class="fas fa-save"></i> บันทึก Segment 1 &amp; 2</button>
        </div>
      </div>
      <h4 class="stg-seg-title">Segment 1 : Standard Period (หน่วย = วัน)</h4>
      ${row('NEW', 'ซื้อล่าสุดภายใน (≤)', 's1New')}
      ${row('ACTIVE', 'ซื้อล่าสุดภายใน (≤)', 's1Active')}
      ${row('RISK', 'ซื้อล่าสุดภายใน (≤)', 's1Risk')}
      ${row('CHURN', '')}
      <h4 class="stg-seg-title">Segment 2 : Dynamic Refill (อิงรอบเติมสินค้า = rw)</h4>
      ${row('NEW', 'ซื้อล่าสุดภายใน (≤)', 's2New')}
      ${row('ACTIVE', 'ซื้อล่าสุด ≤ rw +', 's2Active')}
      ${row('REFILL', 'ซื้อล่าสุด ≤ rw +', 's2Refill')}
      ${row('RISK', 'ซื้อล่าสุด ≤ rw +', 's2Risk')}
      ${row('CHURN', '')}
      <div class="stg-seg-row" style="margin-top:14px;">
        <label for="stg-seg-refillBuffer"><b>Buffer ของรอบเติม (rw)</b><br><span class="stg-mig-sub">rw = จำนวนวันที่สินค้าใช้หมด × Buffer เช่น 30 วัน × 1.1 = 33 วัน (1.1 = เผื่อ 10%)</span></label>
        <span class="stg-seg-value"><input type="number" id="stg-seg-refillBuffer" class="stg-input stg-mig-input" min="0.1" step="0.1" value="${stgEscapeHtml(r.refillBuffer)}"> เท่า</span>
      </div>
    </div>
    ${stgBuildRefillSection()}`;
}

// รอบเติมของแต่ละ SKU (ชื่อตามคอลัมน์ Product Set ในข้อมูล เช่น "PLUS = 10") - Segment 2 ดูทีละสินค้าตามตารางนี้
// auto = SKU ใหม่จากข้อมูลที่ยังไม่ได้บันทึก
function stgRefillRowHtml(key, days, auto) {
  return `<tr class="stg-refill-row${auto ? ' stg-refill-auto' : ''}">
    <td style="text-align:left;"><input type="text" class="stg-input stg-refill-key" value="${stgEscapeHtml(key)}" placeholder="เช่น PLUS = 10" maxlength="200">${auto ? ' <span class="stg-refill-new">ใหม่</span>' : ''}</td>
    <td><input type="number" class="stg-input stg-mig-input stg-refill-days" min="1" max="3650" step="1" value="${days > 0 ? stgEscapeHtml(days) : ''}" placeholder="ยังไม่ตั้ง"> วัน</td>
    <td><button type="button" class="stg-icon-btn stg-icon-btn-danger" title="ลบออกจากตาราง (ไม่นำมาคิด Segment 2)" onclick="stgRemoveRefillRow(this)"><i class="fas fa-trash"></i></button></td>
  </tr>`;
}
// SKU ที่ลบออกจากตาราง - จำไว้ตอนบันทึก (excluded) จะได้ไม่กลับมาเองจากข้อมูล
let __stgRefillRemoved = new Set();
window.stgRemoveRefillRow = function(btn) {
  const tr = btn.closest('tr');
  const key = stgRefillKey(tr.querySelector('.stg-refill-key').value);
  if (key) __stgRefillRemoved.add(key);
  tr.remove();
};
function stgBuildRefillSection() {
  __stgRefillRemoved = new Set();
  const rows = stgRefillRows();
  const fresh = rows.filter(r => r.auto);
  const unset = rows.filter(r => !(r.days > 0)).length;
  return `
    <div class="stg-card" style="margin-top:18px;">
      <div class="stg-section-toolbar">
        <div>
          <h3>รอบเติมสินค้า (Segment 2 ทีละสินค้า)</h3>
          <p class="stg-mig-sub">จำนวนวันที่สินค้าแต่ละ SKU ใช้หมด &middot; rw = วัน × Buffer &middot; ลูกค้าที่สินค้าตัวไหนถึงรอบ REFILL จะขึ้นในคอลัมน์ "สินค้าใกล้หมด" ของหน้า Membership<br>
            ตารางดึงทุก SKU ที่ขายตั้งแต่ 01/01/2026 จากข้อมูลให้เอง (ไม่รวมของแถม เช่น แก้วน้ำ ขวดเชค ผ้าปิดตา ถุงผ้า) &middot; สินค้าที่ไม่มีรอบเติมไม่นำมาคิด Segment 2</p>
        </div>
        <div style="display:flex; gap:8px;">
          <button class="stg-btn stg-btn-ghost" onclick="stgResetRefillDays()"><i class="fas fa-rotate-left"></i> คืนค่าเริ่มต้น</button>
          <button class="stg-btn stg-btn-primary" id="stg-refill-save-btn" onclick="stgSaveRefillDays()"><i class="fas fa-save"></i> บันทึกรอบเติม</button>
        </div>
      </div>
      ${fresh.length || unset ? `<div class="stg-refill-missing"><span class="stg-mig-sub"><i class="fas fa-circle-info"></i>
        ${fresh.length ? `SKU ใหม่จากข้อมูล ${fresh.length} รายการ (ป้าย "ใหม่" - รอบเติมเดาจาก SKU กลุ่มเดียวกัน ตรวจแล้วกดบันทึก)` : ''}
        ${unset ? `${fresh.length ? ' &middot; ' : ''}ยังไม่ได้ตั้งรอบเติม ${unset} รายการ (ยังไม่นำมาคิด Segment 2)` : ''}</span></div>` : ''}
      <div class="stg-table-wrapper" style="max-height:420px; overflow-y:auto; margin-top:10px;">
        <table class="stg-table">
          <thead><tr><th style="text-align:left;">สินค้า</th><th>รอบเติม</th><th style="width:60px;"></th></tr></thead>
          <tbody id="stg-refill-body">${rows.map(r => stgRefillRowHtml(r.key, r.days, r.auto)).join('')}</tbody>
        </table>
      </div>
      <button type="button" class="stg-btn stg-btn-ghost" style="margin-top:10px;" onclick="stgAddRefillRow('')"><i class="fas fa-plus"></i> เพิ่มสินค้า</button>
    </div>`;
}
window.stgAddRefillRow = function(key) {
  const body = document.getElementById('stg-refill-body');
  if (!body) return;
  body.insertAdjacentHTML('afterbegin', stgRefillRowHtml(key || '', null, false));
  const input = body.querySelector('.stg-refill-days');
  if (input) input.focus();
};
function stgPersistRefillDays(value, successMessage) {
  const btn = document.getElementById('stg-refill-save-btn');
  if (btn) btn.disabled = true;
  settingsApiSaveConfig(REFILL_DAYS_KEY, value).then(saved => {
    window.AppData.config[REFILL_DAYS_KEY] = saved;
    stgNotifyChange('config', { category: REFILL_DAYS_KEY });
    const body = document.getElementById('stg-maintab-body');
    if (body && __settingsUi.mainTab === 'segment') body.innerHTML = stgBuildSegmentSection();
    stgToast(successMessage, 'success');
  }).catch(err => {
    console.error('[Settings] บันทึกรอบเติมสินค้าไม่สำเร็จ', err);
    stgToast('บันทึกไม่สำเร็จ: ' + (err && err.message ? err.message : err), 'error');
    if (btn) btn.disabled = false;
  });
}
window.stgSaveRefillDays = function() {
  const isDay = (v) => /^\d+$/.test(String(v).trim()) && Number(v) >= 1 && Number(v) <= 3650;
  const items = [], seen = new Set();
  for (const tr of document.querySelectorAll('#stg-refill-body .stg-refill-row')) {
    const keyEl = tr.querySelector('.stg-refill-key'), daysEl = tr.querySelector('.stg-refill-days');
    const key = stgRefillKey(keyEl.value);
    if (!key && !String(daysEl.value).trim()) continue; // แถวว่างที่เพิ่มแล้วไม่ได้กรอก
    if (!key) { stgToast('กรุณากรอกชื่อสินค้าให้ครบ', 'error'); keyEl.focus(); return; }
    if (seen.has(key)) { stgToast('สินค้า ' + key + ' ซ้ำกัน', 'error'); keyEl.focus(); return; }
    if (!String(daysEl.value).trim()) { seen.add(key); continue; } // ยังไม่ตั้งรอบเติม = ยังไม่คิด Segment 2 (แสดงในตารางต่อไป)
    if (!isDay(daysEl.value)) { stgToast('รอบเติมของ ' + key + ' ต้องเป็นจำนวนเต็ม 1 ถึง 3650 วัน', 'error'); daysEl.focus(); return; }
    seen.add(key);
    items.push({ key, days: Number(daysEl.value) });
  }
  const saved = stgSavedRefillDays();
  const excluded = new Set(((saved && saved.excluded) || []).map(stgRefillKey));
  __stgRefillRemoved.forEach(k => { if (!seen.has(k)) excluded.add(k); });
  seen.forEach(k => excluded.delete(k)); // เพิ่มกลับเข้าตารางเอง
  stgPersistRefillDays({ items, excluded: Array.from(excluded).sort() }, 'บันทึกรอบเติมสินค้าแล้ว');
};
window.stgResetRefillDays = function() {
  if (!confirm('คืนค่ารอบเติมสินค้าทั้งหมดเป็นค่าเริ่มต้นใช่หรือไม่?')) return;
  stgPersistRefillDays({ items: stgDefaultRefillItems(), excluded: [] }, 'คืนค่าเริ่มต้นแล้ว');
};

function stgPersistSegmentRules(rules, successMessage) {
  const btn = document.getElementById('stg-seg-save-btn');
  if (btn) btn.disabled = true;
  settingsApiSaveConfig(SEGMENT_RULES_KEY, rules).then(saved => {
    window.AppData.config[SEGMENT_RULES_KEY] = saved;
    stgNotifyChange('config', { category: SEGMENT_RULES_KEY });
    const body = document.getElementById('stg-maintab-body');
    if (body && __settingsUi.mainTab === 'segment') body.innerHTML = stgBuildSegmentSection();
    stgToast(successMessage, 'success');
  }).catch(err => {
    console.error('[Settings] บันทึกเกณฑ์แบ่งกลุ่มลูกค้าไม่สำเร็จ', err);
    stgToast('บันทึกไม่สำเร็จ: ' + (err && err.message ? err.message : err), 'error');
    if (btn) btn.disabled = false;
  });
}

// ลำดับของเกณฑ์ (NEW < ACTIVE < RISK ฯลฯ) และช่วงตัวเลขตรวจที่เซิร์ฟเวอร์ (lib/orgConfigStore.js)
window.stgSaveSegmentRules = function() {
  const rules = {};
  for (const key of Object.keys(DEFAULT_SEGMENT_RULES)) {
    const el = document.getElementById('stg-seg-' + key);
    if (!el || el.value.trim() === '' || !Number.isFinite(Number(el.value))) {
      stgToast('กรุณากรอกตัวเลขให้ครบทุกช่อง', 'error');
      if (el) el.focus();
      return;
    }
    rules[key] = Number(el.value);
  }
  stgPersistSegmentRules(rules, 'บันทึกเกณฑ์แบ่งกลุ่มลูกค้าแล้ว');
};

window.stgResetSegmentRules = function() {
  if (!confirm('คืนค่าเกณฑ์ Segment 1 & 2 และ Buffer เป็นค่าเริ่มต้นใช่หรือไม่?')) return;
  stgPersistSegmentRules(Object.assign({}, DEFAULT_SEGMENT_RULES), 'คืนค่าเริ่มต้นแล้ว');
};

// =====================================================
// หมวดที่ 1: Dropdown Options Management
// =====================================================
function stgBuildConfigSection() {
  const activeCat = __settingsUi.configTab;
  const items = (window.AppData.config[activeCat] || []);
  const isMapped = stgIsMappedCategory(activeCat);
  const rawValues = isMapped ? stgGetRawProductValues(activeCat) : [];
  const ownerMap = isMapped ? stgGetRawValueOwnerMap(activeCat) : {};
  const unmapped = isMapped ? rawValues.filter(v => !ownerMap[v.toLowerCase()]) : [];

  return `
    <div class="stg-card">
      <div class="stg-subtabs">
        ${SETTINGS_CATEGORIES.map(c => `
          <button class="stg-subtab-btn ${c.key === activeCat ? 'active' : ''}" onclick="stgSwitchConfigTab('${c.key}')">
            <i class="fas ${c.icon}"></i> ${c.label}
          </button>
        `).join('')}
      </div>

      <div class="stg-section-toolbar">
        <div>
          <h3>${stgCategoryLabel(activeCat)}</h3>
          <p class="stg-subtitle">${stgCategorySub(activeCat)} • ทั้งหมด ${items.length} ${isMapped ? 'กลุ่ม' : 'รายการ'}${isMapped ? ` • ตรวจพบข้อมูลดิบจากไฟล์ import ${rawValues.length} รายการ (ยังไม่จัดหมวดหมู่ ${unmapped.length})` : ''}</p>
        </div>
        <button class="stg-btn stg-btn-primary" onclick="stgOpenConfigModal('${activeCat}')">
          <i class="fas fa-plus"></i> ${isMapped ? 'เพิ่มกลุ่ม' : 'เพิ่มรายการ'}
        </button>
      </div>

      <div class="stg-table-wrapper">
        <table class="stg-table">
          <thead>
            <tr>
              <th style="text-align:left;">${isMapped ? 'ชื่อกลุ่ม' : 'ชื่อรายการ'}</th>
              ${isMapped ? '<th style="text-align:left;">ค่าดิบที่ผูกไว้</th>' : ''}
              <th>สถานะ</th>
              <th style="width:120px;">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${items.length === 0 ? `<tr><td colspan="${isMapped ? 4 : 3}" class="stg-empty">ยังไม่มีข้อมูล</td></tr>` : items.map(item => `
              <tr>
                <td style="text-align:left; font-weight:600;">${stgEscapeHtml(item.name)}</td>
                ${isMapped ? `<td style="text-align:left;">${(item.rawValues && item.rawValues.length) ? item.rawValues.map(rv => `<span class="stg-chip">${stgEscapeHtml(rv)}</span>`).join(' ') : '<span class="stg-muted">ยังไม่ได้ผูกค่าดิบ</span>'}</td>` : ''}
                <td>
                  <span class="stg-badge ${item.active ? 'stg-badge-on' : 'stg-badge-off'}" style="cursor:pointer;"
                    title="คลิกเพื่อสลับสถานะ" onclick="stgToggleConfigActive('${activeCat}', '${item.id}')">
                    ${item.active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td>
                  <button class="stg-icon-btn" title="แก้ไข" onclick="stgOpenConfigModal('${activeCat}', '${item.id}')"><i class="fas fa-pen"></i></button>
                  <button class="stg-icon-btn stg-icon-btn-danger" title="ลบ" onclick="stgDeleteConfigItem('${activeCat}', '${item.id}')"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      ${isMapped ? stgBuildUnmappedPanel(activeCat, unmapped, items) : ''}
    </div>
  `;
}

// รายการค่าดิบจากไฟล์ import ที่ยังไม่ถูกจัดเข้ากลุ่มไหนเลย - ให้เลือกกลุ่มปลายทางแบบ inline ได้เลยโดยไม่ต้อง
// เปิด modal ทีละรายการ (เร็วกว่าเวลามีค่าดิบใหม่เยอะๆ หลัง import ไฟล์ใหม่)
function stgBuildUnmappedPanel(category, unmapped, items) {
  if (unmapped.length === 0) {
    return `
      <div style="margin-top:18px; border-top:1px solid #f0ece6; padding-top:14px;">
        <p class="stg-subtitle"><i class="fas fa-circle-check" style="color:#198754;"></i> ${items.length === 0 ? 'ยังไม่พบข้อมูลจากไฟล์ import' : 'ค่าดิบจากไฟล์ import ถูกจัดหมวดหมู่ครบแล้ว'}</p>
      </div>
    `;
  }
  return `
    <div style="margin-top:18px; border-top:1px solid #f0ece6; padding-top:14px;">
      <h4 style="margin:0 0 3px; font-size:13.5px; color:#1e293b;">ค่าดิบจากไฟล์ import ที่ยังไม่ได้จัดหมวดหมู่ (${unmapped.length})</h4>
      <p class="stg-subtitle" style="margin-bottom:10px;">ตรวจจับจากคอลัมน์${category === 'SubProduct' ? ' "Product Set"' : ' "Product"'} ในไฟล์ที่ import ล่าสุด - เลือกกลุ่มที่จะผูกให้แต่ละรายการ ค่าที่ยังไม่ถูกจัดจะแสดงเป็นชื่อดิบตรงๆ ใน Filter หน้า Overview ไปก่อน</p>
      <div class="stg-table-wrapper">
        <table class="stg-table">
          <thead><tr><th style="text-align:left;">ค่าดิบจากไฟล์</th><th style="width:240px;">จัดเข้ากลุ่ม</th></tr></thead>
          <tbody>
            ${unmapped.map(rv => `
              <tr>
                <td style="text-align:left;">${stgEscapeHtml(rv)}</td>
                <td>
                  <select class="stg-input" data-raw="${stgEscapeHtml(rv)}" onchange="stgAssignRawValue('${category}', this)">
                    <option value="">-- เลือกกลุ่ม --</option>
                    ${items.map(it => `<option value="${it.id}">${stgEscapeHtml(it.name)}</option>`).join('')}
                    <option value="__new__">+ สร้างกลุ่มใหม่จากชื่อนี้</option>
                  </select>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// เลือกกลุ่มปลายทางจาก dropdown ในตารางค่าดิบที่ยังไม่จัดหมวดหมู่ - ผูกค่าดิบนั้นเข้ากลุ่มที่เลือกทันที
// (หรือสร้างกลุ่มใหม่ถ้าเลือก "+ สร้างกลุ่มใหม่")
window.stgAssignRawValue = function(category, selectEl) {
  const rawValue = selectEl.dataset.raw;
  const choice = selectEl.value;
  if (!choice) return;
  const items = (window.AppData.config[category] || []).slice();

  let nextItems;
  if (choice === '__new__') {
    const name = prompt('ตั้งชื่อกลุ่มใหม่สำหรับ "' + rawValue + '"', rawValue);
    if (!name || !name.trim()) { stgSwitchConfigTab(category); return; }
    nextItems = items.concat([{ id: stgUid(), name: name.trim(), active: true, rawValues: [rawValue] }]);
  } else {
    nextItems = items.map(it => {
      if (it.id !== choice) return it;
      const rv = (it.rawValues || []).slice();
      if (rv.indexOf(rawValue) === -1) rv.push(rawValue);
      return Object.assign({}, it, { rawValues: rv });
    });
  }

  settingsApiSaveConfig(category, nextItems).then(() => {
    window.AppData.config[category] = nextItems;
    stgSwitchConfigTab(category);
    stgToast('จัดหมวดหมู่สำเร็จ', 'success');
    stgNotifyChange('config', { category: category });
  }).catch(err => {
    console.error('[Settings] จัดหมวดหมู่ไม่สำเร็จ', err);
    stgToast('บันทึกไม่สำเร็จ', 'error');
  });
};

function stgCategoryLabel(key) {
  const c = SETTINGS_CATEGORIES.find(x => x.key === key);
  return c ? c.label : key;
}
function stgCategorySub(key) {
  const c = SETTINGS_CATEGORIES.find(x => x.key === key);
  return c ? c.sub : '';
}

window.stgSwitchConfigTab = function(key) {
  __settingsUi.configTab = key;
  const body = document.getElementById('stg-maintab-body');
  if (body) body.innerHTML = stgBuildConfigSection();
};

window.stgOpenConfigModal = function(category, itemId) {
  const isEdit = !!itemId;
  const item = isEdit ? (window.AppData.config[category] || []).find(x => x.id === itemId) : null;
  const isMapped = stgIsMappedCategory(category);

  document.getElementById('stg-modal-title').textContent = isEdit
    ? `แก้ไข${isMapped ? 'กลุ่ม' : 'รายการ'} - ${stgCategoryLabel(category)}`
    : `เพิ่ม${isMapped ? 'กลุ่ม' : 'รายการ'}ใหม่ - ${stgCategoryLabel(category)}`;

  let mappingHtml = '';
  if (isMapped) {
    const allRaw = stgGetRawProductValues(category);
    const ownerMap = stgGetRawValueOwnerMap(category);
    const currentRaw = new Set((item && item.rawValues) || []);
    if (allRaw.length === 0) {
      mappingHtml = `
        <div class="stg-form-group">
          <label>ค่าดิบจากไฟล์ import</label>
          <p class="stg-subtitle">ยังไม่พบข้อมูลจากไฟล์ import (หรือยังไม่เจอคอลัมน์สินค้า) - import ไฟล์ก่อนแล้วค่อยกลับมาผูกค่าดิบกับกลุ่มนี้</p>
        </div>
      `;
    } else {
      mappingHtml = `
        <div class="stg-form-group">
          <label>ค่าดิบจากไฟล์ import ที่ผูกกับกลุ่มนี้</label>
          <div class="stg-checklist">
            ${allRaw.map(rv => {
              const ownerId = ownerMap[rv.toLowerCase()];
              const ownedByOther = ownerId && (!item || ownerId !== item.id);
              const checked = currentRaw.has(rv);
              return `
                <label class="stg-checklist-item${ownedByOther ? ' stg-checklist-item-disabled' : ''}">
                  <input type="checkbox" value="${stgEscapeHtml(rv)}" ${checked ? 'checked' : ''} ${ownedByOther ? 'disabled' : ''} />
                  <span>${stgEscapeHtml(rv)}</span>
                  ${ownedByOther ? `<span class="stg-muted"> (อยู่ในกลุ่ม "${stgEscapeHtml(stgGroupNameById(category, ownerId))}" แล้ว)</span>` : ''}
                </label>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }
  }

  document.getElementById('stg-modal-body').innerHTML = `
    <div class="stg-form-group">
      <label>${isMapped ? 'ชื่อกลุ่ม' : 'ชื่อรายการ'}</label>
      <input type="text" id="stg-config-name" class="stg-input" value="${item ? stgEscapeHtml(item.name) : ''}" placeholder="เช่น Facebook">
    </div>
    <div class="stg-form-group">
      <label>สถานะ</label>
      <select id="stg-config-active" class="stg-input">
        <option value="1" ${!item || item.active ? 'selected' : ''}>Active</option>
        <option value="0" ${item && !item.active ? 'selected' : ''}>Disabled</option>
      </select>
    </div>
    ${mappingHtml}
  `;

  const saveBtn = document.getElementById('stg-modal-save-btn');
  saveBtn.onclick = () => stgSaveConfigModal(category, itemId);
  stgOpenModal();
};

function stgSaveConfigModal(category, itemId) {
  const name = document.getElementById('stg-config-name').value.trim();
  const active = document.getElementById('stg-config-active').value === '1';
  if (!name) { stgToast('กรุณากรอกชื่อรายการ', 'error'); return; }

  const isMapped = stgIsMappedCategory(category);
  const checkedRaw = isMapped
    ? Array.from(document.querySelectorAll('#stg-modal-body .stg-checklist-item input[type="checkbox"]:checked')).map(el => el.value)
    : null;

  let items = (window.AppData.config[category] || []).slice();
  let savingId = itemId;
  if (itemId) {
    const idx = items.findIndex(x => x.id === itemId);
    if (idx >= 0) items[idx] = Object.assign({}, items[idx], { name, active }, isMapped ? { rawValues: checkedRaw } : {});
  } else {
    savingId = stgUid();
    items.push(Object.assign({ id: savingId, name, active }, isMapped ? { rawValues: checkedRaw || [] } : {}));
  }

  // ค่าดิบแต่ละตัวเป็นของกลุ่มเดียวเท่านั้น - ถ้าเพิ่งถูกเลือกให้เข้ากลุ่มนี้ ต้องดึงออกจากกลุ่มอื่นที่เคยผูกไว้ก่อนหน้า
  if (isMapped && checkedRaw) {
    items = items.map(it => {
      if (it.id === savingId) return it;
      const rv = (it.rawValues || []).filter(v => checkedRaw.indexOf(v) === -1);
      return rv.length === (it.rawValues || []).length ? it : Object.assign({}, it, { rawValues: rv });
    });
  }

  settingsApiSaveConfig(category, items).then(() => {
    window.AppData.config[category] = items;
    stgCloseModal();
    stgSwitchConfigTab(category);
    stgToast(itemId ? 'แก้ไขรายการสำเร็จ' : 'เพิ่มรายการสำเร็จ', 'success');
    stgNotifyChange('config', { category: category });
  }).catch(err => {
    console.error('[Settings] บันทึกไม่สำเร็จ', err);
    stgToast('บันทึกข้อมูลไม่สำเร็จ', 'error');
  });
}

window.stgToggleConfigActive = function(category, itemId) {
  const items = (window.AppData.config[category] || []).slice();
  const idx = items.findIndex(x => x.id === itemId);
  if (idx < 0) return;
  items[idx] = Object.assign({}, items[idx], { active: !items[idx].active });

  settingsApiSaveConfig(category, items).then(() => {
    window.AppData.config[category] = items;
    stgSwitchConfigTab(category);
    stgToast('อัปเดตสถานะสำเร็จ', 'success');
    stgNotifyChange('config', { category: category });
  }).catch(err => {
    console.error('[Settings] อัปเดตสถานะไม่สำเร็จ', err);
    stgToast('อัปเดตสถานะไม่สำเร็จ', 'error');
  });
};

window.stgDeleteConfigItem = function(category, itemId) {
  const items = window.AppData.config[category] || [];
  const item = items.find(x => x.id === itemId);
  if (!item) return;
  if (!confirm(`ต้องการลบรายการ "${item.name}" หรือไม่?`)) return;

  const next = items.filter(x => x.id !== itemId);
  settingsApiSaveConfig(category, next).then(() => {
    window.AppData.config[category] = next;
    stgSwitchConfigTab(category);
    stgToast('ลบรายการสำเร็จ', 'success');
    stgNotifyChange('config', { category: category });
  }).catch(err => {
    console.error('[Settings] ลบไม่สำเร็จ', err);
    stgToast('ลบรายการไม่สำเร็จ', 'error');
  });
};

// =====================================================
// หมวดที่ 2: User Management
// =====================================================
function stgBuildUsersSection() {
  const users = window.AppData.users || [];
  return `
    ${stgBuildAccessRequestsPanel()}
    <div class="stg-card">
      <div class="stg-section-toolbar">
        <div>
          <h3>รายชื่อผู้ใช้งานระบบ</h3>
          <p class="stg-subtitle">ทั้งหมด ${users.length} คน</p>
        </div>
        <button class="stg-btn stg-btn-primary" onclick="stgOpenUserModal()">
          <i class="fas fa-user-plus"></i> เพิ่มผู้ใช้งาน
        </button>
      </div>

      <div class="stg-table-wrapper">
        <table class="stg-table">
          <thead>
            <tr>
              <th style="text-align:left;">Username</th>
              <th style="text-align:left;">ชื่อ</th>
              <th>Role</th>
              <th style="text-align:left;" title="หน้า/ฟังก์ชันที่ผู้ใช้คนนี้เข้าถึงได้ (ติ๊กเลือกได้ในหน้าแก้ไข)">หน้าที่</th>
              <th>สถานะ</th>
              <th style="width:130px;">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${users.length === 0 ? `<tr><td colspan="6" class="stg-empty">ยังไม่มีผู้ใช้งาน</td></tr>` : users.map(u => `
              <tr>
                <td style="text-align:left; font-weight:600;">${stgEscapeHtml(u.username)}</td>
                <td style="text-align:left;">${stgEscapeHtml(u.name)}</td>
                <td><span class="stg-role-badge">${stgEscapeHtml(u.role)}</span></td>
                <td style="text-align:left; color:#7a665e; font-size:12px;">${window.QMPermissions ? stgPermissionHtml(stgUserPermissions(u)) : stgEscapeHtml(u.permission || '-')}${u.role === 'Sales Admin' && u.adminName ? `<div class="stg-duty"><b>ชื่อแอดมิน</b> <span>${stgEscapeHtml(u.adminName)}</span></div>` : ''}</td>
                <td>
                  <span class="stg-badge ${u.active ? 'stg-badge-on' : 'stg-badge-off'}" style="cursor:pointer;"
                    title="คลิกเพื่อสลับสถานะ" onclick="stgToggleUserActive('${u.id}')">
                    ${u.active ? 'Active' : 'Deactivated'}
                  </span>
                </td>
                <td>
                  <button class="stg-icon-btn" title="แก้ไข" onclick="stgOpenUserModal('${u.id}')"><i class="fas fa-pen"></i></button>
                  <button class="stg-icon-btn stg-icon-btn-danger" title="ลบผู้ใช้งาน" onclick="stgDeleteUser('${u.id}')"><i class="fas fa-trash"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// คำขอเข้าถึงระบบที่รอการอนุมัติ (เกิดจาก Google Sign-in ด้วยอีเมลที่ยังไม่มี account ในระบบ - ดู
// api/auth/google/[action].js) แสดงเฉพาะตอนมีคำขอค้างอยู่ ไม่งั้นซ่อนไปเลยเพื่อไม่ให้รกหน้า Users ปกติ
function stgBuildAccessRequestsPanel() {
  const requests = window.AppData.accessRequests || [];
  if (requests.length === 0) return '';

  return `
    <div class="stg-card stg-access-requests-card">
      <div class="stg-section-toolbar">
        <div>
          <h3><i class="fas fa-user-clock"></i> คำขอเข้าถึงระบบ (รออนุมัติ)</h3>
          <p class="stg-subtitle">มีคนพยายาม Sign in ด้วย Google ด้วยอีเมลที่ยังไม่มีบัญชีในระบบ • ทั้งหมด ${requests.length} รายการ</p>
        </div>
      </div>
      <div class="stg-table-wrapper">
        <table class="stg-table">
          <thead>
            <tr>
              <th style="text-align:left;">อีเมล</th>
              <th style="text-align:left;">ชื่อ (จาก Google)</th>
              <th>วันที่ขอ</th>
              <th style="width:170px;">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            ${requests.map(r => `
              <tr>
                <td style="text-align:left; font-weight:600;">${stgEscapeHtml(r.email)}</td>
                <td style="text-align:left;">${stgEscapeHtml(r.name || '-')}</td>
                <td>${stgEscapeHtml(stgFormatDateTime(r.createdAt))}</td>
                <td>
                  <button class="stg-btn stg-btn-primary" style="padding:6px 14px; font-size:12px;" onclick="stgOpenApproveRequestModal('${r.id}')">
                    <i class="fas fa-check"></i> อนุมัติ
                  </button>
                  <button class="stg-icon-btn stg-icon-btn-danger" title="ปฏิเสธคำขอ" onclick="stgRejectAccessRequest('${r.id}')"><i class="fas fa-xmark"></i></button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function stgFormatDateTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false });
  } catch (e) {
    return iso;
  }
}

window.stgOpenApproveRequestModal = function(requestId) {
  const request = (window.AppData.accessRequests || []).find(r => r.id === requestId);
  if (!request) return;

  document.getElementById('stg-modal-title').textContent = 'อนุมัติคำขอเข้าถึงระบบ';
  document.getElementById('stg-modal-body').innerHTML = `
    <div class="stg-form-group">
      <label>อีเมล (Username)</label>
      <input type="text" class="stg-input" value="${stgEscapeHtml(request.email)}" disabled>
    </div>
    <div class="stg-form-group">
      <label>ชื่อ - นามสกุล</label>
      <input type="text" class="stg-input" value="${stgEscapeHtml(request.name || request.email)}" disabled>
    </div>
    <div class="stg-form-group">
      <label>Role</label>
      <select id="stg-req-role" class="stg-input">
        ${SETTINGS_ROLES.map(r => `<option value="${r}">${r}</option>`).join('')}
      </select>
    </div>
    <div class="stg-form-group" id="stg-req-adminname-group" style="display:none;">
      <label>ชื่อแอดมิน (Admin Name)</label>
      <select id="stg-req-adminname" class="stg-input">
        <option value="">-- เลือกชื่อแอดมิน --</option>
        ${(window.AppData.config.Admin || []).filter(a => a.active).map(a => `<option value="${stgEscapeHtml(a.name)}">${stgEscapeHtml(a.name)}</option>`).join('')}
      </select>
    </div>
    <p class="stg-muted">บัญชีนี้จะ Login ผ่าน Google เท่านั้น (ไม่มีการตั้งรหัสผ่านในขั้นตอนนี้) - Super Admin ตั้งรหัสผ่านเพิ่มให้ทีหลังได้จากหน้าแก้ไขผู้ใช้งาน</p>
  `;

  const roleSelect = document.getElementById('stg-req-role');
  const adminNameGroup = document.getElementById('stg-req-adminname-group');
  roleSelect.onchange = () => {
    if (adminNameGroup) adminNameGroup.style.display = roleSelect.value === 'Sales Admin' ? '' : 'none';
  };

  const saveBtn = document.getElementById('stg-modal-save-btn');
  saveBtn.onclick = () => stgApproveAccessRequest(requestId);
  stgOpenModal();
};

function stgApproveAccessRequest(requestId) {
  const role = document.getElementById('stg-req-role').value;
  const adminName = document.getElementById('stg-req-adminname')?.value.trim() || '';
  if (role === 'Sales Admin' && !adminName) { stgToast('กรุณาเลือกชื่อแอดมิน (Admin Name) สำหรับ Sales Admin', 'error'); return; }

  settingsApiDecideAccessRequest(requestId, 'approve', { role, adminName: role === 'Sales Admin' ? adminName : null }).then(newUser => {
    window.AppData.users = (window.AppData.users || []).concat([newUser]);
    window.AppData.accessRequests = (window.AppData.accessRequests || []).filter(r => r.id !== requestId);
    stgCloseModal();
    stgSwitchMainTab('users');
    stgToast('อนุมัติคำขอสำเร็จ - สร้างผู้ใช้งานใหม่แล้ว', 'success');
    stgNotifyChange('users');
  }).catch(err => {
    console.error('[Settings] อนุมัติคำขอไม่สำเร็จ', err);
    stgToast(err.message || 'อนุมัติคำขอไม่สำเร็จ', 'error');
  });
}

window.stgRejectAccessRequest = function(requestId) {
  const request = (window.AppData.accessRequests || []).find(r => r.id === requestId);
  if (!request) return;
  if (!confirm(`ต้องการปฏิเสธคำขอเข้าถึงระบบของ "${request.email}" หรือไม่?`)) return;

  settingsApiDecideAccessRequest(requestId, 'reject').then(() => {
    window.AppData.accessRequests = (window.AppData.accessRequests || []).filter(r => r.id !== requestId);
    stgSwitchMainTab('users');
    stgToast('ปฏิเสธคำขอแล้ว', 'success');
  }).catch(err => {
    console.error('[Settings] ปฏิเสธคำขอไม่สำเร็จ', err);
    stgToast(err.message || 'ปฏิเสธคำขอไม่สำเร็จ', 'error');
  });
};

window.stgOpenUserModal = function(userId) {
  const isEdit = !!userId;
  const user = isEdit ? (window.AppData.users || []).find(x => x.id === userId) : null;

  document.getElementById('stg-modal-title').textContent = isEdit ? 'แก้ไขผู้ใช้งาน' : 'เพิ่มผู้ใช้งานใหม่';

  document.getElementById('stg-modal-body').innerHTML = `
    <div class="stg-form-group">
      <label>Username (ชื่อหรืออีเมลก็ได้)</label>
      <input type="text" id="stg-user-username" class="stg-input" value="${user ? stgEscapeHtml(user.username) : ''}" placeholder="เช่น jsmith หรือ name@gmail.com" ${isEdit ? 'disabled' : ''}>
    </div>
    <div class="stg-form-group">
      <label>${isEdit ? 'รีเซ็ต Password (เว้นว่างไว้หากไม่เปลี่ยน)' : 'Password'}</label>
      <div class="stg-pw-wrap">
        <input type="password" id="stg-user-password" class="stg-input" placeholder="${isEdit ? '••••••••' : 'อย่างน้อย 8 ตัวอักษร'}" autocomplete="new-password">
        <button type="button" class="stg-pw-eye" onclick="stgTogglePassword('stg-user-password', this)" title="แสดงรหัสผ่าน" aria-label="แสดงรหัสผ่าน"><i class="fas fa-eye"></i></button>
      </div>
    </div>
    <div class="stg-form-group">
      <label>ชื่อ - นามสกุล</label>
      <input type="text" id="stg-user-name" class="stg-input" value="${user ? stgEscapeHtml(user.name) : ''}" placeholder="เช่น สมชาย ใจดี">
    </div>
    <div class="stg-form-group">
      <label>Role</label>
      <select id="stg-user-role" class="stg-input">
        ${SETTINGS_ROLES.map(r => `<option value="${r}" ${user && user.role === r ? 'selected' : ''}>${r}</option>`).join('')}
      </select>
    </div>
    <div class="stg-form-group" id="stg-user-adminname-group" style="display:none;">
      <label>ชื่อแอดมิน (Admin Name)</label>
      <select id="stg-user-adminname" class="stg-input">
        <option value="">-- เลือกชื่อแอดมิน --</option>
        ${(window.AppData.config.Admin || []).filter(a => a.active).map(a =>
          `<option value="${stgEscapeHtml(a.name)}" ${user && user.adminName === a.name ? 'selected' : ''}>${stgEscapeHtml(a.name)}</option>`
        ).join('')}
      </select>
    </div>
    <div class="stg-form-group">
      <label>หน้าที่ (เข้าถึงหน้าไหนได้บ้าง)</label>
      <div id="stg-user-duties" class="stg-duties-box"></div>
      <p class="stg-mig-sub" style="margin:6px 0 0;">เลือก Role แล้วระบบติ๊กค่าเริ่มต้นของ Role นั้นให้ ปรับเพิ่ม/ลดเองได้ · Super Admin เข้าถึงได้ทุกหน้าเสมอ</p>
    </div>
    <div class="stg-form-group">
      <label>สถานะ</label>
      <select id="stg-user-active" class="stg-input">
        <option value="1" ${!user || user.active ? 'selected' : ''}>Active</option>
        <option value="0" ${user && !user.active ? 'selected' : ''}>Deactivated</option>
      </select>
    </div>
  `;

  const roleSelect = document.getElementById('stg-user-role');
  // ตั้งค่า visibility เริ่มต้นของช่องชื่อแอดมินแยกจาก onchange ด้านล่าง เพราะ onchange ยังรีเซ็ต
  // ช่องหน้าที่/สิทธิ์กลับเป็นค่า default ของ Role ด้วย ถ้าเรียกตอนเปิด modal จะทับข้อความที่เคย custom ไว้
  const adminNameGroup = document.getElementById('stg-user-adminname-group');
  if (adminNameGroup) adminNameGroup.style.display = roleSelect.value === 'Sales Admin' ? '' : 'none';
  const duties = document.getElementById('stg-user-duties');
  // แก้ไข = สิทธิ์ปัจจุบันของผู้ใช้ / เพิ่มใหม่ = ค่าเริ่มต้นของ Role ที่เลือก
  if (duties) duties.innerHTML = stgPermissionChecklist(roleSelect.value, user ? stgUserPermissions(user) : stgRolePermissionsResolved()[roleSelect.value]);
  roleSelect.onchange = () => {
    if (duties) duties.innerHTML = stgPermissionChecklist(roleSelect.value, stgRolePermissionsResolved()[roleSelect.value]);
    if (adminNameGroup) adminNameGroup.style.display = roleSelect.value === 'Sales Admin' ? '' : 'none';
  };

  const saveBtn = document.getElementById('stg-modal-save-btn');
  saveBtn.onclick = () => stgSaveUserModal(userId);
  stgOpenModal();
};

function stgSaveUserModal(userId) {
  const isEdit = !!userId;
  const username = document.getElementById('stg-user-username').value.trim();
  const password = document.getElementById('stg-user-password').value;
  const name = document.getElementById('stg-user-name').value.trim();
  const role = document.getElementById('stg-user-role').value;
  const adminNameRaw = document.getElementById('stg-user-adminname')?.value.trim() || '';
  const adminName = role === 'Sales Admin' ? adminNameRaw : null;
  // หน้าที่ที่ติ๊กไว้ (Super Admin ได้ทุกอย่างเสมอ = ไม่เก็บรายการ)
  const permissions = role === 'Super Admin' ? null
    : Array.from(document.querySelectorAll('#stg-user-duties .stg-perm-check:checked')).map(cb => cb.dataset.feature);
  const permission = stgPermissionText(role === 'Super Admin' ? window.QMPermissions.FEATURE_IDS : permissions); // ข้อความสรุป
  const active = document.getElementById('stg-user-active').value === '1';

  if (!isEdit && !username) { stgToast('กรุณากรอก Username', 'error'); return; }
  if (!name) { stgToast('กรุณากรอกชื่อผู้ใช้งาน', 'error'); return; }
  if (!isEdit && !password) { stgToast('กรุณาตั้งรหัสผ่าน', 'error'); return; }
  if (password && password.length < 8) { stgToast('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร', 'error'); return; }
  if (role === 'Sales Admin' && !adminName) { stgToast('กรุณาเลือกชื่อแอดมิน (Admin Name) สำหรับ Sales Admin', 'error'); return; }

  const users = (window.AppData.users || []).slice();

  if (isEdit) {
    const idx = users.findIndex(x => x.id === userId);
    if (idx < 0) return;
    const updated = Object.assign({}, users[idx], { name, role, adminName, permission, permissions, active });
    if (password) updated.password = password;
    users[idx] = updated;
  } else {
    if (users.some(x => x.username.toLowerCase() === username.toLowerCase())) {
      stgToast('Username นี้ถูกใช้งานแล้ว', 'error');
      return;
    }
    users.push({ id: stgUid(), username, password, name, role, adminName, permission, permissions, active, createdAt: new Date().toISOString() });
  }

  settingsApiSaveUsers(users).then(() => {
    window.AppData.users = users;
    stgCloseModal();
    stgSwitchMainTab('users');
    stgToast(isEdit ? 'แก้ไขผู้ใช้งานสำเร็จ' : 'เพิ่มผู้ใช้งานสำเร็จ', 'success');
    stgNotifyChange('users');
  }).catch(err => {
    console.error('[Settings] บันทึกผู้ใช้งานไม่สำเร็จ', err);
    stgToast('บันทึกไม่สำเร็จ: ' + err.message, 'error');
  });
}

window.stgToggleUserActive = function(userId) {
  const users = (window.AppData.users || []).slice();
  const idx = users.findIndex(x => x.id === userId);
  if (idx < 0) return;
  users[idx] = Object.assign({}, users[idx], { active: !users[idx].active });

  settingsApiSaveUsers(users).then(() => {
    window.AppData.users = users;
    stgSwitchMainTab('users');
    stgToast('อัปเดตสถานะสำเร็จ', 'success');
    stgNotifyChange('users');
  }).catch(err => {
    console.error('[Settings] อัปเดตสถานะไม่สำเร็จ', err);
    stgToast('อัปเดตสถานะไม่สำเร็จ', 'error');
  });
};

window.stgDeleteUser = function(userId) {
  const users = window.AppData.users || [];
  const user = users.find(x => x.id === userId);
  if (!user) return;
  if (!confirm(`ต้องการลบผู้ใช้งาน "${user.username}" หรือไม่?`)) return;

  const next = users.filter(x => x.id !== userId);
  settingsApiSaveUsers(next).then(() => {
    window.AppData.users = next;
    stgSwitchMainTab('users');
    stgToast('ลบผู้ใช้งานสำเร็จ', 'success');
    stgNotifyChange('users');
  }).catch(err => {
    console.error('[Settings] ลบผู้ใช้งานไม่สำเร็จ', err);
    stgToast('ลบผู้ใช้งานไม่สำเร็จ', 'error');
  });
};

// ช่องติ๊กหน้าที่ในหน้าเพิ่ม/แก้ไขผู้ใช้งาน จัดกลุ่มตามหน้าที่ - Super Admin ติ๊กครบและแก้ไม่ได้
function stgPermissionChecklist(role, perms) {
  const P = window.QMPermissions;
  const locked = role === 'Super Admin';
  const on = locked ? P.FEATURE_IDS : (perms || []);
  const groups = [];
  P.FEATURES.forEach(f => {
    let g = groups.find(x => x.name === f.group);
    if (!g) groups.push(g = { name: f.group, items: [] });
    g.items.push(f);
  });
  return groups.map(g => `<div class="stg-perm-group-box"><b>${stgEscapeHtml(g.name)}</b>
    ${g.items.map(f => `<label class="stg-perm-item"><input type="checkbox" class="stg-perm-check" data-feature="${f.id}" ${on.indexOf(f.id) !== -1 ? 'checked' : ''} ${locked ? 'disabled' : ''}> ${stgEscapeHtml(f.label)}</label>`).join('')}</div>`).join('');
}

// ไอคอนรูปตา: สลับแสดง/ซ่อนรหัสผ่านที่กำลังพิมพ์
window.stgTogglePassword = function(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  if (btn) {
    btn.innerHTML = `<i class="fas ${show ? 'fa-eye-slash' : 'fa-eye'}"></i>`;
    btn.title = show ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน';
    btn.setAttribute('aria-label', btn.title);
  }
};

// --- Modal helpers ---
function stgOpenModal() {
  const overlay = document.getElementById('stg-modal-overlay');
  if (overlay) overlay.style.display = 'flex';
}
window.stgCloseModal = function() {
  const overlay = document.getElementById('stg-modal-overlay');
  if (overlay) overlay.style.display = 'none';
};

// =====================================================
// หมวดที่ 3: Export Log - บันทึกการ Export ไฟล์ข้อมูลออกจากระบบ
// ทุกครั้งที่ Super Admin/Manager กดปุ่ม Export Data บนหน้า Dashboard ระบบจะบันทึกรายการ (ใคร/เมื่อไหร่/หน้าไหน/
// Group และ Filter อะไร/กี่แถว/IP) ลงฐานข้อมูลก่อนดาวน์โหลด ถ้าบันทึกไม่สำเร็จจะไม่ให้ดาวน์โหลด
// หน้านี้แค่อ่านรายการเหล่านั้นมาแสดง (ดูได้เฉพาะ Super Admin - เช็คซ้ำที่ฝั่งเซิร์ฟเวอร์ด้วย)
// =====================================================
let __stgExportEntries = [];
let __stgExportSeenBefore = null;
let __stgExportFilter = { user: '', from: '', to: '' };
let __stgExportError = '';

function stgLoadExportLog() {
  __stgExportError = '';
  return settingsApiGetExportLog().then(entries => {
    __stgExportEntries = entries;
  }).catch(err => {
    console.error('[Settings] โหลดบันทึกการ Export ไม่สำเร็จ', err);
    __stgExportEntries = [];
    __stgExportError = err.message;
  });
}

function stgExportDateKey(iso) {
  return new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
}

function stgFilteredExportEntries() {
  const f = __stgExportFilter;
  return __stgExportEntries.filter(e => {
    if (f.user && e.username !== f.user) return false;
    const day = stgExportDateKey(e.ts);
    if (f.from && day < f.from) return false;
    if (f.to && day > f.to) return false;
    return true;
  });
}

function stgBuildExportLogSection() {
  const me = (window.currentUser && window.currentUser.username) || '';
  const seen = __stgExportSeenBefore;
  const users = Array.from(new Set(__stgExportEntries.map(e => e.username))).sort();
  const rows = stgFilteredExportEntries();

  const rowsHtml = rows.map(e => {
    const isNew = e.username !== me && (!seen || e.ts > seen);
    const filters = Object.keys(e.filters || {}).filter(k => e.filters[k] && e.filters[k] !== 'All').map(k => k + ': ' + e.filters[k]).join(', ') || '-';
    const when = new Date(e.ts).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false });
    return `
      <tr>
        <td style="white-space:nowrap;">${stgEscapeHtml(when)}${isNew ? ' <span class="stg-tab-badge">ใหม่</span>' : ''}</td>
        <td><strong>${stgEscapeHtml(e.username)}</strong><br><span style="font-size:11px; color:#94a3b8;">${stgEscapeHtml(e.role)}</span></td>
        <td>${stgEscapeHtml(e.page)}</td>
        <td>${stgEscapeHtml(e.group || 'All')}</td>
        <td style="font-size:12px;">${stgEscapeHtml(filters)}</td>
        <td style="text-align:right;">${stgEscapeHtml(Number(e.rowCount || 0).toLocaleString())}</td>
        <td style="font-size:12px;">${stgEscapeHtml(e.fileName)}</td>
        <td style="font-size:12px;">${stgEscapeHtml(e.ip)}</td>
      </tr>`;
  }).join('');

  return `
    <div class="stg-card">
      <div class="stg-card-header">
        <h3><i class="fas fa-file-export"></i> บันทึกการ Export ไฟล์ออกจากระบบ</h3>
        <p style="font-size:12px; color:#7a665e; margin:4px 0 0 0;">
          ทุกครั้งที่ Super Admin/CEO กด Export Data ระบบจะบันทึกไว้ที่นี่ก่อนดาวน์โหลดไฟล์ (แสดงล่าสุดไม่เกิน 500 รายการ)
        </p>
      </div>

      <div style="margin-top:14px; display:flex; gap:10px; flex-wrap:wrap; align-items:end;">
        <label style="font-size:11px; color:#64748b;">ผู้ใช้
          <select class="stg-input" style="min-width:160px;" onchange="stgSetExportFilter('user', this.value)">
            <option value="">ทั้งหมด</option>
            ${users.map(u => `<option value="${stgEscapeHtml(u)}" ${u === __stgExportFilter.user ? 'selected' : ''}>${stgEscapeHtml(u)}</option>`).join('')}
          </select>
        </label>
        <label style="font-size:11px; color:#64748b;">ตั้งแต่วันที่
          <input type="date" class="stg-input" value="${stgEscapeHtml(__stgExportFilter.from)}" onchange="stgSetExportFilter('from', this.value)">
        </label>
        <label style="font-size:11px; color:#64748b;">ถึงวันที่
          <input type="date" class="stg-input" value="${stgEscapeHtml(__stgExportFilter.to)}" onchange="stgSetExportFilter('to', this.value)">
        </label>
        <button class="stg-btn stg-btn-ghost" onclick="stgReloadExportLog()"><i class="fas fa-rotate"></i> รีเฟรช</button>
        <span style="font-size:12px; color:#7a665e; margin-left:auto;">${rows.length.toLocaleString()} รายการ</span>
      </div>

      ${__stgExportError ? `<p style="color:#b91c1c; font-size:13px; margin-top:14px;">${stgEscapeHtml(__stgExportError)}</p>` : ''}

      <div class="stg-table-wrapper" style="margin-top:14px;">
        <table class="stg-table" style="min-width:880px;">
          <thead>
            <tr><th>เวลา</th><th>ผู้ใช้</th><th>หน้า</th><th>Group</th><th>Filter</th><th style="text-align:right;">จำนวนแถว</th><th>ไฟล์</th><th>IP</th></tr>
          </thead>
          <tbody>
            ${rowsHtml || `<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:24px;">ยังไม่มีการ Export</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function stgRerenderExportLogTab() {
  const body = document.getElementById('stg-maintab-body');
  if (body && __settingsUi.mainTab === 'exportlog') body.innerHTML = stgBuildExportLogSection();
}

// Loads the log, remembers what was already seen before this visit (so new rows can be tagged
// "ใหม่"), then marks everything up to the newest entry as seen (clears the Settings menu badge).
window.stgOpenExportLog = function() {
  const body = document.getElementById('stg-maintab-body');
  if (body) body.innerHTML = stgLoadingSkeleton();
  __stgExportSeenBefore = typeof window.qmGetExportSeen === 'function' ? window.qmGetExportSeen() : null;
  return stgLoadExportLog().then(() => {
    stgRerenderExportLogTab();
    if (__stgExportEntries.length && typeof window.qmMarkExportsSeen === 'function') window.qmMarkExportsSeen(__stgExportEntries[0].ts);
    const tabBadge = document.getElementById('stg-exportlog-tab-badge');
    if (tabBadge) tabBadge.remove();
  });
};

window.stgReloadExportLog = function() {
  return stgLoadExportLog().then(() => {
    stgRerenderExportLogTab();
    if (__stgExportEntries.length && typeof window.qmMarkExportsSeen === 'function') window.qmMarkExportsSeen(__stgExportEntries[0].ts);
  });
};

window.stgSetExportFilter = function(key, value) {
  __stgExportFilter[key] = value;
  stgRerenderExportLogTab();
};

// --- Styles (injected once, mirrors kpisetting.js pattern) ---
function stgInjectStyles() {
  if (document.getElementById('settings-styles')) return;
  const style = document.createElement('style');
  style.id = 'settings-styles';
  style.innerHTML = `
    .stg-header {
      background-color: #0b2240;
      color: white;
      padding: 20px 30px;
      border-radius: 12px;
      margin-bottom: 20px;
      font-family: 'Chakra Petch', sans-serif;
    }
    .stg-header h2 { margin: 0 0 4px 0; font-size: 22px; font-weight: 700; letter-spacing: 0.5px; }
    .stg-header h2 i { color: #fce268; margin-right: 8px; }
    .stg-header p { margin: 0; font-size: 12px; color: #b9c6db; }

    .stg-maintabs { display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap; }
    .stg-maintab-btn {
      background: #fff; border: 1px solid #ddd; padding: 10px 20px; border-radius: 8px;
      font-weight: 600; font-size: 13px; cursor: pointer; color: #555;
      display: flex; align-items: center; gap: 8px;
    }
    .stg-maintab-btn.active { background-color: #1e293b; border-color: #1e293b; color: #ffffff; }
    .stg-tab-badge {
      background: #f59e0b; color: #fff; font-size: 10.5px; font-weight: 700; line-height: 1;
      border-radius: 999px; padding: 3px 7px; margin-left: 2px;
    }

    .stg-access-requests-card { border-left: 4px solid #f59e0b; }

    .stg-card {
      background: #fff; border-radius: 16px; padding: 22px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.03); border: 1px solid #f0e6df; margin-bottom: 20px;
    }

    .stg-subtabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; border-bottom: 1px solid #f0ece6; padding-bottom: 14px; }
    .stg-subtab-btn {
      background: #fafafa; border: 1px solid #eee; padding: 7px 14px; border-radius: 20px;
      font-size: 12.5px; font-weight: 600; color: #7a665e; cursor: pointer;
      display: flex; align-items: center; gap: 6px;
    }
    .stg-subtab-btn:hover { background: #fdf1e6; }
    .stg-subtab-btn.active { background: #1e293b; border-color: #1e293b; color: #fff; }

    .stg-section-toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px; }
    .stg-section-toolbar h3 { font-size: 15px; font-weight: 700; color: #1e293b; margin: 0 0 3px 0; }
    .stg-subtitle { font-size: 12px; color: #7a665e; margin: 0; }

    .stg-btn {
      border: none; border-radius: 20px; padding: 9px 18px; font-weight: 600; font-size: 13px;
      cursor: pointer; display: inline-flex; align-items: center; gap: 8px; transition: opacity 0.15s;
    }
    .stg-btn:hover { opacity: 0.9; }
    .stg-btn[hidden] { display: none; } /* e.g. "ยกเลิกการเชื่อมต่อ" when the dataset has no link */
    .stg-btn-primary { background: #1e293b; color: #fff; }
    .stg-btn-ghost { background: #eee; color: #333; }

    .stg-import-row { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; padding: 16px 0; border-top: 1px solid #f0ece6; }
    .stg-import-row:last-child { padding-bottom: 0; }
    .stg-import-icon {
      flex-shrink: 0; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;
      border-radius: 10px; background: #f1f5f9; color: #1e293b; font-size: 15px;
    }
    .stg-import-text { flex: 1; min-width: 200px; }
    .stg-import-label { font-size: 13.5px; font-weight: 600; color: #1e293b; margin-bottom: 3px; }
    .stg-import-link { display: flex; align-items: center; gap: 10px; flex-basis: 100%; margin-left: 52px; }
    .stg-import-link-icon { color: #15803d; font-size: 15px; }
    .stg-sheet-status { flex-basis: 100%; margin-left: 52px; }
    .stg-sheet-status:empty { display: none; }
    .stg-import-only .stg-maintab-btn:not([data-tab="import"]) { display: none; }
    .stg-import-link .stg-input { flex: 1; min-width: 0; }
    .stg-import-link .stg-btn { flex-shrink: 0; }
    @media (max-width: 560px) { .stg-import-link, .stg-sheet-status { margin-left: 0; } .stg-import-link { flex-wrap: wrap; } }

    .stg-table-wrapper { overflow-x: auto; }
    .stg-table { width: 100%; border-collapse: collapse; font-size: 13px; font-family: 'Bai Jamjuree', sans-serif; }
    .stg-table th {
      font-weight: 600; padding: 10px 8px; border-bottom: 2px solid #eee; white-space: nowrap;
      color: #444; background: #fafafa; text-align: center;
    }
    .stg-table td { padding: 10px 8px; border-bottom: 1px solid #f5f5f5; text-align: center; }
    .stg-empty { color: #94a3b8; padding: 30px !important; }
    .stg-mig-input { width: 70px !important; display: inline-block; padding: 4px 8px; margin: 2px 0; text-align: right; }
    .stg-seg-title { margin: 18px 0 8px; font-size: 14px; }
    .stg-seg-row { display: flex; align-items: center; gap: 12px; padding: 5px 0; font-size: 13px; }
    .stg-seg-badge { min-width: 68px; padding: 2px 10px; border-radius: 20px; font-size: 11.5px; font-weight: 700; color: #fff; text-align: center; box-sizing: border-box; }
    .stg-seg-row .stg-seg-value { margin-left: auto; min-width: 110px; white-space: nowrap; }
    .stg-mig-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; }
    .stg-mig-sub { font-size: 12px; color: #64748b; margin: 2px 0 0 0; }
    .stg-refill-key { width: 100%; max-width: 360px; padding: 5px 8px; }
    .stg-refill-new { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #dbeafe; color: #1d4ed8; font-size: 11px; font-weight: 600; }
    .stg-refill-auto td { background: #f8fbff; }
    .stg-refill-missing { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
    .stg-chip-btn { border: 1px dashed #cbd5e1; background: #fff; color: #475569; border-radius: 999px; padding: 3px 10px; font: inherit; font-size: 11.5px; cursor: pointer; }
    .stg-chip-btn:hover { border-color: #1e293b; color: #1e293b; }
    /* ช่องติ๊กหน้าที่ในหน้าเพิ่ม/แก้ไขผู้ใช้งาน */
    .stg-perm-group-box { padding: 6px 0; }
    .stg-perm-group-box + .stg-perm-group-box { border-top: 1px dashed #e2e8f0; }
    .stg-perm-group-box > b { display: block; margin-bottom: 4px; color: #1e293b; font-size: 12.5px; }
    .stg-perm-item { display: flex; align-items: flex-start; gap: 8px; padding: 3px 0; font-size: 12.5px; color: #334155; cursor: pointer; font-weight: 400; }
    .stg-perm-item input { margin-top: 2px; flex: 0 0 auto; }
    .stg-perm-check { width: 17px; height: 17px; cursor: pointer; accent-color: #1e293b; }
    .stg-perm-check:disabled { cursor: not-allowed; opacity: .55; }
    /* หน้าที่ของ Role จัดกลุ่มตามหน้าที่ */
    .stg-duty { margin: 2px 0; line-height: 1.7; }
    .stg-duty b { color: #334155; margin-right: 4px; }
    .stg-duty span { display: inline-block; margin: 1px 3px 1px 0; padding: 1px 8px; border-radius: 6px; background: #f1f5f9; color: #475569; font-size: 11.5px; }
    .stg-duties-box { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; background: #f8fafc; font-size: 12.5px; }
    /* ไอคอนรูปตาในช่องรหัสผ่าน */
    .stg-pw-wrap { position: relative; }
    .stg-pw-wrap .stg-input { padding-right: 40px; width: 100%; box-sizing: border-box; }
    .stg-pw-eye { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); border: none; background: transparent; color: #64748b; width: 30px; height: 30px; border-radius: 6px; cursor: pointer; }
    .stg-pw-eye:hover { background: #f1f5f9; color: #1e293b; }

    .stg-badge { display: inline-block; padding: 3px 12px; border-radius: 20px; font-size: 11.5px; font-weight: 700; }
    .stg-badge-on { background: rgba(25,135,84,0.1); color: #198754; }
    .stg-badge-off { background: rgba(220,53,69,0.1); color: #dc3545; }
    .stg-role-badge { background: rgba(13,110,253,0.08); color: #0d6efd; padding: 3px 12px; border-radius: 20px; font-size: 11.5px; font-weight: 700; }

    .stg-icon-btn {
      background: none; border: 1px solid #eee; color: #555; width: 30px; height: 30px; border-radius: 8px;
      cursor: pointer; margin: 0 3px; font-size: 12px;
    }
    .stg-icon-btn:hover { background: #f5f5f5; }
    .stg-icon-btn-danger { color: #dc3545; }
    .stg-icon-btn-danger:hover { background: rgba(220,53,69,0.08); border-color: #f3c9c9; }

    .stg-modal-overlay {
      position: fixed; inset: 0; background: rgba(15,23,42,0.45); z-index: 1000;
      display: none; align-items: center; justify-content: center; padding: 20px;
    }
    .stg-modal {
      background: #fff; border-radius: 16px; width: 100%; max-width: 420px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.25); overflow: hidden; animation: stg-modal-in 0.18s ease-out;
    }
    @keyframes stg-modal-in { from { transform: translateY(10px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
    .stg-modal-header { display: flex; justify-content: space-between; align-items: center; padding: 18px 22px; border-bottom: 1px solid #f0ece6; }
    .stg-modal-header h3 { font-size: 15px; font-weight: 700; color: #1e293b; margin: 0; }
    .stg-modal-close { background: none; border: none; font-size: 15px; color: #94a3b8; cursor: pointer; }
    .stg-modal-close:hover { color: #333; }
    .stg-modal-body { padding: 20px 22px; max-height: 60vh; overflow-y: auto; }
    .stg-modal-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 16px 22px; border-top: 1px solid #f0ece6; background: #fbf9f4; }

    .stg-form-group { margin-bottom: 14px; }
    .stg-form-group:last-child { margin-bottom: 0; }
    .stg-form-group label { display: block; font-size: 12.5px; font-weight: 600; color: #334155; margin-bottom: 6px; }
    .stg-input {
      width: 100%; padding: 9px 12px; font-size: 13px; border: 1px solid #e2e8f0; border-radius: 8px;
      box-sizing: border-box; font-family: 'Bai Jamjuree', sans-serif;
    }
    .stg-input:focus { border-color: #1e293b; outline: none; }
    .stg-input:disabled { background: #f8fafc; color: #94a3b8; }
    textarea.stg-input { resize: vertical; line-height: 1.5; }

    .stg-chip {
      display: inline-block; background: #f1f5f9; color: #334155; padding: 2px 9px; border-radius: 12px;
      font-size: 11.5px; font-weight: 600; margin: 2px 3px 2px 0;
    }
    .stg-muted { color: #94a3b8; font-size: 12px; }
    .stg-checklist {
      max-height: 220px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px;
    }
    .stg-checklist-item {
      display: flex; align-items: center; gap: 8px; padding: 5px 2px; font-size: 12.5px; color: #334155;
      cursor: pointer;
    }
    .stg-checklist-item input[type="checkbox"] { flex-shrink: 0; }
    .stg-checklist-item-disabled { color: #94a3b8; cursor: default; }

    .stg-toast-container {
      position: fixed; top: 20px; right: 20px; z-index: 2000;
      display: flex; flex-direction: column; gap: 10px;
    }
    .stg-toast {
      background: #1e293b; color: #fff; padding: 12px 18px; border-radius: 10px; font-size: 13px;
      display: flex; align-items: center; gap: 10px; box-shadow: 0 8px 20px rgba(0,0,0,0.2);
      opacity: 0; transform: translateX(20px); transition: all 0.25s ease; min-width: 220px;
    }
    .stg-toast.show { opacity: 1; transform: translateX(0); }
    .stg-toast-success { background: #15803d; }
    .stg-toast-error { background: #b91c1c; }
    .stg-toast-info { background: #1e293b; }
  `;
  document.head.appendChild(style);
}

window.renderSettings = renderSettings;
