import { TOPICS, makeQuestion, topicFromText, topicLabel, type Question, type TopicId } from './practice';
import { findFormulas } from '../math/formulas';
import { solveSimultaneous } from './simultaneous';
import { expand, factorise, solveWithBrackets } from './algebra';
import { antiderivative, cleanSolve, derivative, integralTex, parsePoly, parsePowers, plainFromTex, polyTex, solveEquation, steps, type Solution } from './polyCalc';
import type { TutorBrain, TutorInput, TutorStep } from './types';

/**
 * A scripted tutor that needs no AI at all. It runs a short mini-lesson and reacts to a few
 * keywords, so every part of the room (speech, captions, board actions, animations) can be
 * tried and shown off.
 */

const SUGGEST_START = ['Start the demo lesson', 'Give me a practice question', 'Show me the unit circle', 'Plot y = sin(2x)', 'What can you do?'];

/** "solve 3x + 5 = 20": the working, line by line. */
function* solving(sol: Solution, covered: string[], next?: string[], onBoard = false): Generator<TutorStep> {
  covered.push(`solved $${sol.lines[0]}$`);
  const intro = {
    linear: 'Get the x terms on one side and the numbers on the other, then divide.',
    factorise: 'Rearrange so one side is zero, then factorise. If two brackets multiply to zero, one of them must be zero.',
    repeated: "Rearrange so one side is zero. It's a perfect square, so there's just one answer.",
    formula: "Rearrange so one side is zero. This one doesn't factorise nicely, so we use the quadratic formula.",
    none: 'Rearrange so one side is zero and work out b squared minus 4 a c. It is negative, so there are no real solutions: the graph never crosses the x axis.',
    simultaneous: 'Number the equations. Make one letter match in both, then add or subtract to get rid of it. Solve for the other letter, then substitute back.',
    parallel: "These two lines have the same gradient, so they never cross at a single point. There isn't one solution.",
  }[sol.how];
  yield { say: sol.intro ?? intro };
  // when the equation is already on the board (the student selected it), don't write it again
  const from = onBoard && sol.how !== 'simultaneous' && sol.how !== 'parallel' && sol.lines.length > 1 ? 1 : 0;
  for (let i = from; i < sol.lines.length; i++) {
    const last = i === sol.lines.length - 1 && sol.how !== 'none' && sol.how !== 'parallel';
    yield { action: { type: 'write_latex', latex: sol.lines[i], ...(last ? { color: '#2f9a5a' } : {}) } };
  }
  if (sol.tex) {
    const about = sol.how === 'formula' ? sol.answer.replace(/^.*which is about/, ', which is about') : '';
    yield { say: `So $${sol.tex}$${about}.` };
  }
  yield { suggest: next ?? (sol.plot ? [`Plot ${sol.plot}`, 'Give me a practice question'] : ['Give me a practice question', 'Pick a topic']) };
}

/** "differentiate 3x^2 + 1" / "integrate x^3": work it out, term by term, on the board. */
/** A limit like 2, -1, 1/2 or 0.5 as a fraction. */
function readLimit(text: string): [number, number] | null {
  const t = text.replace(/[{}\s]/g, '').replace(/[−–]/g, '-');
  const f = /^\\frac(-?\d+)(\d+)$/.exec(t);
  if (f) return [+f[1], +f[2]];
  const m = /^(-?\d+)(?:\/(\d+)|\.(\d+))?$/.exec(t);
  if (!m) return null;
  if (m[3]) return [Number(m[1] + m[3]), 10 ** m[3].length];
  return [+m[1], m[2] ? +m[2] : 1];
}

const gcdN = (a: number, b: number): number => (b ? gcdN(b, a % b) : Math.abs(a) || 1);
const fracOf = (n: number, d: number): [number, number] => {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcdN(n, d);
  return [n / g, d / g];
};
const fracTexOf = ([n, d]: [number, number]) => (d === 1 ? String(n) : `${n < 0 ? '-' : ''}\\frac{${Math.abs(n)}}{${d}}`);

/** F(x) at x = n/d, exactly. Only for whole-number powers. */
function evalAt(F: ReturnType<typeof antiderivative>, [xn, xd]: [number, number]): [number, number] {
  let n = 0;
  let d = 1;
  for (const t of F) {
    const p = t.p;
    const [pn, pd] = p >= 0 ? [xn ** p, xd ** p] : [xd ** -p, xn ** -p];
    const tn = t.c.n * pn;
    const td = t.c.d * pd;
    [n, d] = fracOf(n * td + tn * d, d * td);
  }
  return [n, d];
}

/** "3x^2 from 0 to 2", "\int_{0}^{2} 3x^{2} \, dx": the integrand and its limits. */
function definite(what: string): { body: string; a: [number, number]; b: [number, number]; aTex: string; bTex: string } | null {
  let m = /\\int\s*_\s*(\{[^{}]*\}|-?\d+)\s*\^\s*(\{[^{}]*\}|-?\d+)(.*)$/.exec(what);
  let body: string;
  let lo: string;
  let hi: string;
  if (m) [lo, hi, body] = [m[1], m[2], m[3]];
  else {
    m = /^(.*?)\s+(?:from|between)\s+(\S+)\s+(?:to|and)\s+(\S+?)[.?!]?$/.exec(what);
    if (!m) return null;
    [body, lo, hi] = [m[1], m[2], m[3]];
  }
  const a = readLimit(lo);
  const b = readLimit(hi);
  if (!a || !b) return null;
  return { body: body.replace(/\\[,;!]|\$/g, ' '), a, b, aTex: fracTexOf(a), bTex: fracTexOf(b) };
}

