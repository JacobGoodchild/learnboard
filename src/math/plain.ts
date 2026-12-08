/** Turn simple LaTeX into readable plain text for places that can't typeset (graph keys, captions). */

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '(': '⁽', ')': '⁾', n: 'ⁿ', x: 'ˣ', i: 'ⁱ',
};

const SYMBOLS: Record<string, string> = {
  pi: 'π', theta: 'θ', alpha: 'α', beta: 'β', mu: 'μ', sigma: 'σ', lambda: 'λ', omega: 'ω', phi: 'φ',
  times: '×', cdot: '·', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', infty: '∞', approx: '≈',
};

function group(s: string, i: number): { body: string; end: number } | null {
  while (s[i] === ' ') i++;
  if (s[i] !== '{') return i < s.length ? { body: s[i], end: i + 1 } : null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}' && --depth === 0) return { body: s.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

const simple = (t: string) => /^[\w.]+$/.test(t) || /^[\w.]*[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿˣ]+$/.test(t);
const wrap = (t: string) => (simple(t) ? t : `(${t})`);

export function texToPlain(tex: string): string {
  let s = tex.replace(/\\left|\\right|\\displaystyle|\\[,;! ]/g, ' ').replace(/\\[dt]frac/g, '\\frac');
  for (let guard = 0; guard < 20; guard++) {
    const i = s.indexOf('\\frac');
    if (i < 0) break;
    const a = group(s, i + 5);
    const b = a && group(s, a.end);
    if (!a || !b) break;
    s = s.slice(0, i) + `${wrap(texToPlain(a.body))}/${wrap(texToPlain(b.body))}` + s.slice(b.end);
  }
  for (let guard = 0; guard < 20; guard++) {
    const i = s.indexOf('\\sqrt');
    if (i < 0) break;
    const a = group(s, i + 5);
    if (!a) break;
    s = s.slice(0, i) + `√${wrap(texToPlain(a.body))}` + s.slice(a.end);
  }
  // powers: use superscript characters when every character has one
  s = s.replace(/\^(\{([^{}]*)\}|(.))/g, (m, _g, braced: string | undefined, single: string | undefined) => {
    const p = (braced ?? single ?? '').replace(/\s+/g, '');
    return [...p].every((c) => SUP[c]) ? [...p].map((c) => SUP[c]).join('') : `^${p.length > 1 ? `(${p})` : p}`;
  });
  s = s.replace(/_\{([^{}]*)\}/g, '_$1');
  s = s.replace(/\\([a-zA-Z]+)/g, (_, name: string) => SYMBOLS[name] ?? name);
  return s.replace(/[{}]/g, '').replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
}
