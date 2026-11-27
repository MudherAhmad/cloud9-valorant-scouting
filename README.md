# VALORANT Scouting

A pre-match review for coaches deciding whether an opponent's recurring setup still deserves practice time. The opening screen shows the Ghost Gaming case on Haven. Select **How was this calculated?** to see how rounds without Cypher affect the decision.

Open [coach.html](coach.html) directly in a modern browser. It works offline and shows the aggregate Ghost Gaming case by default. To inspect its individual rounds, use **Open local audit** and choose `.local/ghost-evidence.json` if you have the local data. The same control can load `.local/prospective/validation.json`.

The coach card supports adopt, adjust and defer. The adoption and adjustment cards explain the drill, roles, timing, success criteria and available round references. The editable **Coach Target** is a template suggestion. The defer card shows the evidence gap and the agent-selection context.

## What this batch found

The prospective run planned 12 team/map cases and admitted zero after discovery. Its reserved validation telemetry stayed closed. Ghost Gaming remains the documented example of deferring a location decision, with 7 supporting rounds out of 19 measurable and 25 defensive rounds outside the location question because Cypher was absent.

Three local Git checkpoints record the [protocol and manifest fingerprint](PROSPECTIVE-PLAN.json), [discovery decisions](PROSPECTIVE-DISCOVERY.json), and [validation disposition](PROSPECTIVE-RESULTS.json). The [protocol](PROSPECTIVE-PROTOCOL.md) explains the locks and coach card. [WebStorm workflow](JETBRAINS-WORKFLOW.md) records the role of the installed JetBrains IDE.

Raw GRID feeds and granular audits are kept local under the [Cloud9 starter data license](https://github.com/cloud9esports/stl-hackathon-2026-grid-starter/blob/main/LICENSE.md).
