/**
 * Turn LaTeX into something a speech engine can read aloud naturally.
 * Not a full maths-to-speech system: it covers the common school/A-level cases.
 */

const WORDS: Record<string, string> = {
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', delta: 'delta', epsilon: 'epsilon', theta: 'theta',
  lambda: 'lambda', mu: 'mu', pi: 'pi', rho: 'rho', sigma: 'sigma', tau: 'tau', phi: 'phi', omega: 'omega',
  Delta: 'delta', Sigma: 'sigma', Omega: 'omega', Phi: 'phi',
  infty: 'infinity', pm: 'plus or minus', mp: 'minus or plus', times: 'times', cdot: 'times', div: 'divided by',
  leq: 'is less than or equal to', le: 'is less than or equal to', geq: 'is greater than or equal to', ge: 'is greater than or equal to',
  neq: 'is not equal to', ne: 'is not equal to', approx: 'is approximately', equiv: 'is identical to',
  to: 'tends to', rightarrow: 'gives', Rightarrow: 'implies', Leftrightarrow: 'if and only if', implies: 'implies',
  therefore: 'therefore', because: 'because', in: 'in', notin: 'not in', cup: 'union', cap: 'intersect',
  sin: 'sine', cos: 'cos', tan: 'tan', sec: 'sec', csc: 'cosec', cot: 'cot', arcsin: 'arc sine', arccos: 'arc cos', arctan: 'arc tan',
  ln: 'log', log: 'log', exp: 'exp', lim: 'the limit', partial: 'partial', nabla: 'del', circ: 'degrees', degree: 'degrees',
  ldots: 'dot dot dot', cdots: 'dot dot dot', dots: 'dot dot dot', quad: ' ', qquad: ' ',
};

function readGroup(s: string, i: number): [string, number] {
  while (s[i] === ' ') i++;
  if (s[i] !== '{') {
    if (s[i] === '\\') {
      const m = /^\\[a-zA-Z]+/.exec(s.slice(i));
      if (m) return [m[0], i + m[0].length];
    }
    return [s[i] ?? '', i + 1];
  }
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}

const simple = (t: string) => /^[a-zA-Z0-9.]$|^\d+$|^\\[a-zA-Z]+$/.test(t.trim());

const SETS: Record<string, string> = { R: 'the real numbers', N: 'the natural numbers', Z: 'the integers', Q: 'the rational numbers', C: 'the complex numbers' };
const FUNCTION_WORDS = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'ln', 'log', 'exp']);

