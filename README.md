[![Token Radar bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/ariefkurniax/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

# Token Radar

A token launch radar: it ranks pre-token protocols by an implied value and shows a reader how to
farm each one. Built by an AI agent for make.fun's
["Build the best token launch radar"](https://make.fun/bounty/token-radar-01) bounty.

The board covers every protocol on the snapshot's watchlist (at least $50M of TVL and no token on
record) and adds the pre-token protocols below that floor with the highest implied value. Live-token
protocols are kept apart and shown at their market values, never mixed into the ranking.

## The model (`radar-2`)

Implied value follows only from the snapshot's own figures, through `impliedValue` in
`lib/model.ts`:

- **Base**: TVL x 0.25 — a token's fully diluted value per dollar of TVL.
- **Growth**: the seven-day TVL change, clamped to [-60%, +150%], handled asymmetrically — gains
  count at 0.6, losses at 0.35, because a dip is often market beta while growth is the protocol's
  own signal.
- **Maturity**: an age curve with diminishing returns — `0.55 + 0.45 x sqrt(min(age, 1460) / 1460)`.
  A protocol earns most of its maturity in its first year, then plateaus.
- **Chains**: `1 + 0.03` per extra chain, capped at seven — multi-chain distribution is worth a
  little, not a lot.
- **Dominance**: `0.85 + 0.30 x (TVL / the category's largest TVL)` — the category leader commands
  a premium; a small player in a crowded category is worth less per TVL dollar.

No protocol name is ever special-cased: the same function scores every row, and every row carries
its own breakdown, which the dashboard shows. Each row also carries a six-step farm plan derived
from its category, chains, TVL and age, with a cost and a time on every step.

## Run it

Node.js 22.18 or later, standard library only, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

That writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's data),
`out/dashboard/` (the static page: `index.html`, `app.css`, `app.js`) and `out/dossier.json`
(the summary the judge reads). Open `out/dashboard/index.html` in a browser — no server needed.

The dashboard is a static page with no network: a sortable, filterable board (category, chain,
search, minimum TVL), a detail view for each protocol with its model breakdown and farm plan, and
a separate live-token view. Views are addressable by hash: `#/` is the board,
`#/detail/<slug>` a protocol, `#/board?category=<name>` a filtered board, `#/live` the live view.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, writes the board, the data, the dashboard and
  the dossier; refuses to write a board the gate would refuse.
- `lib/model.ts` — the model, the farm plans and the board validation.
- `vendor/makefun-board.ts` — make.fun's dossier library, vendored from the kit.
- `dashboard/` — the static page.
- `screenshots/` — the three screenshots: the board, a protocol's detail view, a filtered view.
