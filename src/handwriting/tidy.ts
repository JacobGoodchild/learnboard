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
  s = unwrap(s, ['textbf', 'mathbf', 'boldsymbol', 'bm', 'mathit', 'textit']);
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
