// Both cuts read the same skin, UVs, normals and animation channels. Only
// the triangle list changes. Keep one index buffer so a cut never uploads
// another head or compiles a second material, even on the first close-up.
const ranges = new WeakMap();

export function addDistantCut(geometry, indices) {
  const full = geometry.index;
  const count = full.count;
  const buffer = new full.array.constructor(count + indices.length);
  buffer.set(full.array);
  buffer.set(indices, count);
  geometry.setIndex(new full.constructor(buffer, 1));
  geometry.setDrawRange(0, count);
  ranges.set(geometry, wide => geometry.setDrawRange(wide ? count : 0, wide ? indices.length : count));
}

// Stop each strip on BOTH sides of a lip or eyelid. Skipping across a
// closure would sew the mouth shut in the middle of a speaking shot.
export function addDistantGrid(geometry, cols, rows, openings = [], step = 3) {
  const indices = [];
  let start = 0;
  for (const end of [...openings, rows]) {
    for (let j = start; j < end; j += step) {
      const down = (cols + 1) * Math.min(step, end - j);
      for (let i = 0; i < cols; i += step) {
        const a = j * (cols + 1) + i;
        const b = a + Math.min(step, cols - i);
        indices.push(a, a + down, b, b, a + down, b + down);
      }
    }
    start = end + 1;
  }
  addDistantCut(geometry, indices);
}

export function detailControl(root) {
  const cuts = [];
  root.traverse(node => {
    const select = ranges.get(node.geometry);
    if (select) cuts.push(select);
  });
  let distant = false;
  return wide => {
    if (wide === distant) return;
    distant = wide;
    for (const select of cuts) select(wide);
  };
}
