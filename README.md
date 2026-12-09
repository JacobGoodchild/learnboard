# learnboard

An online tutoring room that runs in the browser: a big whiteboard, instant maths, voice, and a
pluggable tutor "brain". Everything runs on the student's own device. There is no server, no
account and nothing to pay for.

Live site: https://jacobgoodchild.github.io/learnboard/

## What's in it

**Whiteboard**
- Pen (pressure-sensitive with a stylus), highlighter, eraser (whole strokes or just the part you rub out)
- Tablets: one finger pans when a stylus is in use (so your palm doesn't draw), two fingers pinch to zoom;
  a stylus's eraser end or side button rubs out without changing tool
- Lines, arrows, rectangles, ellipses, triangles, axes; text boxes and sticky notes
- Hold-to-tidy: draw a rough line, circle, triangle or box and keep the pen still for a moment to
  turn it into a neat shape (can be switched off in Settings)
- Select, move, resize, rotate, copy/paste, duplicate, lock, layer order, undo/redo
- Pan and zoom (trackpad, wheel, pinch), fit to content
- Plain, squared, dotted and graph paper; light or dark paper
- Multiple pages with thumbnails
- Insert images and PDFs (choose which pages), or take a photo of written work with the camera; export the board as PNG, or the lesson as PDF notes
  (board pages followed by the conversation with typeset maths)
- See-through protractor and ruler (in the animations gallery) to measure on the board, and a countdown
  timer for timed questions
- Laser pointer; autosave to the browser (if the browser blocks storage, as some private modes do,
  it says so and offers to save the lesson as a file)
- Installable: use your browser's "Install app" or "Add to Home Screen". After the first visit it
  opens without the internet (AI models need to be downloaded once while online)

**Maths**
- Type LaTeX with a live preview and quick-insert buttons; it lands on the board as a sharp,
  movable object (double-click to edit, or copy its LaTeX); pasting LaTeX opens it in the editor
- **Instant maths**: switch it on in the pen's toolbar, then write and pause: your handwriting turns
  into typed maths in the same place, size and colour (one tap undoes it). Notes in words and circles
  round work are left alone. Or select some writing and press **To maths**, or press the button beside
  Instant maths (or say "convert my writing") to convert everything already on the page. All of these use the Pix2Text-MFR
  model (MIT), downloaded once (~120 MB, after asking) and run on your device. The site carries its own
  copy of the model (added when it is built), so it also downloads on networks that block Hugging Face
- **Say it**: speak maths and it's written properly, e.g. "x squared minus thirteen x plus forty
  equals zero" becomes $x^2 - 13x + 40 = 0$. Works when talking to the tutor, with "write …" to put it
  straight on the board, and with the **Say it** button in the maths editor. Fractions ("over",
  "all over"), powers, roots, brackets, sin/cos/tan, logs ("log base 2 of x"), modulus, subscripts
  ("u sub n"), factorials, "all squared", degrees, percentages, fractions in words ("two thirds of"),
  inverse trig ("inverse sine of"), means ("x bar"), probability ("p of a given b"),
  sums ("sum from r equals 1 to n of"), limits ("the limit as x tends to 0 of"), dy/dx and integrals
  are understood
- Graph plotter for one or more functions (`y = …`, `x = c`), with a colour key; point at a curve
  (select or hand tool) to read off its coordinates, or tick **Mark key points** to label where curves
  cross the axes, their turning points and where they meet
- A formula sheet (algebra, trigonometry, calculus, mechanics and statistics) in the maths editor:
  click a formula to put it on the board
- Maths renders in the chat and captions too
- Interactive animations: unit circle, transformations of graphs, Argand diagram, tangent from first
  principles, Riemann sums, Newton–Raphson, Maclaurin series, normal and binomial distributions,
  simple harmonic motion, projectiles, electric fields — each with sliders

**Call**
- Tutor and student tiles that glow when speaking, live captions, chat and transcript
- Optional camera on your own tile (shown only on your screen, never sent anywhere)
- Push-to-talk (hold the button or the **Q** key) or hands-free speech recognition, using either the
  browser's built-in recognition or a private on-device option (Whisper base.en, ~80 MB, after asking)
- Voice commands, so you can keep your hands off the trackpad: "undo", "rub that out", "new page",
  "next page", "zoom in", "red pen", "eraser", "turn on instant maths", "convert my writing",
  "read it out" (hear the newest maths read back)
- Dictation: say "start writing" and everything you say goes on the board line by line, words and
  maths together ("so x equals thirteen over two plus or minus three over two"), until "stop writing"
- The tutor speaks with your browser's voices (picker and speed in Settings)
- Lesson timer, lesson history, templates, end-of-lesson summary

## Tutor brains

Pick one in **Settings → Tutor**. The site works fully without any AI.

| Brain | What it is | Where it runs |
| --- | --- | --- |
| Demo tutor | A scripted lesson (completing the square, unit circle) plus endless practice questions (linear equations, expanding brackets, fractions, indices, quadratics, differentiation, integration, simultaneous equations, turning points, SUVAT) with hints, worked solutions and automatic marking of typed or handwritten answers. It can also solve linear, quadratic and simultaneous equations ("solve x^2 - 5x + 6 = 0", "solve 2x + y = 7 and x - y = 2"), expand brackets and factorise ("factorise x^2 + x - 6"), differentiate or integrate step by step, including negative and fractional powers ("differentiate 3x^2 - 4/x", "integrate √x") and look up formulas ("what's the cosine rule?") | Your browser |
| In-browser AI | Small open models (Qwen3 0.6B / 1.7B / 4B, Qwen2.5 1.5B — Apache-2.0; Phi-3.5 mini — MIT) run with WebLLM. Needs a browser with WebGPU (recent Chrome or Edge). Downloads once (0.4–2.3 GB, shown before you agree) | Your graphics card |
| Ollama | Talks to a model you run yourself with [Ollama](https://ollama.com) | Your computer |

To use Ollama, the site needs permission to talk to it. Start Ollama with the site allowed, e.g.

```sh
OLLAMA_ORIGINS=https://jacobgoodchild.github.io ollama serve
```

then pull a model (`ollama pull qwen3:4b`, Apache 2.0 licence; `qwen3:8b` if you have 16 GB of memory) and press **Connect** in Settings.
If you choose a different model, check its licence allows your use. If the browser asks whether the
site may use devices on your local network, choose Allow (that's how it reaches Ollama). Use Chrome,
Edge or Firefox for this: Safari may refuse.

AI tutors can also set questions from the built-in practice generator (`[question: integration]`);
they are then told the exact answer and worked solution, so even a small model marks reliably.

Once the handwriting reader has been downloaded, the tutor is also told what the student has
written with the pen (read line by line on the device), so it can check working. This can be
turned off in **Settings → Tutor**.

### Plugging in your own brain

A brain is anything that implements `TutorBrain` (`src/tutor/types.ts`). For each turn it gets
what the student said, the conversation so far and a description of the board (every item with
its position, the maths on it, and the student's handwriting if it has been read), and it
yields steps: things to say, board actions, pauses and reply suggestions. A minimal example:

```ts
import type { TutorBrain } from './types';

export const echoBrain: TutorBrain = {
  id: 'echo',
  name: 'Echo tutor',
  async *respond({ text, board }) {
    yield { say: `You said: ${text}. There are ${board.items.length} things on the board.` };
    yield { action: { type: 'write_latex', latex: 'e^{i\\pi} + 1 = 0' } };
    yield { action: { type: 'highlight', target: 'last', style: 'circle' } };
    yield { suggest: ['Again', 'Plot something'] };
  },
};
```

Board actions: `write_latex`, `write_text`, `sticky_note`, `draw_shape`, `draw_arrow_between`,
`highlight`, `point_at`, `plot`, `insert_animation`, `focus`, `new_page`, `goto_page` and
`clear_page` (see `BoardAction` for their options). Register a brain in `src/tutor/brains.ts`
(`brainFor`) and add a card for it in `src/app/tutorSettings.ts`. Language-model brains can reuse
`src/tutor/llm/protocol.ts`, which turns plain model text (`$$…$$` lines and `[plot: …]`-style
commands) into these steps, so even small models can drive the board.
Every action is checked before it runs (`src/tutor/sanitize.ts`): fields of the wrong type are
dropped or fixed, and an action missing what it needs is skipped with a warning in the console,
so a confused brain can't break the board.

## Known limits

- **The room is for one student and an AI or scripted tutor.** There is no server, so there is no
  live link to a human tutor on another computer.
- **The in-browser AI needs a reasonably modern graphics chip** (WebGPU, in recent Chrome, Edge or
  Safari). On older or low-power machines it may be slow or not offered. Running a model with Ollama
  on the same computer is the fallback.
- **Spoken maths follows fixed phrases**, not AI. It handles school and A-level maths said in the
  usual way, but unusual wording can come out wrong; you can always say "undo" or edit the maths.
  Matrices and vectors aren't understood yet.
- **Instant maths guesses** from the shape of your writing, so a quick x can look like another
  letter, and very messy writing may not convert. Words and drawings are left as handwriting.
- **Small AI models can slip up on maths.** For graphs and equations on the board, the room works out
  the key facts exactly and hands them to the model, but it's still worth checking its working.
- **The demo tutor follows a script.** It understands set phrases ("solve …", "differentiate …",
  "give me a question on fractions"), not free conversation.
- **Handwriting reading** works best on neat, single lines of maths. Messy or crowded working can be
  misread, so the tutor shows what it read.
- **Voices and speech recognition depend on the browser.** Firefox has no built-in speech
  recognition: use the private on-device option in Settings → Voice, or type.

## Privacy

- Lessons are saved only in your browser (IndexedDB).
- Browser speech recognition in Chrome and Edge sends your audio to Google or Microsoft to be
  transcribed; Settings says so plainly. Choose "Private, on this device" in Settings → Voice to
  keep your voice on your device instead. Typing always works too.
- The in-browser AI, handwriting and private speech models run on your device after downloading.
- Neural text-to-speech voices (e.g. Kokoro) were left out on purpose: they rely on espeak-ng,
  which is GPL-licensed. The tutor uses your browser's own voices.

## Developing

```sh
npm install
npm run dev        # local dev server
npm test           # unit tests (vitest)
npm run typecheck
npm run build      # production build into dist/
```

Pushing to `main` runs the GitHub Actions workflow, which tests, builds and publishes `dist/` to
the `gh-pages` branch. The first time, switch the site on in the repository's **Settings → Pages**:
under "Build and deployment" choose **Deploy from a branch**, pick **gh-pages** and **/ (root)**, and
save. The site appears at the link above a minute or two later.

The build writes `third-party-licences.txt` (linked from Settings) with the licence of every package
that ends up in the site.

Built with Vite and TypeScript, Fabric.js (board), perfect-freehand (ink), MathJax and KaTeX
(maths), pdf.js and jsPDF, WebLLM, onnxruntime-web and lucide icons.

## Keyboard shortcuts

V select · H pan · P pen · I highlighter · E eraser · L line · A arrow · R rectangle · O ellipse · Y triangle ·
T text · N sticky note · K laser · M maths · G graph · Q (hold) talk · Shift+1 fit ·
Ctrl/Cmd+Z undo · Ctrl/Cmd+Shift+Z redo · Delete removes the selection
