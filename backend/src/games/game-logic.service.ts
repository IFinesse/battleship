import { Injectable } from '@nestjs/common';
import { FleetEntry, Position } from './figures/figure.types';
import { getAcceptedOrientations, getFigureDefinition, shapeKey } from './figures/shapes.catalog';

export interface PlacedFigure {
  figureId: string;
  positions: Position[];
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

@Injectable()
export class GameLogicService {
  /**
   * A placement is valid if: the figure exists in the catalog, the submitted
   * cell count matches it, every cell is within the board, the submitted
   * shape (regardless of translation) matches one of the figure's accepted
   * orientations, it doesn't overlap any existing ship, and every cell has at
   * least a 1-cell gap (including diagonally) from any existing ship.
   */
  validateFigurePlacement(
    figureId: string,
    positions: Position[],
    existingShips: Position[],
    boardSize: number,
  ): ValidationResult {
    const figure = getFigureDefinition(figureId);
    if (!figure) {
      return { valid: false, error: `Unknown figure: ${figureId}` };
    }

    if (positions.length !== figure.cells.length) {
      return {
        valid: false,
        error: `${figureId} must have exactly ${figure.cells.length} positions`,
      };
    }

    for (const pos of positions) {
      if (pos.row < 0 || pos.row >= boardSize || pos.col < 0 || pos.col >= boardSize) {
        return { valid: false, error: 'All positions must be within grid bounds' };
      }
    }

    const submittedKey = shapeKey(positions);
    const accepted = getAcceptedOrientations(figure);
    if (!accepted.some((orientation) => shapeKey(orientation) === submittedKey)) {
      return {
        valid: false,
        error: figure.rotatable
          ? `${figureId} does not match any valid orientation of its shape`
          : `${figureId} must be placed in its canonical orientation (not rotatable)`,
      };
    }

    for (const pos of positions) {
      if (existingShips.some((s) => s.row === pos.row && s.col === pos.col)) {
        return { valid: false, error: 'Ship overlaps with existing ship' };
      }
    }

    for (const pos of positions) {
      const adjacentPositions = this.getAdjacentPositions(pos.row, pos.col, boardSize);
      for (const adjPos of adjacentPositions) {
        if (existingShips.some((s) => s.row === adjPos.row && s.col === adjPos.col)) {
          return {
            valid: false,
            error: 'Ships must have at least one cell gap between them (horizontally, vertically, or diagonally)',
          };
        }
      }
    }

    return { valid: true };
  }

  private getAdjacentPositions(row: number, col: number, boardSize: number): Position[] {
    const adjacent: Position[] = [];
    const directions = [
      { dr: -1, dc: -1 },
      { dr: -1, dc: 0 },
      { dr: -1, dc: 1 },
      { dr: 0, dc: -1 },
      { dr: 0, dc: 1 },
      { dr: 1, dc: -1 },
      { dr: 1, dc: 0 },
      { dr: 1, dc: 1 },
    ];

    for (const dir of directions) {
      const newRow = row + dir.dr;
      const newCol = col + dir.dc;
      if (newRow >= 0 && newRow < boardSize && newCol >= 0 && newCol < boardSize) {
        adjacent.push({ row: newRow, col: newCol });
      }
    }

    return adjacent;
  }

  checkHit(
    row: number,
    col: number,
    shipPlacements: Array<{ positions: Position[] }>,
  ): { hit: boolean } {
    for (const placement of shipPlacements) {
      if (placement.positions.some((p) => p.row === row && p.col === col)) {
        return { hit: true };
      }
    }
    return { hit: false };
  }

  areAllShipsSunk(
    shipPlacements: Array<{ positions: Position[] }>,
    moves: Array<{ row: number; col: number; hit: boolean }>,
  ): boolean {
    for (const placement of shipPlacements) {
      const allPositionsHit = placement.positions.every((pos) =>
        moves.some((m) => m.row === pos.row && m.col === pos.col && m.hit),
      );
      if (!allPositionsHit) {
        return false;
      }
    }
    return true;
  }

  getAdjacentPositionsForShip(positions: Position[], boardSize: number): Position[] {
    const adjacentSet = new Set<string>();

    for (const pos of positions) {
      const adjacent = this.getAdjacentPositions(pos.row, pos.col, boardSize);
      for (const adjPos of adjacent) {
        const key = `${adjPos.row},${adjPos.col}`;
        if (!positions.some((p) => p.row === adjPos.row && p.col === adjPos.col)) {
          adjacentSet.add(key);
        }
      }
    }

    return Array.from(adjacentSet).map((key) => {
      const [row, col] = key.split(',').map(Number);
      return { row, col };
    });
  }

