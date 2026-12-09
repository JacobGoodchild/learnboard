/** A short A-level formula sheet: [group, [label, latex][]]. */
export const FORMULAS: [string, [string, string][]][] = [
  ['Algebra', [
    ['Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'],
    ['Discriminant', '\\Delta = b^2 - 4ac'],
    ['Completing the square', 'x^2 + bx + c = \\left(x + \\frac{b}{2}\\right)^2 - \\frac{b^2}{4} + c'],
    ['Laws of logs', '\\log_a xy = \\log_a x + \\log_a y'],
    ['Arithmetic series', 'S_n = \\frac{n}{2}\\left(2a + (n-1)d\\right)'],
    ['Geometric series', 'S_n = \\frac{a(1 - r^n)}{1 - r}'],
    ['Sum to infinity', 'S_\\infty = \\frac{a}{1 - r},\\ |r| < 1'],
    ['Binomial expansion', '(a+b)^n = \\sum_{r=0}^{n} \\binom{n}{r} a^{n-r} b^r'],
  ]],
  ['Trigonometry', [
    ['Pythagoras', 'a^2 + b^2 = c^2'],
    ['Pythagorean identity', '\\sin^2\\theta + \\cos^2\\theta = 1'],
    ['Tan', '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}'],
    ['Sine rule', '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}'],
    ['Cosine rule', 'a^2 = b^2 + c^2 - 2bc\\cos A'],
    ['Area of a triangle', '\\text{Area} = \\tfrac{1}{2}ab\\sin C'],
    ['Double angle (sin)', '\\sin 2A = 2\\sin A\\cos A'],
    ['Double angle (cos)', '\\cos 2A = \\cos^2 A - \\sin^2 A'],
    ['Compound angle', '\\sin(A \\pm B) = \\sin A\\cos B \\pm \\cos A\\sin B'],
    ['Arc length and sector', 's = r\\theta,\\quad A = \\tfrac{1}{2}r^2\\theta'],
  ]],
  ['Shapes', [
    ['Area of a circle', 'A = \\pi r^2'],
    ['Circumference of a circle', 'C = 2\\pi r'],
    ['Area of a trapezium', 'A = \\tfrac{1}{2}(a + b)h'],
    ['Volume of a cylinder', 'V = \\pi r^2 h'],
    ['Volume of a cone', 'V = \\tfrac{1}{3}\\pi r^2 h'],
    ['Volume of a sphere', 'V = \\tfrac{4}{3}\\pi r^3'],
    ['Surface area of a sphere', 'A = 4\\pi r^2'],
    ['SOH CAH TOA', '\\sin\\theta = \\frac{\\text{opp}}{\\text{hyp}},\\ \\cos\\theta = \\frac{\\text{adj}}{\\text{hyp}},\\ \\tan\\theta = \\frac{\\text{opp}}{\\text{adj}}'],
  ]],
  ['Calculus', [
    ['Power rule', '\\frac{d}{dx}x^n = nx^{n-1}'],
    ['Chain rule', '\\frac{dy}{dx} = \\frac{dy}{du}\\cdot\\frac{du}{dx}'],
    ['Product rule', '\\frac{d}{dx}(uv) = u\\frac{dv}{dx} + v\\frac{du}{dx}'],
    ['Quotient rule', '\\frac{d}{dx}\\left(\\frac{u}{v}\\right) = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}'],
    ['Integrating powers', '\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + c'],
    ['Integration by parts', '\\int u\\frac{dv}{dx}\\,dx = uv - \\int v\\frac{du}{dx}\\,dx'],
    ['First principles', "f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}"],
  ]],
  ['Mechanics & stats', [
    ['suvat', 'v = u + at'],
    ['suvat', 's = ut + \\tfrac{1}{2}at^2'],
    ['suvat', 'v^2 = u^2 + 2as'],
    ['suvat', 's = \\tfrac{1}{2}(u + v)t'],
    ["Newton's second law", 'F = ma'],
    ['Binomial probability', 'P(X = r) = \\binom{n}{r} p^r (1-p)^{n-r}'],
    ['Standardising', 'Z = \\frac{X - \\mu}{\\sigma}'],
  ]],
];

const SKIP = new Set(['what', 'whats', 'is', 'are', 'the', 'a', 'an', 'for', 'of', 'me', 'show', 'remind', 'about', 'tell', 'give',
  'formula', 'formulas', 'formulae', 'rule', 'rules', 'theorem', 'law', 'laws', 'identity', 'equation', 'please', 'again', 'can', 'you', 'how', 'do', 'i', 'use']);
const ALIASES: Record<string, string> = { sohcahtoa: 'soh', trig: 'soh', pythagorean: 'pythagoras', pythag: 'pythagoras', quad: 'quadratic', log: 'logs', logarithm: 'logs', logarithms: 'logs', sin: 'sine', cos: 'cosine', integral: 'integrating', integration: 'integrating', differentiation: 'power', derivative: 'power', newton: 'newtons', newtons: 'newtons', series: 'series', z: 'standardising' };
const words = (s: string) => s.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean).map((w) => ALIASES[w] ?? w);

/** Find formula sheet entries a question is asking about ("what's the cosine rule?"). Best matches first. */
export function findFormulas(question: string): { label: string; latex: string }[] {
  const q = words(question).filter((w) => !SKIP.has(w));
  if (!q.length) return [];
  const scored: { label: string; latex: string; score: number }[] = [];
  for (const [, items] of FORMULAS) {
    for (const [label, latex] of items) {
      const l = new Set(words(label));
      const hits = q.filter((w) => l.has(w)).length;
      if (hits === q.length || (hits && hits >= l.size)) scored.push({ label, latex, score: hits / l.size });
    }
  }
  if (!scored.length) return [];
  const best = Math.max(...scored.map((s) => s.score));
  return scored.filter((s) => s.score === best).map(({ label, latex }) => ({ label, latex }));
}
