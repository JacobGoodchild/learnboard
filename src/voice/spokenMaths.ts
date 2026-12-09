/**
 * Spoken maths → LaTeX. "x squared minus thirteen x plus forty equals zero" → x^{2} - 13x + 40 = 0.
 *
 * Speech engines give us either words ("x squared plus 1") or a mix of words and symbols
 * ("x² + 1 = 0"), so both are understood. `mathsInSpeech` finds the maths inside a sentence
 * ("solve x squared equals 4" → "solve $x^{2} = 4$"); `speechToLatex` reads the whole thing as maths.
 * No AI: a fixed set of phrases that covers school and A-level maths.
 */

const SMALL: Record<string, number> = {
  zero: 0, nought: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ORDINAL: Record<string, string> = { first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10', nth: 'n' };
const PARTS: Record<string, number> = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6, eighth: 8, eighths: 8, tenth: 10, tenths: 10 };
const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'theta', 'lambda', 'mu', 'pi', 'sigma', 'phi', 'omega'];
const FUNCS: Record<string, string> = { sin: '\\sin', sine: '\\sin', cos: '\\cos', cosine: '\\cos', tan: '\\tan', log: '\\log', ln: '\\ln' };
/** Letters that are always maths when said on their own. "a" and "i" are usually English. */
const LETTERS = new Set('bcdefghkmnpqrstuvwxyz'.split(''));

/** Phrases to symbols. Order matters: longer phrases first. */
const PHRASES: [RegExp, string | ((...m: string[]) => string)][] = [
  [/\b(?:the )?sum from (\S+) (?:equals|is|=) (\S+) to (\S+) of\b/g, ' SUM[$1,$2,$3] '],
  [/\bplus or minus\b|\bplus minus\b/g, ' ± '],
  [/\bis not equal to\b|\bdoes not equal\b|\bnot equal to\b/g, ' ≠ '],
  [/\b(?:is )?greater than or equal to\b/g, ' ≥ '],
  [/\b(?:is )?less than or equal to\b/g, ' ≤ '],
  [/\b(?:is )?(?:greater|bigger|more) than\b/g, ' > '],
  [/\b(?:is )?(?:less|smaller) than\b/g, ' < '],
  [/\bis equal to\b|\bequals\b|\bequal to\b|\bequal\b|\bis the same as\b/g, ' = '],
  [/\b(?:the )?limit (?:as )?(\S+) (?:tends to|goes to|approaches|->) (\S+)(?: of)?\b/g, ' LIM[$1,$2] '],
  [/\bd ?y by d ?x\b|\bd ?y over d ?x\b|\bd ?y d ?x\b|\bdy\/dx\b/g, ' DYDX '],
  [/\b(?:the )?integral from (\S+) to (\S+) of\b/g, ' INT[$1,$2] '],
  [/\b(?:the )?integral of\b/g, ' INT '],
  [/\bd ?x\s*$|\bd ?x\b(?=\s*(?:=|equals|is|$))/g, ' DX '],
  [/\b(?:the )?cube root of\b/g, ' ∛ '],
  [/\b(?:the )?square root of\b|\broot\b/g, ' √ '],
  [/\ball squared\b/g, ' ALL2 '],
  [/\ball cubed\b/g, ' ALL3 '],
  [/\ball over\b|\ball divided by\b/g, ' ALLOVER '],
  [/\bdivided by\b|\bover\b/g, ' / '],
  [/\bmultiplied by\b|\btimes\b|\blots of\b/g, ' × '],
  [/\btake away\b|\bminus\b/g, ' - '],
  [/\bnegative\b/g, ' NEG '],
  [/\bplus\b/g, ' + '],
  [/\b([xyznk]) is\b(?! (?:the|a|an|not|it)\b)/g, ' $1 = '],
  [/\bsquared\b/g, ' POW2 '],
  [/\bdegrees?\b/g, ' DEG '],
  [/\bcubed\b/g, ' POW3 '],
  [/\bfactorial\b/g, ' ! '],
  [/\b(?:to the|to the power of|to the power) (?:a |one )?half\b/g, ' ^ a half '],
  [/\b(?:to the power of|to the power|raised to the power of|raised to the|to the)\s+(?=-|\d|minus\b|negative\b|NEG\b|[a-z]\b|zero\b|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|half\b|open\b|bracket)/g, ' ^ '],
  [/\bclose(?:d)? (?:the )?brackets?\b|\bclose parenthesis\b|\bend brackets?\b/g, ' ) '],
  [/\bopen brackets?\b|\bbrackets?\b|\bopen parenthesis\b/g, ' ( '],
  [/\bnatural log(?:arithm)? of\b|\bnatural log(?:arithm)?\b/g, ' ln '],
  [/\blog(?:arithm)? (?:to )?(?:the )?base (\S+)(?: of)?\b/g, ' LOGB[$1] '],
  [/\b(?:the )?(?:modulus|absolute value|mod) of\b|\bmod\b/g, ' ABS '],
  [/\bsub(?:script)?\b/g, ' _ '],
  [/\binverse (sine|sin|cosine|cos|tan)(?: of)?\b|\b(sine|sin|cosine|cos|tan) inverse(?: of)?\b|\barc ?(sine|sin|cosine|cos|tan)(?: of)?\b/g, (...m: string[]) => ` ${m[1] ?? m[2] ?? m[3]} INV `],
  [/\b(sine|sin|cosine|cos|tan)\s+(?:\^|to the (?:power of )?)\s*(?:-|minus|negative)\s*(?:1|one)(?:\s+of)?\b/g, ' $1 INV '],
  [/\bp of ([a-z])(?: given ([a-z]))?\b/g, (_: string, a: string, b?: string) => ` PROB[${a}${b ? ',' + b : ''}] `],
  [/\b(sine|sin|cosine|cos|tan|log) of\b/g, ' $1 '],
  [/\b([fgh]) of ([a-z])\b/g, ' $1 ( $2 ) '],
  [/\binfinity\b/g, ' ∞ '],
  [/\bpercent\b/g, ' % '],
];

