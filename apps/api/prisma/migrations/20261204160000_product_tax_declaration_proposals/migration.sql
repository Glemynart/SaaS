BEGIN;

CREATE TYPE "ProductTaxDeclarationStatus" AS ENUM ('PENDING_REVIEW');
CREATE TYPE "ProductTaxDeclarationComponentKind" AS ENUM (
  'TAX_REFERENCE',
  'CLASSIFICATION_REFERENCE',
  'OTHER_REFERENCE'
);
CREATE TYPE "ProductTaxReferenceSystem" AS ENUM (
  'DIAN',
  'MATIAS',
  'INTERNAL',
  'OTHER'
);

CREATE UNIQUE INDEX "product_services_id_tenant_key"
  ON "product_services"("id", "tenantId");

CREATE TABLE "product_tax_declarations" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "productServiceId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "status" "ProductTaxDeclarationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "declaredEffectiveFrom" DATE,
  "declaredEffectiveTo" DATE,
  "actorId" TEXT NOT NULL,
  "idempotencyKey" VARCHAR(36) NOT NULL,

  CONSTRAINT "product_tax_declarations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_tax_declarations_product_version_key"
    UNIQUE ("tenantId", "productServiceId", "version"),
  CONSTRAINT "product_tax_declarations_idempotency_key"
    UNIQUE ("tenantId", "idempotencyKey"),
  CONSTRAINT "product_tax_declarations_id_tenant_key"
    UNIQUE ("id", "tenantId"),
  CONSTRAINT "product_tax_declarations_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_declarations_product_tenant_fkey"
    FOREIGN KEY ("productServiceId", "tenantId")
    REFERENCES "product_services"("id", "tenantId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_declarations_actor_tenant_fkey"
    FOREIGN KEY ("tenantId", "actorId")
    REFERENCES "users"("tenantId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_declarations_version_check"
    CHECK ("version" > 0),
  CONSTRAINT "product_tax_declarations_dates_check"
    CHECK (
      "declaredEffectiveFrom" IS NULL OR "declaredEffectiveTo" IS NULL
      OR "declaredEffectiveFrom" <= "declaredEffectiveTo"
    )
);

CREATE INDEX "product_tax_declarations_tenant_product_created_idx"
  ON "product_tax_declarations"("tenantId", "productServiceId", "createdAt");

CREATE TABLE "product_tax_declaration_components" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "declarationId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "componentKind" "ProductTaxDeclarationComponentKind" NOT NULL,
  "referenceSystem" "ProductTaxReferenceSystem" NOT NULL,
  "referenceCode" VARCHAR(80) NOT NULL,
  "referenceLabelSnapshot" VARCHAR(160) NOT NULL,
  "sourceLabel" VARCHAR(160) NOT NULL,
  "sourceVersion" VARCHAR(80),
  "sourceReference" VARCHAR(500),
  "declaredRate" DECIMAL(7,4),

  CONSTRAINT "product_tax_declaration_components_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_tax_declaration_components_position_key"
    UNIQUE ("tenantId", "declarationId", "position"),
  CONSTRAINT "product_tax_declaration_components_id_tenant_key"
    UNIQUE ("id", "tenantId"),
  CONSTRAINT "product_tax_declaration_components_declaration_tenant_fkey"
    FOREIGN KEY ("declarationId", "tenantId")
    REFERENCES "product_tax_declarations"("id", "tenantId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_tax_declaration_components_position_check"
    CHECK ("position" >= 0),
  CONSTRAINT "product_tax_declaration_components_reference_check"
    CHECK (length(btrim("referenceCode")) > 0 AND length(btrim("referenceLabelSnapshot")) > 0),
  CONSTRAINT "product_tax_declaration_components_source_check"
    CHECK (length(btrim("sourceLabel")) > 0),
  CONSTRAINT "product_tax_declaration_components_rate_check"
    CHECK ("declaredRate" IS NULL OR ("declaredRate" >= 0 AND "declaredRate" <= 100))
);

CREATE INDEX "product_tax_declaration_components_tenant_declaration_idx"
  ON "product_tax_declaration_components"("tenantId", "declarationId");

ALTER TABLE "product_tax_declarations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_tax_declarations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "product_tax_declarations_tenant_policy"
  ON "product_tax_declarations"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK (
    "tenantId" = (SELECT audit_private.current_tenant_id())
    AND "actorId" = (SELECT audit_private.current_actor_id())
  );

ALTER TABLE "product_tax_declaration_components" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_tax_declaration_components" FORCE ROW LEVEL SECURITY;
CREATE POLICY "product_tax_declaration_components_tenant_policy"
  ON "product_tax_declaration_components"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

CREATE OR REPLACE FUNCTION public.reject_product_tax_declaration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Product tax declarations are append-only'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_product_tax_declaration_mutation() FROM PUBLIC;

CREATE TRIGGER "product_tax_declarations_append_only"
  BEFORE UPDATE OR DELETE ON "product_tax_declarations"
  FOR EACH ROW EXECUTE FUNCTION public.reject_product_tax_declaration_mutation();
CREATE TRIGGER "product_tax_declaration_components_append_only"
  BEFORE UPDATE OR DELETE ON "product_tax_declaration_components"
  FOR EACH ROW EXECUTE FUNCTION public.reject_product_tax_declaration_mutation();

REVOKE ALL PRIVILEGES ON TABLE "product_tax_declarations" FROM PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE "product_tax_declaration_components" FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname
    FROM pg_roles
    WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT ON TABLE public.product_tax_declarations TO %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'GRANT SELECT, INSERT ON TABLE public.product_tax_declaration_components TO %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.product_tax_declarations FROM %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.product_tax_declaration_components FROM %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;

COMMIT;
