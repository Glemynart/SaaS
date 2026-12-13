import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class ReplaceElectronicInvoicePreparationDraftDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  expectedCurrentDraftId!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;

  @IsUUID('4')
  idempotencyKey!: string;
}
