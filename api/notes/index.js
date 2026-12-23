// api/notes/index.js - Vercel serverless function (also mounted directly in server.js for local dev).
// Member notes (the สถานะ / โน้ต columns and note box of the MEMBERSHIP page, public/membership.js).
//   GET  -> every note of the org, keyed by customer key (any logged-in user)
//   PUT { customerKey, customerName, note, statuses, sheetRow? }
//        -> save one customer's note (needs MEMBERSHIP access) -> the saved note + { sheet } = how the
//           Membership Google Sheet took it (sheetRow = that member's row, lib/membershipSheet.js)
// ?resource=assign (who looks after a customer, lib/assignStore.js)
//   GET  -> { assignments } (MEMBERSHIP access)
//   PUT { keys: [customerKey], adminName } -> move those customers to adminName ('' = back to the admin of
//        their orders) - needs the 'assign' permission (lib/permissions.js)
// ?resource=sheet
//   GET -> { fingerprint, syncedAt, busy } of the last full refresh (the page refreshes when its data differs)
//   POST { mode: 'replace'|'append', rows, done, fingerprint } -> rewrite the Membership Google Sheet in chunks
//        ('replace' first claims the refresh - { sheet: { status: 'busy' } } while another one is under way;
//        done = last chunk, fingerprint = the data it was written from)
//        (full MEMBERSHIP access and the whole org's data, i.e. not a Sales Admin, whose data is their own only)
// Kept in this one file so the project stays under the Vercel Hobby plan's serverless function limit.
// updatedBy / assignedBy are always stamped from the session, never trusted from the request body.
const notesStore = require('../../lib/notesStore');
const assignStore = require('../../lib/assignStore');
const membershipSheet = require('../../lib/membershipSheet');
const auditLog = require('../../lib/auditLog');
const { getAuthorizedUser } = require('../../lib/session');
const { getClientIp } = require('../../lib/reqUtils');

const MAX_NOTE_CHARS = 5000;

function forbidden(req, res, sessionUser) {
  auditLog.append({ type: 'unauthorized_access', reason: 'forbidden_role', userId: sessionUser.id, username: sessionUser.username, role: sessionUser.role, path: req.url, method: req.method, ip: getClientIp(req) });
  return res.status(403).json({ error: 'Forbidden' });
}

async function handleAssign(req, res, sessionUser) {
  if (!sessionUser.membershipAccess) return forbidden(req, res, sessionUser);
  if (req.method === 'GET') return res.status(200).json({ assignments: await assignStore.loadAssignments(sessionUser.orgId) });
  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
  if (sessionUser.permissions.indexOf('assign') === -1) return forbidden(req, res, sessionUser);
  try {
    const { keys, adminName } = req.body || {};
    const count = await assignStore.assign(sessionUser.orgId, keys, adminName, sessionUser.name || sessionUser.username);
    await auditLog.append({ type: 'customers_assigned', userId: sessionUser.id, username: sessionUser.username, ip: getClientIp(req), adminName: String(adminName || ''), count });
    return res.status(200).json({ count, assignments: await assignStore.loadAssignments(sessionUser.orgId) });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}

async function handleSheet(req, res, sessionUser) {
  if (sessionUser.membershipLevel !== 'full' || sessionUser.role === 'Sales Admin') return forbidden(req, res, sessionUser);
  const orgId = sessionUser.orgId;
  if (req.method === 'GET') return res.status(200).json(await membershipSheet.syncState(orgId));
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { mode, rows, done, fingerprint } = req.body || {};
  if (mode !== 'replace' && mode !== 'append') return res.status(400).json({ error: 'Invalid mode' });
  if (mode === 'replace' && !(await membershipSheet.claim(orgId))) return res.status(200).json({ sheet: { status: 'busy' } });
  const notes = await notesStore.loadNotes(orgId);
  const sheet = await membershipSheet.write(orgId, mode, rows, notes);
  if (sheet.status !== 'ok') await membershipSheet.finish(orgId, null);
  else if (done) await membershipSheet.finish(orgId, typeof fingerprint === 'string' ? fingerprint : '');
  if (mode === 'replace') await auditLog.append({ type: 'membership_sheet_updated', userId: sessionUser.id, username: sessionUser.username, ip: getClientIp(req) });
  return res.status(200).json({ sheet });
}

module.exports = async function handler(req, res) {
  const sessionUser = await getAuthorizedUser(req);
  if (!sessionUser) return res.status(401).json({ error: 'Not authenticated' });
  const resource = req.query && req.query.resource;
  if (resource === 'assign') return handleAssign(req, res, sessionUser);
  if (resource === 'sheet') return handleSheet(req, res, sessionUser);

  if (req.method === 'GET') {
    const notes = await notesStore.loadNotes(sessionUser.orgId);
    return res.status(200).json(notes);
  }

  if (req.method === 'PUT') {
    if (!sessionUser.membershipAccess) return forbidden(req, res, sessionUser);
    let saved;
    try {
      const { customerKey, customerName, note, statuses } = req.body || {};
      if (String(note || '').length > MAX_NOTE_CHARS) throw new Error('โน้ตยาวเกิน ' + MAX_NOTE_CHARS + ' ตัวอักษร');
      saved = await notesStore.upsertNote({
        orgId: sessionUser.orgId,
        customerKey,
        customerName,
        note,
        statuses,
        updatedBy: sessionUser.name || sessionUser.username
      });
      await auditLog.append({ type: 'note_updated', userId: sessionUser.id, username: sessionUser.username, ip: getClientIp(req), customerKey });
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
    // the note is saved either way; the sheet is a copy for the team
    const row = req.body.sheetRow;
    let sheet = { status: 'skipped' };
    if (row && typeof row === 'object' && String(row.customerKey || '') === saved.customerKey) {
      const notes = {}; notes[saved.customerKey] = saved;
      sheet = await membershipSheet.write(sessionUser.orgId, 'upsert', [row], notes);
    }
    return res.status(200).json(Object.assign({}, saved, { sheet }));
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
