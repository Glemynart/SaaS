import type {
  FiscalCatalogCandidateV2,
  FiscalCatalogResolutionV2,
} from '@saas/types';
import { findFiscalCatalogCandidates } from './fiscal-catalog-registry-v2';
import {
  isCurrentTaxResponsibilityCandidateSelection,
  isIssuerTaxResponsibilityReference,
  readIssuerTaxResponsibilityReferences,
  sameTaxResponsibilityCandidateSnapshot,
} from './tax-responsibility-references';

describe('issuer tax responsibility references', () => {
  const [candidate] = findFiscalCatalogCandidates(
    'DIAN_FE_TAX_RESPONSIBILITY',
    ({ code }) => code === 'O-13',
  );
  if (!candidate)
    throw new Error('Pinned official candidate O-13 is required.');

  it('keeps all current tax-responsibility rows as dated-version candidates, not resolved values', () => {
    const candidates = findFiscalCatalogCandidates(
      'DIAN_FE_TAX_RESPONSIBILITY',
      () => true,
      { includeCatalogsWithVerifiedValidity: true },
    );

    expect(candidates.map(({ code }) => code)).toEqual([
      'O-13',
      'O-15',
      'O-23',
      'O-47',
      'O-48',
      'O-49',
      'R-99-PN',
    ]);
    expect(
      candidates.every(
        (item) =>
          item.status ===
            'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN' &&
          item.catalogVersion === null &&
          item.validFrom === null,
      ),
    ).toBe(true);
    expect(candidates[0]).toMatchObject({
      sourceWorkbookPath:
        'Anexo técnico/Tablas referenciadas/13.2.6.1 Responsabilidades fiscales.xlsx',
      sourceWorkbookSha256:
        'a74350a98f4400189044ab6fc0781075bb89145e0bacbe9589c801a3f4e3c755',
      worksheet: 'Hoja1',
      sourceCell: 'B3',
    });
    expect(candidates.at(-1)?.note).toContain('no es un valor predeterminado');
  });

  const reference = {
    declarationValue: 'DECLARACION-SINTETICA',
    selectionSource: 'ADMIN_EXPLICIT_CANDIDATE_SELECTION',
    selectedAt: '2026-12-11T12:00:00.000Z',
    candidate,
  };

  it('accepts only complete source-backed explicit candidate selections', () => {
    expect(isIssuerTaxResponsibilityReference(reference)).toBe(true);
    expect(readIssuerTaxResponsibilityReferences([reference])).toEqual([
      reference,
    ]);
  });

  it.each([
    [
      'an unrecognized selection source',
      { ...reference, selectionSource: 'AUTOMATIC' },
    ],
    ['a malformed timestamp', { ...reference, selectedAt: 'not-a-date' }],
    [
      'a noncanonical timestamp',
      { ...reference, selectedAt: '2026-12-11T07:00:00-05:00' },
    ],
    [
      'an unverifiable workbook hash',
      {
        ...reference,
        candidate: { ...candidate, sourceWorkbookSha256: 'not-a-hash' },
      },
    ],
    [
      'a candidate with an invented effective date',
      {
        ...reference,
        candidate: { ...candidate, validFrom: '2024-05-01' },
      },
    ],
  ])('rejects %s', (_label, invalid) => {
    expect(isIssuerTaxResponsibilityReference(invalid)).toBe(false);
    expect(readIssuerTaxResponsibilityReferences([invalid])).toEqual([]);
  });

  it('fails closed for absent and non-array storage without altering unrelated values', () => {
    expect(readIssuerTaxResponsibilityReferences(null)).toEqual([]);
    expect(readIssuerTaxResponsibilityReferences({})).toEqual([]);
    expect(
      readIssuerTaxResponsibilityReferences([
        reference,
        null,
        { ...reference, declarationValue: '' },
      ]),
    ).toEqual([reference]);
  });

  it('does not select either of multiple stored references for one declaration', () => {
    expect(
      readIssuerTaxResponsibilityReferences([
        reference,
        { ...reference, candidate: { ...candidate, code: 'O-15' } },
      ]),
    ).toEqual([]);
  });

  it('does not resolve a selection when its pinned catalog evidence is stale', () => {
    const officialReferenceUrl =
      candidate.officialReferenceUrl ?? 'https://dian.gov.co/official-index';
    const directDownloadUrl =
      candidate.directDownloadUrl ?? 'https://dian.gov.co/official-toolbox.zip';
    const datedCandidate: FiscalCatalogCandidateV2 = {
      ...candidate,
      officialReferenceUrl,
      directDownloadUrl,
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_WITH_CATALOG_VALIDITY',
      catalogVersion: '1.9',
      validFrom: '2024-05-01',
    };
    const currentResolution: FiscalCatalogResolutionV2 = {
      status: 'RESOLVED',
      applicability: 'PREPARATION_DATE_ONLY',
      reference: {
        source: 'DIAN_FE_TOOLBOX',
        catalogId: 'DIAN_FE_TAX_RESPONSIBILITY',
        catalogVersion: '1.9',
        code: 'O-13',
        label: datedCandidate.label,
        validFrom: '2024-05-01',
        sourceEvidence: {
          provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
          verifiedAt: datedCandidate.verifiedAt,
          officialReferenceUrl,
          directDownloadUrl,
          sourceReleaseLabel: datedCandidate.sourceReleaseLabel,
          archiveSha256: datedCandidate.sourceArchiveSha256,
          sourceWorkbookPath: datedCandidate.sourceWorkbookPath,
          sourceWorkbookSha256: datedCandidate.sourceWorkbookSha256,
          worksheet: datedCandidate.worksheet,
          sourceCell: datedCandidate.sourceCell,
          authorityReference: datedCandidate.authorityReference ?? 'fixture',
        },
      },
    };

    expect(
      isCurrentTaxResponsibilityCandidateSelection(
        datedCandidate,
        currentResolution,
      ),
    ).toBe(true);
    expect(
      isCurrentTaxResponsibilityCandidateSelection(
        candidate,
        currentResolution,
      ),
    ).toBe(false);
    expect(
      isCurrentTaxResponsibilityCandidateSelection(
        {
          ...datedCandidate,
          sourceWorkbookSha256: '0'.repeat(64),
        },
        currentResolution,
      ),
    ).toBe(false);
    expect(
      sameTaxResponsibilityCandidateSnapshot(candidate, { ...candidate }),
    ).toBe(true);
    expect(
      sameTaxResponsibilityCandidateSnapshot(candidate, {
        ...candidate,
        sourceWorkbookSha256: '0'.repeat(64),
      }),
    ).toBe(false);
  });
});
