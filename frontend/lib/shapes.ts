export interface Position {
  row: number;
  col: number;
}

/** Clockwise 90° rotation about the origin: (row, col) -> (col, -row). Mirrors the backend's shapes.catalog.ts. */
export function rotate90(cells: Position[]): Position[] {
  return cells.map(({ row, col }) => ({ row: col, col: -row }));
}

export function normalizeShape(cells: Position[]): Position[] {
  const minRow = Math.min(...cells.map((c) => c.row));
  const minCol = Math.min(...cells.map((c) => c.col));
  return cells
    .map((c) => ({ row: c.row - minRow, col: c.col - minCol }))
    .sort((a, b) => a.row - b.row || a.col - b.col);
}

export function shapeKey(cells: Position[]): string {
  return normalizeShape(cells)
    .map((c) => `${c.row},${c.col}`)
    .join('|');
}

export function getRotations(cells: Position[]): Position[][] {
  const variants: Position[][] = [];
  const seenKeys = new Set<string>();
  let current = cells;

  for (let i = 0; i < 4; i++) {
    const normalized = normalizeShape(current);
    const key = shapeKey(normalized);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      variants.push(normalized);
    }
    current = rotate90(current);
  }

  return variants;
}

export function getOrientations(figure: { cells: Position[]; rotatable: boolean }): Position[][] {
  return figure.rotatable ? getRotations(figure.cells) : [normalizeShape(figure.cells)];
}
