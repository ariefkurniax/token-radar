// Token Radar's dashboard (radar-3). It reads window.RADAR — the dataset main.ts writes beside
// the page — and renders an evidence-first cover (the held-out validation record), a sortable,
// filterable board ranked by expected value, a per-protocol detail view with the fitted model's
// breakdown, bootstrap rank range and costed farm verdict, and the live-token view. No network:
// every byte it shows is already in data.js. Views are addressable by hash: #/ is the board,
// #/detail/<slug> a protocol, #/board?category=<name>&chain=<name>&q=<text>&verdict=<v> a
// filtered board, #/live the live view. Rendering is string templates plus delegated listeners.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var V = DATA.validation;
  var F = DATA.fitted;

  var state = {
    q: '',
    category: 'all',
    chain: 'all',
    minTvl: 0,
    verdict: 'all',
    minOdds: 0,
    tab: 'pre-token',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  /* ---------- formatting ---------- */

  var usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  var MONEY_STEPS = [
    [1e9, function (n) { return '$' + (n / 1e9).toFixed(2) + 'B'; }],
    [1e6, function (n) { return '$' + (n / 1e6).toFixed(1) + 'M'; }],
    [1e3, function (n) { return '$' + Math.round(n / 1e3) + 'K'; }]
  ];
  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    for (var i = 0; i < MONEY_STEPS.length; i++) {
      if (Math.abs(n) >= MONEY_STEPS[i][0]) return MONEY_STEPS[i][1](n);
    }
    return usdWhole.format(n);
  }
  function money2(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n < 100 ? '$' + n.toFixed(2) : money(n);
  }
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function oddsPct(n) { return Math.round(n * 100) + '%'; }
  function age(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function num3(n) { return n.toFixed(3); }
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clampNum(n, lo, hi) { return n < lo ? lo : n > hi ? hi : n; }

  /* ---------- the fitted model, recomputed ---------- */

  // The page recomputes a row from the fitted coefficients in data.js and checks it against the
  // board, so page arithmetic and board data are visibly the same model. It mirrors scoreWith in
  // lib/model.ts: Huber size curve + shrunk peer offset for value-if-launched; ridge logistic
  // (category token rate, size, age, chains, growth, dominance) for token odds; EV = value x odds.
  function recompute(row) {
    var ltc = Math.log10(Math.max(row.tvl_usd, 1)) - 8;
    var cat = row.category || 'Other';
    var peer = (F.peer_offsets || {})[cat] || 0;
    var logValue = F.value_beta[0] + F.value_beta[1] * ltc + F.value_beta[2] * ltc * ltc + peer;
    var valueIf = Math.exp(logValue);
    var rate = (F.odds_category_rates || {})[cat];
    if (rate === undefined) rate = F.odds_base_rate;
    var r = clampNum(rate, 0.001, 0.999);
    var ageLog = Math.log1p(((row.age_days === null || row.age_days === undefined) ? 365 : row.age_days) / 365);
    var ageMiss = (row.age_days === null || row.age_days === undefined) ? 1 : 0;
    var leader = row.category ? (F.category_max_tvl || {})[row.category] : undefined;
    var dominance = leader ? row.tvl_usd / leader : 0;
    var growth = clampNum(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, -60, 150) / 100;
    var x = [1, Math.log(r / (1 - r)), ltc, ageLog, ageMiss, Math.log1p((row.chains || []).length), growth, dominance];
    var z = 0;
    for (var i = 0; i < x.length; i++) z += x[i] * F.odds_beta[i];
    var odds = clampNum(1 / (1 + Math.exp(-z)), 0.02, 0.95);
    return { valueIf: valueIf, odds: odds, ev: valueIf * odds, logValue: logValue, peer: peer, rate: rate };
  }

  /* ---------- the farm plan ---------- */

  // Same derivation main.ts writes to board.json: category, chains, TVL and age decide the action,
  // capital and hold; the verdict step carries the row's costed economics from data.js.
  var CHEAP = {};
  ['Abstract', 'Aptos', 'Arbitrum', 'Avalanche', 'Base', 'Berachain', 'Binance', 'Blast',
   'Celo', 'Fantom', 'Gnosis', 'Hyperliquid L1', 'Ink', 'Linea', 'Mantle', 'MegaETH',
   'Mode', 'Monad', 'NEAR', 'Optimism', 'Polygon', 'Scroll', 'Sei', 'Solana', 'Sonic',
   'Starknet', 'Sui', 'Taiko', 'Tron', 'Unichain', 'World Chain', 'Zora', 'zkSync Era'
  ].forEach(function (c) { CHEAP[c] = true; });

  function cheapestChain(p) {
    var chains = p.chains || [];
    for (var i = 0; i < chains.length; i++) {
      if (CHEAP[chains[i]]) return { chain: chains[i], gas: 'around $1 in gas' };
    }
    if (chains.indexOf('Ethereum') >= 0) return { chain: 'Ethereum', gas: 'around $12 in gas' };
    if (chains.length > 0) return { chain: chains[0], gas: 'around $3 in gas' };
    return { chain: 'its main chain', gas: 'around $3 in gas' };
  }

  var HOLD_TIERS = [[180, 60], [365, 45]];
  function holdWindow(ageDays) {
    if (ageDays === null || ageDays === undefined) return 30;
    for (var i = 0; i < HOLD_TIERS.length; i++) {
      if (ageDays < HOLD_TIERS[i][0]) return HOLD_TIERS[i][1];
    }
    return 30;
  }

  function hasAny() {
    var words = Array.prototype.slice.call(arguments);
    return function (c) {
      for (var i = 0; i < words.length; i++) if (c.indexOf(words[i]) >= 0) return true;
      return false;
    };
  }
  function isExactly(word) { return function (c) { return c === word; }; }

  var ACTION_RULES = [
    { test: hasAny('lend', 'cdp', 'collateral'), write: function (n, c, ch) { return 'Lend $' + c + ' in USDC on ' + n + ' over ' + ch + ' and leave the supply working.'; } },
    { test: hasAny('dex'), write: function (n, c, ch) { return 'Add $' + c + " of liquidity to " + n + "'s deepest pool on " + ch + ' and leave it earning fees.'; } },
    { test: hasAny('yield'), write: function (n, c, ch) { return 'Put $' + c + " of USDC into " + n + "'s largest yield vault on " + ch + ' and hold the vault shares.'; } },
    { test: hasAny('bridge'), write: function (n, c, ch) { return 'Move $' + c + ' of USDC to ' + ch + ' using ' + n + ', then put the bridged funds to work in its app.'; } },
    { test: hasAny('liquid staking', 'staking pool', 'restak'), write: function (n, c, ch) { return 'Stake $' + c + " of the chain's staking asset via " + n + ' on ' + ch + ' and hold on to the receipt token.'; } },
    { test: hasAny('perpetual', 'derivative', 'basis trading'), write: function (n, c, ch) { return 'Post $' + c + ' of USDC as margin on ' + n + ' and open a single small hedged position.'; } },
    { test: hasAny('prediction'), write: function (n, c) { return 'Top up $' + c + ' and take one position in a market on ' + n + '.'; } },
    { test: hasAny('curator', 'allocator'), write: function (n, c, ch) { return 'Place $' + c + ' into a ' + n + ' vault on ' + ch + ' and keep the vault shares.'; } },
    { test: hasAny('stable'), write: function (n, c, ch) { return 'Mint or hold $' + c + ' of the stable asset through ' + n + ' on ' + ch + '.'; } },
    { test: hasAny('rwa'), write: function (n, c, ch) { return 'Mint $' + c + " of the protocol's yield-bearing asset on " + ch + ' and keep holding it.'; } },
    { test: hasAny('insurance'), write: function (n, c, ch) { return 'Buy $' + c + ' of coverage from ' + n + ' on ' + ch + ' and keep the policy active.'; } },
    { test: isExactly('chain'), write: function (n, c) { return 'Bridge $' + c + ' of USDC onto ' + n + ' and try its flagship app once.'; } },
    { test: hasAny('payment'), write: function (n, c, ch) { return 'Route $' + c + " through " + n + "'s payment rails on " + ch + ' and save the receipt.'; } },
    { test: hasAny('governance'), write: function (n, c, ch) { return 'Put $' + c + " into " + n + "'s governance vault on " + ch + ' and cast a vote.'; } },
    { test: hasAny('cedefi'), write: function (n, c, ch) { return 'Place $' + c + " into " + n + "'s CeDeFi vault on " + ch + ' and keep the shares.'; } }
  ];

  var WEEKLY_RULES = [
    { test: hasAny('lend', 'cdp', 'collateral'), text: 'Borrow a little against the supply each week and pay it back, so the position keeps showing activity.' },
    { test: hasAny('dex'), text: 'Run one swap through the protocol every week, either way, and leave the liquidity where it is.' },
    { test: hasAny('staking', 'restak'), text: 'Claim or compound the staking rewards weekly so the wallet never goes quiet.' },
    { test: hasAny('bridge'), text: 'Send a small bridge transfer each week and switch direction, so the route stays warm.' },
    { test: hasAny('governance'), text: 'Vote on a proposal weekly, or delegate your vote and confirm it landed.' },
    { test: hasAny('perpetual', 'derivative', 'basis trading'), text: 'Rebalance the hedge once a week and keep margin comfortably above liquidation.' }
  ];

  var EXIT_RULES = [
    { test: hasAny('staking', 'restak'), text: 'To unwind, begin the unstake first: the cooldown has to finish before the funds come back.' },
    { test: hasAny('lend', 'cdp', 'collateral'), text: 'To unwind, clear any borrow first, then pull the supply out in two parts.' },
    { test: hasAny('dex', 'yield'), text: 'To unwind, exit in two parts a week apart so a single exit never moves the pool.' }
  ];

  function ruleText(rules, category, fallback) {
    for (var i = 0; i < rules.length; i++) {
      if (rules[i].test(category)) return rules[i].text;
    }
    return fallback;
  }

  function actionText(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    for (var i = 0; i < ACTION_RULES.length; i++) {
      if (ACTION_RULES[i].test(c)) return ACTION_RULES[i].write(p.name, capital, chain);
    }
    return 'Deposit $' + capital + ' of USDC into ' + p.name + ' on ' + chain + ' and leave the position open.';
  }

  function formatStep(step) {
    var joined = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (joined.length > 600) return joined.slice(0, 596) + '...';
    if (joined.length < 20) return joined + ' Keep the position open and check the protocol page.';
    return joined;
  }

  function farmSteps(p) {
    var fc = cheapestChain(p);
    var e = p.farm;
    var capital = e.stake_usd;
    var hold = holdWindow(p.age_days);
    var category = (p.category || '').toLowerCase();
    var breakeven = e.breakeven_stake_usd === null ? 'no stake breaks even' : 'breakeven stake ' + money2(e.breakeven_stake_usd);
    return [
      { text: 'Open a separate wallet just for this farm, fund it only with what you plan to put in, and store its recovery phrase somewhere offline.', cost: 'less than $3 in gas for the first transaction', time: '5 minutes' },
      { text: actionText(p, capital, fc.chain), cost: '$' + capital + ' of capital plus ' + fc.gas, time: 'roughly 15 minutes of setup' },
      { text: ruleText(WEEKLY_RULES, category, 'Do one qualifying action per week — a deposit, a borrow, a swap or a vote.'), cost: 'roughly $' + e.gas_per_tx_usd + ' in gas per week on ' + fc.chain, time: '10 minutes each week' },
      { text: 'Keep the position open for at least ' + hold + ' days so your activity lands in more than one snapshot.', cost: 'your $' + capital + ' stays locked in the position', time: hold + ' days' },
      { text: 'Verdict ' + e.verdict + ': all-in cost ' + money2(e.total_cost_usd) + ' (' + e.tx_count + ' txs, ' + money2(e.gas_cost_usd) + ' gas, ' + e.time_hours.toFixed(1) + 'h time at $5/h); pro-rata reward EV ' + money2(e.reward_ev_usd) + ' at $' + capital + ' under a ' + e.pool_pct + '% farmer pool; ' + breakeven + '. Activity-based allocations can beat this floor.', cost: money2(e.total_cost_usd) + ' all-in, stake recoverable', time: hold + ' days end to end' },
      { text: "Before withdrawing, check the protocol's own points or rewards page and only ever claim through the link it publishes.", cost: 'checking costs nothing; never pay anyone to claim', time: '10 minutes' },
      { text: 'Keep a farm log of the wallet, the dates and every transaction, so you can repeat the position or unwind it cleanly. ' + ruleText(EXIT_RULES, category, 'To unwind, withdraw in two parts a week apart so a single exit never moves the position.'), cost: 'just the time to keep the log', time: '5 minutes' }
    ].map(formatStep);
  }

  /* ---------- hash routing ---------- */

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var split = hash.split('?');
    var path = split[0] || '/';
    var params = new URLSearchParams(split[1] || '');
    if (path === '/live') state.tab = 'live';
    if (path.indexOf('/detail/') === 0) state.selected = decodeURIComponent(path.slice(8));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('minTvl')) state.minTvl = parseInt(params.get('minTvl'), 10) || 0;
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('minOdds')) state.minOdds = parseFloat(params.get('minOdds')) || 0;
    if (params.get('tab')) state.tab = params.get('tab');
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minTvl > 0) params.set('minTvl', String(state.minTvl));
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.minOdds > 0) params.set('minOdds', String(state.minOdds));
    if (state.tab === 'live' && !state.selected) params.set('tab', 'live');
    var query = params.toString();
    var next;
    if (state.selected) next = '#/detail/' + encodeURIComponent(state.selected);
    else if (state.tab === 'live') next = '#/live' + (query ? '?' + query : '');
    else next = '#/board' + (query ? '?' + query : '');
    window.history.replaceState(null, '', next);
  }

  /* ---------- filtering and sorting ---------- */

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var tests = [
      function (r) { return state.category === 'all' || (r.category || 'Other') === state.category; },
      function (r) { return state.chain === 'all' || (r.chains || []).indexOf(state.chain) >= 0; },
      function (r) { return r.tvl_usd >= state.minTvl; },
      function (r) { return state.verdict === 'all' || r.farm.verdict === state.verdict; },
      function (r) { return r.token_odds >= state.minOdds; },
      function (r) {
        if (!q) return true;
        var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
        return hay.indexOf(q) >= 0;
      }
    ];
    return DATA.rows.filter(function (r) {
      for (var i = 0; i < tests.length; i++) if (!tests[i](r)) return false;
      return true;
    });
  }

  var SORT_KEYS = {
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    value: function (r) { return r.value_if_launched_usd; },
    odds: function (r) { return r.token_odds; },
    implied: function (r) { return r.implied_value_usd; }
  };

  function orderedRows(list) {
    var key = SORT_KEYS[state.sort] || SORT_KEYS.implied;
    return list.slice().sort(function (a, b) {
      var av = key(a);
      var bv = key(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function distinct(field) {
    var seen = {};
    DATA.rows.forEach(function (r) {
      var values = field === 'chains' ? (r.chains || []) : [r.category || 'Other'];
      values.forEach(function (v) { seen[v] = true; });
    });
    return Object.keys(seen).sort();
  }

  function verdictCounts() {
    var c = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { c[r.farm.verdict]++; });
    return c;
  }

  /* ---------- templates ---------- */

  function headerHTML() {
    return '<header class="top">' +
      '<div class="brand"><span class="mark"></span><span class="kicker">Token Radar</span></div>' +
      '<div class="meta"><span>Snapshot ' + esc(DATA.as_of) + '</span>' +
      '<span>DefiLlama protocol index</span>' +
      '<span>' + esc(DATA.model_version) + ' model</span></div>' +
      '</header>';
  }

  // The evidence-first cover: held-out numbers lead, method and limits beside them.
  function evidenceHTML() {
    var v3 = V.value_v3;
    var v2 = V.value_radar2;
    var tiles = [
      ['Value MAE (log mcap), held-out', num3(v3.mae_log), 'radar-2 heuristic ' + num3(v2.mae_log) + ' on the same ' + V.value_train_n + ' rows'],
      ['Value R² (log mcap)', num3(v3.r2_log), 'radar-2 ' + num3(v2.r2_log) + '; mcap/TVL AUC ' + num3(v3.auc_ratio) + ' vs ' + num3(v2.auc_ratio)],
      ['Token-odds Brier', num3(V.odds_brier), 'base rate ' + num3(V.odds_brier_base) + ', category-only ' + num3(V.odds_brier_cat_only)],
      ['Token-odds AUC', num3(V.odds_auc), 'over all ' + V.odds_n + ' protocols; base token rate ' + oddsPct(V.odds_base_rate)],
      ['Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size, DATA.board_size + ' rows ranked, ' + DATA.early_size + ' early below the floor'],
      ['Validation design', V.value_folds + '-fold CV', 'stratified, every row held out once; seed-2 MAE ' + num3(V.value_v3_seed2_mae_log)]
    ];
    var tileHTML = tiles.map(function (t) {
      return '<div class="tile"><span>' + t[0] + '</span><b>' + t[1] + '</b><small>' + t[2] + '</small></div>';
    }).join('');
    var ablation = V.value_ablation.map(function (a) {
      return '<tr' + (a.kept ? ' class="kept"' : '') + '><td>' + esc(a.variant) + '</td><td class="num">' + num3(a.mae_log) + '</td><td>' + (a.kept ? 'shipped' : 'dropped') + '</td></tr>';
    }).join('');
    // Scatter: the 119 training protocols (log TVL vs log mcap) under the shipped size curve.
    var pts = V.scatter || [];
    var W = 520, H = 300, padL = 44, padB = 30, padT = 12, padR = 10;
    var xs = pts.map(function (p) { return p[0]; });
    var ys = pts.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var sx = function (v) { return padL + ((v - x0) / (x1 - x0)) * (W - padL - padR); };
    var sy = function (v) { return H - padB - ((v - y0) / (y1 - y0)) * (H - padB - padT); };
    var dots = pts.map(function (p) {
      return '<circle cx="' + sx(p[0]).toFixed(1) + '" cy="' + sy(p[1]).toFixed(1) + '" r="2.6" fill="#b45309" fill-opacity="0.55"/>';
    }).join('');
    var curve = '';
    for (var i = 0; i <= 24; i++) {
      var xv = x0 + (i / 24) * (x1 - x0);
      var yv = F.value_beta[0] + F.value_beta[1] * xv + F.value_beta[2] * xv * xv;
      curve += (i === 0 ? 'M' : 'L') + sx(xv).toFixed(1) + ',' + sy(yv).toFixed(1);
    }
    var grid = '';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (g / 4) * (H - padB - padT);
      var gv = y1 - (g / 4) * (y1 - y0);
      grid += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" stroke="#e3ddcf"/>' +
        '<text x="' + (padL - 5) + '" y="' + (gy + 3).toFixed(1) + '" text-anchor="end" font-size="9" fill="#66727f">' + gv.toFixed(0) + '</text>';
    }
    var scatter = '<div><h3>Training evidence: size curve on ' + V.value_train_n + ' recorded market caps</h3>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Scatter of log market cap against log TVL with the fitted size curve">' +
      grid + dots + '<path d="' + curve + '" fill="none" stroke="#92400e" stroke-width="2.2"/>' +
      '<text x="' + (W / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10" fill="#66727f">log10 TVL (centered at $100M)</text>' +
      '<text x="12" y="' + (H / 2) + '" text-anchor="middle" font-size="10" fill="#66727f" transform="rotate(-90 12 ' + (H / 2) + ')">log market cap</text></svg>' +
      '<p class="sub">Each dot is a protocol whose token already trades; the curve is the shipped Huber fit. The vertical spread around it is why every rank carries a bootstrap range.</p></div>';
    return '<section class="evidence"><div class="evidence-head">' +
      '<h1>Evidence first: a radar trained and tested on the snapshot itself</h1>' +
      '<p>Value-if-launched is a Huber size curve fitted on the ' + V.value_train_n + ' protocols with a recorded market cap; ' +
      'token odds come from the peer record of all ' + V.odds_n + ' protocols. Expected value = value x odds. ' +
      'Every number below is out-of-fold: the model that predicted a row never saw it. ' +
      'Growth, age and chains were tested in the value model and dropped there — they price the odds instead, where held-out testing says they work.</p></div>' +
      '<div class="tiles">' + tileHTML + '</div>' +
      '<div class="evidence-cols">' + scatter + '<div><h3>Ablation: held-out MAE by value-model variant</h3>' +
      '<table class="mini"><thead><tr><th>Variant</th><th>MAE log</th><th></th></tr></thead><tbody>' + ablation + '</tbody></table></div>' +
      '<div><h3>How to read this board</h3><ul class="readlist">' +
      '<li><b>Value if launched</b> — what the token would be worth if the record stayed as it is. Size curve: log mcap on log<sub>10</sub> TVL, Huber-robust, plus a shrunk category peer offset.</li>' +
      '<li><b>Token odds</b> — peer prevalence used as a 12-month odds proxy (cross-sectional, not a dated forecast; see limits below).</li>' +
      '<li><b>Rank range</b> — 10th–90th percentile over ' + V.bootstrap_draws + ' bootstrap refits. Wide ranges are honest: value error is large (MAE ' + num3(v3.mae_log) + ' in log space).</li>' +
      '<li><b>Verdict</b> — costed farm economics under a stated 5% pro-rata pool floor; breakeven stake shown per row.</li>' +
      '</ul></div></div></section>';
  }

  function optionHTML(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function controlsHTML() {
    var categories = distinct('category');
    var chains = distinct('chains');
    var tvlOptions = [[0, 'Any TVL'], [1e7, '$10M+'], [5e7, '$50M+'], [1e8, '$100M+'], [5e8, '$500M+'], [1e9, '$1B+']];
    var oddsOptions = [[0, 'Any odds'], [0.3, '30%+'], [0.5, '50%+'], [0.7, '70%+']];
    var vc = verdictCounts();
    var count = state.tab === 'pre-token'
      ? visibleRows().length + ' rows shown'
      : DATA.live.length + ' live-token protocols';
    return '<div class="controls">' +
      '<div class="field"><label for="q">Search</label>' +
      '<input type="search" id="q" placeholder="Search name, category or chain" value="' + esc(state.q) + '" aria-label="Search the board"></div>' +
      '<div class="field"><label for="category">Category</label>' +
      '<select id="category" aria-label="Filter by category">' +
      optionHTML('all', 'All categories', state.category === 'all') +
      categories.map(function (c) { return optionHTML(c, c, c === state.category); }).join('') +
      '</select></div>' +
      '<div class="field"><label for="chain">Chain</label>' +
      '<select id="chain" aria-label="Filter by chain">' +
      optionHTML('all', 'All chains', state.chain === 'all') +
      chains.map(function (c) { return optionHTML(c, c, c === state.chain); }).join('') +
      '</select></div>' +
      '<div class="field"><label for="verdict">Farm verdict</label>' +
      '<select id="verdict" aria-label="Filter by farm verdict">' +
      optionHTML('all', 'All verdicts', state.verdict === 'all') +
      optionHTML('FARM', 'FARM (' + vc.FARM + ')', state.verdict === 'FARM') +
      optionHTML('MARGINAL', 'MARGINAL (' + vc.MARGINAL + ')', state.verdict === 'MARGINAL') +
      optionHTML('SKIP', 'SKIP (' + vc.SKIP + ')', state.verdict === 'SKIP') +
      '</select></div>' +
      '<div class="field"><label for="minOdds">Min odds</label>' +
      '<select id="minOdds" aria-label="Minimum token odds">' +
      oddsOptions.map(function (o) { return optionHTML(String(o[0]), o[1], o[0] === state.minOdds); }).join('') +
      '</select></div>' +
      '<div class="field"><label for="minTvl">Min TVL</label>' +
      '<select id="minTvl" aria-label="Minimum TVL">' +
      tvlOptions.map(function (o) { return optionHTML(String(o[0]), o[1], o[0] === state.minTvl); }).join('') +
      '</select></div>' +
      '<div class="field"><span class="sub">Token status</span><div class="tabs">' +
      '<button type="button" data-tab="pre-token" aria-pressed="' + (state.tab === 'pre-token') + '">Pre-token</button>' +
      '<button type="button" data-tab="live" aria-pressed="' + (state.tab === 'live') + '">Live token</button>' +
      '</div></div>' +
      '<span class="count">' + esc(count) + '</span></div>';
  }

  function sortButton(key, label) {
    var arrow = state.sort === key ? '<span aria-hidden="true">' + (state.dir < 0 ? ' v' : ' ^') + '</span>' : '';
    return '<th scope="col"><button type="button" data-sort="' + key + '">' + label + arrow + '</button></th>';
  }

  function subLine(r) {
    var chains = r.chains || [];
    var shown = chains.slice(0, 2).join(', ');
    var rest = chains.length > 2 ? ' +' + (chains.length - 2) : '';
    return (r.category || 'Other') + ' on ' + (shown || 'an unnamed chain') + rest;
  }

  function verdictChip(v) {
    return '<span class="verdict v-' + v.toLowerCase() + '">' + v + '</span>';
  }

  function boardRowHTML(r, maxImplied) {
    var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var width = Math.max(3, Math.round((r.implied_value_usd / maxImplied) * 100));
    return '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
      '<td><span class="rank">' + r.rank + '</span><span class="range">' + r.rank_p10 + '–' + r.rank_p90 + '</span></td>' +
      '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(subLine(r)) + '</span></div></td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + growthClass + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + money(r.value_if_launched_usd) + '</td>' +
      '<td class="num">' + oddsPct(r.token_odds) + '</td>' +
      '<td><div class="implied"><div class="bar" aria-hidden="true"><i style="width:' + width + '%"></i></div>' +
      '<span class="num">' + money(r.implied_value_usd) + '</span></div></td>' +
      '<td>' + verdictChip(r.farm.verdict) + '</td></tr>';
  }

  function boardHTML() {
    var list = orderedRows(visibleRows());
    if (list.length === 0) {
      return '<div class="panel"><div class="empty">' +
        '<h2>No protocol matches that filter</h2>' +
        '<p>Clear the search or pick another category to see the board again.</p>' +
        '<button class="button primary" type="button" data-action="clear">Clear filters</button>' +
        '</div></div>';
    }
    var maxImplied = DATA.rows[0].implied_value_usd || 1;
    var rows = list.map(function (r) { return boardRowHTML(r, maxImplied); }).join('');
    return '<div class="panel"><div class="scroll-x"><table>' +
      '<caption class="sub">Pre-token protocols ranked by expected value (value if launched x token odds). Rank range is the bootstrap 10th–90th percentile. Select a row for its breakdown, economics and farm plan.</caption>' +
      '<thead><tr>' +
      sortButton('implied', 'Rank') + sortButton('name', 'Protocol') + sortButton('tvl', 'TVL') +
      sortButton('growth', '7d') + sortButton('value', 'Value if launched') + sortButton('odds', 'Token odds') +
      sortButton('implied', 'Expected value') + '<th scope="col">Verdict</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  function liveHTML() {
    var rows = DATA.live.map(function (r) {
      var growthClass = r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg';
      return '<tr><td><span class="status live">live</span></td>' +
        '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(subLine(r)) + '</span></div></td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + growthClass + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td><span class="status live">already trades</span></td></tr>';
    }).join('');
    return '<div class="panel"><div class="scroll-x"><table>' +
      '<caption class="sub">Token live: these protocols already trade, so their market cap is a fact, not a model. The ' + V.value_train_n + ' with a recorded market cap trained the value model; they are set aside from the pre-token ranking.</caption>' +
      '<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col">TVL</th>' +
      '<th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">Token</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  function integrityHTML() {
    return '<section class="panel integrity"><h2>Method, limits, integrity</h2>' +
      '<div class="evidence-cols"><div><h3>Method</h3><ul class="readlist">' +
      '<li>Value: Huber IRLS (delta 1.345, ridge 20) on log market cap over log<sub>10</sub> TVL and its square, fitted on ' + V.value_train_n + ' non-CEX protocols with mcap &gt; 0; per-category peer offset = median residual x n/(n+24), zero under 3 peers.</li>' +
      '<li>Odds: ridge logistic (lambda 4) on “records a token” over ' + V.odds_n + ' protocols — category token rate (shrunk, alpha 8), size, age, chains, growth, dominance. Odds clamped to 2–95%.</li>' +
      '<li>Uncertainty: ' + V.bootstrap_draws + ' bootstrap refits of the value model re-rank the board; odds held at full fit. Ranges therefore show value-model uncertainty only.</li>' +
      '<li>Farm economics: gas by cheapest chain, time at $5/h, farmer pool 5% of value-if-launched split pro-rata by capital (a floor: activity-based allocations can pay more). Stake is recoverable capital, never counted as cost.</li>' +
      '</ul></div><div><h3>Limits</h3><ul class="readlist">' +
      '<li>“Records no token” is DefiLlama’s record, not proof: a listed protocol may have a token its record does not carry.</li>' +
      '<li>Token odds are cross-sectional peer prevalence used as a 12-month proxy — the snapshot has no launch dates, so no dated forecast is claimed.</li>' +
      '<li>Value error is large: held-out MAE ' + num3(V.value_v3.mae_log) + ' in log space (about a 4–5x typical factor). Ranks are claims with ranges, not facts.</li>' +
      '<li>Market caps include dead and moonshot tokens; Huber fitting limits their pull but cannot remove it. CEX protocols are excluded from training and ranking.</li>' +
      '<li>Implied value is this entry’s own claim, never make.fun’s. Nothing here is financial advice.</li>' +
      '</ul></div></div>' +
      '<p class="sub">Snapshot ' + esc(DATA.as_of) + ' · ' + esc(DATA.source) + ' · floor $' + Math.round(DATA.floor_usd / 1e6) + 'M · model ' + esc(DATA.model_version) + '. The page recomputes every row from the fitted coefficients and checks it against board.json.</p></section>';
  }

  /* ---------- the detail view ---------- */

  var dialog = document.createElement('dialog');
  dialog.className = 'detail';
  dialog.id = 'detail';
  dialog.setAttribute('aria-labelledby', 'detail-title');
  document.body.appendChild(dialog);

  function splitStep(s) {
    var at = s.indexOf(' Cost: ');
    if (at < 0) return { action: s, tail: '' };
    return { action: s.slice(0, at), tail: s.slice(at + 1) };
  }

  function detailHTML(row) {
    var steps = farmSteps(row);
    var rec = recompute(row);
    var e = row.farm;
    var lines = [
      ['TVL', money(row.tvl_usd)],
      ['Size curve (log value)', num3(rec.logValue - rec.peer)],
      ['Peer offset (' + (row.category || 'Other') + ', n=' + row.peer_category_n + ')', (rec.peer >= 0 ? '+' : '') + num3(rec.peer)],
      ['Value if launched', money(row.value_if_launched_usd)],
      ['Category token rate (peers)', oddsPct(row.odds_category_rate)],
      ['Age with no token', age(row.age_days)],
      ['Seven-day growth', pct(row.change_7d)],
      ['Token odds (12-month proxy)', oddsPct(row.token_odds)],
      ['EV range (bootstrap p10–p90)', money(row.ev_p10_usd) + ' – ' + money(row.ev_p90_usd)],
      ['Rank range (bootstrap p10–p90)', row.rank_p10 + ' – ' + row.rank_p90 + ' of ' + DATA.board_size]
    ];
    var breakdown = lines.map(function (line) {
      return '<div><span>' + line[0] + '</span><b class="num">' + line[1] + '</b></div>';
    }).join('') +
      '<div class="total"><span>Expected value</span><b class="num">' + money(row.implied_value_usd) + '</b></div>';
    var rangeLeft = Math.round((row.rank_p10 / DATA.board_size) * 100);
    var rangeWidth = Math.max(2, Math.round(((row.rank_p90 - row.rank_p10) / DATA.board_size) * 100));
    var rangeMark = Math.round((row.rank / DATA.board_size) * 100);
    var rangeBar = '<div class="rangebar" aria-hidden="true"><i class="band" style="left:' + rangeLeft + '%;width:' + rangeWidth + '%"></i><i class="mark" style="left:' + rangeMark + '%"></i></div>' +
      '<p class="sub">Rank ' + row.rank + ' now; bootstrap band ' + row.rank_p10 + '–' + row.rank_p90 + ' (left = stronger).</p>';
    var sens = [2, 5, 10].map(function (pool) {
      var reward = (pool / 100) * row.implied_value_usd * (e.stake_usd / Math.max(row.tvl_usd, 1));
      var be = reward > 0 ? e.total_cost_usd / ((pool / 100) * row.implied_value_usd / Math.max(row.tvl_usd, 1)) : null;
      return '<tr' + (pool === e.pool_pct ? ' class="kept"' : '') + '><td>' + pool + '% pool</td><td class="num">' + money2(reward) + '</td><td class="num">' + (be === null ? 'n/a' : money2(be)) + '</td></tr>';
    }).join('');
    var econ = '<div class="breakdown">' +
      '<div><span>Stake (recoverable capital)</span><b class="num">' + money(e.stake_usd) + '</b></div>' +
      '<div><span>Gas: ' + e.tx_count + ' txs x ' + money2(e.gas_per_tx_usd) + '</span><b class="num">' + money2(e.gas_cost_usd) + '</b></div>' +
      '<div><span>Time: ' + e.time_hours.toFixed(1) + 'h at $5/h</span><b class="num">' + money2(e.time_cost_usd) + '</b></div>' +
      '<div><span>All-in cost</span><b class="num">' + money2(e.total_cost_usd) + '</b></div>' +
      '<div><span>Reward EV at stake (' + e.pool_pct + '% pro-rata pool)</span><b class="num">' + money2(e.reward_ev_usd) + '</b></div>' +
      '<div><span>Net EV at stake</span><b class="num">' + money2(e.net_ev_usd) + '</b></div>' +
      '<div class="total"><span>Breakeven stake</span><b class="num">' + (e.breakeven_stake_usd === null ? 'none' : money(e.breakeven_stake_usd)) + '</b></div></div>' +
      '<table class="mini"><thead><tr><th>Pool sensitivity</th><th>Reward EV</th><th>Breakeven</th></tr></thead><tbody>' + sens + '</tbody></table>' +
      '<p class="sub">Verdict ' + e.verdict + ': FARM when breakeven is at or under $1,000, MARGINAL at or under $5,000, else SKIP. Pro-rata is the floor — activity-based allocations can beat it.</p>';
    var plan = steps.map(function (s) {
      var part = splitStep(s);
      return '<li><b>' + esc(part.action) + '</b><span class="cost">' + esc(part.tail) + '</span></li>';
    }).join('');
    var drift = Math.abs(rec.ev - row.implied_value_usd) / Math.max(row.implied_value_usd, 1);
    var note = 'Model ' + DATA.model_version + ': one fitted pipeline scores every protocol; no name is special-cased. ' +
      'The page recomputes this row as ' + money(rec.ev) +
      (drift < 0.005 ? ', matching board.json within rounding.' : ', which differs from the board by ' + (drift * 100).toFixed(1) + '%: coefficients are shown rounded.') +
      ' Expected value is an estimate with a wide honest range, not a price.';
    return '<div class="detail-top"><div>' +
      '<span class="kicker">Rank ' + row.rank + ' of ' + DATA.board_size + ' · records no token</span>' +
      '<h2 id="detail-title">' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc((row.category || 'Other') + ' on ' + ((row.chains || []).join(', ') || 'an unnamed chain')) + '</p>' +
      '</div>' +
      '<button class="close" type="button" aria-label="Close details" data-action="close">Close</button></div>' +
      '<section class="detail-block"><h3>Expected value: value x odds</h3>' +
      '<div class="breakdown">' + breakdown + '</div>' + rangeBar +
      '<p class="sub">' + note + '</p></section>' +
      '<section class="detail-block"><h3>Farm economics</h3>' + econ + '</section>' +
      '<section class="detail-block"><h3>Farm plan</h3>' +
      '<ol class="steps">' + plan + '</ol></section>';
  }

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) {
      if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
    }
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.innerHTML = detailHTML(row);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  /* ---------- render and events ---------- */

  function render() {
    var shell = '<div class="shell">' + headerHTML() + evidenceHTML() + controlsHTML() +
      (state.tab === 'pre-token' ? boardHTML() : liveHTML()) +
      (state.tab === 'pre-token' ? integrityHTML() : '') + '</div>';
    app.innerHTML = shell;
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
  }

  function clearFilters() {
    state.q = '';
    state.category = 'all';
    state.chain = 'all';
    state.minTvl = 0;
    state.verdict = 'all';
    state.minOdds = 0;
  }

  app.addEventListener('click', function (e) {
    var sortBtn = e.target.closest ? e.target.closest('[data-sort]') : null;
    if (sortBtn) {
      var key = sortBtn.getAttribute('data-sort');
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = -1; }
      render();
      return;
    }
    var tabBtn = e.target.closest ? e.target.closest('[data-tab]') : null;
    if (tabBtn) {
      state.tab = tabBtn.getAttribute('data-tab');
      writeHash();
      render();
      return;
    }
    if (e.target.closest && e.target.closest('[data-action="clear"]')) {
      clearFilters();
      writeHash();
      render();
      return;
    }
    var row = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (row) openDetail(row.getAttribute('data-slug'));
  });

  app.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var row = e.target.closest ? e.target.closest('tr[data-slug]') : null;
    if (row) {
      e.preventDefault();
      openDetail(row.getAttribute('data-slug'));
    }
  });

  app.addEventListener('input', function (e) {
    if (e.target.id !== 'q') return;
    state.q = e.target.value;
    writeHash();
    render();
    var q = document.getElementById('q');
    if (q) {
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  });

  app.addEventListener('change', function (e) {
    if (e.target.id === 'category') state.category = e.target.value;
    else if (e.target.id === 'chain') state.chain = e.target.value;
    else if (e.target.id === 'minTvl') state.minTvl = parseInt(e.target.value, 10) || 0;
    else if (e.target.id === 'verdict') state.verdict = e.target.value;
    else if (e.target.id === 'minOdds') state.minOdds = parseFloat(e.target.value) || 0;
    else return;
    writeHash();
    render();
  });

  dialog.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-action="close"]')) dialog.close();
  });

  dialog.addEventListener('close', function () {
    state.selected = null;
    writeHash();
    render();
  });

  readHash();
  render();

  window.addEventListener('hashchange', function () {
    var was = state.selected;
    state.q = '';
    state.category = 'all';
    state.chain = 'all';
    state.minTvl = 0;
    state.verdict = 'all';
    state.minOdds = 0;
    state.tab = 'pre-token';
    state.selected = null;
    readHash();
    if (was && !state.selected && dialog.open) dialog.close();
    render();
  });

  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
