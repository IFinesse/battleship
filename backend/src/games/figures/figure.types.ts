export interface Position {
  row: number;
  col: number;
}

export type FigureCategory = 'line' | 'tetromino' | 'digit';

export interface FigureDefinition {
  id: string;
  displayName: string;
  category: FigureCategory;
  /** Canonical shape, normalized so the minimum row/col is 0. */
  cells: Position[];
  rotatable: boolean;
}

export interface FleetEntry {
  figureId: string;
  count: number;
}
