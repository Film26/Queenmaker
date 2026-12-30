// api/auth/me.js - Vercel serverless function (also mounted directly in server.js for local dev).
// GET  -> the signed-in user of this tab (lib/session.js)
// POST -> also puts this tab's own login (X-QM-Session) back into the browser's session cookie, for a page
//         load after another account's logout cleared it (api/dashboard-guard.js sendRestorePage)
// POST { open: 'membership' } -> the MEMBERSHIP menu: a MEMBERSHIP session for this tab's user (no second
//         login) -> { token } for the new tab (public/dashboard.html qmOpenMembership), cookie set too
const { getAuthorizedUser, isMembershipView, createSessionCookie, createMembershipSessionCookie, loginSession } = require('../../lib/session');
const auditLog = require('../../lib/auditLog');
const { getClientIp } = require('../../lib/reqUtils');

module.exports = async function handler(req, res) {
  const user = await getAuthorizedUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.method === 'POST' && req.body && req.body.open === 'membership') {
    if (!user.membershipAccess) return res.status(403).json({ error: 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้า Membership' });
    const session = loginSession({ id: user.id, username: user.username, name: user.name, role: user.role }, true);
    res.setHeader('Set-Cookie', session.cookie);
    await auditLog.append({ type: 'membership_opened', userId: user.id, username: user.username, ip: getClientIp(req) });
    return res.status(200).json({ token: session.token, redirect: session.redirect });
  }
  if (req.method === 'POST') {
    const token = String(req.headers['x-qm-session'] || '').trim();
    if (!token) return res.status(400).json({ error: 'No tab session' });
    res.setHeader('Set-Cookie', isMembershipView(req) ? createMembershipSessionCookie(null, token) : createSessionCookie(null, token));
  }
  res.status(200).json({ user });
};
