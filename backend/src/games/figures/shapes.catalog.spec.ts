import { FIGURE_CATALOG, getRotations, normalizeShape, shapeKey } from './shapes.catalog';
import { Position } from './figure.types';

function isConnected(cells: Position[]): boolean {
  if (cells.length === 0) return false;
  const key = (c: Position) => `${c.row},${c.col}`;
  const cellSet = new Set(cells.map(key));
  const visited = new Set<string>([key(cells[0])]);
  const queue: Position[] = [cells[0]];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors: Position[] = [
      { row: current.row - 1, col: current.col },
      { row: current.row + 1, col: current.col },
      { row: current.row, col: current.col - 1 },
      { row: current.row, col: current.col + 1 },
    ];
    for (const n of neighbors) {
      const k = key(n);
      if (cellSet.has(k) && !visited.has(k)) {
        visited.add(k);
        queue.push(n);
      }
    }
  }

  return visited.size === cells.length;
}

describe('FIGURE_CATALOG', () => {
  it('has unique ids', () => {
    const ids = FIGURE_CATALOG.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(FIGURE_CATALOG.map((f) => [f.id, f]))('%s has no duplicate cells', (_id, figure: any) => {
    const keys = figure.cells.map((c: Position) => `${c.row},${c.col}`);
    expect(new Set(keys).size).toBe(figure.cells.length);
  });

  it.each(FIGURE_CATALOG.map((f) => [f.id, f]))('%s is edge-connected (no diagonal-only strokes)', (_id, figure: any) => {
    expect(isConnected(figure.cells)).toBe(true);
  });

  const expectedRotationCounts: Record<string, number> = {
    carrier: 2,
    battleship: 2,
    cruiser: 2,
    submarine: 2,
    destroyer: 2,
    'tetromino-i': 2,
    'tetromino-o': 1,
    'tetromino-t': 4,
    'tetromino-s': 2,
    'tetromino-z': 2,
    'tetromino-l': 4,
    'tetromino-j': 4,
  };

  it.each(Object.entries(expectedRotationCounts))('%s has %i distinct rotation variants', (id, expectedCount) => {
    const figure = FIGURE_CATALOG.find((f) => f.id === id)!;
    const variants = getRotations(figure.cells);
    expect(variants.length).toBe(expectedCount);
  });

  it.each(FIGURE_CATALOG.filter((f) => f.rotatable).map((f) => [f.id, f]))(
    "%s's rotation variants each preserve cell count and connectivity",
    (_id, figure: any) => {
      const variants = getRotations(figure.cells);
      for (const variant of variants) {
        expect(variant.length).toBe(figure.cells.length);
        expect(isConnected(variant)).toBe(true);
      }
    },
  );

  it('non-rotatable figures (digits) are not rotatable', () => {
    const digits = FIGURE_CATALOG.filter((f) => f.category === 'digit');
    expect(digits).toHaveLength(10);
    for (const digit of digits) {
      expect(digit.rotatable).toBe(false);
    }
  });

  it('normalizeShape/shapeKey are stable regardless of input ordering or translation', () => {
    const shape: Position[] = [{ row: 5, col: 5 }, { row: 5, col: 6 }, { row: 6, col: 5 }];
    const shuffled: Position[] = [{ row: 6, col: 5 }, { row: 5, col: 6 }, { row: 5, col: 5 }];
    const translated: Position[] = shape.map((c) => ({ row: c.row + 3, col: c.col - 2 }));

    expect(shapeKey(shape)).toBe(shapeKey(shuffled));
    expect(shapeKey(shape)).toBe(shapeKey(translated));
    expect(normalizeShape(shape)).toEqual(normalizeShape(translated));
  });
});
