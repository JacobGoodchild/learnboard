# learnboard — working notes / hand-over log

Overnight build (started 2026-12-08 21:24 UK, run until ~07:30 UK 2026-12-09).
Brief: online tutoring room (big whiteboard, instant LaTeX, voice, call layout, pluggable tutor brain, animations).
Work on `main`, push little and often. On restart: read this file, `git log`, `git status`, never redo committed work.

## Wake-ups (send_later scheduled tasks)
- Rolling: trig_01U2cbgVG9A9Zke7KNNivCbc (22:20Z) — push back after commits (delete + recreate).
- Backups: trig_01QPuzakLQeyYjCpdWKGXT41 (23:00Z), trig_01LExJexLjtNexvbME5JzbWt (00:30Z),
  trig_01QkQfuTrtnEg9xPyDqf9uwg (02:00Z), trig_01VJPfwKuqtr4jhfb2N9f4Hc (03:30Z),
  trig_01P6AdL5BQgiiXcfyZqTiSgL (05:00Z), trig_015JkaigXaZSY1QHDw1KUw1n (06:30Z).
- Near 07:30 UK: cancel all leftovers (list_triggers + delete_trigger).

## Stack / decisions
- Vite + vanilla TypeScript, no UI framework. Fabric.js v7 (MIT) for the board (NB: v7 default origin is center).
- perfect-freehand (MIT) for pressure strokes; MathJax (Apache-2) tex→SVG for board maths; KaTeX (MIT) for chat/captions/preview.
- pdf.js (Apache-2) for PDF import, jsPDF (MIT) for PDF export, lucide (ISC) icons, Inter (OFL) font.
- Deploy: GitHub Actions builds and pushes `dist` to `gh-pages` branch (Pages API is not reachable from this session).

## Status
(see sections below, newest at bottom)

## Done

## Next

## Known problems
