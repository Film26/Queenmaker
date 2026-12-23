// api/auth/login.js - Vercel serverless function (also mounted directly in server.js for local dev).
const userStore = require('../../lib/userStore');
const auditLog = require('../../lib/auditLog');
const loginAttempts = require('../../lib/loginAttempts');
const { createSessionCookie, createMembershipSessionCookie, clearLegacyCookies } = require('../../lib/session');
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
  if (forMembership && (await userStore.accessOf(user)).membershipLevel === null) {
    await auditLog.append({ type: 'unauthorized_access', reason: 'no_membership_access', userId: user.id, username: user.username, ip });
    return res.status(403).json({ error: 'บัญชีนี้ยังไม่มีสิทธิ์เปิดหน้า Membership กรุณาติดต่อ Super Admin' });
  }
  const sessionUser = { id: user.id, username: user.username, name: user.name, role: user.role };
  res.setHeader('Set-Cookie', [forMembership ? createMembershipSessionCookie(sessionUser) : createSessionCookie(sessionUser), clearLegacyCookies()]);
  await auditLog.append(Object.assign({ type: 'login_success', userId: user.id, username: user.username, role: user.role, ip }, forMembership ? { page: 'membership' } : {}));
  res.status(200).json({ ok: true, user: sessionUser });
};
