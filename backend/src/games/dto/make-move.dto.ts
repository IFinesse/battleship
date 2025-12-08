import { IsInt, Min, Max } from 'class-validator';

export class MakeMoveDto {
  @IsInt()
  @Min(0)
  @Max(9)
  row: number;

  @IsInt()
  @Min(0)
  @Max(9)
  col: number;
}

