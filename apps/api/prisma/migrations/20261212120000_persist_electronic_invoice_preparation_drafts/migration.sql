-- Persisted preparation drafts use the existing electronic-invoice aggregate.
-- Legacy documents remain untagged and are not backfilled.
ALTER TABLE "facturas_electronicas"
  ADD COLUMN "ambientePreparacion" "AmbienteEmisorElectronico",
  ADD COLUMN "versionBorradorPreparacion" VARCHAR(80),
  ADD COLUMN "hashOrigenPreparacion" CHAR(64),
  ADD COLUMN "hashContextoPreparacion" CHAR(64),
  ADD COLUMN "lineasBorradorEsperadas" INTEGER,
  ADD CONSTRAINT "facturas_electronicas_preparation_draft_metadata_check"
    CHECK (
      ("versionBorradorPreparacion" IS NULL
        AND "ambientePreparacion" IS NULL
        AND "hashOrigenPreparacion" IS NULL
        AND "hashContextoPreparacion" IS NULL
        AND "lineasBorradorEsperadas" IS NULL)
      OR
      ("versionBorradorPreparacion" IS NOT NULL
        AND "versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
        AND "ambientePreparacion" IS NOT NULL
        AND "hashOrigenPreparacion" IS NOT NULL
        AND "hashContextoPreparacion" IS NOT NULL
        AND "hashOrigenPreparacion" ~ '^[a-f0-9]{64}$'
        AND "hashContextoPreparacion" ~ '^[a-f0-9]{64}$'
        AND "billingInvoiceId" IS NOT NULL
        AND "lineasBorradorEsperadas" > 0)
    );

-- One tagged preparation aggregate per source invoice and explicit environment.
-- The partial index leaves all existing, untagged records untouched.
CREATE UNIQUE INDEX "facturas_electronicas_preparation_draft_identity_key"
  ON "facturas_electronicas" ("tenantId", "billingInvoiceId", "ambientePreparacion")
  WHERE "billingInvoiceId" IS NOT NULL
    AND "versionBorradorPreparacion" IS NOT NULL;

-- An unresolved fiscal unit is represented as NULL in a preparation line.
-- Existing lines remain unchanged; missing units cannot be filled by inference.
ALTER TABLE "lineas_facturas_electronicas"
  ALTER COLUMN "unidad" DROP NOT NULL;

CREATE FUNCTION "guard_electronic_invoice_preparation_draft"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."versionBorradorPreparacion" IS NOT NULL THEN
      RAISE EXCEPTION 'A persisted electronic invoice preparation draft cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW."versionBorradorPreparacion" IS NOT NULL
       AND (NEW."versionBorradorPreparacion" <> 'electronic-invoice-preparation-draft/v3'
         OR NEW."estado" <> 'BORRADOR'
         OR NEW."prefijo" IS NOT NULL
         OR NEW."numero" IS NOT NULL
         OR NEW."fechaEmision" IS NOT NULL
         OR NEW."cufe" IS NOT NULL
         OR NEW."lineasBorradorEsperadas" IS NULL
         OR NEW."lineasBorradorEsperadas" <= 0) THEN
      RAISE EXCEPTION 'A preparation draft must be unnumbered and remain in BORRADOR';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."versionBorradorPreparacion" IS NOT NULL
     AND NEW."versionBorradorPreparacion" <> 'electronic-invoice-preparation-draft/v3' THEN
    RAISE EXCEPTION 'Unsupported persisted preparation draft version';
  END IF;

  IF OLD."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3' THEN
    RAISE EXCEPTION 'A persisted preparation draft snapshot is immutable';
  END IF;

  IF OLD."versionBorradorPreparacion" IS NOT NULL
     AND ROW(OLD."billingInvoiceId", OLD."ambientePreparacion",
             OLD."versionBorradorPreparacion", OLD."hashOrigenPreparacion")
         IS DISTINCT FROM
         ROW(NEW."billingInvoiceId", NEW."ambientePreparacion",
             NEW."versionBorradorPreparacion", NEW."hashOrigenPreparacion") THEN
    RAISE EXCEPTION 'Persisted preparation draft identity is immutable';
  END IF;

  IF OLD."versionBorradorPreparacion" IS NULL
     AND NEW."versionBorradorPreparacion" IS NOT NULL THEN
    RAISE EXCEPTION 'Existing electronic invoices cannot be converted into preparation drafts';
  END IF;

  IF OLD."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
     AND NEW."estado" <> 'BORRADOR' THEN
    RAISE EXCEPTION 'A persisted preparation draft cannot leave BORRADOR';
  END IF;

  IF NEW."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3'
     AND (NEW."estado" <> 'BORRADOR'
       OR NEW."prefijo" IS NOT NULL
       OR NEW."numero" IS NOT NULL
       OR NEW."fechaEmision" IS NOT NULL
       OR NEW."cufe" IS NOT NULL) THEN
    RAISE EXCEPTION 'A persisted preparation draft must remain unnumbered in BORRADOR';
  END IF;

  IF NEW."estado" <> 'BORRADOR'
     AND EXISTS (
       SELECT 1
       FROM "lineas_facturas_electronicas" line
       WHERE line."facturaElectronicaId" = NEW."id"
         AND line."tenantId" = NEW."tenantId"
         AND line."unidad" IS NULL
     ) THEN
    RAISE EXCEPTION 'Electronic invoice cannot leave BORRADOR while a fiscal unit is unresolved';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "facturas_electronicas_preparation_draft_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "facturas_electronicas"
  FOR EACH ROW EXECUTE FUNCTION "guard_electronic_invoice_preparation_draft"();

