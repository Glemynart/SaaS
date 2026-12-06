BEGIN;

-- Historical proposals remain readable but cannot be treated as hash-verified.
ALTER TABLE "product_tax_declarations"
  ADD COLUMN "contentHash" VARCHAR(64);

ALTER TABLE "product_tax_declarations"
  ADD CONSTRAINT "product_tax_declarations_content_hash_check"
  CHECK ("contentHash" IS NULL OR "contentHash" ~ '^[a-f0-9]{64}$');

COMMENT ON COLUMN "product_tax_declarations"."contentHash" IS
  'SHA-256 of canonical declaration content v1; NULL identifies a legacy row whose content hash was not recorded.';

COMMIT;