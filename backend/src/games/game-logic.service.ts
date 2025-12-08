import { Injectable } from '@nestjs/common';
import { ShipType } from './entities/ship-placement.entity';

export interface Position {
  row: number;
  col: number;
}

export const SHIP_SIZES: Record<ShipType, number> = {
  [ShipType.CARRIER]: 5,
  [ShipType.BATTLESHIP]: 4,
  [ShipType.CRUISER]: 3,
  [ShipType.SUBMARINE]: 3,
  [ShipType.DESTROYER]: 2,
};

@Injectable()
export class GameLogicService {
  private readonly GRID_SIZE = 10;

  validateShipPlacement(
    shipType: ShipType,
    positions: Position[],
    existingShips: Position[],
  ): { valid: boolean; error?: string } {
    const expectedSize = SHIP_SIZES[shipType];

    // Check size
    if (positions.length !== expectedSize) {
      return {
        valid: false,
        error: `${shipType} must have exactly ${expectedSize} positions`,
      };
    }

    // Check if all positions are within bounds
    for (const pos of positions) {
      if (
        pos.row < 0 ||
        pos.row >= this.GRID_SIZE ||
        pos.col < 0 ||
        pos.col >= this.GRID_SIZE
      ) {
        return { valid: false, error: 'All positions must be within grid bounds' };
      }
    }

    // Check if positions form a straight line (horizontal or vertical)
    const isHorizontal =
      positions.every((p) => p.row === positions[0].row) &&
      this.areConsecutive(
        positions.map((p) => p.col).sort((a, b) => a - b),
      );
    const isVertical =
      positions.every((p) => p.col === positions[0].col) &&
      this.areConsecutive(
        positions.map((p) => p.row).sort((a, b) => a - b),
      );

    if (!isHorizontal && !isVertical) {
      return {
        valid: false,
        error: 'Ship must be placed in a straight line (horizontal or vertical)',
      };
    }

    // Check for overlaps with existing ships
    for (const pos of positions) {
      if (existingShips.some((s) => s.row === pos.row && s.col === pos.col)) {
        return { valid: false, error: 'Ship overlaps with existing ship' };
      }
    }

    return { valid: true };
  }

  private areConsecutive(numbers: number[]): boolean {
    for (let i = 1; i < numbers.length; i++) {
      if (numbers[i] !== numbers[i - 1] + 1) {
        return false;
      }
    }
    return true;
  }

  checkHit(
    row: number,
    col: number,
    shipPlacements: Array<{ shipType: ShipType; positions: Position[] }>,
  ): { hit: boolean; shipSunk?: ShipType } {
    for (const placement of shipPlacements) {
      const hitPosition = placement.positions.find(
        (p) => p.row === row && p.col === col,
      );
      if (hitPosition) {
        // Check if all positions of this ship have been hit
        const allHit = placement.positions.every((pos) =>
          this.isPositionHit(pos.row, pos.col, []), // This will be checked with actual moves
        );
        return { hit: true, shipSunk: allHit ? placement.shipType : undefined };
      }
    }
    return { hit: false };
  }

  isPositionHit(row: number, col: number, moves: Array<{ row: number; col: number; hit: boolean }>): boolean {
    return moves.some((m) => m.row === row && m.col === col && m.hit);
  }

  getAllShipPositions(
    shipPlacements: Array<{ positions: Position[] }>,
  ): Position[] {
    return shipPlacements.flatMap((sp) => sp.positions);
  }

  areAllShipsSunk(
    shipPlacements: Array<{ shipType: ShipType; positions: Position[] }>,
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
}