CREATE FUNCTION "guard_unresolved_electronic_invoice_line_unit"() RETURNS trigger AS $$
DECLARE
  invoice_status "EstadoFacturaElectronica";
  draft_version VARCHAR(80);
  expected_line_count INTEGER;
  existing_line_count INTEGER;
  source_line_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT "versionBorradorPreparacion" INTO draft_version
    FROM "facturas_electronicas"
    WHERE "id" = OLD."facturaElectronicaId"
      AND "tenantId" = OLD."tenantId"
    FOR UPDATE;

    IF NOT FOUND THEN
      -- The parent may be undergoing an allowed legacy cascade delete.
      RETURN OLD;
    END IF;
    IF draft_version = 'electronic-invoice-preparation-draft/v3' THEN
      RAISE EXCEPTION 'Persisted preparation draft lines are immutable';
    END IF;
    RETURN OLD;
  END IF;

  -- Serialize line writes against parent state changes. A state transition
  -- either sees the committed unresolved line or makes this insert wait and
  -- reject after re-reading the parent.
  SELECT "estado", "versionBorradorPreparacion", "lineasBorradorEsperadas"
    INTO invoice_status, draft_version, expected_line_count
  FROM "facturas_electronicas"
  WHERE "id" = NEW."facturaElectronicaId"
    AND "tenantId" = NEW."tenantId"
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Electronic invoice line parent was not found';
  END IF;

  IF NEW."unidad" IS NULL
     AND (invoice_status <> 'BORRADOR'
       OR draft_version IS DISTINCT FROM 'electronic-invoice-preparation-draft/v3') THEN
    RAISE EXCEPTION 'An unresolved fiscal unit is allowed only on a tagged preparation draft';
  END IF;

  IF draft_version = 'electronic-invoice-preparation-draft/v3' THEN
    IF TG_OP <> 'INSERT' THEN
      RAISE EXCEPTION 'Persisted preparation draft lines are immutable';
    END IF;

    IF NEW."productoSnapshot" IS NULL
       OR NEW."productoSnapshot"->>'source' <> 'BILLING_FROZEN_LINE'
       OR NEW."productoSnapshot"->>'sourceHash' IS DISTINCT FROM (
         SELECT "hashOrigenPreparacion"
         FROM "facturas_electronicas"
         WHERE "id" = NEW."facturaElectronicaId"
           AND "tenantId" = NEW."tenantId"
       ) THEN
      RAISE EXCEPTION 'Preparation draft line must preserve its frozen Billing source hash';
    END IF;

    source_line_id := NEW."productoSnapshot"->>'sourceBillingLineId';
    IF source_line_id IS NULL OR source_line_id = '' THEN
      RAISE EXCEPTION 'Preparation draft line must identify its frozen Billing source line';
    END IF;

    SELECT COUNT(*) INTO existing_line_count
    FROM "lineas_facturas_electronicas"
    WHERE "facturaElectronicaId" = NEW."facturaElectronicaId"
      AND "tenantId" = NEW."tenantId";
    IF existing_line_count >= expected_line_count THEN
      RAISE EXCEPTION 'Preparation draft already contains its complete line snapshot';
    END IF;

    IF EXISTS (
      SELECT 1 FROM "lineas_facturas_electronicas" line
      WHERE line."facturaElectronicaId" = NEW."facturaElectronicaId"
        AND line."tenantId" = NEW."tenantId"
        AND line."productoSnapshot"->>'sourceBillingLineId' = source_line_id
    ) THEN
      RAISE EXCEPTION 'Preparation draft contains a duplicate Billing source line';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "lineas_facturas_electronicas_unresolved_unit_guard"
  BEFORE INSERT OR UPDATE OR DELETE ON "lineas_facturas_electronicas"
  FOR EACH ROW EXECUTE FUNCTION "guard_unresolved_electronic_invoice_line_unit"();

CREATE FUNCTION "assert_complete_electronic_invoice_preparation_draft"() RETURNS trigger AS $$
DECLARE
  actual_line_count INTEGER;
BEGIN
  IF NEW."versionBorradorPreparacion" = 'electronic-invoice-preparation-draft/v3' THEN
    SELECT COUNT(*) INTO actual_line_count
    FROM "lineas_facturas_electronicas"
    WHERE "facturaElectronicaId" = NEW."id"
      AND "tenantId" = NEW."tenantId";

    IF actual_line_count <> NEW."lineasBorradorEsperadas" THEN
      RAISE EXCEPTION 'A persisted preparation draft must contain exactly its expected frozen Billing lines';
    END IF;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Parent and all nested child rows are created in one transaction. Deferring
-- this check until commit validates the complete aggregate rather than an
-- intermediate parent-before-children state.
CREATE CONSTRAINT TRIGGER "facturas_electronicas_preparation_draft_complete_lines"
  AFTER INSERT ON "facturas_electronicas"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "assert_complete_electronic_invoice_preparation_draft"();

CREATE FUNCTION "guard_no_transmission_for_persisted_preparation_draft"() RETURNS trigger AS $$
DECLARE
  draft_version VARCHAR(80);
BEGIN
  SELECT "versionBorradorPreparacion" INTO draft_version
  FROM "facturas_electronicas"
  WHERE "id" = NEW."facturaElectronicaId"
    AND "tenantId" = NEW."tenantId"
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Electronic invoice transmission parent was not found';
  END IF;

  IF draft_version = 'electronic-invoice-preparation-draft/v3' THEN
    RAISE EXCEPTION 'A persisted preparation draft cannot be transmitted';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "transmisiones_facturas_electronicas_preparation_draft_guard"
  BEFORE INSERT ON "transmisiones_facturas_electronicas"
  FOR EACH ROW EXECUTE FUNCTION "guard_no_transmission_for_persisted_preparation_draft"();
