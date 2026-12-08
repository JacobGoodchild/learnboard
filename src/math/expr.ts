/**
 * A small, safe maths expression parser for the graph tool (no eval).
 * Understands things like: 2x^2 - 3x + 1, sin(2x), 3cos x, e^(-x/2), |x|, sqrt(x), ln x,
 * x(x-1)(x+2), and simple LaTeX: \frac{1}{x}, \sqrt{x}, \sin x, x^{2}, \pi.
 */

export type Fn = (x: number) => number;

type Node =
  | { k: 'num'; v: number }
  | { k: 'var' }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }
  | { k: 'call'; f: string; a: Node }
  | { k: 'fact'; a: Node };

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sec: (v) => 1 / Math.cos(v),
  csc: (v) => 1 / Math.sin(v),
  cosec: (v) => 1 / Math.sin(v),
  cot: (v) => 1 / Math.tan(v),
  arcsin: Math.asin,
  arccos: Math.acos,
  arctan: Math.atan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  arsinh: Math.asinh,
  arcosh: Math.acosh,
  artanh: Math.atanh,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  sgn: Math.sign,
  sign: Math.sign,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };
const NAMES = [...Object.keys(FUNCS), ...Object.keys(CONSTS), 'x'].sort((a, b) => b.length - a.length);

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

/** Turn simple LaTeX and unicode into plain syntax. */
export function normaliseExpression(src: string): string {
  let s = src.trim();
  s = s.replace(/\\left|\\right|\\displaystyle|\\,|\\;|\\!|\\ /g, '');
  s = s.replace(/\\[dt]frac/g, '\\frac');
  // log base b: log_b(u) = ln(u) / ln(b)
  s = s.replace(/\\?log_\s*(?:\{([^}]+)\}|([0-9]+|[a-z]))/g, (_, a: string, b: string) => `(1/ln(${a ?? b}))*ln`);
  // \frac{a}{b} → ((a)/(b)), repeatedly to handle nesting
  for (let guard = 0; guard < 20 && s.includes('\\frac'); guard++) {
    const i = s.indexOf('\\frac');
    const a = readGroup(s, i + 5);
    if (!a) break;
    const b = readGroup(s, a.end);
    if (!b) break;
    s = s.slice(0, i) + `((${a.body})/(${b.body}))` + s.slice(b.end);
  }
  s = s.replace(/\\sqrt\s*\{/g, 'sqrt{');
  s = s.replace(/\\(cdot|times)/g, '*').replace(/\\div/g, '/');
  s = s.replace(/\\pi/g, 'pi').replace(/\\(operatorname\{(\w+)\})/g, '$2');
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');
  s = s.replace(/[{\[]/g, '(').replace(/[}\]]/g, ')');
  s = s
    .replace(/π/g, 'pi')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');
  return s;
}

function readGroup(s: string, from: number): { body: string; end: number } | null {
  let i = from;
  while (s[i] === ' ') i++;
  if (s[i] !== '{') {
    // single-character argument, e.g. \frac12
    if (i < s.length) return { body: s[i], end: i + 1 };
    return null;
  }
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

function tokenize(s: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i))!;
      // don't swallow "e" as exponent when it's Euler's number, e.g. 2e^x
      const text = m[2] && /^e[+-]?\d+/i.test(m[2]) && !/[a-z(]/i.test(s[i + m[0].length] ?? '') ? m[0] : m[1];
      toks.push({ t: 'num', v: parseFloat(text) });
      i += text.length;
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      const rest = s.slice(i).toLowerCase();
      const name = NAMES.find((n) => rest.startsWith(n));
      if (!name) throw new Error(`I don't know "${s.slice(i).match(/^[a-zA-Z]+/)![0]}". Use x as the variable.`);
      toks.push({ t: 'id', v: name });
      i += name.length;
      continue;
    }
    if ('+-*/^()|!,'.includes(c)) {
      toks.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`Unexpected "${c}"`);
  }
  return toks;
}

class Parser {
  i = 0;
  absDepth = 0;
  constructor(private toks: Tok[]) {}

  peek() {
    return this.toks[this.i];
  }
  isOp(v: string) {
    const t = this.peek();
    return t?.t === 'op' && t.v === v;
  }
  expect(v: string) {
    if (!this.isOp(v)) throw new Error(`Expected "${v}"`);
    this.i++;
  }

  parse(): Node {
    const n = this.sum();
    if (this.i < this.toks.length) throw new Error('Unexpected input near the end');
    return n;
  }

