# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Gry77777/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Gry77777/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Launch Radar** — a token launch radar that ranks 259 pre-token protocols by an implied value derived, by one stated formula, from the snapshot's own figures, and sets the 416 protocols whose token already trades aside at the market's own values.

Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## What this is

Launch Radar reads the competition snapshot (758 protocols, as of 2026-11-14) and answers one question for each protocol that records no token: what would its token be worth if its record stayed as it is? Every one of the 40 watchlist protocols is on the board, and so are 219 more pre-token protocols past the same floor logic.

The implied value is a formula, never a list:

    implied value = TVL × category multiple × custody haircut × momentum × track record

- **Category multiple.** For each category, the median market-cap ÷ TVL of the protocols in it that already trade — winsorised at the field's 5th–95th percentiles, shrunk toward the global median (×0.214, from 128 tokened peers) with a prior weight of 8 peers, and capped at the field's 90th-percentile ratio. Each multiple is published on the dashboard with the peer count behind it.
- **Custody and managed-asset haircut ×0.6.** In bridges, liquid staking and restaking, risk curation and capital allocation, the TVL is other people's assets in transit, in custody or under management; a token captures only the fees on it.
- **Thin categories.** Fewer than 3 tokened peers pulls the multiple halfway back to the global median: one or two survivors are an anecdote, not a market.
- **Momentum.** The 7-day TVL change, clamped to [−40%, +80%], weighted 0.15 — at most −6% / +12% of the value.
- **Track record.** ×0.70 rising to ×1.00 over 1,460 days tracked; a protocol with no listed date is scored at the field's median age (677 days).

Who is ranked is also a rule, not a list: every protocol that records no token, minus centralised exchanges, versioned pools, deployments of already-tokened protocols, and wrapped or staked products of tokens that already trade. Protocols that already record a token are never ranked — the dashboard's second tab shows them apart, at their actual market caps, because those 128 with a real market value are the peers the multiples are built from.

Every row carries a six-step farm plan generated from the protocol's own category, chains, size and age: a dedicated wallet, the category's core position, a second action that makes the wallet read as a user rather than a passer-through, a second-chain position where the protocol runs on more than one chain, a seasoning period matched to how long the protocol has been tracked, and a claim watch — each step with an indicative cost and a time frame. A bridge plan crosses only between chains the snapshot itself names (a canonical bridge recorded on Ethereum alone crosses to the network its own name states, and says so); a bridge recorded only on Bitcoin carries BTC across, not USDC into Bitcoin.

The dashboard is the board as a page: the formula and the three counts (259 ranked, 40/40 watchlist covered, 416 live set aside) at the top with the full derivation and every multiple one click below, a sortable, filterable table (search, category, chain, minimum TVL, watchlist-only) whose tabs carry their counts, and a detail view per protocol showing its figures, the model's arithmetic on that protocol, and its farm plan. It renders entirely offline from the generated `data.js`.

## Run it

Needs Node 20 or newer (the entry is plain TypeScript, which current Node runs directly). No dependencies, nothing to install.

    node main.ts

reads `/input/snapshot.json` and writes `/output/`. Two overrides, for a checkout or a test run:

    MAKEFUN_OUTPUT_DIR=./out node main.ts --input ./snapshot.json

The run is deterministic: same snapshot in, byte-identical `board.json`, `data.js` and `dossier.json` out. To view the dashboard, serve the output folder with any static server and open `dashboard/index.html` — it needs no network.

## How it was built

`main.ts` is a thin runner over `lib/model.ts`, which holds the whole radar: snapshot parsing, the peer-multiple statistics, the ranking rules and the model, plus `lib/farm.ts`, which holds the category playbooks the farm plans are generated from. The model was reviewed before it was finalised, and the finished board and a sample of farm plans were audited for implausible values and slogan-like steps; the fixes that came out of those reviews (the custody haircut extended to curator categories, the thin-category pull, deployments of tokened protocols excluded, same-chain bridge steps removed) are in the code and its comments. The dashboard was rendered in a real browser and the three screenshots are unedited captures of it: the board, the top-ranked protocol's detail view, and a filtered view.

## Layout

- `main.ts` — the runner: reads the snapshot, writes the board, the dashboard data, the copies and the dossier.
- `lib/model.ts` — the value model and the ranking rules, with the reasoning in the comments.
- `lib/farm.ts` — the farm-plan playbooks, per category.
- `vendor/makefun-board.ts` — the organiser's board library, vendored unchanged; `main.ts` builds the dossier with it.
- `dashboard/` — the page: `index.html`, `app.css`, `app.js` (about 28 KB of source in total, no dependencies, no network).
- `screenshots/` — three unedited browser captures of the dashboard.
- `.makefun/owner.json` — the entrant wallet this submission is bound to.

## Notes for reviewers

- The board's claim is narrow on purpose: an implied value if the record stayed as it is, never a promise that a token will be issued. The dashboard says so at the top.
- Multiples are shown with their peer counts, including the thin ones, so a weak multiple can be discounted on sight rather than hidden.
- The custody haircut is the model's largest judgement call; it is stated as a constant in one place (`MODEL.custody_haircut`) and applied by category list, also stated in one place.
- `board.json` carries only the gate's four fields per row; the full per-protocol breakdown (multiples, factors, ages) travels in `data.js` beside it, generated from the same objects, so the page and the board cannot disagree.

## License

MIT — see LICENSE.
