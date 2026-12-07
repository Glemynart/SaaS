BEGIN;

CREATE TABLE "electronic_invoice_issuer_locations" (
  "tenantId" TEXT NOT NULL,
  "direccion" VARCHAR(500) NOT NULL,
  "municipioId" TEXT NOT NULL,
  "municipioCodigo" CHAR(5) NOT NULL,
  "municipioNombre" TEXT NOT NULL,
  "departamento" TEXT NOT NULL,
  "catalogId" VARCHAR(80) NOT NULL,
  "catalogVersion" VARCHAR(40) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "electronic_invoice_issuer_locations_pkey" PRIMARY KEY ("tenantId"),
  CONSTRAINT "electronic_invoice_issuer_locations_tenant_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_issuer_locations_municipality_fkey"
    FOREIGN KEY ("municipioId") REFERENCES "municipios_dane"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "electronic_invoice_issuer_locations_code_check"
    CHECK ("municipioCodigo" ~ '^[0-9]{5}$'),
  CONSTRAINT "electronic_invoice_issuer_locations_catalog_check"
    CHECK ("catalogId" = 'DANE_DIVIPOLA_MGN_2025' AND "catalogVersion" = '2025')
);

CREATE INDEX "electronic_invoice_issuer_locations_municipality_idx"
  ON "electronic_invoice_issuer_locations"("municipioId");

ALTER TABLE "electronic_invoice_issuer_locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "electronic_invoice_issuer_locations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "electronic_invoice_issuer_locations_tenant_policy"
  ON "electronic_invoice_issuer_locations"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

REVOKE ALL PRIVILEGES ON TABLE "electronic_invoice_issuer_locations" FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname
    FROM pg_roles
    WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE ON TABLE public.electronic_invoice_issuer_locations TO %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'REVOKE DELETE, TRUNCATE ON TABLE public.electronic_invoice_issuer_locations FROM %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;

COMMIT;
