/** Clean up the token-spaced LaTeX that the formula reader produces. */

const FUNCS = ['arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'ln', 'log', 'exp', 'lim', 'max', 'min'];

export function tidyLatex(raw: string): string {
  let s = raw.trim();
  // \operatorname { s i n } -> \sin ; \mathrm { d } -> d
  s = s.replace(/\\operatorname\s*\{([^{}]*)\}/g, (_, n) => {
    const name = n.replace(/\s+/g, '');
    return FUNCS.includes(name) ? `\\${name} ` : `\\operatorname{${name}} `;
  });
  s = s.replace(/\\mathrm\s*\{\s*d\s*\}/g, 'd');
  s = s.replace(/\\(textbf|mathbf|boldsymbol)\s*\{\s*([a-zA-Z0-9])\s*\}/g, '$2');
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
