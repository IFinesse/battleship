import { IsInt, Min, Max } from 'class-validator';

// Generous static ceiling — the real per-game bound is enforced in
// GamesService against the game's configured board size.
const MAX_BOARD_COORDINATE = 39;

export class MakeMoveDto {
  @IsInt()
  @Min(0)
  @Max(MAX_BOARD_COORDINATE)
  row: number;

  @IsInt()
  @Min(0)
  @Max(MAX_BOARD_COORDINATE)
  col: number;
}
