import { Transform } from 'class-transformer';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class TaxAuthorityReasonDto {
  @IsUUID()
  idempotencyKey: string;

  @Transform(trimValue)
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason: string;
}
