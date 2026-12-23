// lib/membershipSheet.js
// The Membership Google Sheet (MEMBERSHIP_SHEET_ID, default: the team's "Membership" spreadsheet): every customer
// the way the MEMBERSHIP page orders them (priority), with their 12-month figures, status and Note, in the
// spreadsheet's first tab:
//   - a full refresh (MEMBERSHIP > อัปเดตชีต Membership) rewrites the tab's columns, in chunks: 'replace' then 'append';
//   - saving a Note or status rewrites that customer's row only (found by the hidden CustomerKey column), or adds it
//     at the end, so a new Note shows in the sheet straight away.
// It writes with the Google account that linked the org's CRM sheet (Settings > Import Data, lib/sheetSource.js),
// so that account must be an Editor of the Membership sheet. The notes themselves live in Postgres
// (lib/notesStore.js), so a Note is never lost when the sheet can't be written; the save just reports it.
const sheetSource = require('./sheetSource');
const db = require('./db');

const SPREADSHEET_ID = process.env.MEMBERSHIP_SHEET_ID || '1-AiZfwh8efSW6Sxb0IJuFdTuUpbM0sZilXiUO6JkwNk';
// the columns the team asked for, then CustomerKey (hidden) to find a customer's row again
const HEADERS = ['Member', 'Tier (Rolling)', 'Group', 'ยอดซื้อ 12 เดือนล่าสุด', 'ออเดอร์', 'ยอดต่อบิล', 'ซื้อล่าสุด',
  'Segment 1', 'Segment 2', 'สินค้าใกล้หมด', 'ช่องทางล่าสุด', 'สถานะ', 'Note', 'ติดต่อล่าสุด', 'CustomerKey'];
const COLS = HEADERS.length;
const LAST_COL = String.fromCharCode(64 + COLS); // O
const KEY_COL = LAST_COL;
const MAX_ROWS = 5000; // per call