type Tok = { t: 'num' | 'var' | 'op' | 'word'; v: string };

const OPS = new Set(['+', '-', '×', '÷', '/', '=', '<', '>', '≤', '≥', '≠', '±', '^', 'POW2', 'POW3', '√', '∛', '(', ')', 'ALLOVER', 'DYDX', 'INT', 'DX', 'NEG', '%', '!', 'ALL2', 'ALL3', 'DEG', 'INV']);

/** Words and number words into tokens: "forty two point five" → 42.5, "two thirds" → 2 / 3. */
export function tokenize(text: string): Tok[] {
  let s = ` ${text.toLowerCase()} `
    .replace(/[−–]/g, '-')
    .replace(/²/g, ' squared ').replace(/³/g, ' cubed ')
    .replace(/×|\*/g, ' times ').replace(/÷/g, ' divided by ')
    .replace(/√/g, ' root ')
    .replace(/,/g, ' COMMA ')
    .replace(/[?!;:]|\.(?!\d)/g, ' ')
    // 13x → 13 x, 2(x → 2 ( x
    .replace(/(\d) ?ac\b/g, '$1 a c')
    .replace(/(\d)([a-z(])/g, '$1 $2')
    .replace(/([=+\-^/()<>])/g, ' $1 ');
  // powers by ordinal ("to the fourth") before fractions ("a fourth")
  s = s.replace(/\bto the (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|nth)(?: power)?\b/g, (_, o: string) => ` ^ ${ORDINAL[o]} `);
  for (const [re, to] of PHRASES) s = s.replace(re, to as string);
  const words = s.split(/\s+/).filter(Boolean);
  const out: Tok[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // a run of number words
    if (w in SMALL || w in TENS || (w === 'a' && words[i + 1] in PARTS) || (/^\d/.test(w) && words[i + 1] in PARTS)) {
      let n = 0;
      let cur = 0;
      let j = i;
      let any = false;
      if (w === 'a') { cur = 1; j++; any = true; }
      for (; j < words.length; j++) {
        const x = words[j];
        if (x in SMALL) { cur += SMALL[x]; any = true; }
        else if (x in TENS) { cur += TENS[x]; any = true; }
        else if (x === 'hundred' && any) cur *= 100;
        else if (x === 'thousand' && any) { n += cur * 1000; cur = 0; }
        else if (x === 'and' && any && (words[j + 1] in SMALL || words[j + 1] in TENS)) continue;
        else if (/^\d+(\.\d+)?$/.test(x) && !any) { cur = +x; any = true; }
        else break;
      }
      let num = String(n + cur);
      // "two point five"
      if (words[j] === 'point' && (words[j + 1] in SMALL || /^\d+$/.test(words[j + 1] ?? ''))) {
        j++;
        let dec = '';
        while (j < words.length && (words[j] in SMALL || /^\d+$/.test(words[j]))) dec += words[j] in SMALL ? SMALL[words[j]] : words[j], j++;
        num += '.' + dec;
      }
      // "two thirds"
      if (words[j] in PARTS) {
        out.push({ t: 'num', v: `\\frac{${num}}{${PARTS[words[j]]}}` });
        if (words[j + 1] === 'of') out.push({ t: 'op', v: '×' }), j++;
        i = j;
        continue;
      }
      out.push({ t: 'num', v: num });
      i = j - 1;
      continue;
    }
    if (/^\d+(\.\d+)?$/.test(w)) out.push({ t: 'num', v: w });
    else if (w === 'of' && out[out.length - 1]?.v === '%') out.push({ t: 'op', v: '×' });
    else if (w === 'bar' && out[out.length - 1]?.t === 'var') out[out.length - 1].v = `\\bar{${out[out.length - 1].v}}`;
    else if (/^PROB\[/.test(words[i] ?? '')) {
      const [a, b] = w.slice(5, -1).split(',').map((x) => x.toUpperCase());
      out.push({ t: 'var', v: `P(${a}${b ? ` \\mid ${b}` : ''})` });
    } else if (w === '∞') out.push({ t: 'var', v: '\\infty' });
    else if (OPS.has(w) || /^(?:INT|LOGB|SUM|LIM)\[/.test(w) || w === 'ABS' || w === '_') out.push({ t: 'op', v: w });
    else if (GREEK.includes(w)) out.push({ t: 'var', v: `\\${w}` });
    else if (w in FUNCS) out.push({ t: 'op', v: FUNCS[w] });
    else if (w === 'e' || LETTERS.has(w)) out.push({ t: 'var', v: w });
    else if (w === 'a' || w === 'i') out.push({ t: 'word', v: w });
    else if (w === 'ex' || w === 'eggs' || w === 'x.') out.push({ t: 'var', v: 'x' });
    else out.push({ t: 'word', v: w });
  }
  // a comma only matters between two bits of maths: (5, -8)
  for (let k = out.length - 1; k >= 0; k--) {
    if (out[k].v !== 'COMMA') continue;
    const before = out[k - 1];
    const after = out[k + 1];
    const mathsy = (x?: Tok) => !!x && (x.t === 'num' || x.t === 'var' || (x.t === 'op' && !BINARY.has(x.v)));
    if (mathsy(before) && mathsy(after) && after.v !== ')') out[k] = { t: 'op', v: ',' };
    else out.splice(k, 1);
  }
  // "a" is a letter when it sits next to an operator: "a plus b", "2 a"
  for (let k = 0; k < out.length; k++) {
    if (out[k].t !== 'word' || (out[k].v !== 'a' && out[k].v !== 'i')) continue;
    const near = (x?: Tok) => !!x && (x.t === 'num' || (x.t === 'op' && !['(', ')'].includes(x.v)));
    if (near(out[k - 1]) || near(out[k + 1])) out[k] = { t: 'var', v: out[k].v };
  }
  return out;
}

type Atom = { tex: string; inner?: string };
type Item = Atom | { op: string };
const isOp = (x: Item): x is { op: string } => 'op' in x;

const OP_TEX: Record<string, string> = {
  ',': ',',
  '+': '+', '-': '-', '×': '\\times', '÷': '\\div', '=': '=', '<': '<', '>': '>', '≤': '\\leq', '≥': '\\geq', '≠': '\\neq', '±': '\\pm',
};

class Reader {
  i = 0;
  constructor(readonly toks: Tok[]) {}
  peek(k = 0) {
    return this.toks[this.i + k];
  }

  /** A sequence of atoms and operators, up to a closing bracket or `stop`. */
  seq(stop?: string): Item[] {
    const items: Item[] = [];
    while (this.i < this.toks.length) {
      const t = this.peek();
      if (t.v === ')' || (stop && t.v === stop)) break;
      if (t.t === 'op' && (t.v in OP_TEX || t.v === '/' || t.v === 'ALLOVER' || t.v === 'ALL2' || t.v === 'ALL3')) {
        items.push({ op: t.v });
        this.i++;
        continue;
      }
      if (t.v === 'NEG') {
        this.i++;
        const a = this.atom();
        if (a) items.push({ tex: `-${a.tex}` });
        continue;
      }
      const a = this.atom();
      if (!a) {
        this.i++;
        continue;
      }
      items.push(a);
    }
    return items;
  }

  /** One thing: a number, a letter, a bracket, a root, a function, then any powers. */
  atom(): Atom | null {
    const t = this.peek();
    if (!t) return null;
    let a: Atom | null = null;
    if (t.t === 'num' || t.t === 'var') {
      this.i++;
      a = { tex: t.v };
    } else if (t.v === '(') {
      this.i++;
      const inner = render(this.seq());
      if (this.peek()?.v === ')') this.i++;
      // tall things inside (fractions) get brackets that grow to fit
      a = { tex: /\\frac|\\sqrt|\\int/.test(inner) ? `\\left(${inner}\\right)` : `(${inner})`, inner };
    } else if (t.v === '√' || t.v === '∛') {
      this.i++;
      const arg = this.atom();
      if (!arg) return null;
      // the quadratic formula: "root b squared minus four a c" means all of it
      if (arg.tex === 'b^{2}' && this.toks.slice(this.i, this.i + 4).map((x) => x.v).join(' ') === '- 4 a c') {
        this.i += 4;
        arg.tex = 'b^{2} - 4ac';
      }
      a = { tex: `\\sqrt${t.v === '∛' ? '[3]' : ''}{${arg.inner ?? arg.tex}}` };
      return a;
    } else if (t.v.startsWith('\\')) {
      this.i++;
      let pow = '';
      if (this.peek()?.v === 'INV') {
        pow = '^{-1}';
        this.i++;
      } else if (this.peek()?.v === 'POW2' || this.peek()?.v === 'POW3') {
        pow = `^{${this.peek()!.v.slice(3)}}`;
        this.i++;
      } else if (this.peek()?.v === '^') {
        this.i++;
        const e = this.atom();
        if (e) pow = `^{${e.inner ?? e.tex}}`;
      }
      // sin x, sin 2x, sin(x + 1)
      const parts: string[] = [];
      const first = this.atom();
      if (first) parts.push(first.tex);
      if (first && !first.inner && /^\d/.test(first.tex) && this.peek()?.t === 'var') parts.push(this.atom()!.tex);
      a = { tex: `${t.v}${pow}${parts[0]?.startsWith('(') ? '' : ' '}${parts.join('')}` };
    } else if (t.v === 'ABS') {
      this.i++;
      const arg = this.atom();
      if (!arg) return null;
      a = { tex: `\\left|${arg.inner ?? arg.tex}\\right|` };
    } else if (t.v.startsWith('LOGB[')) {
      this.i++;
      const base = speechToLatex(t.v.slice(5, -1));
      const arg = this.atom();
      a = { tex: `\\log_{${base}}${arg ? (arg.inner ? `(${arg.inner})` : ` ${arg.tex}`) : ''}` };
    } else if (t.v === 'DYDX') {
      this.i++;
      a = { tex: '\\frac{dy}{dx}' };
    } else if (t.v === 'INT' || t.v.startsWith('INT[')) {
      this.i++;
      const b = /^INT\[(.*),(.*)\]$/.exec(t.v);
      const limits = b ? `_{${speechToLatex(b[1])}}^{${speechToLatex(b[2])}}` : '';
      const body = render(this.seq('DX'));
      if (this.peek()?.v === 'DX') this.i++;
      a = { tex: `\\int${limits} ${body} \\, dx` };
      return a;
    } else if (t.v.startsWith('SUM[') || t.v.startsWith('LIM[')) {
      this.i++;
      const [v, a1, a2] = t.v.slice(4, -1).split(',').map((x) => speechToLatex(x));
      const head = t.v.startsWith('SUM') ? `\\sum_{${v}=${a1}}^{${a2}}` : `\\lim_{${v} \\to ${a1}}`;
      return { tex: `${head} ${render(this.seq('='))}` };
    } else if (t.v === '%' ) {
      this.i++;
      return { tex: '\\%' };
    } else {
      return null;
    }
    // powers: x squared, x ^ 2, (x + 1) ^ 3, e ^ - x, e ^ 2 x; and n factorial
    for (;;) {
      const nx = this.peek()?.v;
      if (nx === 'POW2' || nx === 'POW3') {
        this.i++;
        a = { tex: `${a.tex}^{${nx.slice(3)}}` };
      } else if (nx === '_') {
        this.i++;
        const sub = this.atom();
        if (!sub) break;
        a = { tex: `${a.tex}_{${sub.inner ?? sub.tex}}` };
      } else if (nx === '!') {
        this.i++;
        a = { tex: `${a.tex}!` };
      } else if (nx === 'DEG') {
        this.i++;
        a = { tex: `${a.tex}^{\\circ}` };
      } else if (nx === '^') {
        this.i++;
        let neg = '';
        if (this.peek()?.v === '-' || this.peek()?.v === 'NEG') { neg = '-'; this.i++; }
        const e = this.atom();
        if (!e) break;
        let exp = e.inner ?? e.tex;
        // "e to the 2 x": a number then a letter is one power
        if (/^\d+$/.test(exp) && this.peek()?.t === 'var') exp += this.atom()!.tex;
        // "x to the power 1 over 2": a fraction is the whole power
        else if (/^\d+$/.test(exp) && this.peek()?.v === '/' && this.peek(1)?.t === 'num') {
          exp = `\\frac{${exp}}{${this.peek(1)!.v}}`;
          this.i += 2;
        }
        a = { tex: `${a.tex}^{${neg}${exp}}` };
      } else break;
    }
    return a;
  }
}

/** Atoms next to each other multiply: 13 x → 13x; then fractions; then join with the operators. */
function render(items: Item[]): string {
  // 1. merge runs of atoms
  const merged: Item[] = [];
  for (const it of items) {
    const prev = merged[merged.length - 1];
    if (!isOp(it) && prev && !isOp(prev)) {
      const glue = /\d$/.test(prev.tex) && /^\d/.test(it.tex) ? ' \\times ' : /\\[a-zA-Z]+$/.test(prev.tex) && /^[a-zA-Z]/.test(it.tex) ? ' ' : '';
      merged[merged.length - 1] = { tex: prev.tex + glue + it.tex };
    } else merged.push(it);
  }
  // 2. "a over b"
  const fr: Item[] = [];
  for (let k = 0; k < merged.length; k++) {
    const it = merged[k];
    if (isOp(it) && it.op === '/' && fr.length && !isOp(fr[fr.length - 1]) && merged[k + 1] && !isOp(merged[k + 1])) {
      const top = fr.pop() as Atom;
      const bottom = merged[++k] as Atom;
      fr.push({ tex: `\\frac{${top.inner ?? top.tex}}{${bottom.inner ?? bottom.tex}}` });
    } else fr.push(it);
  }
  // 3. "… all over b": everything on this side of the equals sign goes on top
  const all: Item[] = [];
  for (let k = 0; k < fr.length; k++) {
    const it = fr[k];
    if (isOp(it) && it.op === 'ALLOVER' && fr[k + 1] && !isOp(fr[k + 1])) {
      let start = all.length;
      while (start > 0 && !(isOp(all[start - 1]) && ['=', '<', '>', '≤', '≥', '≠'].includes((all[start - 1] as { op: string }).op))) start--;
      const top = join(all.splice(start));
      const bottom = fr[++k] as Atom;
      all.push({ tex: `\\frac{${top}}{${bottom.inner ?? bottom.tex}}` });
    } else if (isOp(it) && (it.op === 'ALL2' || it.op === 'ALL3')) {
      let start = all.length;
      while (start > 0 && !(isOp(all[start - 1]) && ['=', '<', '>', '≤', '≥', '≠'].includes((all[start - 1] as { op: string }).op))) start--;
      const inner = join(all.splice(start));
      if (inner) all.push({ tex: `${/\\frac|\\sqrt/.test(inner) ? `\\left(${inner}\\right)` : `(${inner})`}^{${it.op === 'ALL2' ? 2 : 3}}` });
    } else if (!(isOp(it) && (it.op === 'ALLOVER' || it.op === '/'))) all.push(it);
  }
  return join(all);
}

function join(items: Item[]): string {
  let out = '';
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (isOp(it)) {
      const tex = OP_TEX[it.op] ?? it.op;
      const unary = it.op === '-' && (k === 0 || isOp(items[k - 1]));
      out += unary ? (out ? ' -' : '-') : it.op === ',' ? ', ' : ` ${tex} `;
    } else out += it.tex;
  }
  return out.replace(/\s+/g, ' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')').trim();
}

/** Read the whole of `text` as maths (any ordinary words are dropped). */
export function speechToLatex(text: string): string {
  return renderTokens(tokenize(text).filter((t) => t.t !== 'word'));
}

const isMathsTok = (t: Tok) => t.t !== 'word';
const BINARY = new Set(['+', '×', '÷', '/', '=', '<', '>', '≤', '≥', '≠', '±', '^', 'ALLOVER']);
/** Can these tokens stand as a piece of maths? Not if they start or end with a dangling operator ("three times"). */
function wellFormed(span: Tok[]): boolean {
  const atoms = span.filter((t) => t.t === 'num' || t.t === 'var' || t.v === 'DYDX').length;
  if (atoms < 1) return false;
  const first = span[0];
  const last = span[span.length - 1];
  if (first.t === 'op' && BINARY.has(first.v)) return false;
  if (last.t === 'op' && (BINARY.has(last.v) || ['-', '(', '√', '∛', 'NEG', 'INT', 'ABS', '_'].includes(last.v) || last.v.startsWith('\\') || last.v.startsWith('LOGB'))) return false;
  return true;
}
const RELATIONS = new Set(['=', '<', '>', '≤', '≥', '≠']);

/**
 * Find the maths in a spoken sentence and write it as LaTeX between dollar signs:
 * "solve x squared minus four equals zero" → "solve $x^{2} - 4 = 0$". Plain sentences come back unchanged.
 */
export function mathsInSpeech(text: string): string {
  if (/\$/.test(text)) return text; // already has maths in it
  const toks = tokenize(text);
  // is there any real maths here? (an operator or a power, not just a number)
  const hasMaths = toks.some((t) => t.t === 'op' && !['(', ')'].includes(t.v));
  if (!hasMaths) return text;
  const out: string[] = [];
  let k = 0;
  while (k < toks.length) {
    if (!isMathsTok(toks[k])) {
      out.push(toks[k].v);
      k++;
      continue;
    }
    let j = k;
    while (j < toks.length && isMathsTok(toks[j])) j++;
    const span = toks.slice(k, j);
    const interesting = span.length > 1 && span.some((t) => t.t === 'op' || t.t === 'var');
    // something that looks like maths but doesn't hang together: leave the whole sentence as it was said
    if (span.some((t) => t.t === 'op') && !wellFormed(span)) return text;
    if (interesting) {
      const tex = renderTokens(span);
      out.push(tex ? `$${tex}$` : span.map((t) => t.v).join(' '));
    } else out.push(...span.map((t) => (t.t === 'num' || t.t === 'var' ? t.v : t.v)));
    k = j;
  }
  let sentence = out.join(' ').replace(/\s+([.,?!])/g, '$1');
  // the words were lower-cased to read them: put back "I" and a capital at the start
  sentence = sentence.replace(/(^|\s)i(?=\s|$|')/g, '$1I');
  if (/^[A-Z]/.test(text.trim())) sentence = sentence.replace(/^[a-z]/, (c) => c.toUpperCase());
  return /\$/.test(sentence) && [...toks].some((t) => RELATIONS.has(t.v) || t.t === 'op') ? sentence : text;
}

function renderTokens(toks: Tok[]): string {
  const r = new Reader(toks);
  const parts: string[] = [];
  while (r.i < toks.length) {
    const before = r.i;
    parts.push(render(r.seq()));
    if (r.peek()?.v === ')') r.i++;
    if (r.i === before) r.i++;
  }
  return parts.filter(Boolean).join(' ');
}

/** "write x squared plus one" / "put x = 3 on the board": the maths to write, or null. */
export function writeCommand(text: string): string | null {
  const m = /^\s*(?:please\s+|can you\s+|could you\s+)?(?:write|put|jot)(?:\s+down)?\s+(.+?)(?:\s+(?:on|onto)\s+the\s+board)?[.!]?\s*$/i.exec(text);
  if (!m) return null;
  const tex = renderTokens(tokenize(m[1]).filter((t) => t.t !== 'word' || !/^(the|that|this|down|equation|expression|please)$/.test(t.v)));
  return tex && /[\d a-z\\]/i.test(tex) ? tex : null;
}

/** A whole spoken line for the board, words and maths together: "so x equals five" → \text{so } x = 5. */
export function sentenceToLatex(said: string): string {
  const mixed = mathsInSpeech(said.trim());
  const parts = mixed.split(/\$([^$]*)\$/);
  const out: string[] = [];
  parts.forEach((p, i) => {
    if (i % 2) out.push(p);
    else {
      let words = p.replace(/[{}\\$#%&_^~]/g, '').replace(/\s+/g, ' ');
      if (i === 0) words = words.trimStart();
      if (i === parts.length - 1) words = words.trimEnd();
      if (words.trim()) out.push(`\\text{${words}}`);
    }
  });
  return out.join('').trim();
}
