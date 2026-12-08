export type CommercialBlockerCode =
  | 'SOURCE_STATUS_DRAFT'
  | 'SOURCE_STATUS_CANCELLED'
  | 'SOURCE_IDENTITY_SNAPSHOT_INCOMPLETE'
  | 'SOURCE_HAS_NO_LINES'
  | 'SOURCE_LINE_TAX_SNAPSHOT_INCOMPLETE'
  | 'SOURCE_TOTALS_INCONSISTENT';

export type AccountingBlockerCode =
  | 'LEDGER_VOUCHER_MISSING'
  | 'LEDGER_VOUCHER_DUPLICATE'
  | 'LEDGER_VOUCHER_ORIGIN_MISMATCH'
  | 'LEDGER_VOUCHER_NOT_POSTED'
  | 'LEDGER_VOUCHER_REVERSED'
  | 'LEDGER_VOUCHER_UNBALANCED'
  | 'LEDGER_VOUCHER_AMOUNT_MISMATCH';

export type FiscalConflictCode =
  | 'FISCAL_DOCUMENT_ALREADY_ACCEPTED'
  | 'FISCAL_TRANSMISSION_ACTIVE'
  | 'FISCAL_RECONCILIATION_PENDING'
  | 'FISCAL_OUTCOME_AMBIGUOUS'
  | 'FISCAL_REJECTION_HISTORY_REQUIRES_REVIEW'
  | 'FISCAL_TECHNICAL_FAILURE_REQUIRES_REVIEW'
  | 'FISCAL_DOCUMENT_HISTORY_REQUIRES_REVIEW'
  | 'FISCAL_DOCUMENT_RESULT_STATE_MISMATCH'
  | 'FISCAL_TENANT_ORIGIN_MISMATCH';

export type PendingConditionCode =
  | 'DIAN_TAX_RULES_NOT_APPROVED'
  | 'PAYMENT_TERMS_MAPPING_NOT_VERIFIED'
  | 'NUMBERING_REJECTION_POLICY_NOT_APPROVED'
  | 'MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'
  | 'PRIVATE_EVIDENCE_AND_RETENTION_NOT_VERIFIED'
  | 'ISSUER_CONFIGURATION_AND_CREDENTIALS_NOT_VERIFIED';

export interface ElectronicInvoicePreflightResult {
  readonly evaluation: 'LOCAL_CHECKS_PASSED' | 'BLOCKED';
  readonly source: {
    readonly invoiceId: string;
    readonly commercialStatus: 'DRAFT' | 'ISSUED' | 'CANCELLED';
    readonly tenantScoped: true;
  };
  readonly commercial: {
    readonly status: 'ELIGIBLE' | 'BLOCKED';
    readonly blockers: readonly CommercialBlockerCode[];
  };
  readonly accounting: {
    readonly status: 'COHERENT' | 'BLOCKED';
    readonly blockers: readonly AccountingBlockerCode[];
  };
  readonly fiscal: {
    readonly status: 'NO_CONFLICTS' | 'REQUIRES_REVIEW';
    readonly conflicts: readonly FiscalConflictCode[];
  };
  readonly pendingFiscalConditions: readonly PendingConditionCode[];
  readonly pendingOperationalConditions: readonly PendingConditionCode[];
  readonly finalIssuanceAuthorization: 'NOT_AUTHORIZED';
  readonly consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE';
  readonly businessSideEffects: 'NONE';
}
