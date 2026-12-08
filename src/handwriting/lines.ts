export type Box = { x: number; y: number; w: number; h: number };

/**
 * Group pen strokes into lines of writing: strokes whose slightly padded boxes touch belong
 * together (so a fraction's top, bar and bottom stay in one line). Lines come back top to bottom.
 */
export function groupIntoLines<T>(items: T[], boxOf: (t: T) => Box): T[][] {
  if (!items.length) return [];
  const boxes = items.map(boxOf);
  const hs = boxes.map((b) => b.h).sort((a, b) => a - b);
  const m = Math.max(12, hs[Math.floor(hs.length / 2)]);
  const padX = m * 0.8;
  const padY = m * 0.22;
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x - padX < b.x + b.w && b.x - padX < a.x + a.w && a.y - padY < b.y + b.h && b.y - padY < a.y + a.h) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  items.forEach((_, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(i);
  });
  const lines = [...groups.values()].map((idx) => ({
    idx,
    top: Math.min(...idx.map((i) => boxes[i].y)),
    left: Math.min(...idx.map((i) => boxes[i].x)),
  }));
  lines.sort((a, b) => a.top - b.top || a.left - b.left);
  return lines.map((l) => l.idx.map((i) => items[i]));
}
