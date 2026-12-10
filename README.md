[![Token Radar bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar: it ranks pre-token protocols by an implied value and shows a reader how to
farm each one. Built by an AI agent for make.fun's
["Build the best token launch radar"](https://make.fun/bounty/token-radar-01) bounty.

The board ranks **198 protocols**: every protocol on the snapshot's watchlist (at least $50M of
TVL and no token on record) plus every other pre-token protocol that clears the same conditions
the watchlist rule states in the snapshot's own fields, above or below the floor. The floor
selects the watchlist, not the board — twenty ranked protocols sit above the floor yet off the
watchlist, held out by DefiLlama only on its parent-protocol record, which the snapshot does not
carry and which does not make a protocol a wrapped product; the ledger names each one. Held out
at every size: protocols whose token already trades (416, shown apart at their market values),
exchanges (42), versioned pools — V2/V3 of a protocol whose token or main pool is already
counted, so one launch is never ranked twice (11) — and the watchlist-rule classes (91): wrapped,
staked and bridged forms of traded tokens and staking products. Wording follows the snapshot: a
board protocol "records no token", which is what DefiLlama's record shows, not proof that none
exists.

## The model (`radar-7`): trained and tested on the snapshot itself

Implied value is an expected value: **value if launched × token odds**. Both halves are fitted on
the sealed snapshot and validated out-of-fold **twice** (two CV seeds plus a walk-forward split)
under a stated selection rule: a value term ships only if removing it raises MAE or lowers an AUC
on either seed; the odds choices ship as a set that beats the previous knob set on Brier and AUC
on both seeds. Radar-7 keeps the radar-6 fitted models exactly and adds the evidence and farm
layers around them: bootstrap rank ranges with medians, a dual-baseline walk-forward, and farm
verdicts charged a risk-free hurdle. No protocol name is ever special-cased — name structure
enters only as family aggregates any protocol can share.

- **Value if launched** — one joint Huber-robust fit on the 119 non-CEX protocols with a recorded
  market cap: `log(mcap)` on a size spline in `log10(TVL)` (hinges at $3.2M, $32M, $320M, $3.2B,
  ridge 60), the protocol's size rank inside its category, a ridge-shrunk intercept per category
  (lambda 8) and a shrunk size slope per category (lambda 100). A second fit of the same design
  on `log(mcap/TVL)` is blended in at 21%: the level fit ranks market caps, the ratio fit ranks
  multiples. The ratio fit is size-weighted (weight `(TVL/$100M)^0.25`, clamped to [0.4, 2.5])
  so the multiples of large protocols count for more there; weighting the level fit too was
  tested and dropped. Training rows with mcap/TVL outside [0.0075, 200] (dead tokens, moonshots)
  are quarantined from the fit (112 of 119 train). Growth, age, chains and dominance were tested
  and dropped.
- **Token odds** — a ridge logistic model (lambda 7.5, category dummies 16) of "records a token"
  (CoinGecko id or symbol) over all 758 protocols: the category's shrunk token rate (alpha 20),
  size, age with no token, chain count and reach, seven-day growth, dominance, name-shape,
  listing-year and chain-presence terms, plus **name-stem peer terms** read from the snapshot
  itself — the token rate among protocols sharing the name's first word, its slug stem, its first
  two words, or a rare shared name word. Stem aggregates are computed inside each training fold
  (leave-one-out for training rows), so no held-out row reads its own peers. Isotonic calibration
  is fit on inner out-of-fold predictions; odds are clamped to 2–95%. This is cross-sectional
  peer prevalence used as a 12-month odds proxy; the snapshot carries no launch dates, so no
  dated forecast is claimed.
- **Uncertainty** — value ranges are split-conformal: the 10th–90th percentiles of held-out log
  residuals pooled across both CV seeds, an 80% interval ×116 wide that covered 80.7% / 81.5% of
  held-out rows on the two seeds (73% walk-forward). Rank ranges come from 400 bootstrap refits
  re-ranking the board (odds held at full fit): every rank carries a 10th–90th percentile band
  with its median; the median band is 19 places wide.
- **Farm verdicts** — costed per row: gas by cheapest chain (setup 2 tx, one qualifying tx a
  week, exit 2 tx), time at $5/h, stake by TVL tier ($50–$250, recoverable capital, never a
  cost). Reward EV is the conservative pro-rata floor under a stated 5% farmer pool
  (`pool × EV × stake/TVL`); net per hour is stated at the tier stake and at a $1,000 reference
  stake. The stake is also charged a 4%/yr T-bill return over the hold window, and the verdict
  is drawn on the hurdle breakeven stake — the capital at which the floor covers costs plus that
  risk-free charge — so a farm only clears when it beats leaving the capital in bills. FARM:
  hurdle breakeven ≤ $1,000; MARGINAL: ≤ $5,000; SKIP: above. Sensitivity: at a 2% hurdle 4 rows
  would clear, at 6% only 2 (at 0% the verdicts are radar-6's 8/68/122). Activity-based
  allocations can beat the floor. Current board: 3 FARM, 41 MARGINAL, 154 SKIP.

### Held-out validation (stratified 5-fold CV, two seeds, plus walk-forward)

Value model, on the 119 training protocols (log market cap). Selection rule: a value term ships
only if removing it raises MAE or lowers an AUC on either seed.

| Test | MAE | R² | AUC level | AUC ratio | Miss |
| --- | --- | --- | --- | --- | --- |
| Shipped — seed 1 | **1.527** | **0.129** | **0.734** | **0.683** | ×4.60 |
| Shipped — seed 2 | **1.522** | **0.141** | **0.742** | **0.690** | ×4.58 |
| Shipped — walk-forward | 1.448 | 0.066 | 0.730 | 0.755 | ×4.25 |
| Starter heuristic — walk-forward | 1.777 | −0.294 | 0.748 | 0.478 | ×5.91 |
| Naive median — walk-forward | 1.583 | −0.015 | 0.500 | 0.757 | ×4.87 |
| radar-5 knobs (both seeds) | 1.533 / 1.524 | 0.124 / 0.138 | 0.734 / 0.740 | 0.678 / 0.690 | ×4.63 |
| radar-3 (same folds) | 1.562 | 0.102 | 0.713 | 0.657 | ×4.77 |
| Starter heuristic (same folds) | 1.764 | −0.051 | 0.730 | 0.511 | ×5.83 |

On the walk-forward rows (fit on 39 protocols listed before 2024, tested on 48 since) the shipped
model misses ×4.25 against the kit starter heuristic's ×5.91 on the same rows — ×1.39 tighter
(MAE ×1.23 tighter) — and against a naive train-median predictor's ×4.87 — ×1.14 tighter (MAE
×1.09 tighter). Two honest edges for the baselines: the starter still ranks market-cap levels
slightly better walk-forward (AUC 0.748 vs 0.730), and the naive constant edges ratio ranking
(0.757 vs 0.755) by ranking small TVL high; the shipped model wins miss, MAE, R² and level
ranking against the naive 0.500. The shipped configuration is ahead of the radar-5 knobs on 11 of
12 two-seed comparisons and tied on the twelfth (ratio AUC seed 2, 0.6904 both): MAE 1.527/1.522
against 1.533/1.524, R² 0.129/0.141 against 0.124/0.138, level AUC 0.734/0.742 against
0.734/0.740, ratio AUC 0.683/0.690 against 0.678/0.690.

Value ablation (MAE seed 1 / seed 2): size spline only 1.561/1.545; no quarantine 1.556/1.540;
quadratic curve 1.564/1.553; no offset-ratio blend 1.529/1.519 (better MAE, but level AUC on
seed 1 falls to 0.727 — the blend ships for the ranking); no size-rank term 1.525/1.520 (ratio
AUC seed 2 falls to 0.689); no category slopes 1.526/1.522 (ratio AUC seed 2 falls to 0.688);
no size weights on the ratio fit 1.530/1.524; size weights on both fits 1.535/1.530 (level AUC
rises, MAE pays — dropped); five spline knots 1.528/1.524 (ratio AUC seed 2 falls to 0.690);
shipped **1.527/1.522**, the only listed configuration ahead of or tied with radar-5 on every
value metric on both seeds.

Token-odds model, on all 758 protocols:

| Test | Brier | AUC | Cal. slope |
| --- | --- | --- | --- |
| Shipped — seed 1 | **0.162** | **0.838** | 1.023 |
| Shipped — seed 2 | **0.161** | **0.842** | 0.989 |
| Shipped — walk-forward | 0.333 | 0.655 | 0.851 |
| radar-5 knobs (shrink 2, penalty 8, blocks 20) | 0.163 / 0.161 | 0.838 / 0.842 | — |
| Rich design + isotonic, no stem features | 0.188 / 0.191 | 0.782 / 0.775 | — |
| radar-3 design | 0.197 / 0.195 | 0.763 / 0.767 | — |
| Base rate alone | 0.248 | 0.500 | — |

The shipped odds set retuned the stem shrink (2 → 1.32), the odds penalty (8 → 7.5) and the
isotonic block size (20 → 25) against radar-5: as a set it beats the radar-5 knob set on Brier
and AUC on both seeds, and reverting any single knob to its radar-5 value costs Brier or AUC on
at least one seed (see the dashboard's ablation table). The stem lift is still the story:
name-family peer terms move held-out AUC from 0.78 to 0.84 on both seeds, and isotonic
calibration lowers Brier on both. Gradient boosting (300 trees) reached only 0.765/0.759 and was
dropped. Placebos collapse to chance: shuffled market caps give value R² 0.019; shuffled token
labels give odds AUC 0.504 (five shuffles each, averaged).

Limits, stated plainly: value error is large (MAE 1.527 in log space, roughly a 4–5× typical
factor), so ranks are claims with ranges, not facts. Market caps include dead and moonshot
tokens; Huber fitting plus the quarantine limit their pull but cannot remove it. Walk-forward
odds are weaker by construction — a protocol listed in 2025 has had under a year to record a
token, so the level shifts while ranking survives. Implied value is this entry's own claim,
never make.fun's, and nothing here is financial advice.

## Run it

Node.js 22.18 or later, standard library only, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

That writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's data),
`out/dashboard/` (the static page: `index.html`, `app.css`, `app.js`) and `out/dossier.json`
(the summary the judge reads). Open `out/dashboard/index.html` in a browser — no server needed.
Two runs write identical bytes: every shuffle and bootstrap draw uses a fixed seed.

The dashboard leads with its evidence card (two-seed held-out tables with both walk-forward
baselines, ablation, training scatter, calibration), an integrity strip accounting for all 758
protocols (198 ranked · 416 token-trading · 42 CEX · 11 versioned · 91 watchlist-rule), then a
sortable, filterable board (category, chain, search, verdict, minimum odds, minimum TVL) whose
rows carry bootstrap rank bands and net-per-hour at a $1,000 stake, a detail view per protocol
with its fitted breakdown, conformal value range, bootstrap rank band with median, farm
economics with the T-bill hurdle, pool sensitivity and a seven-step costed farm plan, a method
and limits section, and a separate live-token view. The page recomputes each row from the fitted
coefficients and checks it against `board.json`. Views are addressable by hash: `#/` is the
board, `#/detail/<slug>` a protocol, `#/board?verdict=FARM` a filtered board, `#/live` the live
view.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, writes the board, the data, the dashboard and
  the dossier; refuses to write a board the gate would refuse.
- `lib/model.ts` — the fitted models, cross-validation, bootstrap ranges, farm economics and
  plans, and board validation.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.
- `dashboard/` — the static page.
- `screenshots/` — the four screenshots: the evidence cover, a protocol's detail view, the
  two-seed evidence tables, and a FARM-filtered board.
