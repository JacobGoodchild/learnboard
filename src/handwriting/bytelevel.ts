/** Reverse of GPT-2's byte-to-unicode mapping, used by byte-level BPE tokenizers. */
let table: Map<string, number> | null = null;

function byteDecoder() {
  if (table) return table;
  const bs: number[] = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n++);
    }
  }
  table = new Map(bs.map((b, i) => [String.fromCharCode(cs[i]), b]));
  return table;
}

export function decodeByteLevel(tokens: string[]): string {
  const dec = byteDecoder();
  const bytes = [...tokens.join('')].map((c) => dec.get(c) ?? 63);
  return new TextDecoder().decode(new Uint8Array(bytes));
}
