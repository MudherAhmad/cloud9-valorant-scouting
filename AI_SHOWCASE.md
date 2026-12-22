# Development workflow evidence

## What we used

WebStorm 2026.3.0.1 is the JetBrains tool used on this project. The installed IDE's code inspector ran the Scouting profile recorded in Git at `b38c49d:.idea/inspectionProfiles/Scouting.xml`. Codex assisted with implementation and review. We recorded the tool work, code changes and independent runtime checks.

## First inspection and corrections

WebStorm reported an unnecessary CommonJS export in the browser statistics code, unresolved implicit Node.js globals, and ambiguous parallel feed result types in the scouting code. We removed that export, imported the Node arguments explicitly, and gave the concurrent feed reads a shared result structure. The same locked Lotus audit still reproduced 12/36 in discovery and 5/16 in validation. See [the recorded workflow](JETBRAINS-WORKFLOW.md).

## Focused follow-up

A later WebStorm pass inspected local copies of the workspace aggregation module and its tests. The standalone inspection environment reported unresolved JavaScript built-ins and methods, including `Map`, `Set`, and `Number`. We treat the inspection as a recorded tool session and verify execution separately with the Node and Chrome checks. Run `node --test coach-engine.test.mjs` for decision and data-integrity checks or `node workspace-smoke.cjs` for the working coach flow.

The regression checks verify different treatment for absent agents, missing observations and unavailable series. The browser check follows a real Ghost case from a cell to its rounds, saves a decision to the practice board, checks that the board survives reload, and verifies the exported follow-up. Additional fixtures exercise failure states without presenting those fixtures as GRID results.

## Building and checking the evidence finder

The coaching UI already had five useful evidence views. Codex helped build a local text classifier and connect these views to the query field. The model learns vocabulary and character patterns from author-written examples in four languages. The audited calculations and the coach's drill decision remain deterministic. The finder sends no query or match data to an external service.

We ran WebStorm's Scouting profile on the classifier, the UI integration and its test definitions. The inspector flagged unnecessary character classes in Arabic text normalization. We simplified the expressions. A second inspection in a fresh source directory cleared the regular-expression findings, and the same language tests passed. The standalone inspection environment continued to report unresolved browser and Node built-ins, so the executable tests provide the runtime verification.

The language test uses 20 phrases withheld from the example corpus. The classifier routed 19 to the expected view and abstained on one. It also rejected the unrelated phrases in a separate test. This is a small author-written evaluation. The Chrome check separately exercises an Arabic query against the coverage panel, reopens a saved synthetic drill with its edited target, and generates its printable card.

## Applying the Air workshop to participant testing

The December 9 Air workshop showed how to scope an agent task, review its diff and follow up on a specific problem. We applied that process to the reviewer exercise. Codex implemented a shared synthetic fixture for the workspace and worksheet, and WebStorm inspected the browser and build source. The browser check exposed a query-string routing failure on the local server. We corrected it and verified that both arms could complete the exercise and export their scores, written answers and elapsed times. The static package exercises the same flow from files, without requesting GRID evidence. See [the verification record](JETBRAINS-WORKFLOW.md#december-9-workshop-follow-up).

For the [Best AI-Powered Workflow Story](https://cloud9.devpost.com/rules), the recorded project tools are WebStorm and Codex. Air was the subject of the workshop. The local classifier is a feature of the coaching product.
