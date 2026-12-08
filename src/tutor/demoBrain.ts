import type { TutorBrain, TutorInput, TutorStep } from './types';

/**
 * A scripted tutor that needs no AI at all. It runs a short mini-lesson and reacts to a few
 * keywords, so every part of the room (speech, captions, board actions, animations) can be
 * tried and shown off.
 */

const SUGGEST_START = ['Start the demo lesson', 'Show me the unit circle', 'Plot y = sin(2x)', 'What can you do?'];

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
      id: 'graph',
    },
  };
  yield { say: 'Now look at the graph. It crosses the x axis exactly at one and five, our two solutions.' };
  yield { action: { type: 'point_at', target: 'graph' } };
  yield { action: { type: 'draw_arrow_between', from: 'eq4', to: 'graph' } };
  yield { action: { type: 'sticky_note', text: 'Turning point (3, −4): read it straight from (x − 3)² − 4', at: { below: 'eq4' } } };
  yield { say: 'And a bonus: the completed square form tells us the turning point is at three, minus four.' };
  yield { say: 'Want to try one yourself, or shall we look at the unit circle next?' };
  yield { suggest: ['Let me try one', 'Next: the unit circle', 'Show complex numbers'] };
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

async function* practice(): AsyncGenerator<TutorStep> {
  yield { say: 'Here is one for you. Complete the square to solve this, and write your working on the board with the pen.' };
  yield { action: { type: 'write_latex', latex: '\\text{Solve: } x^2 + 4x - 12 = 0', id: 'q', color: '#2f6fd6' } };
  yield { action: { type: 'focus', target: 'q' } };
  yield { say: "When you're done, say or type check." };
  yield { suggest: ['Check my working', 'Give me a hint'] };
}

async function* check(input: TutorInput): AsyncGenerator<TutorStep> {
  const mine = input.board.items.filter((i) => i.author === 'user' && (i.kind === 'ink' || i.kind === 'math' || i.kind === 'text'));
  if (!mine.length) {
    yield { say: "I can't see any working on this page yet. Write it with the pen, then ask me to check." };
    return;
  }
  const x0 = Math.min(...mine.map((m) => m.rect.x));
  const y0 = Math.min(...mine.map((m) => m.rect.y));
  const x1 = Math.max(...mine.map((m) => m.rect.x + m.rect.w));
  const y1 = Math.max(...mine.map((m) => m.rect.y + m.rect.h));
  yield { action: { type: 'highlight', target: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, style: 'circle', color: '#2f9a5a' } };
  const read = input.board.handwriting ?? [];
  if (read.length) {
    const all = read.join(' ').replace(/\s+/g, '');
    const last = read[read.length - 1];
    yield { say: `I read your last line as $${last}$.` };
    if (/x=2/.test(all) && /x=-6/.test(all)) {
      yield { say: 'Both answers are right: x equals 2 and x equals minus 6. Well done!' };
    } else {
      yield { say: "Not quite there yet. Check your square, then square-root both sides: don't forget the plus or minus. The answers should be x equals 2 and x equals minus 6." };
      yield { action: { type: 'write_latex', latex: '(x + 2)^2 = 16 \\Rightarrow x = 2 \\ \\text{or}\\ x = -6', color: '#2f9a5a', at: { x: x0, y: y1 + 40 } } };
    }
    return;
  }
  yield {
    say: "Thanks, I can see your working here. I'm only the demo tutor, so I can't read handwriting, but a real tutor brain would check each line. The answers are x equals 2 and x equals minus 6.",
  };
  yield { action: { type: 'write_latex', latex: '(x + 2)^2 = 16 \\Rightarrow x = 2 \\ \\text{or}\\ x = -6', color: '#2f9a5a', at: { x: x0, y: y1 + 40 } } };
}

async function* hint(): AsyncGenerator<TutorStep> {
  yield { say: 'Half of four is two, so start with x plus two, all squared, then take away four to balance.' };
  yield { action: { type: 'sticky_note', text: 'Hint: x² + 4x = (x + 2)² − 4', color: '#bfdbfe' } };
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
    say: "I'm the demo tutor. I follow a script, so I don't really understand you yet, but I show what a tutor can do in this room: write maths, draw, highlight your working, plot graphs and drop in animations. You can switch to an AI tutor in Settings.",
  };
  yield { suggest: SUGGEST_START };
}