  /**
   * Attempts to place every instance in a fleet on a board of the given size,
   * picking a random accepted orientation and anchor per instance and
   * retrying on conflict. Returns null if any instance couldn't be placed
   * within the attempt budget. Used both for AI fleet generation and (with a
   * smaller budget) as the fleet-vs-board capacity check.
   */
  attemptFleetPlacement(
    fleet: FleetEntry[],
    boardSize: number,
    maxAttemptsPerFigure = 1000,
  ): PlacedFigure[] | null {
    const instanceFigureIds: string[] = [];
    for (const entry of fleet) {
      for (let i = 0; i < entry.count; i++) {
        instanceFigureIds.push(entry.figureId);
      }
    }

    const placed: PlacedFigure[] = [];
    const allPositions: Position[] = [];

    for (const figureId of instanceFigureIds) {
      const figure = getFigureDefinition(figureId);
      if (!figure) {
        return null;
      }
      const orientations = getAcceptedOrientations(figure);

      let success = false;
      for (let attempt = 0; attempt < maxAttemptsPerFigure && !success; attempt++) {
        const shape = orientations[Math.floor(Math.random() * orientations.length)];
        const maxRow = Math.max(...shape.map((c) => c.row));
        const maxCol = Math.max(...shape.map((c) => c.col));
        if (maxRow >= boardSize || maxCol >= boardSize) {
          continue;
        }

        const anchorRow = Math.floor(Math.random() * (boardSize - maxRow));
        const anchorCol = Math.floor(Math.random() * (boardSize - maxCol));
        const positions = shape.map((c) => ({ row: c.row + anchorRow, col: c.col + anchorCol }));

        const validation = this.validateFigurePlacement(figureId, positions, allPositions, boardSize);
        if (validation.valid) {
          placed.push({ figureId, positions });
          allPositions.push(...positions);
          success = true;
        }
      }

      if (!success) {
        return null;
      }
    }

    return placed;
  }

  /** Soft capacity check: is there *some* arrangement of this fleet that fits the board? */
  canFleetFitBoard(fleet: FleetEntry[], boardSize: number, attemptBudget = 400): boolean {
    return this.attemptFleetPlacement(fleet, boardSize, attemptBudget) !== null;
  }

  // --- AI targeting -----------------------------------------------------
  // These operate only on what an attacker could fairly know: its own prior
  // shots (hit/miss/which sank a figure) and the fleet's public composition
  // — never the defender's actual unrevealed ship positions.

  /** Groups hit cells into 4-connected components (every figure is edge-connected, so this never splits one ship in two). */
  findHitClusters(hits: Position[]): Position[][] {
    const hitSet = new Set(hits.map((h) => `${h.row},${h.col}`));
    const visited = new Set<string>();
    const clusters: Position[][] = [];

    for (const start of hits) {
      const startKey = `${start.row},${start.col}`;
      if (visited.has(startKey)) continue;

      const cluster: Position[] = [];
      const queue: Position[] = [start];
      visited.add(startKey);

      while (queue.length > 0) {
        const current = queue.shift()!;
        cluster.push(current);
        const neighbors = [
          { row: current.row - 1, col: current.col },
          { row: current.row + 1, col: current.col },
          { row: current.row, col: current.col - 1 },
          { row: current.row, col: current.col + 1 },
        ];
        for (const n of neighbors) {
          const key = `${n.row},${n.col}`;
          if (hitSet.has(key) && !visited.has(key)) {
            visited.add(key);
            queue.push(n);
          }
        }
      }
      clusters.push(cluster);
    }

    return clusters;
  }

  /**
   * "Live" clusters are hit-cell groups not yet fully explained. Since every
   * figure is edge-connected (enforced by the catalog), a cluster is exactly
   * fully sunk when every orthogonal neighbor of every one of its cells is
   * already known — hit within the same cluster, a recorded miss, or off the
   * board — because any still-hidden cell of that figure would have to be
   * orthogonally reachable from an already-hit cell of it.
   */
  getLiveHitClusters(hits: Position[], misses: Position[], boardSize: number): Position[][] {
    const missSet = new Set(misses.map((m) => `${m.row},${m.col}`));
    const clusters = this.findHitClusters(hits);

    return clusters.filter((cluster) => {
      const ownKeys = new Set(cluster.map((p) => `${p.row},${p.col}`));
      return cluster.some((cell) => {
        const neighbors = [
          { row: cell.row - 1, col: cell.col },
          { row: cell.row + 1, col: cell.col },
          { row: cell.row, col: cell.col - 1 },
          { row: cell.row, col: cell.col + 1 },
        ];
        return neighbors.some((n) => {
          if (n.row < 0 || n.row >= boardSize || n.col < 0 || n.col >= boardSize) return false;
          const key = `${n.row},${n.col}`;
          return !ownKeys.has(key) && !missSet.has(key);
        });
      });
    });
  }

