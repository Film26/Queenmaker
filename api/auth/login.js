// api/auth/login.js - Vercel serverless function (also mounted directly in server.js for local dev).
const userStore = require('../../lib/userStore');
const auditLog = require('../../lib/auditLog');
const loginAttempts = require('../../lib/loginAttempts');
const { loginSession, clearLegacyCookies } = require('../../lib/session');
const { getClientIp } = require('../../lib/reqUtils');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  // purpose 'membership' = the login page of the MEMBERSHIP page (/membership-login): the account must
  // also have permission to open it, and gets only the MEMBERSHIP tab's own session (lib/session.js) -
  // whoever is logged in to the main dashboard stays logged in there
  const { username, password, purpose } = req.body || {};
  const forMembership = purpose === 'membership';
  const ip = getClientIp(req);

  if (await loginAttempts.isLocked(username, ip)) {
    await auditLog.append({ type: 'login_locked', username: username || '(blank)', ip });
    return res.status(429).json({ error: 'Too many failed attempts. Try again in a few minutes.' });
  }

  const user = await userStore.findByUsername(username);

  if (!user || !user.active || !userStore.verifyPassword(user, password)) {
    await loginAttempts.recordFailure(username, ip);
    await auditLog.append({ type: 'login_failed', username: username || '(blank)', ip });
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  await loginAttempts.clearFailures(username, ip);
  const access = await userStore.accessOf(user);
  if (forMembership && access.membershipLevel === null) {
    await auditLog.append({ type: 'unauthorized_access', reason: 'no_membership_access', userId: user.id, username: user.username, ip });
    return res.status(403).json({ error: 'บัญชีนี้ยังไม่มีสิทธิ์เปิดหน้า Membership กรุณาติดต่อ Super Admin' });
  }
  const sessionUser = { id: user.id, username: user.username, name: user.name, role: user.role };
  // a Sales Admin (or anyone with only Membership) goes straight to Membership - see lib/session.js loginSession
  const session = loginSession(sessionUser, forMembership || access.membershipOnly);
  res.setHeader('Set-Cookie', [session.cookie, clearLegacyCookies()]);
  await auditLog.append(Object.assign({ type: 'login_success', userId: user.id, username: user.username, role: user.role, ip }, session.view === 'membership' ? { page: 'membership' } : {}));
  // token: kept by this browser tab only (public/tab-session.js), so other tabs can stay on other accounts
  res.status(200).json({ ok: true, user: sessionUser, token: session.token, view: session.view, redirect: session.redirect });
};
