// api/auth/logout.js - Vercel serverless function (also mounted directly in server.js for local dev).
const auditLog = require('../../lib/auditLog');
const userStore = require('../../lib/userStore');
const { getUserFromRequest, getCookieUser, isMembershipView, clearSessionCookie, clearMembershipSessionCookie } = require('../../lib/session');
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
  // Each tab may be on its own account (lib/session.js): a cookie is cleared only when it holds the account
  // that is logging out, so another account working in this browser stays logged in.
  const cookies = [];
  const ownCookie = (view) => { const c = getCookieUser(req, view); return !user || (c && c.id === user.id); };
  if (fromMembership) {
    if (ownCookie('membership')) cookies.push(clearMembershipSessionCookie());
    const main = getCookieUser(req, 'main');
    const live = user && main && main.id === user.id ? (await userStore.loadUsers()).find(u => u.id === user.id) : null;
    if (live && (await userStore.accessOf(live)).membershipOnly) cookies.push(clearSessionCookie());
  } else if (ownCookie('main')) {
    cookies.push(clearSessionCookie());
  }
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.status(200).json({ ok: true });
};
