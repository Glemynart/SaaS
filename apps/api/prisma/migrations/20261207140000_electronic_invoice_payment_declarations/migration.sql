BEGIN;

CREATE TABLE "electronic_invoice_payment_declarations" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "billingInvoiceId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "paymentForm" VARCHAR(16) NOT NULL,
  "paymentDueDate" DATE,
  "paymentMeans" VARCHAR(32),
  "otherPaymentMeansDescription" VARCHAR(250),
  "source" VARCHAR(80) NOT NULL DEFAULT 'ADMIN_ATTESTATION_OF_SALE_TERMS',
  "legalReference" VARCHAR(80) NOT NULL DEFAULT 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
  "technicalReferenceVersion" VARCHAR(20) NOT NULL DEFAULT 'FEV_1.9',
  "attestedTerms" BOOLEAN NOT NULL DEFAULT FALSE,
  "actorId" TEXT NOT NULL,
  "actorType" VARCHAR(16) NOT NULL DEFAULT 'HUMAN',
  "idempotencyKey" UUID NOT NULL,

  CONSTRAINT "electronic_invoice_payment_declarations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "electronic_invoice_payment_declarations_revision_key"
    UNIQUE ("tenantId", "billingInvoiceId", "revision"),
  CONSTRAINT "electronic_invoice_payment_declarations_idempotency_key"
    UNIQUE ("tenantId", "idempotencyKey"),
  CONSTRAINT "electronic_invoice_payment_declarations_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_payment_declarations_invoice_tenant_fkey"
    FOREIGN KEY ("billingInvoiceId", "tenantId")
    REFERENCES "invoices"("id", "tenantId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_payment_declarations_revision_check"
    CHECK ("revision" > 0),
  CONSTRAINT "electronic_invoice_payment_declarations_form_check"
    CHECK (
      ("paymentForm" = 'CONTADO' AND "paymentDueDate" IS NULL)
      OR ("paymentForm" = 'CREDITO' AND "paymentDueDate" IS NOT NULL)
    ),
  CONSTRAINT "electronic_invoice_payment_declarations_means_check"
    CHECK (
      (
        "paymentForm" = 'CONTADO'
        AND "paymentMeans" IS NOT NULL
        AND "paymentMeans" IN ('CASH', 'CREDIT_CARD', 'DEBIT_CARD', 'ELECTRONIC_TRANSFER', 'OTHER')
        AND (
          ("paymentMeans" = 'OTHER' AND "otherPaymentMeansDescription" IS NOT NULL
            AND length(btrim("otherPaymentMeansDescription")) > 0)
          OR ("paymentMeans" <> 'OTHER' AND "otherPaymentMeansDescription" IS NULL)
        )
      )
      OR (
        "paymentForm" = 'CREDITO'
        AND "paymentMeans" IS NULL
        AND "otherPaymentMeansDescription" IS NULL
      )
    ),
  CONSTRAINT "electronic_invoice_payment_declarations_source_check"
    CHECK ("source" IN (
      'ADMIN_ATTESTATION_OF_SALE_TERMS',
      'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS'
    )),
  CONSTRAINT "electronic_invoice_payment_declarations_reference_check"
    CHECK ("legalReference" = 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1'),
  CONSTRAINT "electronic_invoice_payment_declarations_technical_reference_check"
    CHECK ("technicalReferenceVersion" = 'FEV_1.9'),
  CONSTRAINT "electronic_invoice_payment_declarations_attestation_check"
    CHECK ("attestedTerms" = TRUE),
  CONSTRAINT "electronic_invoice_payment_declarations_actor_check"
    CHECK ("actorType" = 'HUMAN' AND length(btrim("actorId")) > 0)
);

CREATE INDEX "electronic_invoice_payment_declarations_invoice_revision_idx"
  ON "electronic_invoice_payment_declarations"("tenantId", "billingInvoiceId", "revision");

ALTER TABLE "electronic_invoice_payment_declarations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "electronic_invoice_payment_declarations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "electronic_invoice_payment_declarations_tenant_policy"
  ON "electronic_invoice_payment_declarations"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

CREATE OR REPLACE FUNCTION public.reject_electronic_invoice_payment_declaration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Electronic invoice payment declarations are append-only';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_electronic_invoice_payment_declaration_mutation() FROM PUBLIC;

CREATE TRIGGER "electronic_invoice_payment_declarations_append_only"
  BEFORE UPDATE OR DELETE ON "electronic_invoice_payment_declarations"
  FOR EACH ROW EXECUTE FUNCTION public.reject_electronic_invoice_payment_declaration_mutation();

REVOKE ALL PRIVILEGES ON TABLE "electronic_invoice_payment_declarations" FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname
    FROM pg_roles
    WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT ON TABLE public.electronic_invoice_payment_declarations TO %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.electronic_invoice_payment_declarations FROM %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;

COMMIT;