import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TaxAuthorityCapability } from '@prisma/client';

const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateTaxCapabilityDelegationDto {
  @IsUUID()
  idempotencyKey: string;

  @IsUUID()
  granteeUserId: string;

  @IsUUID()
  sourceGrantId: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(TaxAuthorityCapability, { each: true })
  capabilities: TaxAuthorityCapability[];

  @Transform(trimValue)
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  validFrom: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsOptional()
  validUntil?: string | null;
}
