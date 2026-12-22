# Product review against the five judging criteria

Reviewed on 27 November and updated on 1 December 2026. The comparison covers public submissions, the organizer's previous winners, and a sample of cross-market tools. Published capabilities are attributed to their authors.

| Reference | Published workflow | What matters for this build |
|---|---|---|
| [SIGHTLINE](https://devpost.com/software/sightline-6iy3s1) | Utility heatmaps, Operator profiles, self-scout and anti-strat cards over an archive of 857 series. Its entry labels ballistic landing estimates and discloses gaps in timing and Operator evidence. | Adopt the same standard of explicit provenance. Our round detail traces caster coordinates to the locked cell, and aggregate rates retain their measured denominator. |
| [Cirrus](https://devpost.com/software/cirrus) | Findings with sample sizes, spatial maps, round references and an anti-strat plan. The entry documents Junie's role in the brief, game plan and tests. | A card and a development-tool story already have direct competition. Our coach can check the same locked cell across time, see why a period was excluded, and carry the decision into a practice queue. |
| [Utility Fingerprint](https://devpost.com/software/utility-fingerprint) | Reports ingestion of 856 GRID series, calibrated phase-aware map overlays, and fact-checked report claims linked to their dashboard evidence. Lists trends across tournament stages as future work. | Calibrated presentation remains a gap. We added a cross-period view that separates how often a cast occurs from which cell the player used when casting. |
| [C9 StratLens](https://devpost.com/software/c9-stratlens) | Utility maps, Operator profiles and coach-facing counterplay. Reports synchronizing 674 cast aim vectors and lists longitudinal profiling across tournament splits as future work. | The current workspace keeps the locked cell at the same grid position across periods so the viewer can compare the same tactical location. |
| [SABR](https://morat.ai/) | Professional review with synced VOD, cross-time opponent analysis, scrim ingest and cited rounds | Competing on VOD and collaboration needs a different scope. The present workflow can be tested locally without an account or media import. |
| [ValCoach](https://valcoach.gg/tools/valorant-coaching-tool) | Match review connected to team strategy, practice schedules and access management | A saved decision now carries an owner, review date, status, and coach notes. This board is local to one browser. |
| [C9 StratOS and Spector](https://blog.jetbrains.com/blog/2026/04/16/sky-s-the-limit-hackathon-180-projects-connecting-developers-and-esports/) | The previous edition's winning coaching assistant and report generator | The organizer highlighted clear pattern inspection and repeatable match preparation. Each card includes the decision, the case identity and the next step. |
| [OP.GG Korea](https://op.gg/ko/valorant/replay), [VALOPEDIA](https://valopedia.net/en/premium) and [Lingxin](https://lingxindata.cn/) | 2D replay, round-level VCT analysis, and Chinese-language lineup and map coverage respectively | Keep round evidence easy to find and the UI usable across languages. VALOPEDIA currently lists its own replay and scrim features as in progress. |
| [Offangle](https://offangle.pro/) and [ValStrat](https://valstrat.gg/) | Replay-derived round review and a collaborative practice book with roles, diagrams and timing | Move directly from a verified decision to a printable drill or follow-up. The app uses caster coordinates from the official event feed. |
| [ggViz, CHI PLAY 2022](https://arxiv.org/abs/2107.06495) | Research prototype for finding comparable competitive game states and reviewing them visually, tested in case studies and expert interviews | Use search to get to the evidence quickly and measure the workflow separately with people unfamiliar with the app. |

## What has been verified

The [official rubric](https://cloud9.devpost.com/rules) covers technological implementation, design, potential impact, quality of the idea, and presentation.

| Criterion | Verified evidence | Open gap |
|---|---|---|
| Technological implementation | Rebuilt the historical cases from the pinned GRID source and checked the totals. The aggregation module and the local language classifier have separate regression checks. A chronological analyst manifest can add a separately labeled exploratory case. See [tool evidence](AI_SHOWCASE.md). | Broader field coverage, independently validated new cases and first-run packaging. |
| Design | One workspace connects the locked zone, time periods, agent selection, round details, practice board and coverage index. The evidence finder opens existing views in four languages. The coordinate grid uses the same extent across periods. | A calibrated map overlay and observed usability with coaches. |
| Potential impact | A defer decision carries directly into a review task with an owner, date and notes. A labeled synthetic example exercises the adoption workflow, editable coach target, saved follow-up and printable decision card. | Coach performance and time savings still need observation. Real adoption needs independent evidence. |
| Quality of idea | Three locked checkpoints preserve case selection and the independent-check outcome. The latest 48 reserved series stayed unopened. Agent absence and missing telemetry are separately visible. | No new recommendation reversal met the prospective acceptance rules. |
| Presentation | The timed end-to-end command rebuilds the historical evidence and opens five fresh Chrome profiles. It verifies round navigation, practice follow-up, reload and export. The reviewer page runs the same two tasks with either the workspace or a manual worksheet and exports the results. | Collect sessions from actual unfamiliar participants and review their answers. |

## What changed in the Ghost Gaming case

The locked-cell rate in reserved validation is 7/19. All 19 measurable Cypher rounds had a qualifying buy-phase cast. Twelve had casts only in other cells. In discovery, 60 of 64 measurable rounds had a qualifying cast and 38 of those 60 included the locked cell. The location split gives the coach a specific question to investigate, starting with Round 14 in series 2934570. The reserved Cypher observations come from one series, so a change in location preference across matches remains unconfirmed. The 25 rounds played without Cypher are shown separately in agent selection.

## What the Cloud9 self-scout found

The archive review added six evidence views across Cloud9 and Cloud9 GC. On Pearl, 14 of 36 earlier measurable rounds included a Trapwire cast from the locked caster cell, compared with 3 of 36 later. A qualifying cast occurred in 35 and 31 rounds respectively. Each window covered three series. This gives Cloud9 a concrete location change to review in its own historical matches. The later period is exploratory, and the workspace keeps the drill decision under review. [Official self-scout guidance](https://cloud9.devpost.com/details/submission-specifics)

## Coach evaluation tasks

Give every reviewer the same two questions in the same order. Alternate the assigned method between participants who are unfamiliar with the case and use a fresh browser profile for each session. Each person completes one method so they encounter the chosen case only once. Use comparable devices and instructions in both arms. Conduct real-data sessions only with people who may see the evidence under the [GRID license](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md).

The local `/reviewer-check` page records both task times and reveals the checks at the end. The worksheet gives reviewers the same recommendation, counts, round references and review condition. Aim for six to eight participants across both methods. Four participants can form an exploratory pilot. Download each session JSON and give the written answers to a reviewer who does not know which method produced them. Report the total assigned and completed for each method, the number of complete handoffs and records with the correct rationale, and median task times. `node review-check.mjs --rebuild` measures scripted browser execution.

1. **Coverage judgment.** From Ghost on Haven, decide whether to reserve a location-specific drill and explain why. Expected evidence: 7/19 in one series and 25 defensive rounds without Cypher.
2. **Trace and follow-up.** Find one supporting round in the reserved matches and record its series, round and patch. A complete handoff identifies the task, an owner, a due date and the evidence required before revisiting the drill. For Ghost, the follow-up is to collect measurable Cypher rounds from two more eligible series and reassess with three contributing series in total. Record whether each element is present before looking at timings.

For the synthetic exercise, open `/reviewer-check?dataset=synthetic` or `reviewer-check.html` in the built preview. Both arms use the Demo Team fixture. It has 14/24 supporting rounds in simulated discovery, 2/8 in simulated follow-up from one contributing series, and 17 defensive rounds without Cypher. A complete handoff states the synthetic review condition shown by both arms. Report these as synthetic-case usability results and keep them separate from any historical Ghost sessions.

The geometric grid uses caster coordinates. Video offsets, exact utility landing sites, and team-wide synchronization need separate evidence or infrastructure.

The [category instructions](https://cloud9.devpost.com/details/submission-specifics) ask for tactical findings that coaches can inspect visually. The finder routes users to existing views. There are no generated tactical facts. The [GRID data terms](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md) allow showing project results to organizers and including small excerpts needed to demonstrate the project. Local packets and the index are excluded from any public package.
