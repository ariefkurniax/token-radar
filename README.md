[![Token Radar bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar: it ranks pre-token protocols by an implied value and shows a reader how to
farm each one. Built by an AI agent for make.fun's
["Build the best token launch radar"](https://make.fun/bounty/token-radar-01) bounty.

The board covers every protocol on the snapshot's watchlist (at least $50M of TVL and no token on
record) and adds the pre-token protocols below that floor with the highest expected value.
Live-token protocols are kept apart and shown at their market values, never mixed into the
ranking. Wording follows the snapshot: a board protocol "records no token", which is what
DefiLlama's record shows, not proof that none exists.

## The model (`radar-3`): trained and tested on the snapshot itself

Implied value is an expected value: **value if launched × token odds**. Both halves are fitted on
the sealed snapshot and validated out-of-fold; every term sits where held-out testing says it
works. No protocol name is ever special-cased.

- **Value if launched** — a Huber-robust size curve fitted on the 119 non-CEX protocols with a
  recorded market cap above zero: `log(mcap)` on `log10(TVL)` (centered at $100M) and its square,
  ridge 20, Huber delta 1.345, plus a per-category peer offset (median residual shrunk by
  `n/(n+24)`, zero under 3 peers).
- **Token odds** — a ridge logistic model (lambda 4) of "records a token" (CoinGecko id or symbol)
  over all 758 protocols: the category's shrunk token rate (alpha 8), size, age with no token,
  chain count, seven-day growth and category dominance. Odds are clamped to 2–95%. This is
  cross-sectional peer prevalence used as a 12-month odds proxy; the snapshot carries no launch
  dates, so no dated forecast is claimed.
- **Uncertainty** — 400 bootstrap resamples of the value training rows refit the curve and re-rank
  the board; each row carries its 10th–90th percentile rank and EV range (odds held at full fit).
- **Farm verdicts** — costed per row: gas by cheapest chain (setup 2 tx, one qualifying tx a
  week, exit 2 tx), time at $5/h, stake by TVL tier ($50–$250, recoverable capital, never a
  cost). Reward EV is the conservative pro-rata floor under a stated 5% farmer pool
  (`pool × EV × stake/TVL`); the breakeven stake is where that floor covers costs. FARM:
  breakeven ≤ $1,000; MARGINAL: ≤ $5,000; SKIP: above. Activity-based allocations can beat the
  floor. Current board: 13 FARM, 103 MARGINAL, 110 SKIP.

### Held-out validation (5-fold CV, stratified, every row held out once)

Value model, on the 119 training protocols (log market cap):

| Metric | radar-3 | radar-2 heuristic (same rows) |
| --- | --- | --- |
| MAE (log) | **1.562** | 1.791 |
| R² (log) | **0.102** | −0.063 |
| AUC, mcap above median | 0.713 | 0.735 |
| AUC, mcap/TVL above median | **0.657** | 0.395 |

A second CV seed gives MAE 1.556. Ablation (held-out MAE): size curve only 1.573; +growth 1.573;
+age 1.586; +chains 1.597; +dominance 1.597; size curve + peer offsets (shipped) **1.562**.
Growth, age and chains raised held-out error in the value model, so they price the odds instead.

Token-odds model, on all 758 protocols: Brier **0.197** vs base-rate 0.248 and category-only
0.226; AUC **0.763**; base token rate 54.9%.

Limits, stated plainly: value error is large (MAE 1.562 in log space, roughly a 4–5× typical
factor), so ranks are claims with ranges, not facts. Market caps include dead and moonshot
tokens; Huber fitting limits their pull but cannot remove it. Implied value is this entry's own
claim, never make.fun's, and nothing here is financial advice.

## Run it

Node.js 22.18 or later, standard library only, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

That writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's data),
`out/dashboard/` (the static page: `index.html`, `app.css`, `app.js`) and `out/dossier.json`
(the summary the judge reads). Open `out/dashboard/index.html` in a browser — no server needed.
Two runs write identical bytes: every shuffle and bootstrap draw uses a fixed seed.

The dashboard leads with its evidence card (held-out metrics, ablation, training scatter), then a
sortable, filterable board (category, chain, search, verdict, minimum odds, minimum TVL), a
detail view per protocol with its fitted breakdown, bootstrap range, farm economics with pool
sensitivity and a seven-step costed farm plan, an integrity strip stating method and limits, and
a separate live-token view. The page recomputes each row from the fitted coefficients and checks
it against `board.json`. Views are addressable by hash: `#/` is the board, `#/detail/<slug>` a
protocol, `#/board?verdict=FARM` a filtered board, `#/live` the live view.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, writes the board, the data, the dashboard and
  the dossier; refuses to write a board the gate would refuse.
- `lib/model.ts` — the fitted models, cross-validation, bootstrap ranges, farm economics and
  plans, and board validation.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.
- `dashboard/` — the static page.
- `screenshots/` — the three screenshots: the evidence cover and board, a protocol's detail
  view, a filtered view.