function extractEquation(text: string): string | null {
  const m = /(?:plot|graph|draw|sketch)\s+(?:the\s+)?(?:graph\s+of\s+|curve\s+)?(.+)$/i.exec(text.trim());
  if (!m) return null;
  return m[1].replace(/[?.!]+$/, '').trim();
}

export function createDemoBrain(): TutorBrain {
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
      if (/^(start|begin|go|yes|ok|okay|sure)\b|demo lesson|let'?s (go|start)/.test(t)) yield* lessonQuadratic();
      else if (/transform|stretch|translat|reflect/.test(t)) yield* anim('transformations', 'transformations of graphs', 'The dashed curve is the original graph. Change a, b, c and d: a and b stretch it, and c and d slide it left and up. A negative a or b reflects it.')();
      else if (/normal dist|bell curve|standard deviation|normal curve/.test(t)) yield* anim('normal', 'the normal distribution', 'The shaded area is the probability that X lands between a and b. Change the mean and standard deviation and watch the curve move and spread out.')();
      else if (/area under|integra|riemann|trapezium/.test(t)) yield* anim('riemann', 'area under a curve', 'Add more strips and watch the estimate close in on the exact integral.')();
      else if (/tangent|first principles|gradient of a curve/.test(t)) yield* anim('tangent', 'differentiation from first principles', 'As h shrinks, the chord turns into the tangent, and its gradient becomes the derivative.')();
      else if (/unit circle|trig|sine|cosine/.test(t)) yield* lessonUnitCircle();
      else if (/try one|let me try|practice|practise|question/.test(t)) yield* practice();
      else if (/check|done|finished|marked/.test(t)) yield* check(input);
      else if (/hint|stuck|help me/.test(t)) yield* hint();
      else if (/complex|argand/.test(t)) yield* anim('argand', 'an Argand diagram', 'Drag the sliders to change z and w. Watch how multiplying complex numbers adds their arguments and multiplies their moduli.')();
      else if (/shm|harmonic|spring|pendulum|oscillat/.test(t)) yield* anim('shm', 'simple harmonic motion', 'The mass oscillates on the spring, and the graph shows displacement against time. Change the amplitude, frequency and damping to see what happens.')();
      else if (/field/.test(t)) yield* anim('fields', 'electric field lines', 'Field lines start on positive charges and end on negative ones. Change the charges to see how the field changes.')();
      else if (/projectile/.test(t)) yield* anim('projectile', 'projectile motion', 'Change the launch speed and angle. The horizontal velocity stays constant while gravity changes the vertical velocity.')();
      else if (eq) {
        yield { say: `Here's the graph of ${eq.replace(/\^2/g, ' squared')}.` };
        yield { action: { type: 'plot', expressions: [eq.includes('=') ? eq : 'y = ' + eq] } };
      } else if (latex) {
        yield { say: "I've written that on the board for you." };
        yield { action: { type: 'write_latex', latex } };
      } else if (/what can you|who are you|help|how does/.test(t)) yield* capabilities();
      else if (/clear/.test(t)) {
        yield { action: { type: 'clear_page' } };
        yield { say: 'All clear.' };
      } else if (/new page|next page/.test(t)) {
        yield { action: { type: 'new_page' } };
        yield { say: "Here's a fresh page." };
      } else if (/thank/.test(t)) yield { say: "You're welcome! Anything else?" };
      else {
        yield {
          say: "I'm the scripted demo tutor, so I only know a few moves. Try one of these, or turn on an AI tutor in Settings.",
        };
        yield { suggest: SUGGEST_START };
      }
    },
    async summarise(history) {
      const said = history.filter((h) => h.role === 'user').length;
      return `Demo lesson: you sent ${said} message${said === 1 ? '' : 's'}. Topics covered depend on what you tried: completing the square, the unit circle and the animations library.`;
    },
  };
}
