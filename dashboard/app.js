// Token Radar's dashboard. It reads window.RADAR — the dataset main.ts writes beside the page —
// and renders the ranked board, a filterable table, a per-protocol detail view carrying the model's
// own breakdown and the protocol's farm plan, and the live-token view. No network: every byte it
// shows is already in data.js. Views are addressable by hash: #/ is the board, #/detail/<slug> a
// protocol, #/board?category=<name>&chain=<name>&q=<text>&minTvl=<usd> a filtered board, #/live
// the live view. Rendering is string templates plus one delegated listener per event kind.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');

  var state = {
    q: '',
    category: 'all',
    chain: 'all',
    minTvl: 0,
    tab: 'pre-token',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  /* ---------- formatting ---------- */

  var usdWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  /** Compact dollars: $1.23B, $45.6M, $789K, or the whole amount below a thousand. */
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

  /** A percentage with its sign, or n/a when the snapshot carries none. */
  function pct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }

  /** An age in days as years past one year, days below it, or unknown. */
  function age(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  /** A multiplier with two decimals and its x. */
  function mult(n) { return n.toFixed(2) + 'x'; }

  /** Escape text for an HTML body or attribute: protocol names are outside data. */
  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function clampNum(n, lo, hi) { return n < lo ? lo : n > hi ? hi : n; }

  /* ---------- the model, recomputed ---------- */

  // The page recomputes a row from the snapshot figures and checks the number board.json carries,
  // so the page's arithmetic and the board's data are visibly the same. It mirrors scoreProtocol
  // in lib/model.ts: base TVL x 0.25, asymmetric growth, a maturity curve with diminishing returns,
  // chain diversity, and category-relative dominance — multiplied in the same order.
  function recompute(row) {
    var m = DATA.model;
    var growth = clampNum(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, m.growth_floor, m.growth_cap);
    var growthMult = 1 + (growth / 100) * (growth < 0 ? m.growth_weight_down : m.growth_weight_up);
    var years = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + Math.sqrt(clampNum(years, 0, m.maturity_days) / m.maturity_days) * m.maturity_range;
    var chainMult = 1 + clampNum((row.chains || []).length - 1, 0, m.chain_cap) * m.chain_step;
    var leader = row.category ? (DATA.category_max_tvl || {})[row.category] : undefined;
    var dominance = !leader ? 1 : m.dominance_floor + (row.tvl_usd / leader) * m.dominance_range;
    return Math.max(1, Math.round(row.tvl_usd * m.base_multiple * growthMult * maturity * chainMult * dominance));
  }

  /* ---------- the farm plan ---------- */

  // The farm plan is the same derivation main.ts writes to board.json: category, chains, TVL and
  // age decide the action, the capital, the hold and every cost and time. No name is special-cased.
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

  var STAKE_TIERS = [[5e9, 250], [1e9, 150], [1e8, 100]];
  function stakeSize(p) {
    for (var i = 0; i < STAKE_TIERS.length; i++) {
      if (p.tvl_usd >= STAKE_TIERS[i][0]) return STAKE_TIERS[i][1];
    }
    return 50;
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
    var capital = stakeSize(p);
    var hold = holdWindow(p.age_days);
    var category = (p.category || '').toLowerCase();
    return [
      { text: 'Open a separate wallet just for this farm, fund it only with what you plan to put in, and store its recovery phrase somewhere offline.', cost: 'less than $3 in gas for the first transaction', time: '5 minutes' },
      { text: actionText(p, capital, fc.chain), cost: '$' + capital + ' of capital plus ' + fc.gas, time: 'roughly 15 minutes of setup' },
      { text: ruleText(WEEKLY_RULES, category, 'Do one qualifying action per week — a deposit, a borrow, a swap or a vote.'), cost: 'roughly $2 in gas per week', time: '10 minutes each week' },
      { text: 'Keep the position open for at least ' + hold + ' days so your activity lands in more than one snapshot.', cost: 'your $' + capital + ' stays locked in the position', time: hold + ' days' },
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
    if (params.get('tab')) state.tab = params.get('tab');
  }

  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.minTvl > 0) params.set('minTvl', String(state.minTvl));
    if (state.tab === 'live' && !state.selected) params.set('tab', 'live');
    var query = params.toString();
    var next;
    if (state.selected) next = '#/detail/' + encodeURIComponent(state.selected);
    else if (state.tab === 'live') next = '#/live' + (query ? '?' + query : '');
    else next = '#/board' + (query ? '?' + query : '');
    window.history.replaceState(null, '', next);
  }

  /* ---------- filtering and sorting ---------- */

  /** One predicate per active filter: a row shows only when every one passes. */
  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var tests = [
      function (r) { return state.category === 'all' || (r.category || 'Other') === state.category; },
      function (r) { return state.chain === 'all' || (r.chains || []).indexOf(state.chain) >= 0; },
      function (r) { return r.tvl_usd >= state.minTvl; },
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

  /** The sort keys and the value each one orders by. */
  var SORT_KEYS = {
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    age: function (r) { return r.age_days === null ? Infinity : r.age_days; },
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

  /** The distinct values of a field across the board, sorted, for the filter menus. */
  function distinct(field) {
    var seen = {};
    DATA.rows.forEach(function (r) {
      var values = field === 'chains' ? (r.chains || []) : [r.category || 'Other'];
      values.forEach(function (v) { seen[v] = true; });
    });
    return Object.keys(seen).sort();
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

  function ledeHTML() {
    var facts = [
      ['Watchlist covered', DATA.watchlist_size + ' / ' + DATA.watchlist_size],
      ['Pre-token rows scored', String(DATA.board_size)],
      ['Early rows below the floor', String(DATA.early_size)],
      ['Live-token protocols set aside', String(DATA.live_size)]
    ];
    var stats = facts.map(function (f) {
      return '<div class="stat"><span>' + f[0] + '</span><b>' + f[1] + '</b></div>';
    }).join('');
    return '<section class="lede"><div>' +
      '<h1>' + DATA.watchlist_size + ' watchlist protocols, ranked by implied value</h1>' +
      '<p>The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) +
      'M of TVL and no token on record. The early radar adds ' + DATA.early_size +
      ' pre-token protocols below that floor, ranked by the same model. Implied value is a model, not a promise.</p>' +
      '</div><div class="stats">' + stats + '</div></section>';
  }

  function optionHTML(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function controlsHTML() {
    var categories = distinct('category');
    var chains = distinct('chains');
    var tvlOptions = [[0, 'Any TVL'], [1e7, '$10M+'], [5e7, '$50M+'], [1e8, '$100M+'], [5e8, '$500M+'], [1e9, '$1B+']];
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

  /** A protocol's sub-line: its category and its first chains, with a count for the rest. */
  function subLine(r) {
    var chains = r.chains || [];
    var shown = chains.slice(0, 2).join(', ');
    var rest = chains.length > 2 ? ' +' + (chains.length - 2) : '';
    return (r.category || 'Other') + ' on ' + (shown || 'an unnamed chain') + rest;
  }

  function boardRowHTML(r, maxImplied) {
    var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var width = Math.max(3, Math.round((r.implied_value_usd / maxImplied) * 100));
    return '<tr data-slug="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
      '<td><span class="rank">' + r.rank + '</span></td>' +
      '<td><div class="name"><b>' + esc(r.name) + '</b><span class="sub">' + esc(subLine(r)) + '</span></div></td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num ' + growthClass + '">' + pct(r.change_7d) + '</td>' +
      '<td class="num">' + age(r.age_days) + '</td>' +
      '<td><div class="implied"><div class="bar" aria-hidden="true"><i style="width:' + width + '%"></i></div>' +
      '<span class="num">' + money(r.implied_value_usd) + '</span></div></td>' +
      '<td><span class="status">no token</span></td></tr>';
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
      '<caption class="sub">Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.</caption>' +
      '<thead><tr>' +
      sortButton('implied', 'Rank') + sortButton('name', 'Protocol') + sortButton('tvl', 'TVL') +
      sortButton('growth', '7d') + sortButton('age', 'Age') + sortButton('implied', 'Implied value') +
      '<th scope="col">Token</th></tr></thead>' +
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
      '<caption class="sub">Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.</caption>' +
      '<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col">TVL</th>' +
      '<th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">Token</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';
  }

  function modelHTML() {
    var m = DATA.model;
    var factors = [
      ['Growth', '1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x weight: gains at ' + m.growth_weight_up + ', losses at ' + m.growth_weight_down + '. A dip is often market beta; growth is the protocol\u2019s own signal.'],
      ['Maturity', m.maturity_floor + ' + sqrt(min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ') x ' + m.maturity_range + '. Age earns most of its value in the first year, then plateaus; an unknown age reads as ' + m.unknown_age_days + ' days.'],
      ['Chains', '1 + ' + m.chain_step + ' per extra chain, capped at ' + m.chain_cap + '. Multi-chain distribution is worth a little, not a lot.'],
      ['Dominance', m.dominance_floor + ' + (TVL / category\u2019s largest TVL) x ' + m.dominance_range + '. The category leader commands a premium; a small player in a crowded category is worth less per TVL dollar.']
    ];
    var cards = factors.map(function (f) {
      return '<div class="factor"><b>' + f[0] + '</b><span>' + f[1] + '</span></div>';
    }).join('');
    return '<section class="panel model"><h2>How implied value is computed</h2>' +
      '<p class="sub">Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.</p>' +
      '<div class="formula">implied = round( tvl_usd x ' + m.base_multiple + ' x growth x maturity x chains x dominance )</div>' +
      '<div class="factors">' + cards + '</div>' +
      '<p class="sub">TVL, seven-day growth, chains and category come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token. The early radar is every pre-token protocol below the watchlist floor with the highest implied value, and the live-token protocols are set aside with their market caps shown.</p></section>';
  }

  /* ---------- the detail view ---------- */

  var dialog = document.createElement('dialog');
  dialog.className = 'detail';
  dialog.id = 'detail';
  dialog.setAttribute('aria-labelledby', 'detail-title');
  document.body.appendChild(dialog);

  /** One step split into its action and its cost/time tail, for the two-line rendering. */
  function splitStep(s) {
    var at = s.indexOf(' Cost: ');
    if (at < 0) return { action: s, tail: '' };
    return { action: s.slice(0, at), tail: s.slice(at + 1) };
  }

  function detailHTML(row) {
    var steps = farmSteps(row);
    var recomputed = recompute(row);
    var share = row.category_share === null
      ? 'n/a'
      : (row.category_share * 100).toFixed(1) + '% of its category\u2019s largest TVL';
    var lines = [
      ['TVL', money(row.tvl_usd)],
      ['Base (TVL x ' + DATA.model.base_multiple + ')', money(row.tvl_usd * DATA.model.base_multiple)],
      ['Seven-day growth', pct(row.change_7d)],
      ['Growth multiplier', mult(row.growth_multiplier)],
      ['Age with no token', age(row.age_days)],
      ['Maturity multiplier', mult(row.maturity_multiplier)],
      ['Chains (' + (row.chains || []).length + ')', mult(row.chain_multiplier)],
      ['Category share', share],
      ['Dominance multiplier', mult(row.dominance_multiplier)]
    ];
    var breakdown = lines.map(function (line) {
      return '<div><span>' + line[0] + '</span><b class="num">' + line[1] + '</b></div>';
    }).join('') +
      '<div class="total"><span>Implied value</span><b class="num">' + money(row.implied_value_usd) + '</b></div>';
    var plan = steps.map(function (s) {
      var part = splitStep(s);
      return '<li><b>' + esc(part.action) + '</b><span class="cost">' + esc(part.tail) + '</span></li>';
    }).join('');
    var note = 'Model ' + DATA.model_version + ': the same function scores every protocol. ' +
      'The page recomputes this row as ' + money(recomputed) +
      (recomputed === row.implied_value_usd
        ? ', the same number board.json carries.'
        : ', which differs from the board: the data would be stale.') +
      ' This is an estimate, not a price.';
    return '<div class="detail-top"><div>' +
      '<span class="kicker">Rank ' + row.rank + ' of ' + DATA.board_size + '</span>' +
      '<h2 id="detail-title">' + esc(row.name) + '</h2>' +
      '<p class="sub">' + esc((row.category || 'Other') + ' on ' + ((row.chains || []).join(', ') || 'an unnamed chain')) + '</p>' +
      '</div>' +
      '<button class="close" type="button" aria-label="Close details" data-action="close">Close</button></div>' +
      '<section class="detail-block"><h3>Implied value</h3>' +
      '<div class="breakdown">' + breakdown + '</div>' +
      '<p class="sub">' + note + '</p></section>' +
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
    var shell = '<div class="shell">' + headerHTML() + ledeHTML() + controlsHTML() +
      (state.tab === 'pre-token' ? boardHTML() : liveHTML()) +
      (state.tab === 'pre-token' ? modelHTML() : '') + '</div>';
    app.innerHTML = shell;
    app.setAttribute('aria-busy', 'false');
    if (state.selected) openDetail(state.selected);
  }

  function clearFilters() {
    state.q = '';
    state.category = 'all';
    state.chain = 'all';
    state.minTvl = 0;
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
