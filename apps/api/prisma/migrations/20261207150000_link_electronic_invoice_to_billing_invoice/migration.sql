-- Add an optional tenant-scoped source link. Existing fiscal documents remain
-- unlinked; this migration does not infer or backfill historical associations.
BEGIN;

ALTER TABLE "facturas_electronicas"
  ADD COLUMN "billingInvoiceId" TEXT;

CREATE INDEX "facturas_electronicas_tenant_billing_invoice_idx"
  ON "facturas_electronicas"("tenantId", "billingInvoiceId");

ALTER TABLE "facturas_electronicas"
  ADD CONSTRAINT "facturas_electronicas_billing_invoice_tenant_fkey"
  FOREIGN KEY ("billingInvoiceId", "tenantId")
  REFERENCES "invoices"("id", "tenantId")
  ON DELETE RESTRICT
  ON UPDATE RESTRICT;

COMMIT;
