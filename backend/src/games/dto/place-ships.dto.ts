import { IsArray, IsEnum, ValidateNested, ArrayMinSize, ArrayMaxSize } from 'class-validator';
import { Type } from 'class-transformer';
import { ShipType } from '../entities/ship-placement.entity';

export class PositionDto {
  row: number;
  col: number;
}

export class ShipPlacementDto {
  @IsEnum(ShipType)
  shipType: ShipType;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PositionDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(5)
  positions: PositionDto[];
}

export class PlaceShipsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShipPlacementDto)
  @ArrayMinSize(5)
  @ArrayMaxSize(5)
  ships: ShipPlacementDto[];
}

