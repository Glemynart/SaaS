BEGIN;

CREATE TABLE "evidencias_intentos_facturas_electronicas" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tenantId" TEXT NOT NULL,
  "intentoId" TEXT NOT NULL,
  "providerDocumentUuid" VARCHAR(36) NOT NULL,
  "artifactId" VARCHAR(200) NOT NULL,
  "tipo" VARCHAR(40) NOT NULL,
  "nombreArchivo" VARCHAR(180) NOT NULL,
  "contenidoType" VARCHAR(120) NOT NULL,
  "storageKey" VARCHAR(500) NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "byteLength" INTEGER NOT NULL,

  CONSTRAINT "evidencias_intento_fe_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "evidencias_intento_fe_id_tenant_key" UNIQUE ("id", "tenantId"),
  CONSTRAINT "evidencias_intento_fe_artifact_key"
    UNIQUE ("tenantId", "intentoId", "artifactId"),
  CONSTRAINT "evidencias_intento_fe_storage_key"
    UNIQUE ("tenantId", "storageKey"),
  CONSTRAINT "evidencias_intento_fe_attempt_tenant_fkey"
    FOREIGN KEY ("intentoId", "tenantId")
    REFERENCES "intentos_facturas_electronicas"("id", "tenantId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "evidencias_intento_fe_document_uuid_check"
    CHECK ("providerDocumentUuid" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  CONSTRAINT "evidencias_intento_fe_artifact_id_check"
    CHECK ("artifactId" ~ '^[A-Za-z0-9_-]{1,200}$'),
  CONSTRAINT "evidencias_intento_fe_type_check"
    CHECK ("tipo" ~ '^[A-Za-z0-9 _-]{1,40}$'),
  CONSTRAINT "evidencias_intento_fe_file_name_check"
    CHECK (
      length(btrim("nombreArchivo")) > 0
      AND position('/' in "nombreArchivo") = 0
      AND position(chr(92) in "nombreArchivo") = 0
      AND "nombreArchivo" !~ '[[:cntrl:]]'
    ),
  CONSTRAINT "evidencias_intento_fe_content_type_check"
    CHECK ("contenidoType" IN (
      'application/json', 'application/pdf', 'application/xml',
      'application/octet-stream', 'text/xml'
    )),
  CONSTRAINT "evidencias_intento_fe_storage_scope_check"
    CHECK (
      left("storageKey", length("tenantId" || '/facturacion-electronica/'))
        = "tenantId" || '/facturacion-electronica/'
      AND "storageKey" !~ '(^|/)\.\.?(/|$)'
      AND "storageKey" !~ '//'
      AND position(chr(92) in "storageKey") = 0
    ),
  CONSTRAINT "evidencias_intento_fe_sha256_check"
    CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "evidencias_intento_fe_byte_length_check"
    CHECK ("byteLength" BETWEEN 1 AND 20971520)
);

CREATE INDEX "evidencias_intento_fe_tenant_attempt_idx"
  ON "evidencias_intentos_facturas_electronicas"("tenantId", "intentoId", "createdAt");

ALTER TABLE "evidencias_intentos_facturas_electronicas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evidencias_intentos_facturas_electronicas" FORCE ROW LEVEL SECURITY;
CREATE POLICY "evidencias_intento_fe_tenant_policy"
  ON "evidencias_intentos_facturas_electronicas"
  USING ("tenantId" = (SELECT audit_private.current_tenant_id()))
  WITH CHECK ("tenantId" = (SELECT audit_private.current_tenant_id()));

REVOKE ALL PRIVILEGES ON TABLE "evidencias_intentos_facturas_electronicas" FROM PUBLIC;
DO $$
DECLARE runtime_role RECORD;
BEGIN
  FOR runtime_role IN
    SELECT rolname
    FROM pg_roles
    WHERE rolname IN ('saas_api_runtime', 'saas_ci_runtime')
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT ON TABLE public.evidencias_intentos_facturas_electronicas TO %I',
      runtime_role.rolname
    );
    EXECUTE format(
      'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.evidencias_intentos_facturas_electronicas FROM %I',
      runtime_role.rolname
    );
  END LOOP;
END;
$$;

COMMIT;
