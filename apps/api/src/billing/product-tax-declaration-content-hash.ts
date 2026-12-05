import { createHash } from 'node:crypto';

type ProductTaxDeclarationHashComponent = Readonly<{
  position: number;
  componentKind: string;
  referenceSystem: string;
  referenceCode: string;
  referenceLabelSnapshot: string;
  sourceLabel: string;
  sourceVersion: string | null;
  sourceReference: string | null;
  declaredRate: string | null;
}>;

export type ProductTaxDeclarationContentHashInput = Readonly<{
  tenantId: string;
  productServiceId: string;
  version: number;
  actorId: string;
  declaredEffectiveFrom: string | null;
  declaredEffectiveTo: string | null;
  components: readonly ProductTaxDeclarationHashComponent[];
}>;

/**
 * Hashes the exact normalized declaration and its tenant, product, version,
 * and submitter provenance. The format discriminator makes future canonical
 * format changes explicit. It does not approve or authorize the declaration.
 */
export function computeProductTaxDeclarationContentHash(
  input: ProductTaxDeclarationContentHashInput,
): string {
  const canonicalContent = {
    format: 'dusema.product-tax-declaration.v1',
    tenantId: input.tenantId,
    productServiceId: input.productServiceId,
    version: input.version,
    actorId: input.actorId,
    declaredEffectiveFrom: input.declaredEffectiveFrom,
    declaredEffectiveTo: input.declaredEffectiveTo,
    components: [...input.components]
      .sort((left, right) => left.position - right.position)
      .map((component) => ({
        position: component.position,
        componentKind: component.componentKind,
        referenceSystem: component.referenceSystem,
        referenceCode: component.referenceCode,
        referenceLabelSnapshot: component.referenceLabelSnapshot,
        sourceLabel: component.sourceLabel,
        sourceVersion: component.sourceVersion,
        sourceReference: component.sourceReference,
        declaredRate: component.declaredRate,
      })),
  };

  return createHash('sha256')
    .update(JSON.stringify(canonicalContent), 'utf8')
    .digest('hex');
}
