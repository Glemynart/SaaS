BEGIN;

ALTER TABLE "product_services"
  ADD COLUMN "fiscalProductReferenceSnapshot" JSONB,
  ADD COLUMN "fiscalProductReferenceSelectedAt" TIMESTAMP(3),
  ADD CONSTRAINT "product_services_fiscal_product_reference_check"
    CHECK (
      ("fiscalProductReferenceSnapshot" IS NULL
        AND "fiscalProductReferenceSelectedAt" IS NULL)
      OR
      ("fiscalProductReferenceSnapshot" IS NOT NULL
        AND "fiscalProductReferenceSelectedAt" IS NOT NULL
        AND jsonb_typeof("fiscalProductReferenceSnapshot") = 'object'
        AND COALESCE((
          "fiscalProductReferenceSnapshot"->>'contractVersion' = 'fiscal-product-service-reference-snapshot/v1'
          AND CASE
            WHEN jsonb_typeof("fiscalProductReferenceSnapshot"->'references') = 'array'
              THEN jsonb_array_length("fiscalProductReferenceSnapshot"->'references') BETWEEN 1 AND 3
            ELSE FALSE
          END
        ), FALSE))
    );

ALTER TABLE "invoice_items"
  ADD COLUMN "productServiceReferenceSnapshot" JSONB,
  ADD COLUMN "productServiceReferenceSelectionSource" VARCHAR(32),
  ADD COLUMN "productServiceReferenceCapturedAt" TIMESTAMP(3),
  ADD CONSTRAINT "invoice_items_product_service_reference_provenance_check"
    CHECK (
      COALESCE((
        ("productServiceReferenceSnapshot" IS NULL
          AND "productServiceReferenceSelectionSource" IS NULL
          AND "productServiceReferenceCapturedAt" IS NULL)
        OR
        ("productServiceReferenceSnapshot" IS NOT NULL
          AND "productServiceReferenceSelectionSource" = 'PRODUCT_DEFAULT'
          AND "productServiceReferenceCapturedAt" IS NOT NULL)
        OR
        ("productServiceReferenceSnapshot" IS NULL
          AND "productServiceReferenceSelectionSource" = 'NOT_SELECTED'
          AND "productServiceReferenceCapturedAt" IS NOT NULL)
      ), FALSE)
    ),
  ADD CONSTRAINT "invoice_items_product_service_reference_snapshot_check"
    CHECK (
      "productServiceReferenceSnapshot" IS NULL
      OR (
        jsonb_typeof("productServiceReferenceSnapshot") = 'object'
        AND COALESCE((
          "productServiceReferenceSnapshot"->>'contractVersion' = 'fiscal-product-service-reference-snapshot/v1'
          AND CASE
            WHEN jsonb_typeof("productServiceReferenceSnapshot"->'references') = 'array'
              THEN jsonb_array_length("productServiceReferenceSnapshot"->'references') BETWEEN 1 AND 3
            ELSE FALSE
          END
        ), FALSE)
      )
    );

COMMIT;
