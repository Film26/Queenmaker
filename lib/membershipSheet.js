// lib/membershipSheet.js
// The "Membership12M" tab of the Google Sheet already linked as the org's CRM data (Settings > Import Data,
// lib/sheetSource.js) - there is no separate link to set up. It lists every customer the way the MEMBERSHIP page
// orders them (priority), with 12-month and YTD figures and each customer's status and Note:
//   - a full refresh (MEMBERSHIP > อัปเดตชีต Membership12M) rewrites the whole tab, in chunks: 'replace' then 'append';
//   - saving a Note or status rewrites that customer's row only (found by CustomerKey), or adds it at the end,
//     so a new Note shows in the sheet straight away.
// It writes with the Google permission of the person who linked the sheet and never touches another tab (the
// raw data stays as it is). The notes themselves live in Postgres (lib/notesStore.js), so a Note is never lost
// when the sheet can't be written; the save just reports that the sheet wasn't updated.
const sheetSource = require('./sheetSource');

const TAB = 'Membership12M';
// ytdYear: the latest year in the data (the YTD column's title)
const headersFor = (ytdYear) => ['CustomerKey', 'Member', 'เบอร์โทร', 'Tier (Rolling)', 'Group', 'ยอด 12 เดือน', 'ยอดซื้อ YTD ' + ytdYear,
  'Tier (YTD)', 'ออเดอร์', 'ยอดต่อบิล', 'ซื้อล่าสุด', 'Segment 1', 'Segment 2', 'สินค้าใกล้หมด', 'ช่องทางล่าสุด', 'แอดมินล่าสุด',
  'สถานะ', 'Note', 'ติดต่อล่าสุด', 'ระดับถัดไป', 'ผู้ดูแล', 'อัปเดต Note'];
const COLS = headersFor(0).length;
const LAST_COL = String.fromCharCode(64 + COLS); // V
const MAX_ROWS = 5000; // per call
const RANGE = encodeURIComponent(TAB + '!A1:' + LAST_COL);

const text = (v, max) => String(v === undefined || v === null ? '' : v).slice(0, max || 1000);
const money = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : ''; };
const bangkok = d => (d ? new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }) : ''); // 2026-01-31 14:05:00
const yearOf = (members) => { const y = Number(members[0] && members[0].ytdYear); return Number.isInteger(y) && y > 1900 && y < 3000 ? y : new Date().getFullYear(); };

// member: what the page sends (public/membership.js memSheetMember); note / assignment come from the server's own
// stores, never from the request
function toValues(member, note, assignment) {
  const m = member || {};
  const orders = Number(m.orders);
  return [
    text(m.customerKey, 300), text(m.member, 300), text(m.phone, 50), text(m.tier, 50), text(m.group, 50),
    money(m.spend), money(m.spendYtd), text(m.ytdTier, 50), Number.isInteger(orders) && orders >= 0 ? orders : '', money(m.aov),
    text(m.last, 50), text(m.seg1, 50), text(m.seg2, 50), text(m.refill, 1000), text(m.lastChannel, 100), text(m.lastAdmin, 120),
    note ? text(note.statuses, 500).split('|').filter(Boolean).join(', ') : '', note ? text(note.note, 5000) : '',
    note ? text(note.updatedBy, 120) : '', text(m.next, 200), assignment ? text(assignment.adminName, 120) : '',
    note ? bangkok(note.updatedAt) : ''
  ];
}

async function ensureTab(sheet) {
  const meta = await sheet.call('GET', '?fields=sheets.properties.title');
  if ((meta.sheets || []).some(s => s.properties.title === TAB)) return true;
  await sheet.call('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] });
  return false;
}

// RAW: stored as typed - phone numbers keep their leading 0 and a Note starting with "=" is never run as a formula
async function writeRows(sheet, mode, valueRows, headers) {
  const existed = await ensureTab(sheet);
  if (mode === 'replace') {
    if (existed) await sheet.call('POST', '/values/' + encodeURIComponent(TAB) + ':clear', {});
    await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [headers].concat(valueRows) });
    return;
  }
  if (mode === 'append') {
    if (!existed) await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [headers] });
    if (valueRows.length) await sheet.call('POST', '/values/' + RANGE + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: valueRows });
    return;
  }
  // 'upsert': one customer's row, found by CustomerKey (column A)
  const keys = existed ? ((await sheet.call('GET', '/values/' + encodeURIComponent(TAB + '!A:A'))).values || []).map(r => text(r && r[0])) : [];
  if (!keys.length) await sheet.call('PUT', '/values/' + RANGE + '?valueInputOption=RAW', { values: [headers] });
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
    if (mode === 'upsert' && list.length !== 1) throw new sheetSource.SheetError('ไม่พบข้อมูลลูกค้า');
    const sheet = await sheetSource.openForWriting(orgId, 'main');
    if (!sheet) return { status: 'none' };
    const valueRows = list.map(m => toValues(m, (notes || {})[m.customerKey], (assignments || {})[m.customerKey]));
    await writeRows(sheet, mode, valueRows, headersFor(yearOf(list)));
    return { status: 'ok', rows: valueRows.length };
  } catch (e) {
    if (e instanceof sheetSource.SheetError) return { status: 'error', error: e.message };
    console.error('[membershipSheet] write failed:', e);
    return { status: 'error', error: 'เชื่อมต่อ Google Sheet ไม่ได้' };
  }
}

module.exports = { TAB, headersFor, MAX_ROWS, write };
