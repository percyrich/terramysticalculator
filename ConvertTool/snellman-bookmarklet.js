// Snellman → Terra Mystica Calculator export (installing and using it: the main README, "Importing games").
// Run on any page of a game at terra.snellman.net (/game/<game>, /faction/<game>/<faction>, a "show history" view),
// finished or in progress. "Load full log" needn't be pressed: that button only draws rows the page already has.
// The game is asked for again with the page's own request (POST /app/view-game/) instead of read from the page's
// `state`, because `state` stops at max-row in a history view and holds moves not yet made when a player previews a
// move or a plan. The request reads only; it sends the game's name and never the faction key of a player's own page.
// Saves snellman-<game>.json holding { format, game, saved, state }. state is the server's answer: ledger (every log
// row, with each faction's resources after it), options, score_tiles, bonus_tiles, map, metadata.base_map, factions,
// players, order, final_scoring, …, less what a conversion can't use (chat counts, clocks, statistics).
// Prototype.js on the page replaces Array.from and Object.keys, among others: not used here.
(async () => {
  try {
    const path = location.pathname.match(/^\/(?:game|faction|edit)\/([^\/]+)/);
    if (location.hostname !== 'terra.snellman.net' || !path) {
      alert('Open a game on terra.snellman.net, then try again.');
      return;
    }
    const game = decodeURIComponent(path[1]);
    const body = new URLSearchParams();
    body.set('game', game);
    body.set('preview', '');
    body.set('cache-token', String(Date.now()));
    if (typeof getCSRFToken === 'function') body.set('csrf-token', getCSRFToken() || '');
    const response = await fetch('/app/view-game/', { method: 'POST', credentials: 'same-origin', body });
    if (!response.ok) throw new Error('the site answered ' + response.status + '.');
    const state = await response.json();
    if (state.error && state.error.length) throw new Error([].concat(state.error).join(' '));
    if (!Array.isArray(state.ledger) || !state.ledger.length || !state.map)
      throw new Error('the game has no log.');

    for (const key of ['events', 'chat_message_count', 'chat_unread_message_count', 'chat_hide_message_count',
      'current_chess_clock_hours', 'preview_warnings', 'final_scoring_help'])
      delete state[key];
    if (state.metadata) {
      delete state.metadata.active_times;
      delete state.metadata.admin_user;
    }

    const out = { format: 'snellman-tm', game, saved: new Date().toISOString(), state };
    const url = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'snellman-' + game.replace(/[^\w.-]/g, '_') + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    alert('Export failed: ' + (e && e.message ? e.message : e));
  }
})();
