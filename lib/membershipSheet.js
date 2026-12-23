// lib/membershipSheet.js
// The "Membership" tab of the Google Sheet already linked as the org's CRM data (Settings > Import Data,
// lib/sheetSource.js) - there is no separate link to set up. It lists the members the way the MEMBERSHIP page
// does (same order), with each customer's status and note:
//   - a full refresh (MEMBERSHIP > อัปเดตชีต Membership) rewrites the whole tab, in chunks: 'replace' then 'append';
//   - saving a note rewrites that member's row only (found by CustomerKey), or adds it at the end.
// It writes with the Google permission of the person who linked the sheet and never touches another tab (the
// raw data stays as it is). The notes themselves live in Postgres (lib/notesStore.js), so a note is never lost
// when the sheet can't be written; the save just reports that the sheet wasn't updated.
const sheetSource = require('./sheetSource');

const TAB = 'Membership';
const HEADERS = ['CustomerKey', 'Member', 'เบอร์โทร', 'Tier', 'Group', 'ยอดซื้อ 12 เดือน', 'ระดับถัดไป', 'Segment 1', 'Segment 2',
  'สินค้าใกล้หมด', 'ช่องทางล่าสุด', 'แอดมินล่าสุด', 'ผู้ดูแล', 'สถานะ', 'โน้ต', 'ติดต่อล่าสุด', 'อัปเดตโน้ต'];
const LAST_COL = String.fromCharCode(64 + HEADERS.length); // Q
const MAX_ROWS = 5000; // per call
const RANGE = encodeURIComponent(TAB + '!A1:' + LAST_COL);

const text = (v, max) => String(v === undefined || v === null ? '' : v).slice(0, max || 1000);
const bangkok = d => (d ? new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }) : ''); // 2026-01-31 14:05:00

// member: what the page sends ({ customerKey, member, phone, tier, group, spend, next, seg1, seg2, refill, lastChannel,
// lastAdmin }); note / assignment come from the server's own stores, never from the request
function toValues(member, note, assignment) {
  const m = member || {};
  const spend = Number(m.spend);
  return [
    text(m.customerKey, 300), text(m.member, 300), text(m.phone, 50), text(m.tier, 50), text(m.group, 50),
    Number.isFinite(spend) ? Math.round(spend * 100) / 100 : '', text(m.next, 200), text(m.seg1, 50), text(m.seg2, 50),
    text(m.refill, 1000), text(m.lastChannel, 100), text(m.lastAdmin, 120), assignment ? text(assignment.adminName, 120) : '',
    note ? text(note.statuses, 500).split('|').filter(Boolean).join(', ') : '', note ? text(note.note, 5000) : '',
    note ? text(note.updatedBy, 120) : '', note ? bangkok(note.updatedAt) : ''
  ];
}

async function ensureTab(sheet) {
  const meta = await sheet.call('GET', '?fields=sheets.properties.title');
  if ((meta.sheets || []).some(s => s.properties.title === TAB)) return true;
  await sheet.call('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] });
  return false;
}

// RAW: stored as typed - phone numbers keep their leading 0 and a note starting with "=" is never run as a formula
async function writeRows(sheet, mode, valueRows) {
  const existed = await ensureTab(sheet);
  if (mode === 'replace') {
    if (existed) await sheet.call('POST', '/values/' + encodeURIComponent(TAB) + ':clear', {});
    await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [HEADERS].concat(valueRows) });
    return;
  }
  if (mode === 'append') {
    if (!existed) await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [HEADERS] });
    if (valueRows.length) await sheet.call('POST', '/values/' + RANGE + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: valueRows });
    return;
  }
  // 'upsert': one member's row, found by CustomerKey (column A)
  const keys = existed ? ((await sheet.call('GET', '/values/' + encodeURIComponent(TAB + '!A:A'))).values || []).map(r => text(r && r[0])) : [];
  if (!keys.length) await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [HEADERS] });
  const values = valueRows[0];
  const index = keys.indexOf(values[0], 1); // row 1 is the header
  if (index !== -1) {
    const r = index + 1;
    await sheet.call('PUT', '/values/' + encodeURIComponent(TAB + '!A' + r + ':' + LAST_COL + r) + '?valueInputOption=RAW', { values: [values] });
  } else {
    await sheet.call('POST', '/values/' + RANGE + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: [values] });
  }
}

// mode 'replace' | 'append' | 'upsert'; members: page rows; notes / assignments: by customer key
// -> { status: 'none' } (no regular CRM sheet linked) | { status: 'ok', rows } | { status: 'error', error }
async function write(orgId, mode, members, notes, assignments) {
  try {
    const list = (Array.isArray(members) ? members : []).filter(m => m && text(m.customerKey));
    if (list.length > MAX_ROWS) throw new sheetSource.SheetError('ส่งได้ครั้งละไม่เกิน ' + MAX_ROWS + ' แถว');
    if (mode === 'upsert' && list.length !== 1) throw new sheetSource.SheetError('ไม่พบข้อมูลสมาชิก');
    const sheet = await sheetSource.openForWriting(orgId, 'main');
    if (!sheet) return { status: 'none' };
    const valueRows = list.map(m => toValues(m, (notes || {})[m.customerKey], (assignments || {})[m.customerKey]));
    await writeRows(sheet, mode, valueRows);
    return { status: 'ok', rows: valueRows.length };
  } catch (e) {
    if (e instanceof sheetSource.SheetError) return { status: 'error', error: e.message };
    console.error('[membershipSheet] write failed:', e);
    return { status: 'error', error: 'เชื่อมต่อ Google Sheet ไม่ได้' };
  }
}

module.exports = { TAB, HEADERS, MAX_ROWS, write };
