import { api } from './api';

export interface Position {
  row: number;
  col: number;
}

export type FigureCategory = 'line' | 'tetromino' | 'digit';

export interface FigureDefinition {
  id: string;
  displayName: string;
  category: FigureCategory;
  cells: Position[];
  rotatable: boolean;
}

export interface FleetEntry {
  figureId: string;
  count: number;
}

export async function getFigureCatalog(): Promise<FigureDefinition[]> {
  const response = await api.get('/games/figures');
  return response.data;
}

export async function validateFleet(boardSize: number, fleet: FleetEntry[]): Promise<{ fits: boolean }> {
  const response = await api.post('/games/validate-fleet', { boardSize, fleet });
  return response.data;
}

export async function createGame(params: {
  aiOpponent: boolean;
  boardSize: number;
  fleet: FleetEntry[];
}): Promise<{ id: string }> {
  const response = await api.post('/games', params);
  return response.data;
}
