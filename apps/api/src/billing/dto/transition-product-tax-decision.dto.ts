import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class TransitionProductTaxDecisionDto {
  @IsUUID()
  idempotencyKey: string;

  @Transform(trimValue)
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason: string;

  @IsUUID()
  @IsOptional()
  replacementDecisionId?: string;
}
