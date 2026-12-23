// lib/session.js
// Replaces express-session (which needs a shared server-side session store - not
// available on Vercel's stateless serverless functions). Instead, the session itself
// (user id/username/name/role + expiry) is signed with HMAC-SHA256 and stored directly
// in an httpOnly cookie - no database round-trip needed to check who's logged in.
const crypto = require('crypto');

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  console.warn('[session] SESSION_SECRET is not set. Using an insecure development-only fallback - set a real SESSION_SECRET env var (in Vercel project settings, and locally) before relying on this for anything real.');
}
const SECRET = SESSION_SECRET || 'dev-only-insecure-secret-change-me';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7-day session timeout - long enough that users only get logged out via the Logout button, not from being idle
const COOKIE_NAME = 'qm_session';

function sign(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

// kind: undefined = the main session, 'membership' = the MEMBERSHIP tab's own session (see below)
function verify(token, kind) {
  const data = verifyToken(token);
  return data && data.kind === kind ? data.user || null : null;
}

// Checks signature + expiry of any token made by sign() -> its payload, or null.
function verifyToken(token) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch (e) {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

// The MEMBERSHIP tab sends every API call with the header X-QM-View: membership (dashboard-guard injects a
// fetch wrapper there) and is then answered with its own session, so logging in there never changes who
// is logged in to the main dashboard in another tab, and the other way round.
function isMembershipView(req) {
  return String(req.headers['x-qm-view'] || '') === 'membership';
}

// Each browser tab also keeps the token of the account it logged in with (sessionStorage, sent as X-QM-Session -
// public/tab-session.js), so several accounts can work side by side in one browser: cookies are shared by every
// tab, the token is not. A request with a token is answered for that account only (never the cookie's); a
// request without one (a page load, a new tab) falls back to the cookie = the last login in this browser.
function tabTokenOf(req) {
  return String(req.headers['x-qm-session'] || '').trim();
}

function getUserFromRequest(req, view) {
  const membership = (view || (isMembershipView(req) ? 'membership' : 'main')) === 'membership';
  const kind = membership ? 'membership' : undefined;
  if (!view && tabTokenOf(req)) return verify(tabTokenOf(req), kind);
  const cookies = parseCookies(req.headers.cookie);
  return verify(cookies[membership ? MEMBERSHIP_COOKIE_NAME : COOKIE_NAME], kind);
}

// The account in the cookie only (logout uses it to clear the cookie only when it is the requester's own)
function getCookieUser(req, view) {
  const cookies = parseCookies(req.headers.cookie);
  return view === 'membership' ? verify(cookies[MEMBERSHIP_COOKIE_NAME], 'membership') : verify(cookies[COOKIE_NAME]);
}

// getUserFromRequest only checks the cookie's own signature/expiry, so a user deactivated
// (or reassigned a role) by a Super Admin mid-session keeps whatever access the cookie
// says until it naturally expires (up to MAX_AGE_MS later). This re-checks the signed
// identity against the live user record on every call so a revoked/deactivated account
// loses access immediately, and picks up role/name changes without waiting for re-login.
// Requires lib/userStore lazily (not at module load) to avoid a require cycle, since
// userStore doesn't need session.js but some callers of session.js are reached through it.
async function getAuthorizedUser(req, view) {
  const sessionUser = getUserFromRequest(req, view);
  if (!sessionUser) {
    logUnauthorized(req, { reason: 'no_valid_session' });
    return null;
  }
  const userStore = require('./userStore');
  const users = await userStore.loadUsers();
  const liveUser = users.find(u => u.id === sessionUser.id);
  if (!liveUser || !liveUser.active) {
    logUnauthorized(req, { reason: 'account_inactive_or_removed', username: sessionUser.username });
    return null;
  }
  const access = await userStore.accessOf(liveUser);
  return {
    id: liveUser.id,
    username: liveUser.username,
    name: liveUser.name,
    role: liveUser.role,
    adminName: liveUser.adminName || null,
    permissions: access.permissions, // feature ids of the role (lib/permissions.js)
    membershipAccess: access.membershipLevel !== null,
    membershipLevel: access.membershipLevel, // 'full' | 'list' | null
    membershipOnly: access.membershipOnly, // nothing outside Membership -> sent straight there
    // Always taken from the live user record (never the cookie), so every org-scoped API
    // can trust sessionUser.orgId to decide whose data to read/write.
    orgId: liveUser.orgId
  };
}

// Every protected route (dashboard-guard + all api/*.js) already funnels through
// getAuthorizedUser, so this is the one place that needs to know about a denied request
// to raise a security alert - no need to repeat this call in every route file.
// Fire-and-forget (not awaited) so a denied request still gets its 401/redirect immediately.
function logUnauthorized(req, extra) {
  try {
    const auditLog = require('./auditLog');
    const { getClientIp } = require('./reqUtils');
    auditLog.append(Object.assign({
      type: 'unauthorized_access',
      path: req.url,
      method: req.method,
      ip: getClientIp(req)
    }, extra));
  } catch (e) {
    console.error('[session] Failed to log unauthorized access:', e.message);
  }
}

function createSessionToken(user) {
  return sign({ user, exp: Date.now() + MAX_AGE_MS });
}

function createSessionCookie(user, token) {
  const secure = process.env.VERCEL ? ' Secure;' : '';
  return `${COOKIE_NAME}=${token || createSessionToken(user)}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${Math.floor(MAX_AGE_MS / 1000)}`;
}

function clearSessionCookie() {
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

// Short-lived, single-purpose cookie for the Google OAuth "state" CSRF token (see
// api/auth/google/start.js and callback.js) - separate from the main session cookie above,
// never carries any identity, just proves the callback request came from the redirect we
// issued rather than an attacker's crafted link.
const STATE_COOKIE_NAME = 'qm_oauth_state';
const STATE_MAX_AGE_SECONDS = 10 * 60; // 10 minutes - just long enough for a Google consent screen

function createStateCookie(state) {
  const secure = process.env.VERCEL ? ' Secure;' : '';
  return `${STATE_COOKIE_NAME}=${state}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${STATE_MAX_AGE_SECONDS}`;
}

function clearStateCookie() {
  return `${STATE_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

function getStateFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[STATE_COOKIE_NAME] || null;
}

// --- MEMBERSHIP session -------------------------------------------------------------------------
// The MEMBERSHIP tab (/membership) has a session of its own: a login on /membership-login (password, or
// Google with a "mem." state) sets only this cookie, and that tab's API calls are answered with it
// (isMembershipView). So two people - or one person with two accounts - can use the dashboard and the
// MEMBERSHIP tab side by side in one browser without one login replacing the other. A role that works
// only in Membership (lib/permissions.js membershipOnly) gets it from its normal login instead (see
// api/dashboard-guard.js), so it logs in once. /membership-login clears it, so the menu asks again.
const MEMBERSHIP_COOKIE_NAME = 'qm_membership_session';
const MEMBERSHIP_MAX_AGE_MS = 8 * 60 * 60 * 1000;

function createMembershipSessionToken(user) {
  return sign({ kind: 'membership', user, exp: Date.now() + MEMBERSHIP_MAX_AGE_MS });
}

function createMembershipSessionCookie(user, token) {
  const secure = process.env.VERCEL ? ' Secure;' : '';
  return `${MEMBERSHIP_COOKIE_NAME}=${token || createMembershipSessionToken(user)}; HttpOnly;${secure} SameSite=Lax; Path=/; Max-Age=${Math.floor(MEMBERSHIP_MAX_AGE_MS / 1000)}`;
}

// A login: the MEMBERSHIP session for a Membership login or a membership-only user (who then never touches
// the dashboard session another account in this browser may be using), else the dashboard session.
// -> { cookie, token, view: 'membership' | 'main', redirect }
function loginSession(user, toMembership) {
  if (toMembership) {
    const token = createMembershipSessionToken(user);
    return { cookie: createMembershipSessionCookie(user, token), token, view: 'membership', redirect: '/membership' };
  }
  const token = createSessionToken(user);
  return { cookie: createSessionCookie(user, token), token, view: 'main', redirect: '/dashboard.html' };
}

function clearMembershipSessionCookie() {
  return `${MEMBERSHIP_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

// Cookies older versions set; cleared on the way so they don't linger.
function clearLegacyCookies() {
  return 'qm_membership_pass=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
}

module.exports = {
  getUserFromRequest, getCookieUser, getAuthorizedUser, isMembershipView, createSessionCookie, clearSessionCookie, loginSession,
  createStateCookie, clearStateCookie, getStateFromRequest,
  createMembershipSessionCookie, clearMembershipSessionCookie, clearLegacyCookies
};
