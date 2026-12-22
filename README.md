# VALORANT Scouting

A pre-match review for coaches deciding whether an opponent's recurring setup still deserves practice time. The opening decision card for Ghost Gaming on Haven shows the sample, the series coverage, and the next step. Select **Inspect a supporting round** from the card when the round evidence is loaded.

Open [coach.html](coach.html) directly in a modern browser. It works offline and shows the aggregate Ghost Gaming case by default. To inspect its individual rounds, use **Open local audit** and choose `.local/ghost-evidence.json` if you have the local data. The same control can load `.local/prospective/validation.json`.

To run the expanded workspace with the locally licensed historical audits, use Node.js 24:

```text
node coach-data.mjs
node coach-server.mjs
```

Open `http://127.0.0.1:4177/`. The builder uses the reviewed historical case references to reconstruct and verify four cases, their round-level cell evidence, and the official coverage index. It keeps the result under `.local/`. The workspace loads the cases automatically and keeps practice decisions in the current browser. Run `node workspace-smoke.cjs` while the server is running to verify the real-data workflow with Chrome. See [Product review](PRODUCT-REVIEW.md) for what the rubric still requires us to verify.

For the Category 1 walkthrough, open **Ghost Gaming · Haven** and select **Inspect a supporting round** on the coach decision card. The app opens a reserved validation round and shows the caster coordinates from the official ability supplement alongside the locked cell, patch and map reference. The grid measures the player's position at cast time during the buy phase. The category permits that measurement and treats exact landing-location reconstruction as optional. [Category 1 guidance](https://cloud9.devpost.com/details/submission-specifics) · [Ability supplement](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/val-ability-supplements/README.md)

In **How was this calculated?**, compare how often the ability was cast with how often any cast came from the locked cell. Select a count to see the underlying rounds. A round with a qualifying cast elsewhere and a round without a qualifying cast both lower the original cell frequency, but address different coaching questions.

Run `node --test coach-engine.test.mjs` to check round identity, repeated casts, missing observations, agent absence, unreadable series, coverage, window separation and decision boundaries. The reviewed workspace fails to replace its prior packet if a historical audit can no longer be reproduced.

For an exploratory case, pass `node coach-data.mjs path/to/analyst-manifest.json`. The manifest must contain a `cases` array with a GRID team ID in `id`, a map, an allowed ability, `meters` (8, 16, or 32), a coordinate-grid `cell` such as `"8,-1"`, and chronologically separated `before` and `after` arrays of series IDs from that team and map. The builder blocks series reserved in the local prospective plan. The workspace labels the additional case as exploration and leaves its drill decision deferred pending registered validation.

## Cloud9 self-scout

Run `node coach-data.mjs --self-scout` to add Cloud9 and Cloud9 GC cases. Add the analyst manifest path before the flag to keep its cases in the same workspace. The builder joins the official map, ability-supplement and roster indexes to select eligible historical periods before reading match events. It uses up to 12 eligible series per map, splits them chronologically, and reviews supported abilities fielded in both periods in at least three series altogether. The most-used 8 m caster cell in the earlier period is frozen for the later review. The board keeps both squads distinct and labels the results **Self-scout** and **Later exploration**. Coverage and drill readiness remain subject to the same decision gates.

