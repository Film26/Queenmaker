// api/dashboard-guard.js - Vercel serverless function.
// Route guard for /dashboard.html (Task 7: prevent direct URL access without login).
// vercel.json rewrites /dashboard.html to this function instead of serving the static
// file directly, since Vercel's static hosting has no built-in per-file auth check.
//
// Also serves the MEMBERSHIP page and its own login page (vercel.json rewrites them here with ?page=,
// instead of new function files - this project's Vercel plan caps a deployment at 12 functions):
//   /membership-login -> public/index.html in "membership" mode (a login straight into Membership)
//   /membership       -> public/dashboard.html showing only the Membership page - needs the MEMBERSHIP
//                        tab's own session (lib/session.js) and Membership access (lib/permissions.js). The
//                        MEMBERSHIP menu makes that session for the dashboard tab's own user (POST /api/auth/me
//                        { open: 'membership' }) and hands it to the new tab in its #qm_t= - no second login;
//                        opened any other way (bookmark), the dashboard login of this browser is used.
const fs = require('fs');
const path = require('path');
const { getAuthorizedUser, createMembershipSessionCookie, clearLegacyCookies } = require('../lib/session');
const auditLog = require('../lib/auditLog');
const { getClientIp } = require('../lib/reqUtils');

// The MEMBERSHIP tab: every same-origin fetch says so (X-QM-View), so the server answers it with that
// tab's own session (lib/session.js) and not with whoever is logged in to the main dashboard.
const MEMBERSHIP_PAGE_SCRIPT = `window.QM_MEMBERSHIP_PAGE = true;
  (function () {
    // opened from the MEMBERSHIP menu: this tab's own session (public/tab-session.js) - taken out of the address
    var m = /[#&]qm_t=([^&]+)/.exec(location.hash);
    if (m) {
      try { sessionStorage.setItem('qm_tab_session_membership', decodeURIComponent(m[1])); } catch (e) {}
      history.replaceState(null, '', location.pathname + location.search);
    }
  })();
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

// No session cookie (e.g. another account that was the last login in this browser logged out): this tab may
// still hold its own login (public/tab-session.js) - put that back into the cookie (POST /api/auth/me) and
// reload, else go to the login page. Tried at most once every 15 seconds, so it can never loop.
function sendRestorePage(res, view, fallback) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(`<!doctype html><html><head><meta charset="utf-8"><title>QueenMaker</title></head><body><script>
(function () {
  var key = 'qm_tab_session_${view}', fallback = '${fallback}', token = '', tried = 0;
  try { token = sessionStorage.getItem(key) || ''; tried = +sessionStorage.getItem('qm_restore_at') || 0; } catch (e) {}
  if (!token || Date.now() - tried < 15000) { location.replace(fallback); return; }
  try { sessionStorage.setItem('qm_restore_at', String(Date.now())); } catch (e) {}
  var headers = { 'X-QM-Session': token };
  if ('${view}' === 'membership') headers['X-QM-View'] = 'membership';
  fetch('/api/auth/me', { method: 'POST', headers: headers, credentials: 'same-origin' }).then(function (r) {
    if (r.ok) { location.reload(); return; }
    try { sessionStorage.removeItem(key); } catch (e) {}
    location.replace(fallback);
  }).catch(function () { location.replace(fallback); });
})();
</script></body></html>`);
}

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
    // the login form shows on every visit; the MEMBERSHIP session is left alone so other tabs keep working
    res.setHeader('Set-Cookie', clearLegacyCookies());
    return sendPage(res, 'index.html', "window.QM_LOGIN_PURPOSE = 'membership';");
  }

  if (page === 'membership') {
    let memUser = await getAuthorizedUser(req, 'membership');
    if (!memUser) {
      // no Membership session yet: the dashboard login of this browser, when it may open Membership - no second
      // login (a role that works only in Membership always comes this way)
      const mainUser = await getAuthorizedUser(req, 'main');
      if (mainUser && mainUser.membershipAccess) {
        memUser = mainUser;
        res.setHeader('Set-Cookie', createMembershipSessionCookie({ id: mainUser.id, username: mainUser.username, name: mainUser.name, role: mainUser.role }));
      }
    }
    if (!memUser) return sendRestorePage(res, 'membership', '/membership-login');
    if (!memUser.membershipAccess) {
      res.writeHead(302, { Location: '/membership-login' });
      return res.end();
    }
    auditLog.append({ type: 'dashboard_access', page: 'membership', userId: memUser.id, username: memUser.username, ip: getClientIp(req) });
    return sendPage(res, 'dashboard.html', MEMBERSHIP_PAGE_SCRIPT);
  }

  const user = await getAuthorizedUser(req, 'main');
  if (!user) return sendRestorePage(res, 'main', '/');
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
