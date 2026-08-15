import { FigureDefinition, Position } from './figure.types';

function line(length: number): Position[] {
  return Array.from({ length }, (_, i) => ({ row: 0, col: i }));
}

// --- Shape helpers -------------------------------------------------------

/** Clockwise 90° rotation about the origin: (row, col) -> (col, -row). */
export function rotate90(cells: Position[]): Position[] {
  return cells.map(({ row, col }) => ({ row: col, col: -row }));
}

/** Translates a shape so its minimum row/col is 0, then sorts canonically. */
export function normalizeShape(cells: Position[]): Position[] {
  const minRow = Math.min(...cells.map((c) => c.row));
  const minCol = Math.min(...cells.map((c) => c.col));
  return cells
    .map((c) => ({ row: c.row - minRow, col: c.col - minCol }))
    .sort((a, b) => a.row - b.row || a.col - b.col);
}

/** Canonical string key for a normalized shape, usable for equality checks. */
export function shapeKey(cells: Position[]): string {
  return normalizeShape(cells)
    .map((c) => `${c.row},${c.col}`)
    .join('|');
}

/**
 * All distinct 90°-step rotation variants of a shape, each normalized to the
 * origin. Rotationally symmetric shapes (e.g. the O-tetromino) collapse to
 * fewer than 4 entries.
 */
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

// --- Catalog ---------------------------------------------------------------
// Every figure's `cells` must be edge-connected (no diagonal-only strokes) —
// a "ship" is meant to be a single contiguous blob that sinks together.

const LINES: FigureDefinition[] = [
  { id: 'carrier', displayName: 'Carrier', category: 'line', cells: line(5), rotatable: true },
  { id: 'battleship', displayName: 'Battleship', category: 'line', cells: line(4), rotatable: true },
  { id: 'cruiser', displayName: 'Cruiser', category: 'line', cells: line(3), rotatable: true },
  { id: 'submarine', displayName: 'Submarine', category: 'line', cells: line(3), rotatable: true },
  { id: 'destroyer', displayName: 'Destroyer', category: 'line', cells: line(2), rotatable: true },
];

const TETROMINOES: FigureDefinition[] = [
  {
    id: 'tetromino-i',
    displayName: 'I-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }],
    rotatable: true,
  },
  {
    id: 'tetromino-o',
    displayName: 'O-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 0 }, { row: 1, col: 1 }],
    rotatable: true,
  },
  {
    id: 'tetromino-t',
    displayName: 'T-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 1 }],
    rotatable: true,
  },
  {
    id: 'tetromino-s',
    displayName: 'S-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 0 }, { row: 1, col: 1 }],
    rotatable: true,
  },
  {
    id: 'tetromino-z',
    displayName: 'Z-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 }, { row: 1, col: 2 }],
    rotatable: true,
  },
  {
    id: 'tetromino-l',
    displayName: 'L-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 2, col: 0 }, { row: 2, col: 1 }],
    rotatable: true,
  },
  {
    id: 'tetromino-j',
    displayName: 'J-Tetromino',
    category: 'tetromino',
    cells: [{ row: 0, col: 1 }, { row: 1, col: 1 }, { row: 2, col: 1 }, { row: 2, col: 0 }],
    rotatable: true,
  },
];

// Digits are drawn on a 3-column x 5-row block-pixel grid, not rotatable —
// a rotated "6" reads as a "9" and vice versa, which would be confusing.
const DIGIT_CELLS: Record<string, Position[]> = {
  '0': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 0 }, { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 2 },
    { row: 3, col: 0 }, { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '1': [
    { row: 0, col: 1 },
    { row: 1, col: 0 }, { row: 1, col: 1 },
    { row: 2, col: 1 },
    { row: 3, col: 1 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '2': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 0 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '3': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '4': [
    { row: 0, col: 0 }, { row: 0, col: 2 },
    { row: 1, col: 0 }, { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 2 },
    { row: 4, col: 2 },
  ],
  '5': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 0 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '6': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 0 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 0 }, { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '7': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 2 },
    { row: 2, col: 2 },
    { row: 3, col: 2 },
    { row: 4, col: 2 },
  ],
  '8': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 0 }, { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 0 }, { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
  '9': [
    { row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 },
    { row: 1, col: 0 }, { row: 1, col: 2 },
    { row: 2, col: 0 }, { row: 2, col: 1 }, { row: 2, col: 2 },
    { row: 3, col: 2 },
    { row: 4, col: 0 }, { row: 4, col: 1 }, { row: 4, col: 2 },
  ],
};

const DIGITS: FigureDefinition[] = Object.entries(DIGIT_CELLS).map(([digit, cells]) => ({
  id: `digit-${digit}`,
  displayName: `Digit ${digit}`,
  category: 'digit',
  cells,
  rotatable: false,
}));

export const FIGURE_CATALOG: FigureDefinition[] = [...LINES, ...TETROMINOES, ...DIGITS];

const FIGURES_BY_ID = new Map(FIGURE_CATALOG.map((f) => [f.id, f]));

export function getFigureDefinition(figureId: string): FigureDefinition | undefined {
  return FIGURES_BY_ID.get(figureId);
}

const ROTATIONS_CACHE = new Map<string, Position[][]>();

/** All accepted orientations for a figure: every rotation if rotatable, else just the canonical shape. */
export function getAcceptedOrientations(figure: FigureDefinition): Position[][] {
  const cached = ROTATIONS_CACHE.get(figure.id);
  if (cached) return cached;
  const variants = figure.rotatable ? getRotations(figure.cells) : [normalizeShape(figure.cells)];
  ROTATIONS_CACHE.set(figure.id, variants);
  return variants;
}
