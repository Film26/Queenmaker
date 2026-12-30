// lib/orgConfigStore.js
// Server-side store for the Settings page's dropdown lists (Channel / SubChannel / Product /
// SubProduct / Admin, including the Product/SubProduct rawValues mapping the Dashboard's
// filters use), one row per organization in app_config ('settingsConfig:<orgId>'). It used to
// live in each browser's localStorage, so it differed per browser and was shared by every
// account that used the same browser. `orgId` always comes from the server-verified session.
const db = require('./db');
const permissions = require('./permissions');

const CATEGORIES = ['Channel', 'SubChannel', 'Product', 'SubProduct', 'Admin'];
// Migration page category thresholds (percent, 0-100) - a single object, not a list.
const MIGRATION_RULES_KEY = 'MigrationRules';
const MIGRATION_RULE_FIELDS = ['vanguardNewMin', 'migrationInflowMin', 'migrationExistingMin', 'retentionInflowMin'];
// Customer Segment 1 & 2 thresholds in days, and the refill-cycle buffer (Settings > แบ่งกลุ่มลูกค้า).
const SEGMENT_RULES_KEY = 'SegmentRules';
const SEGMENT_RULE_LIMITS = {
  s1New: [0, 3650], s1Active: [0, 3650], s1Risk: [0, 3650],
  s2New: [0, 3650], s2Active: [-365, 3650], s2Refill: [-365, 3650], s2Risk: [-365, 3650],
  refillBuffer: [0.1, 10]
};
const MAX_ITEMS_PER_CATEGORY = 1000;
const MAX_CONFIG_CHARS = 1024 * 1024;

const configKey = orgId => 'settingsConfig:' + orgId;

// The saved categories for the org ({} when nothing has been saved yet) - a category that was
// never saved is simply absent so the client can tell "empty list" from "not set up".
async function loadConfig(orgId) {
  if (!db.isConnected) return {};
  if (!orgId) throw new Error('orgId is required');
  const { rows } = await db.query('SELECT value FROM app_config WHERE key = $1', [configKey(orgId)]);
  const value = rows[0] && rows[0].value;
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

// Refill cycle (days) of each product set, for Segment 2 by product (Settings > แบ่งกลุ่มลูกค้า):
// { items: [{ key: 'COLLAGEN = 3', days: 21 }], excluded: ['SKU taken off the table'] } - a product set with no days
// (a giveaway, or not set yet) isn't counted for Segment 2. (defaultDays of older saves is no longer used.)
const REFILL_DAYS_KEY = 'RefillDays';
function cleanRefillDays(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.items)) throw new Error(`${REFILL_DAYS_KEY} must be an object with items`);
  const day = (n, what) => {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 3650) throw new Error(`รอบเติมของ ${what} ต้องเป็นจำนวนเต็ม 1 ถึง 3650 วัน`);
    return n;
  };
  if (input.items.length > 1000) throw new Error('รายการสินค้ามากเกินไป');
  const seen = new Set();
  const items = input.items.map(it => {
    const key = String((it && it.key) || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!key || key.length > 200) throw new Error('กรุณากรอกชื่อสินค้าให้ครบ');
    if (seen.has(key)) throw new Error(`สินค้า ${key} ซ้ำกัน`);
    seen.add(key);
    return { key, days: day(it.days, key) };
  });
  const excluded = Array.isArray(input.excluded) ? input.excluded : [];
  if (excluded.length > 2000) throw new Error('รายการสินค้าที่ลบออกมากเกินไป');
  const cleanExcluded = Array.from(new Set(excluded.map(k => String(k || '').trim().toUpperCase().replace(/\s+/g, ' ').slice(0, 200)).filter(k => k && !seen.has(k))));
  return { items, excluded: cleanExcluded };
}

// Every threshold is required, and each segment's must go up, or a later group could never match.
function cleanSegmentRules(rules) {
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error(`${SEGMENT_RULES_KEY} must be an object`);
  const out = {};
  Object.keys(SEGMENT_RULE_LIMITS).forEach(field => {
    const n = rules[field], [min, max] = SEGMENT_RULE_LIMITS[field];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`เกณฑ์แบ่งกลุ่มลูกค้าต้องเป็นตัวเลข ${min} ถึง ${max}`);
    if (field !== 'refillBuffer' && !Number.isInteger(n)) throw new Error('จำนวนวันต้องเป็นจำนวนเต็ม');
    out[field] = n;
  });
  if (!(out.s1New < out.s1Active && out.s1Active < out.s1Risk)) throw new Error('Segment 1 ต้องเรียงจากน้อยไปมาก: NEW < ACTIVE < RISK');
  if (!(out.s2Active < out.s2Refill && out.s2Refill < out.s2Risk)) throw new Error('Segment 2 ต้องเรียงจากน้อยไปมาก: ACTIVE < REFILL < RISK');
  return out;
}

// Validates a { Category: [items] } map and returns only the known categories. Items are kept
// as sent (they carry id/name/active and, for Product/SubProduct, rawValues) - only their basic
// shape and overall size are checked.
function cleanConfig(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid config');
  const out = {};
  CATEGORIES.forEach(category => {
    if (!(category in input)) return;
    const items = input[category];
    if (!Array.isArray(items)) throw new Error(`${category} must be a list`);
    if (items.length > MAX_ITEMS_PER_CATEGORY) throw new Error(`${category} has too many items`);
    items.forEach(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
        throw new Error(`${category} items need an id and a name`);
      }
    });
    out[category] = items;
  });
  if (MIGRATION_RULES_KEY in input) {
    const rules = input[MIGRATION_RULES_KEY];
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new Error(`${MIGRATION_RULES_KEY} must be an object`);
    const cleanRules = {};
    MIGRATION_RULE_FIELDS.forEach(field => {
      const n = Number(rules[field]);
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`${MIGRATION_RULES_KEY}.${field} must be a number from 0 to 100`);
      cleanRules[field] = n;
    });
    out[MIGRATION_RULES_KEY] = cleanRules;
  }
  if (SEGMENT_RULES_KEY in input) out[SEGMENT_RULES_KEY] = cleanSegmentRules(input[SEGMENT_RULES_KEY]);
  if (REFILL_DAYS_KEY in input) out[REFILL_DAYS_KEY] = cleanRefillDays(input[REFILL_DAYS_KEY]);
  if (permissions.CONFIG_KEY in input) out[permissions.CONFIG_KEY] = permissions.clean(input[permissions.CONFIG_KEY]);
  if (JSON.stringify(out).length > MAX_CONFIG_CHARS) throw new Error('Config is too large');
  return out;
}

// Merges the given categories into the org's saved config (categories not mentioned are left
// alone) in a single statement, so concurrent saves of different categories don't clobber each other.
async function saveConfig(orgId, input) {
  if (!db.isConnected) throw new Error('No Postgres database connected - cannot persist settings');
  if (!orgId) throw new Error('orgId is required');
  const cleaned = cleanConfig(input);
  const { rows } = await db.query(
    `INSERT INTO app_config (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = app_config.value || EXCLUDED.value
     RETURNING value`,
    [configKey(orgId), JSON.stringify(cleaned)]
  );
  return rows[0].value;
}

module.exports = { CATEGORIES, MIGRATION_RULES_KEY, loadConfig, saveConfig, cleanConfig };
