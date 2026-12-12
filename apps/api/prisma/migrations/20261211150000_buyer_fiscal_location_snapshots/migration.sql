ALTER TABLE "terceros"
  ADD COLUMN "direccionFiscal" TEXT,
  ADD COLUMN "municipioFiscalId" TEXT,
  ADD COLUMN "municipioFiscalCodigoDane" CHAR(5),
  ADD COLUMN "municipioFiscalNombre" TEXT,
  ADD COLUMN "departamentoFiscalCodigoDane" CHAR(2),
  ADD COLUMN "departamentoFiscal" TEXT,
  ADD COLUMN "catalogoMunicipioFiscalId" VARCHAR(80),
  ADD COLUMN "catalogoMunicipioFiscalVersion" VARCHAR(40),
  ADD COLUMN "ubicacionFiscalCapturadaEn" TIMESTAMP(3);

CREATE INDEX "terceros_municipioFiscalId_idx"
  ON "terceros"("municipioFiscalId");

ALTER TABLE "terceros"
  ADD CONSTRAINT "terceros_municipioFiscalId_fkey"
  FOREIGN KEY ("municipioFiscalId") REFERENCES "municipios_dane"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoices"
  ADD COLUMN "terceroDireccionFiscalSnapshot" TEXT,
  ADD COLUMN "terceroMunicipioFiscalIdSnapshot" TEXT,
  ADD COLUMN "terceroMunicipioFiscalCodigoDaneSnapshot" CHAR(5),
  ADD COLUMN "terceroMunicipioFiscalNombreSnapshot" TEXT,
  ADD COLUMN "terceroDepartamentoFiscalCodigoDaneSnapshot" CHAR(2),
  ADD COLUMN "terceroDepartamentoFiscalSnapshot" TEXT,
  ADD COLUMN "terceroCatalogoMunicipioFiscalIdSnapshot" TEXT,
  ADD COLUMN "terceroCatalogoMunicipioFiscalVersionSnapshot" TEXT,
  ADD COLUMN "terceroUbicacionFiscalOrigenSnapshot" TEXT,
  ADD COLUMN "terceroUbicacionFiscalCapturadaEnSnapshot" TIMESTAMP(3);
