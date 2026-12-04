// My Players for the DHQ tools (owner ask 2026-12-04, ported from the Lab): the Sleeper player IDs on every
// roster the signed-in member has this season, across all their leagues. Used by the
// "My Players" button on Player Valuations / Weekly Player Projections (projections.html),
// the Trade Calculator (trade.html) and Start Sit Advice (startsit.html).
//
// Who is signed in: the app keeps the member's Sleeper username on this device
// (od_profile_v1, od_auth_v1, the session record or its token, od_locked_username_v2).
// Leagues and rosters come from Sleeper's public API, the same calls the app makes, and are
// kept on this device for 6 hours (dhq_my_roster_v1). Nothing is sent anywhere else.
//
//   DHQMyPlayers.load()  -> Promise of { state: 'signedout' | 'error' | 'ready', ids: Set }
//   DHQMyPlayers.state / .ids   the latest answer
//   DHQMyPlayers.message(next)  the HTML to show when the list can't be shown (next: the
//                               page to come back to after signing in: values, weekly, trade, startsit)
/* global atob */
(function () {
  'use strict';
  var SLEEPER = 'https://api.sleeper.app/v1', KEEP_MS = 6 * 3600 * 1000, KEY = 'dhq_my_roster_v1';
  var api = { state: 'loading', ids: new Set(), load: load, message: message };
  var inflight = null;

  function j(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function str(v) { return (typeof v === 'string' && v.trim()) ? v.trim() : ''; }
  function username() {
    var prof = j('od_profile_v1'), auth = j('od_auth_v1'), sess = j('fw_session_v1') || j('od_session_v1'), fromToken = '';
    try {
      var part = String((sess && sess.token) || '').split('.')[1];
      if (part) { var c = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))); fromToken = str((c.app_metadata || {}).sleeper_username) || str((c.user_metadata || {}).sleeper_username); }
    } catch (e) {}
    var lock = ''; try { lock = str(localStorage.getItem('od_locked_username_v2')); } catch (e) {}
    return str(prof && prof.sleeperUsername) || str(auth && auth.sleeperUsername) || str(auth && auth.username)
      || str(sess && sess.user && (sess.user.sleeperUsername || sess.user.sleeper_username)) || fromToken || lock;
  }
  function sj(path) { return fetch(SLEEPER + path).then(function (r) { if (!r.ok) throw new Error('sleeper ' + r.status); return r.json(); }); }
  function done(state, ids) { api.state = state; api.ids = new Set(ids || []); return { state: api.state, ids: api.ids }; }

  function load() {
    if (inflight) return inflight;
    var name = username();
    if (!name) return Promise.resolve(done('signedout'));
    var who = name.toLowerCase(), saved = j(KEY);
    if (saved && saved.username === who && Date.now() - saved.ts < KEEP_MS) return Promise.resolve(done('ready', saved.ids));
    inflight = (async function () {
      try {
        var user = await sj('/user/' + encodeURIComponent(name));
        if (!user || !user.user_id) throw new Error('no sleeper user');
        var st = await sj('/state/nfl');
        var leagues = (await sj('/user/' + user.user_id + '/leagues/nfl/' + (st.league_season || st.season))) || [];
        var ids = new Set();
        await Promise.all(leagues.map(async function (lg) {
          var rosters = await sj('/league/' + lg.league_id + '/rosters').catch(function () { return []; });
          (rosters || []).forEach(function (r) {
            if (r.owner_id !== user.user_id && (r.co_owners || []).indexOf(user.user_id) < 0) return;
            [].concat(r.players || [], r.reserve || [], r.taxi || []).forEach(function (id) { ids.add(String(id)); });
          });
        }));
        try { localStorage.setItem(KEY, JSON.stringify({ username: who, ts: Date.now(), ids: Array.from(ids) })); } catch (e) {}
        return done('ready', ids);
      } catch (e) {
        if (saved && saved.username === who) return done('ready', saved.ids);   // an older copy beats nothing
        return done('error');
      } finally { inflight = null; }
    })();
    return inflight;
  }

  function message(next) {
    if (api.state === 'loading') return 'Loading your players…';
    // Not a member: Join (the front page's Sleeper / ESPN / MFL box) comes first; a member who is
    // signed out uses Sign in. Either way they come back to this page (owner ask 2026-12-04).
    if (api.state === 'signedout') {
      var nx = encodeURIComponent(next || '');
      return '<span style="display:block;width:100%;text-align:center">Join DHQ for FREE to see only the players from all your leagues.<br>'
        + '<a href="landing.html?next=' + nx + '" style="display:inline-block;margin:12px 0 8px;padding:10px 22px;border-radius:999px;background:#D4AF37;color:#08090C;font-weight:700;text-decoration:none">Join for FREE</a><br>'
        + 'Already a member? <a href="landing.html?signin&amp;next=' + nx + '">Sign in</a></span>';
    }
    if (api.state === 'error') return 'Couldn’t load your leagues from Sleeper just now. Try again in a few minutes.';
    return api.ids.size ? '' : 'No players found on your Sleeper rosters this season.';
  }

  window.DHQMyPlayers = api;
})();