function* calculus(op: 'd' | 'i', what: string, covered: string[]): Generator<TutorStep, boolean> {
  const lim = op === 'i' ? definite(what) : null;
  if (lim) {
    const g = parsePowers(lim.body);
    // whole-number powers only, and never across x = 0 with a negative power
    if (g && g.length && g.every((t) => Number.isInteger(t.p) && t.p !== -1) && (g.every((t) => t.p >= 0) || lim.a[0] * lim.b[0] > 0)) {
      const tex = polyTex(g);
      const F = antiderivative(g);
      const top = evalAt(F, lim.b);
      const bottom = evalAt(F, lim.a);
      const ans = fracOf(top[0] * bottom[1] - bottom[0] * top[1], top[1] * bottom[1]);
      covered.push(`worked out $\\int_{${lim.aTex}}^{${lim.bTex}} ${tex}\\,dx$`);
      yield { say: 'Integrate as usual, but leave out the plus c. Then put in the top limit, and take away what you get with the bottom limit.' };
      yield { action: { type: 'write_latex', latex: `\\int_{${lim.aTex}}^{${lim.bTex}} ${g.length > 1 ? `(${tex})` : tex}\\,dx` } };
      yield { action: { type: 'write_latex', latex: `= \\left[${integralTex(g)}\\right]_{${lim.aTex}}^{${lim.bTex}}`, color: '#6b7a90' } };
      yield { action: { type: 'write_latex', latex: `= ${fracTexOf(top)} - ${bottom[0] < 0 ? `(${fracTexOf(bottom)})` : fracTexOf(bottom)}`, color: '#6b7a90' } };
      yield { action: { type: 'write_latex', latex: `= ${fracTexOf(ans)}`, color: '#2f9a5a' } };
      yield { say: `So the answer is $${fracTexOf(ans)}$.${ans[0] < 0 ? ' It is negative because the curve is below the x axis there.' : ''}` };
      yield { suggest: ['Give me an integration question', 'Show me the area under a curve'] };
      return true;
    }
  }
  const f = parsePowers(what.replace(/\\int|\\[,;!]/g, ' '));
  if (!f || !f.length) return false;
  const tex = polyTex(f);
  covered.push(`${op === 'd' ? 'differentiated' : 'integrated'} $${tex}$`);
  const tips = [
    ...(f.some((t) => t.p < 0) ? ['one over x is x to the minus one'] : []),
    ...(f.some((t) => !Number.isInteger(t.p)) ? ['root x is x to the half'] : []),
  ];
  if (tips.length) yield { say: `First write every term as a power of x: ${tips.join(', and ')}.` };
  if (op === 'd') {
    const out = polyTex(derivative(f));
    yield { say: 'For each term, multiply by the power, then take one off the power. A number on its own disappears.' };
    yield { action: { type: 'write_latex', latex: `y = ${tex}` } };
    if (f.length > 1) for (const line of steps(f, 'd')) yield { action: { type: 'write_latex', latex: line, color: '#6b7a90' } };
    yield { action: { type: 'write_latex', latex: `\\frac{dy}{dx} = ${out}`, color: '#2f9a5a' } };
    yield { say: `So dy by dx is $${out}$.` };
  } else {
    const out = integralTex(f);
    yield { say: 'For each term, add one to the power, then divide by the new power. Remember the plus c.' };
    if (f.some((t) => t.p === -1)) yield { say: "The one over x term is special: adding one to the power would give x to the zero, so instead it integrates to ln of x." };
    yield { action: { type: 'write_latex', latex: `\\int ${f.length > 1 ? `(${tex})` : tex}\\,dx` } };
    if (f.length > 1) for (const line of steps(f, 'i')) yield { action: { type: 'write_latex', latex: line, color: '#6b7a90' } };
    yield { action: { type: 'write_latex', latex: `= ${out} + c`, color: '#2f9a5a' } };
    yield { say: `So the answer is $${out} + c$.` };
  }
  yield { suggest: [op === 'd' ? 'Give me a differentiation question' : 'Give me an integration question', 'Show me the area under a curve'] };
  return true;
}

async function* lessonQuadratic(): AsyncGenerator<TutorStep> {
  yield { say: "Great, let's go. We'll solve a quadratic by completing the square, then look at its graph." };
  yield { action: { type: 'write_text', text: 'Completing the square', size: 28, id: 'title' } };
  yield { action: { type: 'write_latex', latex: 'x^2 - 6x + 5 = 0', id: 'eq1' } };
  yield { say: 'Here is our equation. Half of the x coefficient is minus three, so we write x minus three, all squared.' };
  yield { action: { type: 'write_latex', latex: '(x - 3)^2 - 9 + 5 = 0', id: 'eq2' } };
  yield { say: 'Expanding the bracket gives an extra plus nine, so we take nine away to balance it.' };
  yield { action: { type: 'highlight', target: 'eq2', style: 'underline' } };
  yield { action: { type: 'write_latex', latex: '(x - 3)^2 = 4', id: 'eq3' } };
  yield { say: 'Tidy up, and the squared bracket equals four.' };
  yield { action: { type: 'write_latex', latex: 'x - 3 = \\pm 2 \\quad\\Rightarrow\\quad x = 1 \\ \\text{or}\\ x = 5', id: 'eq4' } };
  yield { say: 'Square root both sides, remembering plus or minus, and we get x equals one or x equals five.' };
  yield { action: { type: 'highlight', target: 'eq4', style: 'box', color: '#2f9a5a' } };
  yield {
    action: {
      type: 'plot',
      expressions: ['y = x^2 - 6x + 5'],
      xRange: [-1, 7],
      yRange: [-5, 8],
      at: { rightOf: 'eq1' },
      points: true,
      id: 'graph',
    },
  };
  yield { say: 'Now look at the graph. It crosses the x axis exactly at one and five, our two solutions.' };
  yield { action: { type: 'point_at', target: 'graph' } };
  yield { action: { type: 'draw_arrow_between', from: 'eq4', to: 'graph' } };
  yield { action: { type: 'sticky_note', text: 'Turning point (3, −4): read it straight from (x − 3)² − 4', at: { below: 'eq4' } } };
  yield { say: 'And a bonus: the completed square form tells us the turning point is at three, minus four.' };
  yield { say: 'Want to try one yourself, or shall we look at the unit circle next?' };
  yield { suggest: ['Let me try a quadratic', 'Next: the unit circle', 'Show complex numbers'] };
}