  sum(): Node {
    let a = this.product();
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.toks[this.i++] as { v: '+' | '-' }).v;
      a = { k: 'bin', op, a, b: this.product() };
    }
    return a;
  }

  startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.t === 'num' || t.t === 'id') return true;
    if (t.t === 'op' && t.v === '(') return true;
    if (t.t === 'op' && t.v === '|' && this.absDepth === 0) return true;
    return false;
  }

  product(): Node {
    let a = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = (this.toks[this.i++] as { v: '*' | '/' }).v;
        a = { k: 'bin', op, a, b: this.unary() };
      } else if (this.startsFactor()) {
        a = { k: 'bin', op: '*', a, b: this.power() };
      } else break;
    }
    return a;
  }

  unary(): Node {
    if (this.isOp('-')) {
      this.i++;
      return { k: 'neg', a: this.unary() };
    }
    if (this.isOp('+')) {
      this.i++;
      return this.unary();
    }
    return this.power();
  }

  power(): Node {
    const base = this.postfix();
    if (this.isOp('^')) {
      this.i++;
      return { k: 'bin', op: '^', a: base, b: this.unary() };
    }
    return base;
  }

  postfix(): Node {
    let n = this.primary();
    while (this.isOp('!')) {
      this.i++;
      n = { k: 'fact', a: n };
    }
    return n;
  }

  primary(): Node {
    const t = this.peek();
    if (!t) throw new Error('The expression ends too soon');
    if (t.t === 'num') {
      this.i++;
      return { k: 'num', v: t.v };
    }
    if (t.t === 'id') {
      this.i++;
      if (t.v === 'x') return { k: 'var' };
      if (t.v in CONSTS) return { k: 'num', v: CONSTS[t.v] };
      // function: f(x), f x, f^2 x (sin^2 x)
      let pow: Node | null = null;
      if (this.isOp('^')) {
        this.i++;
        pow = this.postfix();
      }
      let arg: Node;
      if (this.isOp('(')) {
        this.i++;
        arg = this.sum();
        this.expect(')');
      } else {
        arg = this.power();
        // allow "sin 2x" = sin(2x): absorb directly following implicit factors
        while (this.peek()?.t === 'id' && (this.peek() as { v: string }).v === 'x') {
          arg = { k: 'bin', op: '*', a: arg, b: this.power() };
        }
      }
      const call: Node = { k: 'call', f: t.v, a: arg };
      return pow ? { k: 'bin', op: '^', a: call, b: pow } : call;
    }
    if (t.v === '(') {
      this.i++;
      const n = this.sum();
      this.expect(')');
      return n;
    }
    if (t.v === '|') {
      this.i++;
      this.absDepth++;
      const n = this.sum();
      this.absDepth--;
      this.expect('|');
      return { k: 'call', f: 'abs', a: n };
    }
    throw new Error(`Unexpected "${t.v}"`);
  }
}

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  let r = 1;
  for (let i = 2; i <= n && r < Infinity; i++) r *= i;
  return r;
}

function compileNode(n: Node): Fn {
  switch (n.k) {
    case 'num': {
      const v = n.v;
      return () => v;
    }
    case 'var':
      return (x) => x;
    case 'neg': {
      const a = compileNode(n.a);
      return (x) => -a(x);
    }
    case 'fact': {
      const a = compileNode(n.a);
      return (x) => factorial(a(x));
    }
    case 'call': {
      const f = FUNCS[n.f];
      const a = compileNode(n.a);
      return (x) => f(a(x));
    }
    case 'bin': {
      const a = compileNode(n.a);
      const b = compileNode(n.b);
      switch (n.op) {
        case '+':
          return (x) => a(x) + b(x);
        case '-':
          return (x) => a(x) - b(x);
        case '*':
          return (x) => a(x) * b(x);
        case '/':
          return (x) => a(x) / b(x);
        case '^':
          return (x) => {
            const base = a(x);
            const e = b(x);
            // real odd roots of negatives, e.g. x^(1/3)
            if (base < 0 && !Number.isInteger(e)) {
              const inv = 1 / e;
              if (Number.isInteger(Math.round(inv)) && Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 !== 0) {
                return -Math.pow(-base, e);
              }
            }
            return Math.pow(base, e);
          };
      }
    }
  }
}

export interface ParsedGraph {
  /** 'y' means y = f(x); 'x' means a vertical line x = c. */
  kind: 'y' | 'x';
  fn: Fn;
  /** Tidy label for display, e.g. "y = 2x^2 + 1". */
  label: string;
}

/** Parse "y = ...", "f(x) = ...", "x = 3" or a bare expression in x. */
export function parseGraph(input: string): ParsedGraph {
  let s = normaliseExpression(input);
  if (!s) throw new Error('Type an equation, like y = x^2');
  let kind: 'y' | 'x' = 'y';
  const m = /^\s*(y|[a-z]\s*\(\s*x\s*\)|x)\s*=(.*)$/i.exec(s);
  if (m) {
    if (m[1].toLowerCase() === 'x') kind = 'x';
    s = m[2];
  }
  if (!s.trim()) throw new Error('Nothing after the "="');
  const ast = new Parser(tokenize(s)).parse();
  if (kind === 'x' && usesX(ast)) throw new Error('For a vertical line, use a number: x = 3');
  const fn = compileNode(ast);
  const label = input.trim().includes('=') ? input.trim() : `y = ${input.trim()}`;
  return { kind, fn, label };
}

function usesX(n: Node): boolean {
  switch (n.k) {
    case 'var':
      return true;
    case 'num':
      return false;
    case 'neg':
    case 'fact':
    case 'call':
      return usesX(n.a);
    case 'bin':
      return usesX(n.a) || usesX(n.b);
  }
}

export function compile(expr: string): Fn {
  return parseGraph(expr).fn;
}
