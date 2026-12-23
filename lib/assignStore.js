// lib/assignStore.js
// Who looks after a customer, when a Manager/Super Admin moved that customer away from the admin of their
// orders (MEMBERSHIP page > ผู้ดูแล, needs the 'assign' permission, lib/permissions.js). An assignment really
// moves the customer: the new admin is sent every row of that customer (history included) and the admin of
// the orders no longer is (api/config/index.js handleData). Keys are public/customer-key.js customer keys.
const db = require('./db');

const MAX_KEYS = 5000;

// -> { [customerKey]: { adminName, assignedBy, assignedAt } }
async function loadAssignments(orgId) {
  if (!db.isConnected || !orgId) return {};
  const { rows } = await db.query('SELECT customer_key, admin_name, assigned_by, assigned_at FROM customer_assignments WHERE org_id = $1', [orgId]);
  const out = {};
  rows.forEach(r => { out[r.customer_key] = { adminName: r.admin_name, assignedBy: r.assigned_by || '', assignedAt: r.assigned_at }; });
  return out;
}

// adminName '' / null = back to the admin of the customer's orders
async function assign(orgId, keys, adminName, assignedBy) {
  if (!db.isConnected) throw new Error('ยังไม่ได้เชื่อมฐานข้อมูล บันทึกผู้ดูแลไม่ได้');
  if (!orgId) throw new Error('orgId is required');
  const list = Array.from(new Set((Array.isArray(keys) ? keys : []).map(k => String(k || '').trim()).filter(Boolean)));
  if (!list.length) throw new Error('ยังไม่ได้เลือกลูกค้า');
  if (list.length > MAX_KEYS) throw new Error('เลือกลูกค้าได้ครั้งละไม่เกิน ' + MAX_KEYS + ' คน');
  if (list.some(k => k.length > 300)) throw new Error('รหัสลูกค้าไม่ถูกต้อง');
  const name = String(adminName || '').trim().slice(0, 120);
  if (!name) {
    await db.query('DELETE FROM customer_assignments WHERE org_id = $1 AND customer_key = ANY($2::text[])', [orgId, list]);
  } else {
    await db.query(
      `INSERT INTO customer_assignments (org_id, customer_key, admin_name, assigned_by, assigned_at)
       SELECT $1, k, $3, $4, now() FROM unnest($2::text[]) AS k
       ON CONFLICT (org_id, customer_key) DO UPDATE SET admin_name = EXCLUDED.admin_name, assigned_by = EXCLUDED.assigned_by, assigned_at = now()`,
      [orgId, list, name, String(assignedBy || '')]
    );
  }
  return list.length;
}

// Should a Sales Admin named `own` get this row? Their own orders, unless the customer was moved to someone
// else, plus every row of the customers moved to them.
function rowVisibleTo(own, rowAdmin, key, assignments) {
  const a = key ? assignments[key] : null;
  if (a) return a.adminName === own;
  return rowAdmin === own;
}

module.exports = { loadAssignments, assign, rowVisibleTo };