const text = (v, max) => String(v === undefined || v === null ? '' : v).slice(0, max || 1000);
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : ''; };
const quote = (title) => "'" + String(title).replace(/'/g, "''") + "'";

// member: what the page sends (public/membership.js memSheetMember); note comes from the server's own store,
// never from the request
function toValues(member, note) {
  const m = member || {};
  const orders = Number(m.orders);
  return [
    text(m.member, 300), text(m.tier, 50), text(m.group, 50), money(m.spend),
    Number.isInteger(orders) && orders >= 0 ? orders : '', money(m.aov), text(m.last, 50),
    text(m.seg1, 50), text(m.seg2, 50), text(m.refill, 1000), text(m.lastChannel, 100),
    note ? text(note.statuses, 500).split('|').filter(Boolean).join(', ') : '', note ? text(note.note, 5000) : '',
    note ? text(note.updatedBy, 120) : '',
    text(m.customerKey, 300)
  ];
}

// the spreadsheet's first tab -> { id, title }
async function firstTab(sheet) {
  const meta = await sheet.call('GET', '?fields=sheets.properties(sheetId,title,index)');
  const tabs = (meta.sheets || []).map(s => s.properties).sort((a, b) => (a.index || 0) - (b.index || 0));
  if (!tabs.length) throw new sheetSource.SheetError('ไม่พบแท็บในชีต Membership');
  return { id: tabs[0].sheetId, title: tabs[0].title };
}

// header row + frozen, CustomerKey column hidden
async function writeHeader(sheet, tab) {
  await sheet.call('PUT', '/values/' + encodeURIComponent(quote(tab.title) + '!A1:' + LAST_COL + '1') + '?valueInputOption=RAW', { values: [HEADERS] });
  await sheet.call('POST', ':batchUpdate', { requests: [
    { updateSheetProperties: { properties: { sheetId: tab.id, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
    { updateDimensionProperties: { range: { sheetId: tab.id, dimension: 'COLUMNS', startIndex: COLS - 1, endIndex: COLS }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } }
  ] });
}

// RAW: stored as typed - a Note starting with "=" is never run as a formula
async function writeRows(sheet, mode, valueRows) {
  const tab = await firstTab(sheet);
  const range = encodeURIComponent(quote(tab.title) + '!A1:' + LAST_COL);
  if (mode === 'replace') {
    await sheet.call('POST', '/values/' + encodeURIComponent(quote(tab.title) + '!A:' + LAST_COL) + ':clear', {});
    await writeHeader(sheet, tab);
    if (valueRows.length) await sheet.call('PUT', '/values/' + encodeURIComponent(quote(tab.title) + '!A2:' + LAST_COL) + '?valueInputOption=RAW', { values: valueRows });
    return;
  }
  if (mode === 'append') {
    if (valueRows.length) await sheet.call('POST', '/values/' + range + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: valueRows });
    return;
  }
  // 'upsert': one customer's row, found by CustomerKey
  const keys = ((await sheet.call('GET', '/values/' + encodeURIComponent(quote(tab.title) + '!' + KEY_COL + ':' + KEY_COL))).values || []).map(r => text(r && r[0]));
  if (keys[0] !== 'CustomerKey') await writeHeader(sheet, tab);
  const values = valueRows[0];
  const index = keys.indexOf(values[COLS - 1], 1); // row 1 is the header
  if (index !== -1) {
    const r = index + 1;
    await sheet.call('PUT', '/values/' + encodeURIComponent(quote(tab.title) + '!A' + r + ':' + LAST_COL + r) + '?valueInputOption=RAW', { values: [values] });
  } else {
    await sheet.call('POST', '/values/' + range + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: [values] });
  }
}

// mode 'replace' | 'append' | 'upsert'; members: page rows; notes: by customer key
// -> { status: 'none' } (no regular CRM sheet linked, so no Google account to write with) | { status: 'ok', rows } | { status: 'error', error }
async function write(orgId, mode, members, notes) {
  try {
    const list = (Array.isArray(members) ? members : []).filter(m => m && text(m.customerKey));
    if (list.length > MAX_ROWS) throw new sheetSource.SheetError('ส่งได้ครั้งละไม่เกิน ' + MAX_ROWS + ' แถว');
    if (mode === 'upsert' && list.length !== 1) throw new sheetSource.SheetError('ไม่พบข้อมูลลูกค้า');
    const sheet = await sheetSource.openForWriting(orgId, 'main', SPREADSHEET_ID);
    if (!sheet) return { status: 'none' };
    const valueRows = list.map(m => toValues(m, (notes || {})[m.customerKey]));
    await writeRows(sheet, mode, valueRows);
    return { status: 'ok', rows: valueRows.length };
  } catch (e) {
    if (e instanceof sheetSource.SheetError) return { status: 'error', error: e.message };
    console.error('[membershipSheet] write failed:', e);
    return { status: 'error', error: 'เชื่อมต่อ Google Sheet ไม่ได้' };
  }
}

// --- full refresh bookkeeping (the MEMBERSHIP page refreshes the sheet by itself whenever the Raw Data changed) ---
const CLAIM_MINUTES = 3;

// -> { fingerprint, syncedAt, busy }
async function syncState(orgId) {
  if (!db.isConnected) return { fingerprint: '', syncedAt: null, busy: false };
  const { rows } = await db.query(
    `SELECT fingerprint, synced_at, claimed_at > now() - make_interval(mins => $2) AS busy FROM membership_sheet_sync WHERE org_id = $1`,
    [orgId, CLAIM_MINUTES]);
  const r = rows[0];
  return { fingerprint: (r && r.fingerprint) || '', syncedAt: r ? r.synced_at : null, busy: !!(r && r.busy) };
}
// one refresh at a time: false = someone else's refresh is under way
async function claim(orgId) {
  if (!db.isConnected) return true;
  const { rows } = await db.query(
    `INSERT INTO membership_sheet_sync (org_id, claimed_at) VALUES ($1, now())
     ON CONFLICT (org_id) DO UPDATE SET claimed_at = now()
       WHERE membership_sheet_sync.claimed_at IS NULL OR membership_sheet_sync.claimed_at < now() - make_interval(mins => $2)
     RETURNING org_id`, [orgId, CLAIM_MINUTES]);
  return rows.length > 0;
}
// fingerprint null = the refresh failed (only the claim is let go)
async function finish(orgId, fingerprint) {
  if (!db.isConnected) return;
  if (fingerprint === null) await db.query('UPDATE membership_sheet_sync SET claimed_at = NULL WHERE org_id = $1', [orgId]);
  else await db.query('UPDATE membership_sheet_sync SET claimed_at = NULL, fingerprint = $2, synced_at = now() WHERE org_id = $1', [orgId, text(fingerprint, 200)]);
}

module.exports = { SPREADSHEET_ID, HEADERS, MAX_ROWS, write, syncState, claim, finish };
