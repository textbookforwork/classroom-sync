// Character overlays may use empty space, but never move or cover primary UI.
export function characterPlacement(width, height, blockers) {
  const gap = 12;
  for (const scale of [1, .8, .65]) {
    const w = 280 * scale, h = 200 * scale;
    const xs = [(width - w) / 2, width - w - gap, gap,
      ...blockers.flatMap(r => [r.right + gap, r.left - w - gap])];
    const ys = [height - h - gap, gap,
      ...blockers.flatMap(r => [r.bottom + gap, r.top - h - gap])];
    for (const y of ys) for (const x of xs) {
      if (x < gap || y < gap || x + w > width - gap || y + h > height - gap) continue;
      if (blockers.some(r => x < r.right + gap && x + w > r.left - gap && y < r.bottom + gap && y + h > r.top - gap)) continue;
      return { x, y, scale };
    }
  }
  return null;
}
