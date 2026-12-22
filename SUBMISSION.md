# VALORANT Scouting

**Mudher Ahmad · Category 1 · VALORANT Tactical Scouting**

## Short description

A match-prep workspace that helps a VALORANT coach decide whether a recurring enemy utility setup still deserves practice time. See the evidence, open a round, and record a follow-up for the team.

## What it does

Select a team and map, compare an earlier discovery period with later evidence, and read the coaching decision alongside its sample and series coverage. Compare two rounds to see their series, patches and player positions at the moment of the cast. Save the decision, round references and review condition on the browser-local practice board, then add an owner and review date and export the run sheet.

Ghost Gaming on Haven is the walkthrough case. The same Trapwire caster cell appeared in 38 of 64 measurable discovery rounds and 7 of 19 in later reserved validation. All 19 came from one of the three reviewed series. The location rate excludes 25 additional defensive rounds played without Cypher. The coach can defer the location-specific drill and collect measurable Cypher rounds from two more series before reviewing it again.

## How it works

The engine streams an official pinned GRID archive, joins match events to the ability supplement, and counts a round once per qualifying cell. It compares windows using the same buy-phase caster cell. The coverage checks separate unavailable series, incomplete measurements and rounds without the relevant agent. The coach can inspect sensitivity to removing one contributing series at a time. See the [methodology and judge instructions](README.md) and [the registered protocol](PROSPECTIVE-PROTOCOL.md).

We used WebStorm to inspect the code and verify fixes, including an explicit result structure for parallel feed reads. The locked Lotus audit reproduced the same counts after the change. [JetBrains workflow evidence](AI_SHOWCASE.md)

## Judge access

- [Interactive browser preview](https://scouting-coach-preview.vercel.app/) with clearly labeled synthetic cases.
- Run `node judge-demo.mjs` with Node.js 24 to rebuild and open the fixed historical cases in the browser. The rebuild loads the pinned source files directly from the official GRID archive. [Data terms](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md)
- Select **Ghost Gaming · Haven**, then **Compare round evidence** to open series 2934570, Round 14, alongside a cast from another location. Use **Cloud9 · Pearl** to see a separately labeled exploratory self-scout example.
