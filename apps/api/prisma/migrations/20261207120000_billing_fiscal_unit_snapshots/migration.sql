BEGIN;

ALTER TABLE "product_services"
  ADD COLUMN "unidadComercial" VARCHAR(120),
  ADD COLUMN "fiscalUnitCode" VARCHAR(32),
  ADD COLUMN "fiscalUnitCandidateSnapshot" JSONB,
  ADD COLUMN "fiscalUnitSelectedAt" TIMESTAMP(3);

ALTER TABLE "product_services"
  ADD CONSTRAINT "product_services_fiscal_unit_snapshot_check"
  CHECK (
    ("fiscalUnitCode" IS NULL AND "fiscalUnitCandidateSnapshot" IS NULL AND "fiscalUnitSelectedAt" IS NULL)
    OR
    ("fiscalUnitCode" IS NOT NULL
      AND "fiscalUnitCandidateSnapshot" IS NOT NULL
      AND "fiscalUnitSelectedAt" IS NOT NULL
      AND jsonb_typeof("fiscalUnitCandidateSnapshot") = 'object'
      AND "fiscalUnitCandidateSnapshot"->>'catalogId' = 'DIAN_FE_UNIT_OF_MEASURE'
      AND "fiscalUnitCandidateSnapshot"->>'code' = "fiscalUnitCode"
      AND COALESCE(length(btrim("fiscalUnitCandidateSnapshot"->>'label')), 0) > 0)
  );

ALTER TABLE "invoice_items"
  ADD COLUMN "unidadComercialSnapshot" VARCHAR(120),
  ADD COLUMN "unidadComercialSource" VARCHAR(32),
  ADD COLUMN "unidadComercialCapturedAt" TIMESTAMP(3),
  ADD COLUMN "fiscalUnitCandidateSnapshot" JSONB,
  ADD COLUMN "fiscalUnitSelectionSource" VARCHAR(32),
  ADD COLUMN "fiscalUnitCapturedAt" TIMESTAMP(3);

ALTER TABLE "invoice_items"
  ADD CONSTRAINT "invoice_items_commercial_unit_provenance_check"
  CHECK (
    ("unidadComercialSnapshot" IS NULL AND "unidadComercialSource" IS NULL AND "unidadComercialCapturedAt" IS NULL)
    OR
    ("unidadComercialSource" IS NOT NULL
      AND "unidadComercialSource" IN ('PRODUCT_DEFAULT', 'INVOICE_LINE_OVERRIDE', 'NOT_SELECTED')
      AND "unidadComercialCapturedAt" IS NOT NULL
      AND ("unidadComercialSnapshot" IS NULL OR length(btrim("unidadComercialSnapshot")) > 0))
  );

ALTER TABLE "invoice_items"
  ADD CONSTRAINT "invoice_items_fiscal_unit_provenance_check"
  CHECK (
    ("fiscalUnitSelectionSource" IS NULL AND "fiscalUnitCapturedAt" IS NULL AND "fiscalUnitCandidateSnapshot" IS NULL)
    OR
    ("fiscalUnitSelectionSource" IS NOT NULL
      AND "fiscalUnitSelectionSource" IN ('PRODUCT_DEFAULT', 'INVOICE_LINE_OVERRIDE', 'NOT_SELECTED')
      AND "fiscalUnitCapturedAt" IS NOT NULL
      AND ("fiscalUnitCandidateSnapshot" IS NULL OR (
        "fiscalUnitSelectionSource" IN ('PRODUCT_DEFAULT', 'INVOICE_LINE_OVERRIDE')
        AND jsonb_typeof("fiscalUnitCandidateSnapshot") = 'object'
        AND "fiscalUnitCandidateSnapshot"->>'catalogId' = 'DIAN_FE_UNIT_OF_MEASURE'
        AND COALESCE(length(btrim("fiscalUnitCandidateSnapshot"->>'code')), 0) > 0
        AND COALESCE(length(btrim("fiscalUnitCandidateSnapshot"->>'label')), 0) > 0
      )))
  );

COMMIT;
