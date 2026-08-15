import { IsInt, Min } from 'class-validator';
import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { FIGURE_CATALOG } from '../figures/shapes.catalog';

const CATALOG_IDS = new Set(FIGURE_CATALOG.map((f) => f.id));

@ValidatorConstraint({ name: 'isFigureId', async: false })
class IsFigureIdConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && CATALOG_IDS.has(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.value} is not a known figure id`;
  }
}

export function IsFigureId(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsFigureIdConstraint,
    });
  };
}

export class FleetEntryDto {
  @IsFigureId()
  figureId: string;

  @IsInt()
  @Min(1)
  count: number;
}