To check the resulting packet and the browser flow, run `node review-check.mjs --self-scout`. Add `--rebuild` to rebuild from the source archives as part of the same check. [Official self-scout guidance](https://cloud9.devpost.com/details/submission-specifics)

## End-to-end timing and first-use review

Run `node review-check.mjs --rebuild` for the engine checks, a fresh GRID reconstruction, five isolated Chrome runs, and a timing report in `.local/review-timing.md` and `.local/review-timing.json`. Omit `--rebuild` to use the current local data packet. The command starts and stops its own loopback server and records the browser and process timings separately.

For a person testing from the beginning, start the normal server and visit `http://127.0.0.1:4177/reviewer-check` in a fresh browser profile. Assign one method per participant: **Scouting workspace** or **Manual worksheet**. Both methods time the same two tasks against the same Ghost Gaming audit. Expected answers appear after both responses are recorded. The downloadable session includes the method, source revision, timings, checks and written answers. See [the coach evaluation protocol](PRODUCT-REVIEW.md#coach-evaluation-tasks).

For a synthetic participant session, open `http://127.0.0.1:4177/reviewer-check?dataset=synthetic` or run `node build-preview.mjs` and open `.local/public-preview/reviewer-check.html` directly in Chrome. The built preview runs from files without a server or a GRID download. Select one method per person and use the same synthetic case for both groups. Its session filename and JSON record identify the dataset as synthetic.

The coach card supports adopt, adjust and defer. The adoption and adjustment cards explain the drill, roles, timing, success criteria and available round references. The editable **Coach Target** is a template suggestion. The defer card shows the evidence gap and the agent-selection context. Print either card from the decision panel or use **Try a synthetic drill example** to test adoption, save a target and reopen it from the board.

**Find evidence in this case** uses a local text classifier to open the corresponding chart, coverage panel, round evidence, series sensitivity or decision. It recognizes English, Arabic, Spanish and Portuguese phrasing, and asks for a more specific query when it cannot identify a view reliably. The classifier uses author-written examples and runs in the browser. Run `node --test evidence-model.test.cjs` to check it separately.

## What this batch found

The prospective run planned 12 team/map cases and admitted zero after discovery. Its reserved validation telemetry stayed closed. Ghost Gaming remains the documented example of deferring a location decision, with 7 supporting rounds out of 19 measurable and 25 defensive rounds outside the location question because Cypher was absent.

Three local Git checkpoints record the [protocol and manifest fingerprint](PROSPECTIVE-PLAN.json), [discovery decisions](PROSPECTIVE-DISCOVERY.json), and [validation disposition](PROSPECTIVE-RESULTS.json). The [protocol](PROSPECTIVE-PROTOCOL.md) explains the locks and coach card. [WebStorm workflow](JETBRAINS-WORKFLOW.md) records the role of the installed JetBrains IDE.

Raw GRID feeds and granular audits are kept local under the [Cloud9 starter data license](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md).

## Public preview and judge reproduction

The [public preview](https://scouting-coach-preview.vercel.app/) starts with a labeled synthetic scenario and supports opening an authorized local audit. The file picker reads the audit in the browser. The preview build takes an explicit set of source files. Run `node build-preview.mjs` to recreate it.

For the real-data judge walkthrough, use Node.js 24 and run `node judge-demo.mjs` from a clean checkout. The command rebuilds four fixed historical cases from the official archive and starts the loopback server. Open the printed address, select **Ghost Gaming · Haven**, and inspect the supporting round. Select **Cloud9 · Pearl** for a separate historical self-scout example. The current pinned archive has six eligible Pearl series and the exploratory case uses all six. Further independent validation needs another suitable source batch. Follow the [demo script](DEMO-SCRIPT.md).

A temporary archive download failure is retried once for the individual file. If the rebuild still fails, the terminal identifies the file and the server stays stopped. To reproduce the separate registered prospective audit with its original code fingerprints, use commit `29cf8c9` and the matching local audit files. The judge walkthrough uses the later download recovery code with the same pinned GRID revision.

The `--self-scout` option and custom analyst manifests require the local prospective plan that identifies reserved series. The fixed judge cases only use references for historically reviewed series.

For the optional Haven overlay, place the [Haven minimap asset](https://media.valorant-api.com/maps/2bee0dc9-4ffe-519b-1cbd-7fbe763a6047/displayicon.png) at `.local/haven-layout.png`. The app uses the published map constants and axis swap. All 100 plant positions examined from six previously opened Haven series projected onto visible map pixels. The plot displays original GRID caster readings and the locked region. Riot Games owns the map artwork.

The [MIT license](LICENSE) applies to the application's original source code. The GRID data and map artwork are subject to their own terms.
