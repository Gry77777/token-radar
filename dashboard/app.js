// Launch Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts from the same board board.json carries) and renders the ranked
// board, a filterable and sortable table, a per-protocol detail drawer with
// the model's own arithmetic for that row, and the live-token set aside.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var M = DATA.model;
  var state = { tab: 'pre', q: '', category: 'all', chain: 'all', minTvl: 0, watch: false, sort: 'rank', dir: 1, selected: null };

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }
  function $(id) { return document.getElementById(id); }

  /* ---- Masthead ---- */
  $('meta').innerHTML =
    'Snapshot: <b>' + esc(DATA.as_of) + '</b> · Source: ' + esc(DATA.source) +
    ' · <b>' + DATA.board_size + '</b> pre-token protocols ranked · <b>' + DATA.watchlist_size +
    '</b> on the house watchlist (TVL floor ' + fmtUsd(DATA.floor_usd) + ') · <b>' + DATA.live_size +
    '</b> live-token protocols set aside · Model <b>' + esc(DATA.model_version) + '</b>';

  /* Tab labels carry their counts, so the separation criterion is visible
     before either tab is opened: ranked pre-token vs set-aside live. */
  $('tab-pre').textContent = 'Pre-token board · ' + DATA.rows.length;
  $('tab-live').textContent = 'Live tokens, set aside · ' + DATA.live.length;

  /* ---- The model panel: the method, stated the way lib/model.ts states it ---- */
  var custodyList = M.custody_categories.join(', ');
  var multRows = DATA.peers.categories.map(function (c) {
    return '<div><span class="cat">' + esc(c.category) + '</span><span class="val"><b>×' +
      c.multiple.toFixed(3) + '</b> · ' + c.peers + ' peer' + (c.peers === 1 ? '' : 's') +
      (c.custody ? ' · <span class="tag-haircut">haircut</span>' : '') + '</span></div>';
  }).join('');
  /* The panel leads with the formula and the three counts a reader needs
     (ranked, watchlist covered, live set aside); the full derivation and
     every multiple sit one click below it, so the board itself is on the
     first screen rather than under an essay. */
  $('model').innerHTML =
    '<div class="model-top"><h2>How the implied value is derived</h2>' +
    '<p class="stats"><span><b>' + DATA.rows.length + '</b> pre-token ranked</span>' +
    '<span><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b> watchlist covered</span>' +
    '<span><b>' + DATA.live.length + '</b> live tokens set aside</span></p></div>' +
    '<p class="formula">implied value = TVL × category multiple × custody haircut × momentum × track record</p>' +
    '<p class="lede">One formula, applied to every protocol alike, from the snapshot\'s own numbers: no protocol is named in the model and no value is written in by hand. The board claims what a token would be worth if the record stayed as it is — never that a token will be issued.</p>' +
    '<details><summary>The derivation in full, and every category multiple with its peer count</summary>' +
    '<ol>' +
    '<li><b>Category multiple.</b> For each category, the median market-cap ÷ TVL of the protocols in it that already trade, winsorised at the field\'s 5th–95th percentiles and shrunk toward the global median of <b>×' +
      DATA.peers.global_median.toFixed(3) + '</b> (prior weight ' + M.prior_weight + ' peers, from ' + DATA.peers.tokened_peers +
      ' tokened peers), and capped at the field\'s 90th-percentile ratio. Each multiple is published below with the peer count behind it.</li>' +
    '<li><b>Custody and managed-asset haircut ×' + M.custody_haircut + '.</b> In ' + esc(custodyList) +
      ', the TVL is other people\'s assets in transit, in custody or under management, and a token captures only the fees on it.</li>' +
    '<li><b>Thin categories.</b> A category with fewer than ' + M.thin_peer_threshold +
      ' tokened peers has its multiple pulled halfway back to the global median: one or two survivors are an anecdote, not a market.</li>' +
    '<li><b>Momentum.</b> The 7-day TVL change, clamped to [' + M.momentum_floor + '%, +' + M.momentum_cap +
      '%], moves the value by a factor of 1 + ' + M.momentum_weight + ' × change — at most −6% / +12%. No reported change scores 1.</li>' +
    '<li><b>Track record.</b> ×' + M.record_floor.toFixed(2) + ' rising to ×' + (M.record_floor + M.record_range).toFixed(2) +
      ' over ' + M.record_days + ' days tracked. A protocol with no listed date is scored at the field\'s median age, ' +
      DATA.peers.median_age_days + ' days.</li>' +
    '<li><b>Who is ranked.</b> Every protocol that records no token, minus centralised exchanges, versioned pools, deployments of already-tokened protocols, and wrapped or staked products of tokens that already trade. Protocols that already record a token are never ranked: the second tab shows them apart, at the market\'s own values.</li>' +
    '</ol>' +
    '<div class="mult-grid">' + multRows + '</div></details>';

  /* ---- Controls ---- */
  var cats = [];
  var chains = [];
  DATA.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  $('f-category').innerHTML = '<option value="all">All categories</option>' + cats.map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');
  $('f-chain').innerHTML = '<option value="all">All chains</option>' + chains.map(function (c) {
    return '<option value="' + esc(c) + '">' + esc(c) + '</option>';
  }).join('');

  function matches(r) {
    if (state.watch && !r.watchlist) return false;
    if (state.category !== 'all' && r.category !== state.category) return false;
    if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
    if (r.tvl_usd < state.minTvl) return false;
    if (state.q) {
      var q = state.q.toLowerCase();
      var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase();
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }

  var PRE_COLS = [
    { key: 'rank', label: 'Rank', num: true },
    { key: 'name', label: 'Protocol', num: false },
    { key: 'category', label: 'Category', num: false },
    { key: 'chains', label: 'Chains', num: false },
    { key: 'tvl_usd', label: 'TVL', num: true },
    { key: 'change_7d', label: '7d', num: true },
    { key: 'age_days', label: 'Tracked', num: true },
    { key: 'implied_value_usd', label: 'Implied value', num: true }
  ];
  var LIVE_COLS = [
    { key: 'name', label: 'Protocol', num: false },
    { key: 'category', label: 'Category', num: false },
    { key: 'chains', label: 'Chains', num: false },
    { key: 'tvl_usd', label: 'TVL', num: true },
    { key: 'change_7d', label: '7d', num: true },
    { key: 'mcap_usd', label: 'Market cap (actual)', num: true }
  ];

  function sortRows(rows, cols) {
    var key = state.sort;
    var dir = state.dir;
    return rows.slice().sort(function (a, b) {
      var va = a[key], vb = b[key];
      if (key === 'chains') { va = a.chains.join(','); vb = b.chains.join(','); }
      if (va === null || va === undefined) va = -Infinity;
      if (vb === null || vb === undefined) vb = -Infinity;
      if (typeof va === 'string') return dir * va.localeCompare(vb);
      return dir * (va - vb);
    });
  }

  function headHtml(cols) {
    return '<thead><tr>' + cols.map(function (c) {
      var on = state.sort === c.key;
      var arrow = on ? (state.dir === 1 ? ' ↑' : ' ↓') : '';
      return '<th class="sortable' + (c.num ? ' num' : '') + '" data-key="' + c.key + '" scope="col">' +
        esc(c.label) + '<span class="arrow">' + arrow + '</span></th>';
    }).join('') + '</tr></thead>';
  }

  /* A protocol on twenty chains must not make its row twenty lines tall:
     the first two chains, then the count of the rest. The detail drawer
     names every chain, and the chain filter still matches all of them. */
  function chainsCell(chains) {
    if (!chains.length) return '<td class="chains">—</td>';
    var shown = chains.slice(0, 2).join(', ');
    var rest = chains.length - 2;
    return '<td class="chains" title="' + esc(chains.join(', ')) + '">' + esc(shown) +
      (rest > 0 ? ' <span class="more">+' + rest + ' more</span>' : '') + '</td>';
  }

  function pctCell(n) {
    if (n === null || n === undefined) return '<td class="num">n/a</td>';
    return '<td class="num ' + (n >= 0 ? 'pos' : 'neg') + '">' + fmtPct(n) + '</td>';
  }

  function render() {
    var grid = $('grid');
    if (state.tab === 'pre') {
      var rows = sortRows(DATA.rows.filter(matches), PRE_COLS);
      $('count').textContent = rows.length + ' of ' + DATA.rows.length + ' protocols';
      var body = rows.map(function (r) {
        return '<tr tabindex="0" data-slug="' + esc(r.slug) + '">' +
          '<td class="rank">' + r.rank + '</td>' +
          '<td class="name">' + esc(r.name) + (r.watchlist ? '<span class="chip">Watchlist</span>' : '') + '</td>' +
          '<td class="cat">' + esc(r.category || 'Uncategorised') + '</td>' +
          chainsCell(r.chains) +
          '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
          pctCell(r.change_7d) +
          '<td class="num">' + fmtAge(r.age_days) + '</td>' +
          '<td class="num impl">' + fmtUsd(r.implied_value_usd) + '</td></tr>';
      }).join('');
      grid.innerHTML = headHtml(PRE_COLS) + '<tbody>' + (body || '<tr><td class="empty" colspan="8">No protocol matches the filter. Loosen it and the board fills again.</td></tr>') + '</tbody>';
      $('foot').textContent = 'Ranks are the model\'s claim, in implied-value order. Select a row for the protocol\'s figures, the model\'s arithmetic on it, and its farm plan.';
    } else {
      var live = sortRows(DATA.live.filter(matches), LIVE_COLS);
      $('count').textContent = live.length + ' of ' + DATA.live.length + ' live-token protocols';
      var lbody = live.map(function (r) {
        return '<tr>' +
          '<td class="name">' + esc(r.name) + (r.symbol ? '<span class="chip chip-live">' + esc(r.symbol) + '</span>' : '') + '</td>' +
          '<td class="cat">' + esc(r.category || 'Uncategorised') + '</td>' +
          chainsCell(r.chains) +
          '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
          pctCell(r.change_7d) +
          '<td class="num">' + fmtUsd(r.mcap_usd) + '</td></tr>';
      }).join('');
      grid.innerHTML = headHtml(LIVE_COLS) + '<tbody>' + (lbody || '<tr><td class="empty" colspan="6">No live-token protocol matches the filter.</td></tr>') + '</tbody>';
      $('foot').textContent = 'These protocols already record a token, so the radar never ranks them: it shows the market\'s own market cap, and their ratios are the peers the board\'s multiples are built from.';
    }
    bindGrid();
  }

  function bindGrid() {
    var ths = document.querySelectorAll('#grid th.sortable');
    Array.prototype.forEach.call(ths, function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-key');
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'category' || key === 'chains' ? 1 : -1; }
        render();
      });
    });
    if (state.tab !== 'pre') return;
    var trs = document.querySelectorAll('#grid tbody tr[data-slug]');
    Array.prototype.forEach.call(trs, function (tr) {
      var open = function () { openDetail(tr.getAttribute('data-slug')); };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
    });
  }

  /* ---- Detail drawer ---- */
  function breakdownRows(r) {
    var m = r.model;
    var lines = '';
    lines += '<div class="row"><span>TVL (snapshot)</span><span>' + fmtUsd(r.tvl_usd) + '</span></div>';
    lines += '<div class="row"><span>× category multiple (' + esc(r.category || 'global') + ', ' + m.category_peers + ' tokened peers)</span><span>×' + m.raw_multiple.toFixed(3) + '</span></div>';
    if (m.thin_peer_pull) lines += '<div class="row"><span class="note">Thin category: the multiple was pulled halfway to the global median before use.</span><span></span></div>';
    if (m.custody_haircut) lines += '<div class="row"><span>× custody / managed-asset haircut</span><span>×' + M.custody_haircut.toFixed(2) + '</span></div>';
    lines += '<div class="row"><span>× momentum (7d ' + fmtPct(m.momentum_pct) + ')</span><span>×' + m.momentum_factor.toFixed(3) + '</span></div>';
    lines += '<div class="row"><span>× track record (' + (r.age_days === null ? 'age unlisted, field median used' : fmtAge(r.age_days) + ' tracked') + ')</span><span>×' + m.record_factor.toFixed(3) + '</span></div>';
    lines += '<div class="row total"><span>Implied value</span><span>' + fmtUsd(r.implied_value_usd) + '</span></div>';
    lines += '<div class="row"><span class="note">Effective multiple after every adjustment: ×' + m.multiple.toFixed(3) + ' of TVL.</span><span></span></div>';
    return lines;
  }

  function openDetail(slug) {
    var r = null;
    DATA.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.selected = slug;
    var d = $('drawer');
    d.innerHTML =
      '<button type="button" class="close" id="d-close">Close ✕</button>' +
      '<p class="kicker">Rank #' + r.rank + ' of ' + DATA.rows.length + '</p>' +
      '<h3>' + esc(r.name) + (r.watchlist ? '<span class="chip">Watchlist</span>' : '') + '</h3>' +
      '<p class="d-sub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.slug) + ' · ' + esc(r.chains.join(', ') || 'no chain named') +
        ' · records no token in the snapshot</p>' +
      '<dl class="facts">' +
      '<div><dt>Implied value</dt><dd>' + fmtUsd(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + fmtUsd(r.tvl_usd) + '</dd></div>' +
      '<div><dt>TVL change, 7d</dt><dd>' + fmtPct(r.change_7d) + '</dd></div>' +
      '<div><dt>Tracked since</dt><dd>' + (r.listed_at || 'unlisted') + '</dd></div>' +
      '</dl>' +
      '<h4>The model on this protocol</h4><div class="breakdown">' + breakdownRows(r) + '</div>' +
      '<h4>Farm plan</h4><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') +
      '</ol>';
    d.hidden = false;
    $('scrim').hidden = false;
    $('d-close').addEventListener('click', closeDetail);
    if (window.history && history.replaceState) history.replaceState(null, '', '#p=' + encodeURIComponent(slug));
  }

  function closeDetail() {
    $('drawer').hidden = true;
    $('scrim').hidden = true;
    state.selected = null;
    if (window.history && history.replaceState) history.replaceState(null, '', ' ');
  }

  /* ---- Events ---- */
  $('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  $('f-category').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  $('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  $('f-tvl').addEventListener('change', function (e) { state.minTvl = Number(e.target.value); render(); });
  $('f-watch').addEventListener('change', function (e) { state.watch = e.target.checked; render(); });
  $('scrim').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDetail(); });
  $('tab-pre').addEventListener('click', function () { setTab('pre'); });
  $('tab-live').addEventListener('click', function () { setTab('live'); });
  function setTab(tab) {
    state.tab = tab;
    state.sort = tab === 'pre' ? 'rank' : 'mcap_usd';
    state.dir = tab === 'pre' ? 1 : -1;
    $('tab-pre').classList.toggle('is-on', tab === 'pre');
    $('tab-live').classList.toggle('is-on', tab === 'live');
    $('tab-pre').setAttribute('aria-selected', tab === 'pre' ? 'true' : 'false');
    $('tab-live').setAttribute('aria-selected', tab === 'live' ? 'true' : 'false');
    $('f-watch').disabled = tab !== 'pre';
    render();
  }

  render();

  /* Deep links for readers (and screenshots): #p=<slug> opens a protocol,
     #watch=1 starts on the watchlist, #cat=<category> starts filtered. */
  var hash = window.location.hash || '';
  var pm = /#p=([a-z0-9-]+)/.exec(hash);
  if (/watch=1/.test(hash)) { state.watch = true; $('f-watch').checked = true; render(); }
  var cm = /cat=([A-Za-z ]+)/.exec(hash);
  if (cm) {
    var catName = decodeURIComponent(cm[1]);
    if (cats.indexOf(catName) >= 0) { state.category = catName; $('f-category').value = catName; render(); }
  }
  if (pm) openDetail(pm[1]);
})();
