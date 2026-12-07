/** Commercial payment terms declared by an administrator; not payment evidence. */
export const FISCAL_PAYMENT_MEANS_DECLARATION_VALUES = [
  'CASH',
  'CREDIT_CARD',
  'DEBIT_CARD',
  'ELECTRONIC_TRANSFER',
  'OTHER',
] as const;

export type FiscalPaymentMeansDeclaration =
  (typeof FISCAL_PAYMENT_MEANS_DECLARATION_VALUES)[number];

export type FiscalPaymentFormDeclarationV1 = 'CONTADO' | 'CREDITO';

export type FiscalPaymentDeclarationSourceV1 =
  | 'ADMIN_ATTESTATION_OF_SALE_TERMS'
  | 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS';

export type FiscalPaymentCaptureStageV1 = 'BEFORE_BILLING_ISSUE' | 'AFTER_BILLING_ISSUE';

export interface RecordFiscalPaymentTermsRequestV1 {
  readonly paymentForm: FiscalPaymentFormDeclarationV1;
  readonly paymentDueDate?: string;
  readonly paymentMeans?: FiscalPaymentMeansDeclaration;
  readonly otherPaymentMeansDescription?: string;
  readonly expectedRevision: number;
  readonly idempotencyKey: string;
  readonly attestsTermsAtSale: true;
}

export interface RecordedFiscalPaymentTermsV1 {
  readonly id: string;
  readonly billingInvoiceId: string;
  readonly revision: number;
  readonly paymentForm: FiscalPaymentFormDeclarationV1;
  readonly paymentDueDate: string | null;
  readonly paymentMeans: FiscalPaymentMeansDeclaration | null;
  readonly otherPaymentMeansDescription: string | null;
  readonly technicalPaymentMeansCode: null;
  readonly source: FiscalPaymentDeclarationSourceV1;
  readonly captureStage: FiscalPaymentCaptureStageV1;
  readonly legalReference: string;
  readonly technicalReferenceVersion: string;
  readonly attestedTermsAtSale: true;
  readonly actorType: 'HUMAN';
  readonly declaredAt: string;
  readonly capturedAt: string;
  readonly idempotentReplay: boolean;
}