async function* lessonUnitCircle(): AsyncGenerator<TutorStep> {
  yield { say: "Let's open a fresh page for trigonometry." };
  yield { action: { type: 'new_page', background: 'plain' } };
  yield { action: { type: 'write_text', text: 'The unit circle', size: 28 } };
  yield { action: { type: 'insert_animation', animation: 'unit-circle', id: 'uc' } };
  yield {
    say: 'This is the unit circle. As the angle theta turns, the point on the circle has coordinates cos theta, sin theta. Drag the slider or press play to watch the sine and cosine graphs being traced out.',
  };
  yield { action: { type: 'point_at', target: 'uc' } };
  yield { action: { type: 'write_latex', latex: '\\sin^2\\theta + \\cos^2\\theta = 1', id: 'id1', at: { rightOf: 'uc' } } };
  yield { say: 'Because the radius is one, Pythagoras gives us the most useful identity in trigonometry.' };
  yield { action: { type: 'highlight', target: 'id1', style: 'circle' } };
  yield { suggest: ['Show complex numbers', 'Show SHM', 'Show field lines'] };
}

const PRACTICE_SUGGEST = ['Give me a hint', 'Show me the answer', 'Another one'];

/** Run a generator for its steps and ignore its return value. */
async function* drain(gen: AsyncGenerator<TutorStep, unknown>): AsyncGenerator<TutorStep, unknown> {
  return yield* gen;
}

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Practice with generated questions; works with no AI at all. */
class Practice {
  current: Question | null = null;
  lastSolution: Question | null = null;
  readonly stats = { asked: 0, right: 0, firstTry: 0, topics: new Set<string>() };
  private lastTopic: TopicId | null = null;
  private hints = new Map<Question, number>();
  private tries = 0;

  async *ask(text: string): AsyncGenerator<TutorStep> {
    const topic = topicFromText(text) ?? (/another|again|more/.test(text) ? this.lastTopic : null);
    const q = makeQuestion(topic);
    const first = !this.lastTopic;
    this.current = q;
    this.lastTopic = q.topic;
    this.stats.asked++;
    this.stats.topics.add(topicLabel(q.topic));
    this.tries = 0;
    yield { say: q.say };
    yield { action: { type: 'write_latex', latex: q.latex, id: 'q', color: '#2f6fd6' } };
    yield { action: { type: 'focus', target: 'q' } };
    if (first) yield { say: 'Type your answer in the chat, or write your working with the pen and say check.' };
    yield { suggest: PRACTICE_SUGGEST };
  }

  async *hint(): AsyncGenerator<TutorStep> {
    if (!this.current) {
      yield { say: "There's no question on the go. Ask me for a practice question first." };
      yield { suggest: ['Give me a practice question'] };
      return;
    }
    const q = this.current;
    this.hints.set(q, (this.hints.get(q) ?? 0) + 1);
    const n = this.hints.get(q)!;
    if (n === 1 || q.solution.length < 2) {
      yield { say: q.hint };
      yield { action: { type: 'sticky_note', text: 'Hint: ' + q.hint, color: '#bfdbfe', at: { below: 'q' } } };
      if (n > 1) yield { suggest: ['Show me the answer', 'Give me a different question'] };
      return;
    }
    // asked again: show the working a step at a time (skipping a line that just repeats the question)
    const same = (a: string) => a.replace(/\\text\{Solve \}|\s/g, '');
    const steps = q.solution.filter((l, i) => i > 0 || same(l) !== same(q.latex));
    if (steps.length < 2) {
      yield { say: q.hint };
      yield { suggest: ['Show me the answer', 'Give me a different question'] };
      return;
    }
    if (n - 1 > steps.length - 1) {
      yield { say: "Any more and I'd be giving you the answer! Look at the step on the board and have a go. If you'd like to see it all, say show me the answer." };
      yield { suggest: ['Show me the answer', 'Give me a different question'] };
      return;
    }
    const step = n - 1;
    yield { say: step === 1 ? "Let's do the first step together. Here it is. Can you take it from there?" : 'Here is the next step. Have a go at the rest.' };
    yield { action: { type: 'write_latex', latex: steps[step - 1], color: '#2563eb' } };
    yield { suggest: ['Show me the answer', 'Another hint'] };
  }

