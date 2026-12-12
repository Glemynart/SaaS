ALTER TABLE "perfiles_emisor_electronicos"
  ADD COLUMN "responsabilidadesTributariasReferencias" JSONB NOT NULL DEFAULT '[]'::jsonb;
