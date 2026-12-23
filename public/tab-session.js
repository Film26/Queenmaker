// public/tab-session.js
// Every browser tab keeps the session of the account it logged in with, so several people (or roles) of one
// company can work side by side in one browser without one login replacing another: the login page saves
// the token it gets back (sessionStorage = this tab only) and every same-origin request of this tab sends it
// as X-QM-Session (lib/session.js answers for that account, not for the browser's cookie). The dashboard and
// the MEMBERSHIP page (window.QM_MEMBERSHIP_PAGE) keep separate tokens. A tab without one - a new tab, a
// bookmark - uses the cookie, i.e. the last login in this browser.
(function () {
  var PREFIX = 'qm_tab_session_';
  var view = window.QM_MEMBERSHIP_PAGE === true ? 'membership' : 'main';
  function read(v) { try { return sessionStorage.getItem(PREFIX + v) || ''; } catch (e) { return ''; } }
  window.QMTabSession = {
    view: view,
    save: function (v, token) { try { if (token) sessionStorage.setItem(PREFIX + v, token); } catch (e) { /* storage blocked: cookie only */ } },
    clear: function (v) { try { sessionStorage.removeItem(PREFIX + (v || view)); } catch (e) { /* ignore */ } }
  };
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var token = read(view);
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!token || new URL(url, location.href).origin !== location.origin) return nativeFetch(input, init);
    init = Object.assign({}, init || {});
    var headers = new Headers(init.headers || (typeof input !== 'string' && input.headers) || {});
    if (!headers.has('X-QM-Session')) headers.set('X-QM-Session', token);
    init.headers = headers;
    return nativeFetch(input, init);
  };
})();
