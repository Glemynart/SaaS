-- Freeze only the explicit tenant-scoped Tercero type when a new Billing
-- invoice is issued. Existing invoices remain NULL; no historical inference.
ALTER TABLE "invoices"
  ADD COLUMN "terceroTipoPersonaSnapshot" "TipoPersona";
