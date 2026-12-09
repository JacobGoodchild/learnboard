# learnboard — working notes / hand-over log

Overnight build (started 2026-12-08 21:24 UK, run until ~07:30 UK 2026-12-09).
Brief: online tutoring room (big whiteboard, instant LaTeX, voice, call layout, pluggable tutor brain, animations).
Work on `main`, push little and often. On restart: read this file, `git log`, `git status`, never redo committed work.

## Wake-ups (send_later scheduled tasks)
- Rolling: trig_01MdfQ66dPykFSjEVp4CCi6t (06:16Z) — push back after commits (delete + recreate).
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
- 22:00 Core room live in code: board (pen/highlighter/eraser stroke+area/shapes/text/sticky/select/pan/zoom/undo/pages/backgrounds/paper),
  LaTeX editor (MathJax SVG on board, KaTeX preview, quick-insert), graph tool (own safe parser, tested), 7 animations,
  call tiles/captions/chat/callbar, browser TTS/STT, tutor brain interface + TutorHands executor + scripted demo brain,
  autosave (IndexedDB), lessons list + templates, summary at end, PNG/PDF export, image/PDF import, shortcuts.
- Deploy workflow pushes dist to gh-pages OK. Site still 404 => Pages probably needs enabling in repo Settings (can't via API here).

- 22:00 WebLLM brain (worker, licence-checked models) + Ollama brain + Tutor settings tab. Tested: Qwen3-0.6B downloads+loads on SwiftShader (replies very slow there = no real GPU).
- 23:00 Handwriting→LaTeX: src/handwriting/mfr.ts (pix2text-mfr-1.5, MIT, onnxruntime-web wasm, HF download w/ confirm, Cache API). Tested in browser. README added.

- 23:15 Follow-tutor toggle, formula sheet tab, lesson save/open as file, private STT (Whisper base.en in worker,
  src/voice/whisper*.ts), board maths in transcript. Ollama path verified with a fake local server (all actions OK).
- Decision: Kokoro/Piper TTS skipped: phonemizer is espeak-ng (GPL-3.0). Browser voices only.

- 23:25 Animations: transformations + normal distribution (more.ts, tested). Demo brain routes to all anims.
  Summary: transcript download. Tablet (iPad Pro landscape + iPad Mini portrait) checked OK.

- 23:40 Plot button on selected maths, free-spot placement, hold-to-tidy shapes (src/board/recognize.ts + tests, setting snapShapes),
  lesson import hardened (data: URLs only), friendly GPU-lost message.
- 23:45 Protractor + ruler tools (animations/tools.ts, def.tool = no card). Tutor reads student ink: handwriting/lines.ts
  groups strokes, convert.ts readStudentWriting (only if MFR cached), BoardSummary.handwriting, setting tutorReadsInk.
  Verified with fake Ollama: request contains "(1) $\frac{1}{2}$".
- NB: python heredocs with backslashes sometimes trip a safety check; use Edit/Write tools for those edits.

- 22:50 Installable + offline (vite.config.ts serviceWorker plugin writes sw.js; ignoreVary needed, preview sends Vary: Origin).
  Verified: server stopped, reload still opens the app. Tile avatar/label overlap fixed.
- 22:55 BUG FIXED: subclass customProperties replaced the base list, so author/oid were lost on reload
  (objects.test.ts guards it). Typed text now author 'user'. Friendly Ollama-unreachable message.
- 23:15 a11y pass (axe clean except intentional user-scalable=no), plain-English LaTeX errors + repairTex for AI output,
  parser accepts \[ \] / \( \) / ```latex, graph key (texToPlain), spoken maths upgrades,
  practice questions without AI (src/tutor/practice.ts, 10 topics, auto-marking typed/handwritten) wired into demo brain.
- 23:25 Lesson notes PDF (src/lesson/notes.ts), brain plug-in docs, Practice starter, graph trace on hover.
  Worker restarted ~23:30-03:30 (lost time). Backups 23:00/00:30/02:00/03:30 already fired.
- 23:20 Phone layout (<=520px), animations newton-raphson / binomial / maclaurin (extra.ts + tests), anims placed in free spot.
- 03:40 AI tutor can set auto-marked practice questions ([question: topic] command, answer kept in board summary),
  update toast after redeploy (vite:preloadError), demo summary reports practice results (checked in browser).
- 04:00 Storage-blocked browsers: "Not saved" status + save-as-file offer, images kept in memory. Tool rail fits short laptop
  screens (zoom controls move beside it under 700px tall). Copy LaTeX button. Stylus eraser end / side button erase.
  Practice: +linear, expand, fractions, indices (10 topics), 'unfinished' verdict, topic picker chips. Undo history capped
  by size (busy page was 330 MB). iOS speech unlock on first tap; build target includes safari15 (no static blocks).
- 04:00 Self-view camera on You tile (local only), take-a-photo insert (menu on the image button), README Pages steps.
- 04:20 Countdown timer tool (realTime anim flag), third-party-licences.txt generated at build (linked in Settings),
  README table fixed, 'Ask tutor' on a selection (BoardItemSummary.selected; demo helpWith), optbar placed between rail and tiles.
- 04:30 Tutor maths "writes in" (clip wipe, reduced-motion safe) + scrolls into view, two-tab warning (BroadcastChannel),
  graph key points (src/math/keypoints.ts + tests, showPoints), makeRoom so tutor items don't overlap work,
  AI told exact graph facts (summary.facts), Ollama local-network prompt note.
- 04:50 Demo tutor: requests mid-question aren't marked as answers, 'next' skips, differentiate/integrate polynomials
  step by step (src/tutor/polyCalc.ts), formula lookup (src/math/formulas.ts, findFormulas), hello/bye. Chat stays pinned
  to newest message. Board.liveInsets keeps tutor work clear of rail/page strip. src/tutor/sanitize.ts cleans every
  action (fuzzed 600 junk actions). Practice accepts mixed numbers; factorised quadratic = 'unfinished'.
- 05:00 Demo tutor solves linear/quadratic equations (polyCalc.solveEquation), 'find dy/dx for', capabilities chips,
  summary lists what was covered (rendered with KaTeX; plain maths in PDF). AI told exact equation solutions
  (equationFacts → summary.facts, "solved exactly"), prompt says trust them. Welcome card touch wording.
- 05:25 Exact surd answers (1 ± √2), answers spoken from LaTeX, simultaneous equations by elimination
  (src/tutor/simultaneous.ts), Ask tutor on a selected equation solves it / on an expression offers d/dx, ∫, plot,
  cleanSolve strips 'the equation … for x'.
- 05:20 Plot after solving (sol.plot) + "crosses the x axis" line, expand/factorise (src/tutor/algebra.ts),
  calculus with negative/fractional powers (parsePowers, integralTex → ln|x|), tool rail compact ≤740px tall,
  nice() keeps short exact decimals, CI runs typecheck.

- 05:25 Differentiation practice includes 1/x and root x terms; README 'Known limits' section.

- 05:30 Demo tutor: equations with brackets / x/2, honest "can't do that" replies, shape formulas, fixed (x+1)^10 wrong answer, fuzz test.
- 08:35 FINISHED. Worker was down ~05:30-08:35. All learnboard wake-ups fired; none left. CI green.

- 11:30 (day session, user asked for 1 hour): voice to maths (src/voice/spokenMaths.ts: speechToLatex,
  mathsInSpeech, writeCommand), voice board commands (src/voice/commands.ts), Instant maths
  (src/handwriting/autoMath.ts, setting autoMath, toggle in pen bar, skips words/circles/annotations),
  Say it in maths editor, hints escalate to steps, definite integrals, Ollama guide (src/app/ollamaGuide.ts),
  default Ollama model qwen3:4b. Backup wake-up trig_01QdEa7FRDgefY9GF7Bzer2y (11:48Z).
- 11:45 Demo tutor answers "why?" with the idea behind its last method (IDEAS in demoBrain), bracket
  equations give the AI exact answers (actions.ts bracketFacts), Convert-all-writing button / "convert my
  writing" (autoMath.convertAll), ink dims while being read, "Check my answer" chip after a converted
  line with "=" (ChatPanel.addSuggestion), spoken maths: all squared, degrees, percent of, fractions in
  words, sums, limits, to the half, inverse trig, x bar, P(A|B), full quadratic formula; "read it out";
  options bar edge fade on phones. Session ended ~11:45; all wake-ups deleted.
- 13:00 MFR model: site's own copy (deploy.yml copies it into public/models/mfr at build; gitignored),
  pinned HF revision 1cef9f0b + SHA-256 checked in CI and in cachedFetch (modelCache.ts FetchOptions).
  Instant maths accuracy: rasterizeStrokes frames ink at least 3:1 wide (reader squashes to 384x384; lone
  2/3/x were misread) + min stroke thickness; tidy strips all font commands/junk symbols; autoMath waits
  2s, waits while pointer hovers near, re-reads old+new ink together when a line is continued (inkOf).
  Experiments: scratchpad exp4/exp5.cjs on the dev server (import /src/... in page, synthetic strokes).

## Next
- (idea) very thick pens still read worse: try drawing the centre line at one steady width instead of the pen outline.

## Known problems
- WebLLM reply generation cannot be tested here: SwiftShader software GPU loads the model (6s) but loses the device after ~10 min with no token. Real GPUs needed. Reply path verified via fake Ollama server.

