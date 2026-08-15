import { Test, TestingModule } from '@nestjs/testing';
import { GameLogicService } from './game-logic.service';
import { FIGURE_CATALOG, getRotations, normalizeShape, rotate90 } from './figures/shapes.catalog';
import { FigureDefinition, Position } from './figures/figure.types';

function shift(cells: Position[], dRow: number, dCol: number): Position[] {
  return cells.map((c) => ({ row: c.row + dRow, col: c.col + dCol }));
}

function bruteForceAdjacent(cells: Position[], boardSize: number): Position[] {
  const cellKeys = new Set(cells.map((c) => `${c.row},${c.col}`));
  const result = new Set<string>();

  for (const c of cells) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = c.row + dr;
        const nc = c.col + dc;
        if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) continue;
        const key = `${nr},${nc}`;
        if (!cellKeys.has(key)) result.add(key);
      }
    }
  }

  return Array.from(result).map((key) => {
    const [row, col] = key.split(',').map(Number);
    return { row, col };
  });
}

function sortPositions(positions: Position[]): Position[] {
  return [...positions].sort((a, b) => a.row - b.row || a.col - b.col);
}

describe('GameLogicService', () => {
  let service: GameLogicService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GameLogicService],
    }).compile();

    service = module.get<GameLogicService>(GameLogicService);
  });

  describe('validateFigurePlacement', () => {
    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: canonical placement on an empty, adequately-sized board is accepted',
      (_id, figure: FigureDefinition) => {
        const boardSize = 20;
        const result = service.validateFigurePlacement(figure.id, figure.cells, [], boardSize);
        expect(result.valid).toBe(true);
      },
    );

    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: submitting the wrong number of cells is rejected',
      (_id, figure: FigureDefinition) => {
        const tooFew = figure.cells.slice(0, -1);
        const result = service.validateFigurePlacement(figure.id, tooFew, [], 20);
        expect(result.valid).toBe(false);
      },
    );

    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      "%s: placement that doesn't fit the board is rejected",
      (_id, figure: FigureDefinition) => {
        const maxRow = Math.max(...figure.cells.map((c) => c.row));
        const maxCol = Math.max(...figure.cells.map((c) => c.col));
        const tooSmallBoard = Math.max(maxRow, maxCol); // one less than required
        const result = service.validateFigurePlacement(figure.id, figure.cells, [], tooSmallBoard);
        expect(result.valid).toBe(false);
      },
    );

    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: overlapping an existing ship is rejected',
      (_id, figure: FigureDefinition) => {
        const result = service.validateFigurePlacement(figure.id, figure.cells, figure.cells, 20);
        expect(result.valid).toBe(false);
      },
    );

    it('rejects a figureId that is not in the catalog', () => {
      const result = service.validateFigurePlacement('not-a-real-figure', [{ row: 0, col: 0 }], [], 20);
      expect(result.valid).toBe(false);
    });

    describe('adjacency gap rule (0-cell gap rejected, 1-cell gap accepted)', () => {
      const representative = ['destroyer', 'tetromino-t', 'digit-1'];

      it.each(representative)('%s: touching an existing ship with no gap is rejected', (id) => {
        const figure = FIGURE_CATALOG.find((f) => f.id === id)!;
        const maxRow = Math.max(...figure.cells.map((c) => c.row));
        const first = figure.cells;
        const touching = shift(figure.cells, maxRow + 1, 0); // immediately below, 0-cell gap
        const result = service.validateFigurePlacement(figure.id, touching, first, 20);
        expect(result.valid).toBe(false);
      });

      it.each(representative)('%s: a 1-cell gap from an existing ship is accepted', (id) => {
        const figure = FIGURE_CATALOG.find((f) => f.id === id)!;
        const maxRow = Math.max(...figure.cells.map((c) => c.row));
        const first = figure.cells;
        const gapped = shift(figure.cells, maxRow + 2, 0); // one empty row between them
        const result = service.validateFigurePlacement(figure.id, gapped, first, 20);
        expect(result.valid).toBe(true);
      });
    });

    describe('rotation handling', () => {
      const rotatable = FIGURE_CATALOG.filter((f) => f.rotatable);

      it.each(rotatable.map((f) => [f.id, f]))(
        '%s: every rotation variant is individually accepted',
        (_id, figure: FigureDefinition) => {
          for (const variant of getRotations(figure.cells)) {
            const result = service.validateFigurePlacement(figure.id, variant, [], 20);
            expect(result.valid).toBe(true);
          }
        },
      );

      it('rejects a 90°-rotated submission of a non-rotatable digit', () => {
        const digitSeven = FIGURE_CATALOG.find((f) => f.id === 'digit-7')!;
        const rotated = normalizeShape(rotate90(digitSeven.cells));
        // Sanity: this rotation must actually change the shape, or the test proves nothing.
        expect(rotated).not.toEqual(normalizeShape(digitSeven.cells));

        const result = service.validateFigurePlacement(digitSeven.id, rotated, [], 20);
        expect(result.valid).toBe(false);
      });
    });
  });

  describe('sink detection (areAllShipsSunk)', () => {
    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: is not sunk until every cell has been hit, and is sunk once they all have',
      (_id, figure: FigureDefinition) => {
        const placements = [{ positions: figure.cells }];

        const allButLastHit = figure.cells.slice(0, -1).map((p) => ({ ...p, hit: true }));
        expect(service.areAllShipsSunk(placements, allButLastHit)).toBe(false);

        const allHit = figure.cells.map((p) => ({ ...p, hit: true }));
        expect(service.areAllShipsSunk(placements, allHit)).toBe(true);
      },
    );

    it('a miss does not count as a hit toward sinking', () => {
      const figure = FIGURE_CATALOG.find((f) => f.id === 'destroyer')!;
      const placements = [{ positions: figure.cells }];
      const moves = [
        { ...figure.cells[0], hit: true },
        { ...figure.cells[1], hit: false },
      ];
      expect(service.areAllShipsSunk(placements, moves)).toBe(false);
    });
  });

  describe('surrounding cells (getAdjacentPositionsForShip)', () => {
    const boardSize = 20;

    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: matches an independent brute-force reference, centered on the board',
      (_id, figure: FigureDefinition) => {
        const cells = shift(figure.cells, 8, 8); // clear of every edge on a 20x20 board
        const actual = sortPositions(service.getAdjacentPositionsForShip(cells, boardSize));
        const expected = sortPositions(bruteForceAdjacent(cells, boardSize));
        expect(actual).toEqual(expected);
      },
    );

    it.each(FIGURE_CATALOG.map((f) => [f.id, f]))(
      '%s: matches the brute-force reference at the board corner (bounds-clipped)',
      (_id, figure: FigureDefinition) => {
        const cells = figure.cells; // anchored at (0,0) — hugs the corner
        const actual = sortPositions(service.getAdjacentPositionsForShip(cells, boardSize));
        const expected = sortPositions(bruteForceAdjacent(cells, boardSize));
        expect(actual).toEqual(expected);

        for (const pos of actual) {
          expect(pos.row).toBeGreaterThanOrEqual(0);
          expect(pos.col).toBeGreaterThanOrEqual(0);
          expect(pos.row).toBeLessThan(boardSize);
          expect(pos.col).toBeLessThan(boardSize);
        }
      },
    );

    // Hand-pinned literal expectations (not derived from the shared brute-force
    // reference above), so a bug replicated in both the production code and the
    // test's own reference implementation can't hide.
    it('destroyer (2-cell horizontal line): exact expected ring', () => {
      const cells: Position[] = [{ row: 0, col: 0 }, { row: 0, col: 1 }];
      const result = sortPositions(service.getAdjacentPositionsForShip(cells, boardSize));
      const expected = sortPositions([
        { row: 0, col: 2 },
        { row: 1, col: 0 },
        { row: 1, col: 1 },
        { row: 1, col: 2 },
      ]);
      expect(result).toEqual(expected);
    });

    it('O-tetromino (2x2 square): exact expected ring', () => {
      const cells: Position[] = shift(
        [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 0 }, { row: 1, col: 1 }],
        3,
        3,
      );
      const result = sortPositions(service.getAdjacentPositionsForShip(cells, boardSize));
      const expected = sortPositions([
        { row: 2, col: 2 }, { row: 2, col: 3 }, { row: 2, col: 4 },
        { row: 3, col: 2 }, { row: 3, col: 5 },
        { row: 4, col: 2 }, { row: 4, col: 5 },
        { row: 5, col: 2 }, { row: 5, col: 3 }, { row: 5, col: 4 }, { row: 5, col: 5 },
        { row: 2, col: 5 },
      ]);
      expect(result).toEqual(expected);
    });

    it('T-tetromino: exact expected ring', () => {
      const cells: Position[] = shift(
        [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 1 }],
        2,
        2,
      );
      const result = sortPositions(service.getAdjacentPositionsForShip(cells, boardSize));
      const expected = sortPositions([
        { row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 3 }, { row: 1, col: 4 }, { row: 1, col: 5 },
        { row: 2, col: 1 }, { row: 2, col: 5 },
        { row: 3, col: 1 }, { row: 3, col: 2 }, { row: 3, col: 4 }, { row: 3, col: 5 },
        { row: 4, col: 2 }, { row: 4, col: 3 }, { row: 4, col: 4 },
      ]);
      expect(result).toEqual(expected);
    });

    it('excludes the ship’s own cells from the ring', () => {
      const figure = FIGURE_CATALOG.find((f) => f.id === 'tetromino-t')!;
      const result = service.getAdjacentPositionsForShip(figure.cells, boardSize);
      for (const shipCell of figure.cells) {
        expect(result).not.toContainEqual(shipCell);
      }
    });
  });

  describe('attemptFleetPlacement / canFleetFitBoard', () => {
    it('places the classic 5-ship fleet on a 10x10 board', () => {
      const fleet = [
        { figureId: 'carrier', count: 1 },
        { figureId: 'battleship', count: 1 },
        { figureId: 'cruiser', count: 1 },
        { figureId: 'submarine', count: 1 },
        { figureId: 'destroyer', count: 1 },
      ];
      const placed = service.attemptFleetPlacement(fleet, 10, 2000);
      expect(placed).not.toBeNull();
      expect(placed).toHaveLength(5);
    });

    it('a small mixed fleet fits comfortably on a large board', () => {
      const fleet = [
        { figureId: 'destroyer', count: 1 },
        { figureId: 'tetromino-o', count: 1 },
        { figureId: 'tetromino-t', count: 1 },
        { figureId: 'digit-1', count: 1 },
        { figureId: 'digit-7', count: 1 },
      ];
      expect(service.canFleetFitBoard(fleet, 30)).toBe(true);
    });

    it('an absurdly oversized fleet does not fit a small board', () => {
      const fleet = [{ figureId: 'digit-8', count: 20 }];
      expect(service.canFleetFitBoard(fleet, 10)).toBe(false);
    });
  });

  describe('AI targeting', () => {
    describe('findHitClusters', () => {
      it('groups 4-connected hits and keeps isolated hits separate', () => {
        const hits: Position[] = [
          { row: 5, col: 5 }, { row: 5, col: 6 }, { row: 6, col: 5 }, // L-shaped cluster
          { row: 15, col: 15 }, // isolated
        ];
        const clusters = service.findHitClusters(hits).map((c) => sortPositions(c));
        expect(clusters).toHaveLength(2);
        const sizes = clusters.map((c) => c.length).sort();
        expect(sizes).toEqual([1, 3]);
      });

      it('does not merge diagonally-touching hits into one cluster', () => {
        const hits: Position[] = [{ row: 5, col: 5 }, { row: 6, col: 6 }];
        expect(service.findHitClusters(hits)).toHaveLength(2);
      });
    });

    describe('getLiveHitClusters', () => {
      it('excludes a cluster whose every orthogonal neighbor is a known miss (fully explained/sunk)', () => {
        const hits: Position[] = [{ row: 5, col: 5 }, { row: 5, col: 6 }]; // 2-cell horizontal, like a sunk destroyer
        const misses: Position[] = [
          { row: 4, col: 5 }, { row: 4, col: 6 },
          { row: 6, col: 5 }, { row: 6, col: 6 },
          { row: 5, col: 4 }, { row: 5, col: 7 },
        ];
        expect(service.getLiveHitClusters(hits, misses, 20)).toHaveLength(0);
      });

      it('keeps a cluster live while any orthogonal neighbor is still unknown', () => {
        const hits: Position[] = [{ row: 5, col: 5 }];
        const misses: Position[] = [{ row: 4, col: 5 }, { row: 6, col: 5 }]; // left/right still unknown
        const live = service.getLiveHitClusters(hits, misses, 20);
        expect(live).toHaveLength(1);
        expect(live[0]).toEqual([{ row: 5, col: 5 }]);
      });

      it('treats a hit cluster hugging the board edge as settled once its in-bounds neighbors are all misses', () => {
        const hits: Position[] = [{ row: 0, col: 0 }]; // top-left corner
        const misses: Position[] = [{ row: 0, col: 1 }, { row: 1, col: 0 }];
        expect(service.getLiveHitClusters(hits, misses, 20)).toHaveLength(0);
      });
    });

    describe('getRemainingFleet', () => {
      it('subtracts sunk counts per figure and drops figures fully sunk', () => {
        const fleet = [
          { figureId: 'destroyer', count: 2 },
          { figureId: 'carrier', count: 1 },
        ];
        const remaining = service.getRemainingFleet(fleet, ['destroyer', 'carrier']);
        expect(remaining).toEqual([{ figureId: 'destroyer', count: 1 }]);
      });

      it('leaves the fleet untouched when nothing has been sunk', () => {
        const fleet = [{ figureId: 'tetromino-o', count: 3 }];
        expect(service.getRemainingFleet(fleet, [])).toEqual(fleet);
      });
    });

    describe('scoreTargetCandidates', () => {
      it('scores only the four orthogonal extensions of a single-cell hit when just a 2-cell line remains', () => {
        const cluster: Position[] = [{ row: 10, col: 10 }];
        const remainingFleet = [{ figureId: 'destroyer', count: 1 }];
        const scores = service.scoreTargetCandidates([cluster], remainingFleet, [], cluster, 20);

        const scoredKeys = [...scores.keys()].sort();
        const expectedKeys = [
          { row: 9, col: 10 }, { row: 11, col: 10 }, { row: 10, col: 9 }, { row: 10, col: 11 },
        ].map((p) => `${p.row},${p.col}`).sort();
        expect(scoredKeys).toEqual(expectedKeys);
        for (const score of scores.values()) {
          expect(score).toBe(1);
        }
      });

      it('excludes candidates that would cross a known miss', () => {
        const cluster: Position[] = [{ row: 10, col: 10 }];
        const remainingFleet = [{ figureId: 'destroyer', count: 1 }];
        const misses: Position[] = [{ row: 9, col: 10 }]; // blocks the "up" extension
        const scores = service.scoreTargetCandidates([cluster], remainingFleet, misses, cluster, 20);
        expect(scores.has('9,10')).toBe(false);
      });

      it('weights a candidate by the figure\'s remaining count, and only the two line-extension ends when 2 hits already pin the orientation', () => {
        // Two adjacent horizontal hits pin both the orientation and the anchor for
        // a 3-cell line, leaving exactly one valid placement per open end.
        const cluster: Position[] = [{ row: 10, col: 10 }, { row: 10, col: 11 }];
        const remainingFleet = [{ figureId: 'cruiser', count: 3 }];
        const scores = service.scoreTargetCandidates([cluster], remainingFleet, [], cluster, 20);

        expect([...scores.keys()].sort()).toEqual(['10,12', '10,9']);
        expect(scores.get('10,9')).toBe(3);
        expect(scores.get('10,12')).toBe(3);
      });

      it('never scores a cluster cell itself or an already-shot cell', () => {
        const cluster: Position[] = [{ row: 10, col: 10 }, { row: 10, col: 11 }];
        const remainingFleet = [{ figureId: 'cruiser', count: 1 }]; // 3-cell line
        const shotCells: Position[] = [...cluster, { row: 10, col: 9 }]; // already tried extending left
        const scores = service.scoreTargetCandidates([cluster], remainingFleet, [], shotCells, 20);
        expect(scores.has('10,10')).toBe(false);
        expect(scores.has('10,11')).toBe(false);
        expect(scores.has('10,9')).toBe(false);
        expect(scores.get('10,12')).toBe(1); // extend right is still open
      });
    });

    describe('computeHuntDensity', () => {
      it('gives a center cell at least as much density as a corner cell for a line figure', () => {
        const remainingFleet = [{ figureId: 'battleship', count: 1 }]; // 4-cell line
        const density = service.computeHuntDensity(remainingFleet, [], 10);
        const center = density.get('4,4') ?? 0;
        const corner = density.get('0,0') ?? 0;
        expect(center).toBeGreaterThan(corner);
      });

      it('excludes blocked cells from every hypothesis placement entirely', () => {
        const remainingFleet = [{ figureId: 'destroyer', count: 1 }]; // 2-cell line
        const blocked: Position[] = [{ row: 5, col: 5 }];
        const density = service.computeHuntDensity(remainingFleet, blocked, 10);
        expect(density.has('5,5')).toBe(false);
        // Neighbors that would require crossing the blocked cell also drop out,
        // but a neighbor reachable without crossing it still scores.
        expect(density.get('5,7')).toBeGreaterThan(0);
      });

      it('weights every covered cell by the figure\'s remaining count', () => {
        const remainingFleet = [{ figureId: 'tetromino-o', count: 4 }]; // 2x2 square, symmetric under rotation
        const density = service.computeHuntDensity(remainingFleet, [], 10);
        // Every placement of the O-tetromino covering (5,5) contributes 4 (its remaining count).
        expect(density.get('5,5')).toBeGreaterThanOrEqual(4);
        expect((density.get('5,5') as number) % 4).toBe(0);
      });
    });

    describe('pickHighestScoringCell', () => {
      it('returns the single highest-scoring available position', () => {
        const scores = new Map([['1,1', 5], ['2,2', 9], ['3,3', 3]]);
        const available: Position[] = [{ row: 1, col: 1 }, { row: 2, col: 2 }, { row: 3, col: 3 }];
        expect(service.pickHighestScoringCell(scores, available)).toEqual({ row: 2, col: 2 });
      });

      it('breaks ties among equally-top-scored positions', () => {
        const scores = new Map([['1,1', 5], ['2,2', 5]]);
        const available: Position[] = [{ row: 1, col: 1 }, { row: 2, col: 2 }];
        const picked = service.pickHighestScoringCell(scores, available);
        expect([{ row: 1, col: 1 }, { row: 2, col: 2 }]).toContainEqual(picked);
      });

      it('returns null when nothing among the available positions scored', () => {
        const scores = new Map([['9,9', 5]]);
        const available: Position[] = [{ row: 1, col: 1 }];
        expect(service.pickHighestScoringCell(scores, available)).toBeNull();
      });
    });
  });
});
