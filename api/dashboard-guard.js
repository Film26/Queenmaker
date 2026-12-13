// api/dashboard-guard.js - Vercel serverless function.
// Route guard for /dashboard.html (Task 7: prevent direct URL access without login).
// vercel.json rewrites /dashboard.html to this function instead of serving the static
// file directly, since Vercel's static hosting has no built-in per-file auth check.
//
// Also serves the MEMBERSHIP page and its own login page (vercel.json rewrites them here with ?page=,
// instead of new function files - this project's Vercel plan caps a deployment at 12 functions):
//   /membership-login -> public/index.html in "membership" mode, after clearing any MEMBERSHIP pass,
//                        so every click on the MEMBERSHIP menu (which opens this page) asks for a login
//   /membership       -> public/dashboard.html showing only the Membership page - needs the session
//                        AND a MEMBERSHIP pass issued to that same user by a login on /membership-login
//                        (lib/session.js), and a role that may open it (lib/userStore.js membershipLevel)
const fs = require('fs');
const path = require('path');
const { getAuthorizedUser, getMembershipPassUserId, clearMembershipPassCookie } = require('../lib/session');
const auditLog = require('../lib/auditLog');
const { getClientIp } = require('../lib/reqUtils');

function sendPage(res, file, injected) {
  let html = fs.readFileSync(path.join(process.cwd(), 'public', file), 'utf8');
  // the flag must exist before any of the page's own scripts run, so it goes first in <head>
  if (injected) html = html.replace(/<head>/i, '<head>\n  <script>' + injected + '</script>');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(html);
}

module.exports = async function handler(req, res) {
  const page = req.query && req.query.page;

  if (page === 'membership-login') {
    res.setHeader('Set-Cookie', clearMembershipPassCookie());
    return sendPage(res, 'index.html', "window.QM_LOGIN_PURPOSE = 'membership';");
  }

  const user = await getAuthorizedUser(req);

  if (page === 'membership') {
    if (!user || !user.membershipAccess || getMembershipPassUserId(req) !== user.id) {
      res.writeHead(302, { Location: '/membership-login' });
      return res.end();
    }
    auditLog.append({ type: 'dashboard_access', page: 'membership', userId: user.id, username: user.username, ip: getClientIp(req) });
    return sendPage(res, 'dashboard.html', 'window.QM_MEMBERSHIP_PAGE = true;');
  }

  if (!user) {
    res.writeHead(302, { Location: '/' });
    return res.end();
  }
  // Fire-and-forget - do not delay serving the page for this.
  auditLog.append({ type: 'dashboard_access', userId: user.id, username: user.username, ip: getClientIp(req) });
  return sendPage(res, 'dashboard.html', '');
};
