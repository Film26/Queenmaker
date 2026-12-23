// api/auth/logout.js - Vercel serverless function (also mounted directly in server.js for local dev).
const auditLog = require('../../lib/auditLog');
const userStore = require('../../lib/userStore');
const { getUserFromRequest, isMembershipView, clearSessionCookie, clearMembershipSessionCookie } = require('../../lib/session');
const { getClientIp } = require('../../lib/reqUtils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // From the MEMBERSHIP tab this ends that tab's session. A role that works only in Membership also logs
  // out of the main session it came in with, or the next visit would send it straight back in.
  const fromMembership = isMembershipView(req);
  const user = getUserFromRequest(req);
  if (user) {
    await auditLog.append({ type: 'logout', userId: user.id, username: user.username, ip: getClientIp(req) });
  }
  const cookies = [fromMembership ? clearMembershipSessionCookie() : clearSessionCookie()];
  if (fromMembership && user) {
    const main = getUserFromRequest(req, 'main');
    const live = main && main.id === user.id ? (await userStore.loadUsers()).find(u => u.id === user.id) : null;
    if (live && (await userStore.accessOf(live)).membershipOnly) cookies.push(clearSessionCookie());
  }
  res.setHeader('Set-Cookie', cookies);
  res.status(200).json({ ok: true });
};
