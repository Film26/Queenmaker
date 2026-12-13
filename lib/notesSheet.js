// lib/notesSheet.js
// Copies each Membership note to a Google Sheet: the "MemberNotes" tab of the org's CRM sheet,
// written by the Apps Script in google-apps-script/QueenMaker-Data.gs (doPost). The notes
// themselves live in Postgres (lib/notesStore.js) - the sheet is a copy the team can read, so a
// note is never lost when the sheet can't be reached; the save just reports that the copy failed.
//
// The Apps Script link carries the script's secret token (?token=...), so it is stored encrypted
// (lib/secretBox.js) in app_config ('notesSheet:<orgId>'), only ever called from this server, and
// shown back to Settings without its token.
const db = require('./db');
const secretBox = require('./secretBox');

const LINK_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/exec\?(?:\S*&)?token=[\w-]+/;
const configKey = orgId => 'notesSheet:' + orgId;

class NotesSheetError extends Error {}

function maskLink(url) {
  return String(url || '').replace(/([?&]token=)[\w-]+/, '$1••••••');
}

async function loadLink(orgId) {
  if (!db.isConnected) return null;
  const { rows } = await db.query('SELECT value FROM app_config WHERE key = $1', [configKey(orgId)]);
  return rows[0] ? rows[0].value : null;
}

async function saveLink(orgId, value) {
  await db.query(
    'INSERT INTO app_config (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [configKey(orgId), JSON.stringify(value)]
  );
}

// POST to the Apps Script web app. Google answers a POST with a redirect to the result, which
// fetch follows as a GET - that is the documented way to read an Apps Script doPost response.
async function callScript(url, body) {
  let data;
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' });
    data = await res.json();
  } catch (e) {
    throw new NotesSheetError('เชื่อม Apps Script ไม่ได้ กรุณาตรวจลิงก์ และตั้ง Who has access เป็น Anyone');
  }
  if (!data || data.ok !== true) throw new NotesSheetError('Apps Script: ' + ((data && data.error) || 'ตอบกลับไม่ถูกต้อง (Deploy ไฟล์รุ่นล่าสุดแล้วหรือยัง?)'));
  return data;
}

const tokenOf = url => (String(url).match(/[?&]token=([\w-]+)/) || [])[1] || '';

// Settings view of the link: { linked, url (token hidden), updatedBy, updatedAt, lastError, lastSyncedAt }
async function getStatus(orgId) {
  const v = await loadLink(orgId);
  if (!v || !v.url) return { linked: false };
  let url = '';
  try { url = maskLink(secretBox.decrypt(v.url)); } catch (e) { url = ''; }
  return { linked: true, url, updatedBy: v.updatedBy || '', updatedAt: v.updatedAt || null, lastError: v.lastError || '', lastSyncedAt: v.lastSyncedAt || null };
}

// Checks the link answers (ping) before keeping it.
async function setLink(orgId, url, updatedBy) {
  url = String(url || '').trim();
  if (url.length > 2048 || !LINK_RE.test(url)) {
    throw new NotesSheetError('ลิงก์ไม่ถูกต้อง ต้องเป็นลิงก์ Apps Script ที่ลงท้ายด้วย /exec?token=... (ดูวิธีในไฟล์ QueenMaker-Data.gs)');
  }
  await callScript(url, { token: tokenOf(url), action: 'ping' });
  await saveLink(orgId, { url: secretBox.encrypt(url), updatedBy: updatedBy || '', updatedAt: new Date().toISOString(), lastError: '', lastSyncedAt: null });
  return getStatus(orgId);
}

async function removeLink(orgId) {
  await db.query('DELETE FROM app_config WHERE key = $1', [configKey(orgId)]);
}

// -> { status: 'none' } (no link) | { status: 'ok' } | { status: 'error', error }
async function pushNote(orgId, note) {
  const v = await loadLink(orgId);
  if (!v || !v.url) return { status: 'none' };
  let result;
  try {
    const url = secretBox.decrypt(v.url);
    await callScript(url, Object.assign({ token: tokenOf(url), action: 'upsertNote' }, note));
    result = { status: 'ok' };
  } catch (e) {
    const error = e instanceof NotesSheetError ? e.message : 'ส่งโน้ตไป Google Sheet ไม่สำเร็จ (' + e.message + ')';
    if (!(e instanceof NotesSheetError)) console.error('[notesSheet] push failed:', e);
    result = { status: 'error', error };
  }
  await saveLink(orgId, Object.assign({}, v, result.status === 'ok'
    ? { lastError: '', lastSyncedAt: new Date().toISOString() }
    : { lastError: result.error.slice(0, 500) }));
  return result;
}

module.exports = { NotesSheetError, getStatus, setLink, removeLink, pushNote, maskLink };
