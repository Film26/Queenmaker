// api/dashboard-guard.js - Vercel serverless function.
// Route guard for /dashboard.html (Task 7: prevent direct URL access without login).
// vercel.json rewrites /dashboard.html to this function instead of serving the static
// file directly, since Vercel's static hosting has no built-in per-file auth check.
//
// Also serves the MEMBERSHIP page and its own login page (vercel.json rewrites them here with ?page=,
// instead of new function files - this project's Vercel plan caps a deployment at 12 functions):
//   /membership-login -> public/index.html in "membership" mode, after clearing the MEMBERSHIP session,
//                        so every click on the MEMBERSHIP menu (which opens this page) asks for a login
//   /membership       -> public/dashboard.html showing only the Membership page - needs the MEMBERSHIP
//                        tab's own session (lib/session.js, made by a login on /membership-login, or from the
//                        normal login of a role that works only in Membership) and Membership access
//                        (lib/permissions.js)
const fs = require('fs');
const path = require('path');
const { getAuthorizedUser, createMembershipSessionCookie, clearMembershipSessionCookie, clearLegacyCookies } = require('../lib/session');
const auditLog = require('../lib/auditLog');
const { getClientIp } = require('../lib/reqUtils');

// The MEMBERSHIP tab: every same-origin fetch says so (X-QM-View), so the server answers it with that
// tab's own session (lib/session.js) and not with whoever is logged in to the main dashboard.
const MEMBERSHIP_PAGE_SCRIPT = `window.QM_MEMBERSHIP_PAGE = true;
  (function () {
    var nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (new URL(url, location.href).origin !== location.origin) return nativeFetch(input, init);
      init = Object.assign({}, init || {});
      var headers = new Headers(init.headers || (typeof input !== 'string' && input.headers) || {});
      headers.set('X-QM-View', 'membership');
      init.headers = headers;
      return nativeFetch(input, init);
    };
  })();`;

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
    res.setHeader('Set-Cookie', [clearMembershipSessionCookie(), clearLegacyCookies()]);
    return sendPage(res, 'index.html', "window.QM_LOGIN_PURPOSE = 'membership';");
  }

  if (page === 'membership') {
    let memUser = await getAuthorizedUser(req, 'membership');
    if (!memUser) {
      // a role that works only in Membership keeps using its normal login (its Membership session is shorter)
      const mainUser = await getAuthorizedUser(req, 'main');
      if (mainUser && mainUser.membershipOnly) {
        memUser = mainUser;
        res.setHeader('Set-Cookie', createMembershipSessionCookie({ id: mainUser.id, username: mainUser.username, name: mainUser.name, role: mainUser.role }));
      }
    }
    if (!memUser || !memUser.membershipAccess) {
      res.writeHead(302, { Location: '/membership-login' });
      return res.end();
    }
    auditLog.append({ type: 'dashboard_access', page: 'membership', userId: memUser.id, username: memUser.username, ip: getClientIp(req) });
    return sendPage(res, 'dashboard.html', MEMBERSHIP_PAGE_SCRIPT);
  }

  const user = await getAuthorizedUser(req, 'main');
  if (!user) {
    res.writeHead(302, { Location: '/' });
    return res.end();
  }
  // A role that works only in Membership (lib/permissions.js) goes straight there with the login it just
  // made - no second login, and none of the dashboard's other pages
  if (user.membershipOnly) {
    res.setHeader('Set-Cookie', createMembershipSessionCookie({ id: user.id, username: user.username, name: user.name, role: user.role }));
    res.writeHead(302, { Location: '/membership' });
    return res.end();
  }
  // Fire-and-forget - do not delay serving the page for this.
  auditLog.append({ type: 'dashboard_access', userId: user.id, username: user.username, ip: getClientIp(req) });
  return sendPage(res, 'dashboard.html', '');
};
