ALTER TABLE public.generated_documents
  ADD COLUMN "pdfSha256" CHAR(64);

ALTER TABLE public.expediente_docs
  ADD COLUMN "sha256" CHAR(64);

ALTER TABLE public.generated_documents
  ADD CONSTRAINT "generated_documents_pdfSha256_format_check"
  CHECK ("pdfSha256" IS NULL OR "pdfSha256" ~ '^[a-f0-9]{64}$');

ALTER TABLE public.expediente_docs
  ADD CONSTRAINT "expediente_docs_sha256_format_check"
  CHECK ("sha256" IS NULL OR "sha256" ~ '^[a-f0-9]{64}$');