  /** The fleet's remaining (not-yet-sunk) figures, given which figure ids have been sunk so far. */
  getRemainingFleet(fleet: FleetEntry[], sunkFigureIds: string[]): FleetEntry[] {
    const sunkCounts = new Map<string, number>();
    for (const id of sunkFigureIds) {
      sunkCounts.set(id, (sunkCounts.get(id) ?? 0) + 1);
    }
    return fleet
      .map((entry) => ({ figureId: entry.figureId, count: entry.count - (sunkCounts.get(entry.figureId) ?? 0) }))
      .filter((entry) => entry.count > 0);
  }

  /**
   * Scores candidate next-shot cells around live (damaged, unsunk) clusters:
   * for every remaining figure/orientation, finds every placement that fully
   * covers a cluster without touching a known miss, then credits each of
   * that placement's not-yet-shot cells with the figure's remaining count.
   * A cell consistent with more (or more numerous) remaining figures scores
   * higher — this is the "which figure could this be, and where's its next
   * cell" reasoning.
   */
  scoreTargetCandidates(
    liveClusters: Position[][],
    remainingFleet: FleetEntry[],
    misses: Position[],
    shotCells: Position[],
    boardSize: number,
  ): Map<string, number> {
    const missSet = new Set(misses.map((m) => `${m.row},${m.col}`));
    const shotSet = new Set(shotCells.map((s) => `${s.row},${s.col}`));
    const scores = new Map<string, number>();

    for (const cluster of liveClusters) {
      const clusterKeySet = new Set(cluster.map((c) => `${c.row},${c.col}`));

      for (const entry of remainingFleet) {
        const figure = getFigureDefinition(entry.figureId);
        if (!figure || figure.cells.length < cluster.length) continue;

        for (const orientation of getAcceptedOrientations(figure)) {
          const seenPlacements = new Set<string>();

          for (const baseOffset of orientation) {
            const anchorRow = cluster[0].row - baseOffset.row;
            const anchorCol = cluster[0].col - baseOffset.col;
            const placement = orientation.map((o) => ({ row: anchorRow + o.row, col: anchorCol + o.col }));

            if (placement.some((c) => c.row < 0 || c.row >= boardSize || c.col < 0 || c.col >= boardSize)) continue;
            const placementKeySet = new Set(placement.map((c) => `${c.row},${c.col}`));
            if (!cluster.every((c) => placementKeySet.has(`${c.row},${c.col}`))) continue;
            if (placement.some((c) => missSet.has(`${c.row},${c.col}`))) continue;

            const placementKey = [...placementKeySet].sort().join('|');
            if (seenPlacements.has(placementKey)) continue;
            seenPlacements.add(placementKey);

            for (const cell of placement) {
              const key = `${cell.row},${cell.col}`;
              if (clusterKeySet.has(key) || shotSet.has(key)) continue;
              scores.set(key, (scores.get(key) ?? 0) + entry.count);
            }
          }
        }
      }
    }

    return scores;
  }

  /**
   * Classic probability-density hunting, generalized to arbitrary rotatable
   * polyominoes: for every remaining figure/orientation and every anchor that
   * avoids blocked cells (known hits, misses, and the mandatory gap ring
   * around already-sunk ships), credits every covered cell with that
   * figure's remaining count. The highest-density cell is the one consistent
   * with the most (or most numerous) possible remaining-figure placements.
   */
  computeHuntDensity(remainingFleet: FleetEntry[], blockedCells: Position[], boardSize: number): Map<string, number> {
    const blockedSet = new Set(blockedCells.map((c) => `${c.row},${c.col}`));
    const density = new Map<string, number>();

    for (const entry of remainingFleet) {
      const figure = getFigureDefinition(entry.figureId);
      if (!figure) continue;

      for (const orientation of getAcceptedOrientations(figure)) {
        const maxRow = Math.max(...orientation.map((c) => c.row));
        const maxCol = Math.max(...orientation.map((c) => c.col));

        for (let anchorRow = 0; anchorRow <= boardSize - 1 - maxRow; anchorRow++) {
          for (let anchorCol = 0; anchorCol <= boardSize - 1 - maxCol; anchorCol++) {
            const cells = orientation.map((c) => ({ row: anchorRow + c.row, col: anchorCol + c.col }));
            if (cells.some((c) => blockedSet.has(`${c.row},${c.col}`))) continue;

            for (const cell of cells) {
              const key = `${cell.row},${cell.col}`;
              density.set(key, (density.get(key) ?? 0) + entry.count);
            }
          }
        }
      }
    }

    return density;
  }

  /** Highest-scoring cell among the given available positions; ties broken at random. Null if nothing scored. */
  pickHighestScoringCell(scores: Map<string, number>, availablePositions: Position[]): Position | null {
    let best: Position[] = [];
    let bestScore = 0;

    for (const pos of availablePositions) {
      const score = scores.get(`${pos.row},${pos.col}`) ?? 0;
      if (score > bestScore) {
        bestScore = score;
        best = [pos];
      } else if (score === bestScore && score > 0) {
        best.push(pos);
      }
    }

    if (best.length === 0) return null;
    return best[Math.floor(Math.random() * best.length)];
  }
}
