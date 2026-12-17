// Índices de color: +X, -X, +Y, -Y, +Z, -Z.
export function solved() {
  const stickers = [];
  for (const axis of [0, 1, 2]) {
    for (const side of [1, -1]) {
      const normal = [0, 0, 0];
      normal[axis] = side;
      const color = axis * 2 + (side < 0 ? 1 : 0);
      for (const u of [-1, 0, 1]) {
        for (const v of [-1, 0, 1]) {
          const position = [...normal];
          position[(axis + 1) % 3] = u;
          position[(axis + 2) % 3] = v;
          stickers.push({ position, normal: [...normal], color });
        }
      }
    }
  }
  return stickers;
}

export function turn(state, { axis, layer, dir }) {
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  function rotate(vector) {
    const out = [...vector];
    // Cuarto de vuelta de mano derecha, normalizando -0 a 0.
    out[u] = -dir * vector[v] || 0;
    out[v] = dir * vector[u] || 0;
    return out;
  }

  return state.map((sticker) => {
    const { position, normal, color } = sticker;
    if (position[axis] !== layer) return sticker;
    return { position: rotate(position), normal: rotate(normal), color };
  });
}

export function isSolved(state) {
  const faces = new Map();
  for (const { normal, color } of state) {
    const face = normal.join(',');
    if (faces.has(face) && faces.get(face) !== color) return false;
    faces.set(face, color);
  }
  return faces.size === 6;
}
