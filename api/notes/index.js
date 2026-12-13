// api/notes/index.js - Vercel serverless function (also mounted directly in server.js for local dev).
// Member notes (the โน้ต column / note box of the MEMBERSHIP page, public/membership.js).
//   GET  -> every note of the org, keyed by customer key (any logged-in user)
//   PUT { customerKey, customerName, phone, tier, note, statuses }
//        -> save one customer's note (needs a role that may open MEMBERSHIP), then copy
//           it to the linked CRM Google Sheet (lib/notesSheet.js) -> the saved note + { sheet }
// updatedBy is always stamped from the session, never trusted from the request body.
const notesStore = require('../../lib/notesStore');
const notesSheet = require('../../lib/notesSheet');
const auditLog = require('../../lib/auditLog');
const { getAuthorizedUser } = require('../../lib/session');
const { getClientIp } = require('../../lib/reqUtils');

const MAX_NOTE_CHARS = 5000;

function forbidden(req, res, sessionUser) {
  auditLog.append({ type: 'unauthorized_access', reason: 'forbidden_role', userId: sessionUser.id, username: sessionUser.username, role: sessionUser.role, path: req.url, method: req.method, ip: getClientIp(req) });
  return res.status(403).json({ error: 'Forbidden' });
}

module.exports = async function handler(req, res) {
  const sessionUser = await getAuthorizedUser(req);
  if (!sessionUser) return res.status(401).json({ error: 'Not authenticated' });

  if (req.method === 'GET') {
    const notes = await notesStore.loadNotes(sessionUser.orgId);
    return res.status(200).json(notes);
  }

  if (req.method === 'PUT') {
    if (!sessionUser.membershipAccess) return forbidden(req, res, sessionUser);
    try {
      const { customerKey, customerName, phone, tier, note, statuses } = req.body || {};
      if (String(note || '').length > MAX_NOTE_CHARS) throw new Error('โน้ตยาวเกิน ' + MAX_NOTE_CHARS + ' ตัวอักษร');
      const saved = await notesStore.upsertNote({
        orgId: sessionUser.orgId,
        customerKey,
        customerName,
        note,
        statuses,
        updatedBy: sessionUser.name || sessionUser.username
      });
      await auditLog.append({ type: 'note_updated', userId: sessionUser.id, username: sessionUser.username, ip: getClientIp(req), customerKey });
      const sheet = await notesSheet.pushNote(sessionUser.orgId, {
        customerKey: saved.customerKey,
        member: saved.customerName,
        phone: String(phone || ''),
        tier: String(tier || ''),
        note: saved.note,
        updatedBy: saved.updatedBy
      });
      return res.status(200).json(Object.assign({}, saved, { sheet }));
    } catch (e) {
      return res.status(400).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
