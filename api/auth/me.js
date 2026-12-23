// api/auth/me.js - Vercel serverless function (also mounted directly in server.js for local dev).
// GET  -> the signed-in user of this tab (lib/session.js)
// POST -> also puts this tab's own login (X-QM-Session) back into the browser's session cookie, for a page
//         load after another account's logout cleared it (api/dashboard-guard.js sendRestorePage)
const { getAuthorizedUser, isMembershipView, createSessionCookie, createMembershipSessionCookie } = require('../../lib/session');

module.exports = async function handler(req, res) {
  const user = await getAuthorizedUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method === 'POST') {
    const token = String(req.headers['x-qm-session'] || '').trim();
    if (!token) return res.status(400).json({ error: 'No tab session' });
    res.setHeader('Set-Cookie', isMembershipView(req) ? createMembershipSessionCookie(null, token) : createSessionCookie(null, token));
  }
  res.status(200).json({ user });
};
