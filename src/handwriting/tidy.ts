/** Clean up the token-spaced LaTeX that the formula reader produces. */

const FUNCS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'ln', 'log', 'exp', 'lim', 'max', 'min'];

/** Replace \\cmd{...} with its contents, matching nested braces. */
function unwrap(s: string, cmds: string[]): string {
  const re = new RegExp(`\\\\(${cmds.join('|')})\\s*\\{`);
  for (let guard = 0; guard < 50; guard++) {
    const m = re.exec(s);
    if (!m) break;
    let depth = 1;
    let i = m.index + m[0].length;
    for (; i < s.length && depth; i++) {
      if (s[i] === '{' && s[i - 1] !== '\\') depth++;
      else if (s[i] === '}' && s[i - 1] !== '\\') depth--;
    }
    if (depth) break; // unbalanced: leave it
    s = s.slice(0, m.index) + s.slice(m.index + m[0].length, i - 1) + s.slice(i);
  }
  return s;
}

export function tidyLatex(raw: string): string {
  let s = raw.trim();
  // \operatorname { s i n } -> \sin ; \mathrm { d } -> d
  s = s.replace(/\\operatorname\s*\{([^{}]*)\}/g, (_, n) => {
    const name = n.replace(/\s+/g, '');
    return FUNCS.includes(name) ? `\\${name} ` : `\\operatorname{${name}} `;
  });
  s = s.replace(/\\mathrm\s*\{\s*d\s*\}/g, 'd');
  // a quickly written x often reads as the Greek letter chi, which school maths hardly uses
  s = s.replace(/\\chi(?![a-zA-Z])\s*/g, 'x ');
  // handwriting is never bold or italic on purpose: unwrap (innermost groups first)
  // and never a special font: bold, upright, sans, typewriter, script, blackboard. Plain maths only.
  s = unwrap(s, ['textbf', 'mathbf', 'boldsymbol', 'bm', 'mathit', 'textit', 'mathrm', 'textrm', 'mathsf', 'textsf',
    'mathtt', 'texttt', 'mathcal', 'mathscr', 'mathfrak', 'mathbb', 'mathnormal', 'textup', 'textnormal', 'underline', 'pmb',
    'textsc', 'textsl', 'emph']);
  // squeezed-up spacing the reader likes to add: x\!=\!2, x{=}2
  s = s.replace(/\\!/g, '').replace(/\{\s*([=+\-<>])\s*\}/g, '$1');
  // "2\,x" is just 2x (but keep the space in "2\,dx")
  s = s.replace(/(\d)\s*\\,\s*(?!d\s*[a-z])([a-zA-Z])/g, '$1$2');
  s = s.replace(/\\(?:bf|rm|sf|tt|it|cal|Bbb)\b\s*/g, '');
  // a letter or two in \text{} is just maths (longer text is words, which Instant maths leaves alone)
  s = s.replace(/\\text\s*\{\s*([^{}]{1,3}?)\s*\}/g, '$1');
  // symbols school maths never uses, that scribbles get mistaken for: drop them
  s = s.replace(/\\(?:dashv|vdash|models|top|bot|lrcorner|llcorner|urcorner|ulcorner|lfloor|rfloor|lceil|rceil)(?![a-zA-Z])/g, ' ');
  // an underscore with nothing after it, or an empty power or index
  s = s.replace(/\\_/g, ' ').replace(/[_^]\s*\{\s*\}/g, '').replace(/_\s*$/g, '');
  s = s.replace(/\\space/g, '\\,').replace(/\\ /g, '\\,');
  // join single-letter runs that spell a function name: "s i n" -> "\sin"
  for (const f of FUNCS) {
    const spaced = f.split('').join('\\s*');
    s = s.replace(new RegExp(`(^|[^\\\\a-zA-Z])${spaced}(?![a-zA-Z])`, 'g'), (_m, pre) => `${pre}\\${f} `);
  }
  // remove spaces between tokens, but keep one after a \command followed by a letter
  const toks = s.split(/\s+/).filter(Boolean);
  let out = '';
  for (const t of toks) {
    if (out && /\\[a-zA-Z]+$/.test(out) && /^[a-zA-Z]/.test(t)) out += ' ';
    out += t;
  }
  // drop a trailing "=" with nothing after it, and empty groups
  out = out.replace(/\{\}/g, '');
  // tidy common spacing for readability
  out = out.replace(/\\,+/g, '\\,');
  return out;
}
