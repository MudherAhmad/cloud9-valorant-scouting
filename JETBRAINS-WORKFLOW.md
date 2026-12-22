# WebStorm workflow

We used the installed WebStorm 2026.3.0.1 code inspector to review the JavaScript, HTML, and JSON in this project. The project keeps its inspection profile in [Scouting.xml](.idea/inspectionProfiles/Scouting.xml). Its module excludes the local GRID audit, generated reports, and IDE caches under `.local/`.

The inspection flagged implicit runtime globals and ambiguous result types where the two GRID feeds were read in parallel. We removed a CommonJS export that the browser script did not need, imported the Node.js command-line arguments explicitly, and introduced a shared, typed pair of feed results for scouting and coverage scanning. The loader still reads both feeds concurrently.

After the edits, we reran the Lotus GRID audit using its existing discovery lock. It returned 12/36 in discovery and 5/16 in validation, with the same defer decision. The generated JSON passed the audit schema. We also verified that the utility-only scan loader reads a real series and matches Shear events to the ability supplement.

The source-only WebStorm recheck finished. Its standalone inspection environment reported unresolved standard JavaScript globals such as `Number` and `Date`, so we do not report a warning-free inspection.

The inspection is available in WebStorm under **Code → Inspect Code**. Select the **Scouting** profile and the project scope.

## December 9 workshop follow-up

The [JetBrains Air workshop](https://luma.com/lxgczmrp) demonstrated reviewing a focused change and sending specific feedback to the agent. We applied the review-and-check cycle to one task. The reviewer page originally required the local Ghost audit, which restricted who could try the workflow. Codex implemented a synthetic exercise whose workspace and worksheet share a single source fixture in `review-evidence.js`. The existing Ghost exercise still reads its local audit. The synthetic version can open directly from the built files and labels its downloadable results.

We ran WebStorm 2026.3.0.1's offline inspection with the Scouting profile on a source-only copy. The standalone inspection left standard JavaScript references such as `Array.push` unresolved. We verified runtime behavior through Chrome. The first browser run found that the local server matched the full URL, including the query, against its route list. We fixed the route lookup to use the pathname and then checked both datasets again.

The browser check exercises both historical arms, both local synthetic arms, and both arms opened from the static preview. It checks the shared counts and round references, download contents, and the absence of requests for the local data endpoint or historical bootstrap in the static build. `node --test coach-engine.test.mjs evidence-model.test.cjs` covers the decision and evidence checks. These are scripted checks. No participant results were collected during this change.
