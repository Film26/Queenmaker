// lib/notesSheet.js
// Copies each Membership note to the "MemberNotes" tab of the Google Sheet already linked as the
// org's CRM data (Settings > Import Data, lib/sheetSource.js) - there is no separate link to set up.
// It writes with the Google permission of the person who linked that sheet, and only ever touches
// its own tab. The notes themselves live in Postgres (lib/notesStore.js), so a note is never lost
// when the sheet can't be written; the save just reports that the copy failed.
const sheetSource = require('./sheetSource');

const TAB = 'MemberNotes';
const HEADERS = ['CustomerKey', 'Member', 'Phone', 'Tier', 'Note', 'UpdatedAt', 'UpdatedBy'];

async function writeNote(sheet, n) {
  const meta = await sheet.call('GET', '?fields=sheets.properties.title');
  const exists = (meta.sheets || []).some(s => s.properties.title === TAB);
  if (!exists) await sheet.call('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } } }] });

  const rows = exists ? (await sheet.call('GET', '/values/' + TAB + '!A:D')).values || [] : [];
  const keys = rows.map(r => String((r && r[0]) || ''));
  // RAW: stored as typed - phone numbers keep their leading 0 and a note starting with "=" is never run as a formula
  const put = (row, values) => sheet.call('PUT', '/values/' + TAB + '!A' + row + ':G' + row + '?valueInputOption=RAW', { values: [values] });
  if (!keys.length) await put(1, HEADERS);

  const updatedAt = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }); // 2026-01-31 14:05:00
  const values = [n.customerKey, n.member, n.phone, n.tier, n.note, updatedAt, n.updatedBy].map(v => String(v === undefined || v === null ? '' : v));
  const index = keys.indexOf(values[0], 1); // row 1 is the header
  if (index !== -1) {
    // InsightHub saves the same notes without phone/tier: keep what the row already has
    [1, 2, 3].forEach(c => { if (!values[c]) values[c] = String(rows[index][c] || ''); });
    await put(index + 1, values);
  } else await sheet.call('POST', '/values/' + TAB + '!A1:G1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { values: [values] });
}

// note: { customerKey, member, phone, tier, note, updatedBy }
// -> { status: 'none' } (no regular CRM sheet linked) | { status: 'ok' } | { status: 'error', error }
async function pushNote(orgId, note) {
  try {
    const sheet = await sheetSource.openForWriting(orgId, 'main');
    if (!sheet) return { status: 'none' };
    await writeNote(sheet, note);
    return { status: 'ok' };
  } catch (e) {
    if (e instanceof sheetSource.SheetError) return { status: 'error', error: e.message };
    console.error('[notesSheet] push failed:', e);
    return { status: 'error', error: 'เชื่อมต่อ Google Sheet ไม่ได้' };
  }
}

module.exports = { pushNote };