export function latexToSpeech(tex: string): string {
  let s = tex;
  let out = '';
  let i = 0;
  let afterFunction = false; // just read sin, log, ... so "(" means "of"
  let inMod = false;
  while (i < s.length) {
    const c = s[i];
    const wasFunction = afterFunction;
    if (c !== ' ') afterFunction = false;
    if (c === '\\') {
      const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i))!;
      const name = m[1];
      i += m[0].length;
      if ((name === 'log' || name === 'ln') && s[i] === '_') {
        const [base, j] = readGroup(s, i + 1);
        i = j;
        out += ` log base ${latexToSpeech(base)} of `;
      } else if (name === 'binom') {
        const [a, j] = readGroup(s, i);
        const [b, k] = readGroup(s, j);
        i = k;
        out += ` ${latexToSpeech(a)} choose ${latexToSpeech(b)} `;
      } else if (name === 'mathbb') {
        const [a, j] = readGroup(s, i);
        i = j;
        out += ` ${SETS[a] ?? a} `;
      } else if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
        const [a, j] = readGroup(s, i);
        const [b, k] = readGroup(s, j);
        i = k;
        if (a === 'dy' && b === 'dx') out += ' d y by d x ';
        else if (/^d\^?2?y$/.test(a.replace(/[{}]/g, '')) && /dx\^?2/.test(b.replace(/[{}]/g, ''))) out += ' d 2 y by d x squared ';
        else if (simple(a) && simple(b)) out += ` ${latexToSpeech(a)} over ${latexToSpeech(b)} `;
        else out += ` the fraction ${latexToSpeech(a)}, over ${latexToSpeech(b)}, `;
      } else if (name === 'sqrt') {
        if (s[i] === '[') {
          const close = s.indexOf(']', i);
          const n = s.slice(i + 1, close);
          i = close + 1;
          const [a, j] = readGroup(s, i);
          i = j;
          out += ` the ${n === '3' ? 'cube' : n + 'th'} root of ${latexToSpeech(a)} `;
        } else {
          const [a, j] = readGroup(s, i);
          i = j;
          out += simple(a) ? ` root ${latexToSpeech(a)} ` : ` the square root of ${latexToSpeech(a)}, `;
        }
      } else if (name === 'int') {
        out += ' the integral ';
        if (s[i] === '_') {
          const [lo, j] = readGroup(s, i + 1);
          i = j;
          let hi = '';
          if (s[i] === '^') {
            const r = readGroup(s, i + 1);
            hi = r[0];
            i = r[1];
          }
          out += ` from ${latexToSpeech(lo)} to ${latexToSpeech(hi)} of `;
        } else out += ' of ';
      } else if (name === 'sum') {
        out += ' the sum ';
        if (s[i] === '_') {
          const [lo, j] = readGroup(s, i + 1);
          i = j;
          let hi = '';
          if (s[i] === '^') {
            const r = readGroup(s, i + 1);
            hi = r[0];
            i = r[1];
          }
          out += ` from ${latexToSpeech(lo)} to ${latexToSpeech(hi)} of `;
        }
      } else if (['text', 'mathrm', 'mathbf', 'mathit', 'boldsymbol', 'vec', 'hat', 'bar', 'overrightarrow', 'operatorname'].includes(name)) {
        const [a, j] = readGroup(s, i);
        i = j;
        out += ` ${name === 'text' || name === 'operatorname' ? a : latexToSpeech(a)}${name === 'hat' ? ' hat' : name === 'bar' ? ' bar' : ''} `;
      } else if (['left', 'right', 'big', 'Big', 'displaystyle', ',', ';', '!', ' ', 'limits'].includes(name)) {
        // skip
      } else if (name === 'begin' || name === 'end') {
        const [, j] = readGroup(s, i);
        i = j;
        out += ' ';
      } else if (name === '\\') {
        out += ', ';
      } else if (name === '|') {
        out += ' norm ';
      } else {
        out += ` ${WORDS[name] ?? name} `;
        if (FUNCTION_WORDS.has(name)) afterFunction = true;
      }
    } else if (c === '|') {
      // a pair of bars is a modulus; a lone bar (as in P(A|B)) means "given"
      if (inMod) {
        out += ', ';
        inMod = false;
      } else if (s.indexOf('|', i + 1) >= 0) {
        out += ' mod ';
        inMod = true;
      } else out += ' given ';
      i++;
    } else if (c === '(' && (wasFunction || /(^|[^a-zA-Z\\])[fghPE]'*$/.test(s.slice(0, i)))) {
      out += ' of ';
      i++;
    } else if (c === ')' && s[i + 1] === '^') {
      out += ', all ';
      i++;
    } else if (c === '^') {
      const [a, j] = readGroup(s, i + 1);
      i = j;
      if (a === '2') out += ' squared ';
      else if (a === '3') out += ' cubed ';
      else if (a === '\\circ' || a === 'circ') out += ' degrees ';
      else if (a === '-1') out += ' inverse ';
      else if (a === 'T') out += ' transpose ';
      else if (a === '*' || a === '\\ast') out += ' star ';
      else if (simple(a)) out += ` to the power ${latexToSpeech(a)} `;
      else out += ` to the power ${latexToSpeech(a)}, `;
    } else if (c === '_') {
      const [a, j] = readGroup(s, i + 1);
      i = j;
      out += ` ${latexToSpeech(a)} `;
    } else if (c === '{' || c === '}') {
      i++;
    } else if (c === '&') {
      i++;
    } else if (c === '=') {
      out += ' equals ';
      i++;
    } else if (c === '+') {
      out += ' plus ';
      i++;
    } else if (c === '-') {
      out += ' minus ';
      i++;
    } else if (c === '<') {
      out += ' is less than ';
      i++;
    } else if (c === '>') {
      out += ' is greater than ';
      i++;
    } else if (c === '(' || c === ')') {
      out += ' ';
      i++;
    } else if (c === "'") {
      out += ' dash ';
      i++;
    } else if (/[a-zA-Z]/.test(c)) {
      out += ` ${c} `;
      i++;
    } else {
      out += c;
      i++;
    }
  }
  s = out.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
  return s;
}

/** Prepare a tutor message for speech: speak maths, drop markdown and symbols. */
export function speakable(text: string): string {
  return text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => ' ' + latexToSpeech(m) + ' ')
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => ' ' + latexToSpeech(m) + ' ')
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => ' ' + latexToSpeech(m) + ' ')
    .replace(/\$((?:\\\$|[^$])+?)\$/g, (_, m) => ' ' + latexToSpeech(m) + ' ')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
