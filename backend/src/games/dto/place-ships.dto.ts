import { IsArray, ValidateNested, ArrayMinSize, ArrayMaxSize, IsNumber, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { IsFigureId } from './fleet-entry.dto';

// Generous static ceiling — real per-game bounds are enforced in
// GamesService against the game's configured board size, since
// class-validator can't read a specific game's boardSize at decoration time.
const MAX_BOARD_COORDINATE = 39;

// The largest catalog figure (digit "8") is 13 cells; 20 leaves headroom
// for future additions without needing another DTO change.
const MAX_POSITIONS_PER_FIGURE = 20;

export class PositionDto {
  @IsNumber()
  @Min(0)
  @Max(MAX_BOARD_COORDINATE)
  row: number;

  @IsNumber()
  @Min(0)
  @Max(MAX_BOARD_COORDINATE)
  col: number;
}

export class ShipPlacementDto {
  @IsFigureId()
  figureId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PositionDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_POSITIONS_PER_FIGURE)
  positions: PositionDto[];
}

export class PlaceShipsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShipPlacementDto)
  @ArrayMinSize(1)
  ships: ShipPlacementDto[];
}
