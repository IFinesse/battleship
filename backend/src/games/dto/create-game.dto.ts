import { IsArray, IsBoolean, IsIn, IsOptional, ValidateNested } from 'class-validator';
import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Type } from 'class-transformer';
import { FleetEntryDto } from './fleet-entry.dto';

const MIN_FLEET_TOTAL = 5;

@ValidatorConstraint({ name: 'minTotalFleetCount', async: false })
class MinTotalFleetCountConstraint implements ValidatorConstraintInterface {
  validate(fleet: FleetEntryDto[]): boolean {
    if (!Array.isArray(fleet)) return false;
    const total = fleet.reduce((sum, entry) => sum + (entry?.count ?? 0), 0);
    return total >= MIN_FLEET_TOTAL;
  }

  defaultMessage(args: ValidationArguments): string {
    return `fleet must contain at least ${MIN_FLEET_TOTAL} pieces in total`;
  }
}

function MinTotalFleetCount(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: MinTotalFleetCountConstraint,
    });
  };
}

export class CreateGameDto {
  @IsOptional()
  @IsBoolean()
  aiOpponent?: boolean;

  @IsIn([10, 20, 30, 40])
  boardSize: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FleetEntryDto)
  @MinTotalFleetCount()
  fleet: FleetEntryDto[];
}
