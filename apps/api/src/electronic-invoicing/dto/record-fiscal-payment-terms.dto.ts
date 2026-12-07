import { Transform } from 'class-transformer';
import {
  FISCAL_PAYMENT_MEANS_DECLARATION_VALUES,
  type FiscalPaymentMeansDeclaration,
} from '@saas/types';
import {
  Equals,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
  Min,
} from 'class-validator';

const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export type FiscalPaymentForm = 'CONTADO' | 'CREDITO';
export type { FiscalPaymentMeansDeclaration };

export class RecordFiscalPaymentTermsDto {
  @Transform(trimValue)
  @IsIn(['CONTADO', 'CREDITO'])
  paymentForm: FiscalPaymentForm;

  @Transform(trimValue)
  @IsOptional()
  @IsDateString({ strict: true })
  paymentDueDate?: string | null;

  @Transform(trimValue)
  @IsOptional()
  @IsIn(FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)
  paymentMeans?: FiscalPaymentMeansDeclaration | null;

  @Transform(trimValue)
  @IsOptional()
  @IsString()
  @MaxLength(250)
  otherPaymentMeansDescription?: string | null;

  @IsInt()
  @Min(0)
  expectedRevision: number;

  @Transform(trimValue)
  @IsUUID()
  idempotencyKey: string;

  @IsBoolean()
  @Equals(true)
  attestsTermsAtSale: true;
}