  async *showWorking(): AsyncGenerator<TutorStep> {
    const q = this.current ?? this.lastSolution;
    if (!q) return;
    yield { say: `Here's how it goes. The answer is ${q.answerSaid}.` };
    for (const line of q.solution) yield { action: { type: 'write_latex', latex: line, color: '#2f9a5a' } };
    this.current = null;
    this.lastSolution = null;
    yield { suggest: ['Another one', 'A different topic'] };
  }

  /** Mark an answer. Returns false when there was no question to mark against. */
  async *mark(answer: string, from: 'typed' | 'handwriting'): AsyncGenerator<TutorStep, boolean> {
    const q = this.current;
    if (!q) return false;
    const verdict = q.check(answer);
    if (verdict === 'unclear') {
      yield {
        say:
          from === 'typed'
            ? "I couldn't find an answer in that. Type it like x = 3, or ask for a hint."
            : "I couldn't find a final answer in your working. Write it on its own line, like x = 3.",
      };
      return true;
    }
    if (verdict === 'unfinished') {
      yield { say: q.unfinished ?? 'Nearly there, but it can be simplified further.' };
      yield { suggest: PRACTICE_SUGGEST };
      return true;
    }
    this.tries++;
    if (verdict === 'right') {
      this.stats.right++;
      if (this.tries === 1) this.stats.firstTry++;
      yield { say: pick(["That's right, well done!", 'Spot on!', 'Yes, exactly right.', 'Correct, nice work.']) };
      this.current = null;
      this.lastSolution = q;
      yield { suggest: ['Another one', 'A different topic', 'Show me the working'] };
    } else if (verdict === 'partly') {
      yield { say: 'Part of that is right, but not all of it. Have another look.' };
      yield { suggest: PRACTICE_SUGGEST };
    } else if (this.tries >= 2) {
      yield { say: "Not quite. Let's go through it together." };
      yield* this.showWorking();
    } else {
      yield { say: 'Not quite. Have another go, or ask me for a hint.' };
      yield { suggest: PRACTICE_SUGGEST };
    }
    return true;
  }
}

async function* check(input: TutorInput, practice: Practice): AsyncGenerator<TutorStep> {
  const mine = input.board.items.filter((i) => i.author === 'user' && (i.kind === 'ink' || i.kind === 'math' || i.kind === 'text'));
  if (!mine.length) {
    yield {
      say: practice.current
        ? "I can't see any working yet. Write it with the pen, or just type your answer."
        : "I can't see any working on this page yet. Write it with the pen, then ask me to check.",
    };
    return;
  }
  const x0 = Math.min(...mine.map((m) => m.rect.x));
  const y0 = Math.min(...mine.map((m) => m.rect.y));
  const x1 = Math.max(...mine.map((m) => m.rect.x + m.rect.w));
  const y1 = Math.max(...mine.map((m) => m.rect.y + m.rect.h));
  yield { action: { type: 'highlight', target: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, style: 'circle', color: '#2f9a5a' } };
  // typed maths and text on the board count as well as handwriting
  const typed = mine.filter((m) => m.kind !== 'ink' && m.content).sort((a, b) => a.rect.y - b.rect.y).map((m) => m.content!);
  const read = [...(input.board.handwriting ?? []), ...typed];
  if (read.length) {
    const last = read[read.length - 1];
    if (input.board.handwriting?.length) yield { say: `I read your last line as $${last}$.` };
    if (practice.current) {
      // the last line usually holds the answer; otherwise look through everything
      const answer = practice.current.check(last) === 'unclear' ? read.join('\n') : last;
      if (yield* drain(practice.mark(answer, 'handwriting'))) return;
    }
    yield { say: "Thanks. I'm the scripted demo tutor, so I can only mark answers to my own practice questions. Ask me for one!" };
    yield { suggest: ['Give me a practice question'] };
    return;
  }
  yield {
    say: "Thanks, I can see your working, but I can't read handwriting yet. Press Instant maths on the pen's toolbar: it downloads a small handwriting reader once, then your writing turns into typed maths that I can mark. Or just type or say your answer.",
  };
}

function anim(id: string, title: string, say: string): () => AsyncGenerator<TutorStep> {
  return async function* () {
    yield { say: `Here's ${title}.` };
    yield { action: { type: 'insert_animation', animation: id, id: 'a' } };
    yield { action: { type: 'point_at', target: 'a' } };
    yield { say };
  };
}

async function* capabilities(): AsyncGenerator<TutorStep> {
  yield {
    say: "I'm the demo tutor. I follow a script rather than really understanding you, but I can still help: I can solve equations like 3x + 5 = 20 (with brackets too), differentiate or integrate polynomials (definite integrals too), look up formulas, plot graphs, show animations, and set practice questions and mark your answers. For a tutor that understands anything you say, switch to an AI tutor in Settings.",
  };
  yield { say: 'You can also talk to me: say maths out loud, like x squared minus four equals zero, and it gets written properly. Ask me what you can say to hear more.' };
  yield { suggest: ['Solve x^2 - 5x + 6 = 0', 'Differentiate 3x^2 - 4x + 1', "What's the cosine rule?", 'Give me a practice question', 'What can I say?'] };
}

/** The voice features, for "what can I say?". */
async function* voiceHelp(): AsyncGenerator<TutorStep> {
  yield { say: "Press Talk, or turn on Hands-free, and just speak. Say maths in words, like x squared minus thirteen x plus forty equals zero, and it's written as proper maths. Say write, then some maths, to put it on the board. Say start writing, and everything you say goes on the board line by line until you say stop writing. You can also say undo, rub that out, new page, zoom in, eraser or red pen." };
  yield { suggest: ['Give me a practice question', 'Solve x^2 - 13x + 40 = 0'] };
}

