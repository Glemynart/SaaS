import { IsDateString, IsUUID, Matches } from 'class-validator';

export class ApplyFiscalTaxTreatmentDto {
  @IsUUID()
  decisionId: string;

  @IsUUID()
  applicabilityEvidenceId: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  applicableOn: string;
}
