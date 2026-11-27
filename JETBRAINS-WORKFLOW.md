# WebStorm workflow

We used the installed WebStorm 2026.3.0.1 code inspector to review the JavaScript, HTML, and JSON in this project. The project keeps its inspection profile in [Scouting.xml](.idea/inspectionProfiles/Scouting.xml). Its module excludes the local GRID audit, generated reports, and IDE caches under `.local/`.

The inspection flagged implicit runtime globals and ambiguous result types where the two GRID feeds were read in parallel. We removed a CommonJS export that the browser script did not need, imported the Node.js command-line arguments explicitly, and introduced a shared, typed pair of feed results for scouting and coverage scanning. The loader still reads both feeds concurrently.

After the edits, we reran the Lotus GRID audit using its existing discovery lock. It returned 12/36 in discovery and 5/16 in validation, with the same defer decision. The generated JSON passed the audit schema. We also verified that the utility-only scan loader reads a real series and matches Shear events to the ability supplement.

The source-only WebStorm recheck finished. Its standalone inspection environment reported unresolved standard JavaScript globals such as `Number` and `Date`, so we do not report a warning-free inspection.

The inspection is available in WebStorm under **Code → Inspect Code**. Select the **Scouting** profile and the project scope.