function extractEquation(text: string): string | null {
  const m = /(?:plot|graph|draw|sketch)\s+(?:the\s+)?(?:graph\s+of\s+|curve\s+)?(.+)$/i.exec(text.trim());
  if (!m) return null;
  const what = m[1].replace(/[?.!]+$/, '').trim();
  // "plot y =" with nothing after it isn't something to draw
  return /^[a-z]\s*(\(x\))?\s*=\s*$/i.test(what) ? null : what;
}

/** "Can you help me with …" about something selected on the board. */
async function* helpWith(input: TutorInput, latex: string | undefined, practice: Practice, covered: string[]): AsyncGenerator<TutorStep> {
  const picked = input.board.items.filter((i) => i.selected);
  if (practice.current) {
    // about their own working: mark it; otherwise a nudge
    if (picked.some((i) => i.author === 'user')) yield* check(input, practice);
    else yield* drain(practice.hint());
    return;
  }
  const topic = latex ? topicFromText(guessTopic(latex)) : null;
  if (latex) {
    yield { say: `Let's look at $${latex}$.` };
    // something the demo can work out itself: an equation to solve, or an expression to differentiate
    const plain = plainFromTex(latex);
    const sol = plain.includes('=') && !/^\s*[xy]\s*=\s*-?[\d./]+\s*$/.test(plain) ? (solveSimultaneous(plain) ?? solveEquation(plain) ?? solveWithBrackets(plain)) : null;
    if (sol) {
      yield* solving(sol, covered, topic ? [`Practise ${topicLabel(topic)}`, ...(sol.plot ? [`Plot ${sol.plot}`] : ['Pick a topic'])] : undefined, true);
      return;
    }
    const f = !plain.includes('=') ? parsePoly(plain) : null;
    if (f && f.some((t) => t.p > 0)) {
      const p = polyTex(f).replace(/\{|\}/g, '');
      yield { say: 'What would you like to do with it?' };
      const canFactor = !!factorise(p);
      yield { suggest: [...(canFactor ? [`Factorise ${p}`] : []), `Differentiate ${p}`, `Integrate ${p}`, `Plot y = ${p}`] };
      return;
    }
    // brackets to multiply out, like (x + 3)(x - 2)
    const ex = !plain.includes('=') ? expand(plain.replace(/²/g, '^2').replace(/³/g, '^3')) : null;
    if (ex) {
      yield { say: 'Shall we multiply it out?' };
      yield { suggest: [`Expand ${plain}`, ...(topic ? [`Practise ${topicLabel(topic)}`] : [])] };
      return;
    }
    yield {
      say: "I'm the scripted demo tutor, so I can't work through your own maths. An AI tutor can: turn one on in Settings, Tutor. I can set you a similar question to practise, though.",
    };
    yield { suggest: [topic ? `Practise ${topicLabel(topic)}` : 'Give me a practice question', 'Pick a topic'] };
  } else if (picked.some((i) => i.kind === 'ink')) {
    yield {
      say: "As the scripted demo tutor I can't read handwriting. Select it and press To maths to turn it into typed maths, or turn on an AI tutor in Settings, Tutor, which can read it.",
    };
    yield { suggest: SUGGEST_START };
  } else {
    yield { say: "I'm the scripted demo tutor, so I only know a few moves. Try one of these, or turn on an AI tutor in Settings." };
    yield { suggest: SUGGEST_START };
  }
}

