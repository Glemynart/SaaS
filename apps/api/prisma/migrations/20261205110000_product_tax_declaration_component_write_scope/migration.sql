BEGIN;

CREATE OR REPLACE FUNCTION public.require_product_tax_declaration_component_creation_transaction()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.product_tax_declarations AS declaration
    WHERE declaration."id" = NEW."declarationId"
      AND declaration."tenantId" = NEW."tenantId"
      AND declaration.xmin = pg_catalog.pg_current_xact_id()::xid
  ) THEN
    RAISE EXCEPTION
      'Product tax declaration components must be inserted with their declaration'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
  public.require_product_tax_declaration_component_creation_transaction()
  FROM PUBLIC;

CREATE TRIGGER "product_tax_declaration_components_creation_transaction"
  BEFORE INSERT ON "product_tax_declaration_components"
  FOR EACH ROW
  EXECUTE FUNCTION
    public.require_product_tax_declaration_component_creation_transaction();

COMMIT;
