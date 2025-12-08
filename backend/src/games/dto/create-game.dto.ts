import { IsBoolean, IsOptional } from 'class-validator';

export class CreateGameDto {
  @IsOptional()
  @IsBoolean()
  aiOpponent?: boolean;
}