/** A rough topic for some LaTeX, so the demo can offer a similar question. */
function guessTopic(tex: string): string {
  if (/\\int/.test(tex)) return 'integration';
  if (/\\frac\{d|dy|f'/.test(tex)) return 'differentiation';
  if (/\\begin\{aligned\}|y.*=.*\\\\/.test(tex)) return 'simultaneous';
  if (/x\^\{?2/.test(tex) && /= ?0/.test(tex)) return 'quadratic';
  if (/\^\{?x|\^\{x/.test(tex)) return 'indices';
  if (/\)\s*\(/.test(tex)) return 'expand';
  if (/\\frac\{\d+\}\{\d+\}\s*[+-]/.test(tex)) return 'fractions';
  if (/x/.test(tex) && /=/.test(tex)) return 'linear';
  return '';
}

/** The idea behind each method, for "why?" after the tutor has worked something out. */
const IDEAS: Record<string, string> = {
  linear: "We want x on its own. An equation is like a balance: whatever you do to one side, you do to the other, so it stays true. So first move the numbers away from the x side, then divide by the number in front of x.",
  factorise: "If two things multiply to make zero, one of them has to be zero. That's why we get one side equal to zero and put it into brackets: then each bracket can be set to zero, and each gives an answer.",
  repeated: "Here both brackets are the same, like (x minus 3) times (x minus 3). So setting each to zero gives the same answer twice. On a graph, the curve just touches the x axis at that point.",
  formula: "Some quadratics won't go into brackets with nice numbers. The quadratic formula always works: put a, b and c into it, carefully with the signs. The plus or minus gives the two answers.",
  none: "b squared minus 4 a c is the bit under the square root in the quadratic formula. If it's negative there's no real square root, so no real answers: the curve never touches the x axis.",
  simultaneous: "Two unknowns need two equations. We make the number in front of one letter match in both equations, then add or subtract them so that letter disappears. That leaves one equation with one letter, which we solve, then put back in to find the other.",
  parallel: "If the two equations have the same gradient, their lines are parallel, so they never cross, and there's no single answer that works for both.",
  d: "Differentiating finds the gradient, how steep the curve is at any point. For x to a power, the rule is: bring the power down in front, then take one off the power. A number on its own has a gradient of zero, so it disappears.",
  i: "Integrating is differentiating backwards. So for x to a power we add one to the power, then divide by the new power. We add plus c because any number would have disappeared when differentiating, so we can't know what it was.",
  definite: "A definite integral gives the area between the curve and the x axis, between the two limits. We integrate, then put in the top limit and take away the bottom limit. Areas below the x axis count as negative.",
  expand: "Expanding means multiplying out the brackets. Every term in one bracket multiplies every term in the other, then we collect the like terms, the x squareds together, the x's together and the numbers together.",
  factor: "Factorising is expanding backwards: we look for what multiplied together to make the expression. First take out anything every term shares. For a quadratic, find two numbers that multiply to the last number and add to the middle one.",
};

export function createDemoBrain(): TutorBrain {
  let idea = '';
  const practice = new Practice();
  const covered: string[] = [];
  return {
    id: 'demo',
    name: 'Demo tutor (scripted)',
    async *greet() {
      yield { say: "Hi, I'm your tutor! This is a demo lesson, so I'm running from a script. Say or type start when you're ready, or pick something below." };
      yield { suggest: SUGGEST_START };
    },
    async *respond(input) {
      const t = input.text.toLowerCase();
      const latex = /\$([^$]+)\$/.exec(input.text)?.[1];
      const eq = extractEquation(input.text);
      const wantsQuestion = /question|practi[cs]e|try one|let me try|another(?! hint)|quiz|test me|different topic/.test(t) || (!!practice.current && /^(next|skip)\b/.test(t));
      // a new request, not an answer, even while a practice question is on the go
      const isRequest = /^(please |can you |could you |now )?(differentiate|integrate|show|explain|what|how|why|teach|tell|help|plot|graph|draw|sketch|find|solve|expand|factori[sz]e|simplify|give|let'?s)\b/.test(t);
      if (/^can you help me with /.test(t)) {
        // from "Ask the tutor" on something selected
        yield* helpWith(input, latex, practice, covered);
        return;
      }
      if (practice.current && !wantsQuestion && !isRequest && /\d|=/.test(t)) {
        // looks like an answer to the question on the go
        yield* drain(practice.mark(input.text, 'typed'));
        return;
      }
      const calc = /^(?:please |can you |could you |now )?(differentiate|integrate|find the derivative of|derivative of|find the integral of|integral of|(?:find |what is |what's )?dy\/dx (?:of |for |when |if |given )?|(?:find |work out )?the gradient function (?:of |for )?)\s*(.+)$/.exec(t);
      const solve = /^(?:please |can you |could you |now |help me )?((?:solve|find x)\b.+)$/.exec(t);
      const sol = solve && (solveSimultaneous(solve[1]) ?? solveEquation(solve[1]) ?? solveWithBrackets(solve[1]));
      if (sol) {
        idea = IDEAS[sol.how] ?? '';
        yield* solving(sol, covered);
        return;
      }
      const alg = /^(?:please |can you |could you |now |help me )?(expand|multiply out|factori[sz]e|factor)\s+(?:the\s+)?(?:brackets\s+|expression\s+)?(.+)$/.exec(t);
      if (alg) {
        const what = alg[2].replace(/^\$|\$$/g, '');
        if (/^(expand|multiply)/.test(alg[1])) {
          const w = expand(what);
          if (w) {
            covered.push(`expanded $${w.lines[0]}$`);
            idea = IDEAS.expand;
            yield { say: w.lines.length > 2 ? 'Multiply every term in the first bracket by every term in the second, then collect like terms.' : "Multiply everything inside the bracket by what's outside it." };
            for (const [i, line] of w.lines.entries()) yield { action: { type: 'write_latex', latex: line, ...(i === w.lines.length - 1 ? { color: '#2f9a5a' } : {}) } };
            yield { say: `So it's $${w.result}$.` };
            yield { suggest: ['Give me an expanding brackets question', `Factorise ${w.result.replace(/[{}]/g, '')}`] };
            return;
          }
        } else {
          const w = factorise(what);
          if (w) {
            covered.push(`factorised $${w.lines[0]}$`);
            idea = IDEAS.factor;
            yield { say: 'Take out any common factor first. Then look for two numbers that multiply to the last term and add to the middle one.' };
            for (const [i, line] of w.lines.entries()) yield { action: { type: 'write_latex', latex: line, ...(i === w.lines.length - 1 ? { color: '#2f9a5a' } : {}) } };
            yield { say: `So it's $${w.result}$. You can check by expanding it again.` };
            yield { suggest: [`Expand ${w.result.replace(/[{}]/g, '')}`, 'Give me a quadratic question'] };
            return;
          }
          const single = parsePoly(what);
          if (single && single.length <= 1) {
            yield { say: "There's only one term there, so there's nothing to factorise. Try something like $x^2 + 5x + 6$ or $6x - 9$." };
            yield { suggest: ['Factorise x^2 + 5x + 6', 'Factorise 6x - 9'] };
            return;
          }
          if (single) {
            yield { say: "That one doesn't factorise with whole numbers. To find where it equals zero, use the quadratic formula instead." };
            yield { suggest: [`Solve ${what} = 0`] };
            return;
          }
        }
      }
      if (calc) {
        const op = /^(differentiate|find the derivative|derivative)|dy\/dx|gradient/.test(calc[1]) ? 'd' : 'i';
        const before = covered.length;
        const ok = yield* calculus(op, input.text.slice(input.text.length - calc[2].length), covered);
        if (ok) idea = covered[before]?.startsWith('worked out') ? IDEAS.definite : IDEAS[op];
        if (ok) return;
      }
      // they gave some maths the demo can't handle: say so, rather than doing something else
      const mathsy = (x?: string) => !!x && /[x\d]/.test(x) && !/question|practi[cs]e|example|another|\bone\b|some\b/.test(x);
      if (calc && mathsy(calc[2])) {
        yield { say: "Sorry, I can only differentiate and integrate powers of x, like $3x^2 - \\frac{4}{x} + \\sqrt{x}$. For things like sin x, e to the x or ln x, turn on an AI tutor in Settings." };
        yield { suggest: [calc[1].startsWith('integ') ? 'Integrate 6x^2 + 4x' : 'Differentiate 3x^4 - 2x + 7', 'What can you do?'] };
        return;
      }
      if (alg && (mathsy(alg[2]) || /[()]/.test(alg[2]))) {
        yield { say: /^(expand|multiply)/.test(alg[1])
          ? "Sorry, I can only expand brackets with x in them, like $(x + 3)(2x - 1)$ or $(x - 2)^3$. An AI tutor in Settings could try that one."
          : "Sorry, I can only factorise expressions in x, like $x^2 + 5x + 6$. An AI tutor in Settings could try that one." };
        yield { suggest: [/^(expand|multiply)/.test(alg[1]) ? 'Expand (x + 3)(2x - 1)' : 'Factorise x^2 + 5x + 6', 'What can you do?'] };
        return;
      }
      if (solve && mathsy(cleanSolve(solve[1]))) {
        yield { say: "Sorry, that one's beyond me. I can solve linear and quadratic equations in x, with or without brackets, and pairs of simultaneous equations. An AI tutor in Settings could try it." };
        yield { suggest: ['Solve 2(x + 3) = 14', 'Solve x^2 - 5x + 6 = 0', 'Solve 2x + y = 7 and x - y = 2'] };
        return;
      }
      if (/\b(bye|goodbye|see you|that'?s all|finished for today)\b/.test(t)) {
        yield { say: 'Great work today. Press End lesson when you’re ready, and I’ll write you a summary.' };
        return;
      }
      if (!wantsQuestion && /formula|rule\b|theorem|identity|\blaws?\b|^what('?s| is| are)\b|remind me|pythag|suvat|sohcahtoa|^(the )?(area|volume|circumference|surface area) of/.test(t)) {
        const found = findFormulas(t);
        if (found.length) {
          covered.push(`looked up ${found.length === 1 ? 'the ' + found[0].label.toLowerCase() : found[0].label.toLowerCase() + ' formulas'}`);
          yield { say: found.length === 1 ? `Here's ${found[0].label === 'Pythagoras' ? "Pythagoras' theorem" : /^[A-Z]{2}/.test(found[0].label) ? found[0].label : 'the ' + found[0].label.toLowerCase()}. It's on the formula sheet too, in the maths editor.` : `Here they are. They're on the formula sheet too, in the maths editor.` };
          for (const f of found) yield { action: { type: 'write_latex', latex: f.latex } };
          yield { suggest: ['Give me a practice question', 'What can you do?'] };
          return;
        }
      }
      if (/different topic|pick a topic|choose a topic|which topics|what topics|list of topics/.test(t)) {
        yield { say: 'Pick a topic, or ask for one in your own words.' };
        yield { suggest: TOPICS.map((x) => `Practise ${topicLabel(x.id)}`) };
      } else if (wantsQuestion) yield* practice.ask(t);
      else if (/hint|stuck|help me|^(how|why)\b|don'?t (get|understand|know)|confused|what do i do|no idea|i'?m lost|clue/.test(t) && practice.current) yield* practice.hint();
      else if (/answer|solution|give up|working|show me how/.test(t) && !/\bcheck/.test(t) && (practice.current || practice.lastSolution)) yield* practice.showWorking();
      else if (/^(start|begin|go|yes|ok|okay|sure)\b|demo lesson|let'?s (go|start)/.test(t)) yield* lessonQuadratic();
      else if (/transform|stretch|translat|reflect/.test(t)) yield* anim('transformations', 'transformations of graphs', 'The dashed curve is the original graph. Change a, b, c and d: a and b stretch it, and c and d slide it left and up. A negative a or b reflects it.')();
      else if (/normal dist|bell curve|standard deviation|normal curve/.test(t)) yield* anim('normal', 'the normal distribution', 'The shaded area is the probability that X lands between a and b. Change the mean and standard deviation and watch the curve move and spread out.')();
      else if (/area under|integra|riemann|trapezium/.test(t)) yield* anim('riemann', 'area under a curve', 'Add more strips and watch the estimate close in on the exact integral.')();
      else if (/tangent|first principles|gradient of a curve/.test(t)) yield* anim('tangent', 'differentiation from first principles', 'As h shrinks, the chord turns into the tangent, and its gradient becomes the derivative.')();
      else if (/unit circle|trig|sine|cosine/.test(t)) yield* lessonUnitCircle();
      else if (/check|done|finished|marked/.test(t)) yield* check(input, practice);
      else if (/hint|stuck|help me/.test(t)) yield* practice.hint();
      else if (/timer|time me|countdown|stopwatch/.test(t)) yield* anim('timer', 'a countdown timer', 'Set the minutes, then press play. It turns orange for the last minute.')();
      else if (/newton|raphson|iterat/.test(t)) yield* anim('newton-raphson', 'Newton–Raphson', 'Each tangent meets the x axis at the next estimate. Move the start point and add steps: near a root the estimates close in very fast.')();
      else if (/binomial/.test(t)) yield* anim('binomial', 'the binomial distribution', 'Change n and p, and pick k. The blue bars add up to the probability shown at the top right.')();
      else if (/maclaurin|taylor|series expansion|power series/.test(t)) yield* anim('maclaurin', 'a Maclaurin series', 'The dashed curve is the polynomial. Add more terms and watch it hug the real curve further and further from zero.')();
      else if (/complex|argand/.test(t)) yield* anim('argand', 'an Argand diagram', 'Drag the sliders to change z and w. Watch how multiplying complex numbers adds their arguments and multiplies their moduli.')();
      else if (/shm|harmonic|spring|pendulum|oscillat/.test(t)) yield* anim('shm', 'simple harmonic motion', 'The mass oscillates on the spring, and the graph shows displacement against time. Change the amplitude, frequency and damping to see what happens.')();
      else if (/field/.test(t)) yield* anim('fields', 'electric field lines', 'Field lines start on positive charges and end on negative ones. Change the charges to see how the field changes.')();
      else if (/projectile/.test(t)) yield* anim('projectile', 'projectile motion', 'Change the launch speed and angle. The horizontal velocity stays constant while gravity changes the vertical velocity.')();
      else if (eq) {
        const expr = eq.includes('=') ? eq : 'y = ' + eq;
        // a polynomial in x: say it as maths, and where it crosses the x axis
        const rhs = /^\s*y\s*=(.+)$/i.exec(expr)?.[1];
        const f = rhs ? parsePoly(rhs) : null;
        if (f && f.length) {
          yield { say: `Here's the graph of $y = ${polyTex(f)}$.` };
          yield { action: { type: 'plot', expressions: [expr], points: true } };
          const roots = f.some((t) => t.p === 2) && !f.some((t) => t.p > 2) ? solveEquation(`${rhs} = 0`) : null;
          if (roots?.tex) yield { say: `It crosses the x axis where y is zero: $${roots.tex}$.` };
          else if (roots?.how === 'none') yield { say: 'It never crosses the x axis, so $y = 0$ has no real solutions.' };
        } else {
          yield { say: `Here's the graph of ${eq.replace(/\^2/g, ' squared')}.` };
          yield { action: { type: 'plot', expressions: [expr], points: true } };
        }
      } else if (latex && /^\s*\\int/.test(latex) && (yield* calculus('i', latex, covered))) {
        // a definite integral said or typed as maths: worked out above
      } else if (latex) {
        yield { say: "I've written that on the board for you." };
        yield { action: { type: 'write_latex', latex } };
      } else if (/what can i say|voice commands?|can i talk|talk to you|speak to you|use my voice/.test(t)) yield* voiceHelp();
      else if (idea && /^(why|how come|explain|how does that work|how did you|i don'?t (get|understand)|what does that mean|can you explain)/.test(t)) {
        yield { say: idea };
        yield { suggest: ['Give me a practice question', 'What can you do?'] };
      } else if (/what can you|who are you|help|how does/.test(t)) yield* capabilities();
      else if (/clear/.test(t)) {
        yield { action: { type: 'clear_page' } };
        yield { say: 'All clear.' };
      } else if (/new page|next page/.test(t)) {
        yield { action: { type: 'new_page' } };
        yield { say: "Here's a fresh page." };
      } else if (/thank/.test(t)) yield { say: "You're welcome! Anything else?" };
      else if (/^(hi|hello|hey|hiya|good (morning|afternoon|evening))\b/.test(t)) {
        yield { say: 'Hello! Good to see you. What would you like to work on today?' };
        yield { suggest: SUGGEST_START };
      }
      else if (topicFromText(t)) yield* practice.ask(t); // just a topic name, like "fractions please"
      else {
        yield {
          say: "I'm the scripted demo tutor, so I only know a few moves. Try one of these, or turn on an AI tutor in Settings.",
        };
        yield { suggest: SUGGEST_START };
      }
    },
    async summarise(history) {
      const said = history.filter((h) => h.role === 'user').length;
      const st = practice.stats;
      const parts = [`You sent ${said} message${said === 1 ? '' : 's'}.`];
      if (covered.length) {
        const list = [...new Set(covered)];
        parts.push(`We ${list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list.at(-1) : list[0]}.`);
      }
      if (st.asked) {
        const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
        parts.push(
          `Practice: ${plural(st.asked, 'question')} on ${[...st.topics].join(', ')}; ${st.right} answered correctly` +
            (st.right ? `, ${st.firstTry} of them first time.` : '.'),
        );
        parts.push(st.right === st.asked ? 'Great work. Next time, try a different topic or a harder one.' : 'Have another go at the ones you missed: ask for a hint first, then the worked answer.');
      } else parts.push('Next time, try “Give me a practice question” and the tutor will mark your answers.');
      return parts.join(' ');
    },
  };
}
