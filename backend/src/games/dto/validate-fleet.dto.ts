import { IsArray, IsIn, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { FleetEntryDto } from './fleet-entry.dto';

export class ValidateFleetDto {
  @IsIn([10, 20, 30, 40])
  boardSize: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FleetEntryDto)
  fleet: FleetEntryDto[];
}
