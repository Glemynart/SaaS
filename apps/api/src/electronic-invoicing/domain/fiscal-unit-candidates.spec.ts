import {
  resolveFiscalUnitCandidate,
  searchUniqueFiscalUnitCandidates,
  isFiscalUnitCandidateSnapshot,
} from './fiscal-unit-candidates';

describe('fiscal unit candidates', () => {
  it('preserves the official source metadata without claiming an effective date', () => {
    const result = resolveFiscalUnitCandidate('94');

    expect(result.status).toBe('UNIQUE');
    if (result.status !== 'UNIQUE') return;
    expect(result.candidate).toMatchObject({
      code: '94',
      label: 'Unidad',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      catalogVersion: null,
      validFrom: null,
      status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
      sourceWorkbookSha256:
        '64600b5f43e79b80e41f1b23f2f906e316b47e2aa8325a24f0fcbfc962656770',
    });
    expect(isFiscalUnitCandidateSnapshot(result.candidate)).toBe(true);
  });

  it.each(['ONZ', 'PD', 'SO'])(
    'does not resolve source code %s when the official workbook contains duplicate rows',
    (code) => {
      expect(resolveFiscalUnitCandidate(code).status).toBe('AMBIGUOUS');
    },
  );

  it('searches by code or label, promotes an exact code and omits ambiguous codes', () => {
    const byLabel = searchUniqueFiscalUnitCandidates('hora');
    expect(byLabel.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'HUR', label: 'Hora' }),
      ]),
    );

    const exact = searchUniqueFiscalUnitCandidates('94');
    expect(exact.candidates[0]).toMatchObject({ code: '94', label: 'Unidad' });
    expect(
      searchUniqueFiscalUnitCandidates('ONZ').candidates.some(
        (candidate) => candidate.code === 'ONZ',
      ),
    ).toBe(false);
    expect(searchUniqueFiscalUnitCandidates('ONZ').ambiguousCodes).toEqual([
      'ONZ',
    ]);
  });

  it('never offers an ambiguous code when only one duplicate row matches the label', () => {
    const result = searchUniqueFiscalUnitCandidates('onza av');

    expect(
      result.candidates.some((candidate) => candidate.code === 'ONZ'),
    ).toBe(false);
    expect(result.ambiguousCodes).toContain('ONZ');
  });

  it('caps broad searches and reports truncation', () => {
    const result = searchUniqueFiscalUnitCandidates('a');
    expect(result.candidates).toHaveLength(100);
    expect(result.truncated).toBe(true);
  });

  it('rejects snapshots whose source identity or row differs from the pinned candidate', () => {
    const result = resolveFiscalUnitCandidate('HUR');
    expect(result.status).toBe('UNIQUE');
    if (result.status !== 'UNIQUE') return;

    expect(
      isFiscalUnitCandidateSnapshot({
        ...result.candidate,
        sourceArchiveSha256: '0'.repeat(64),
      }),
    ).toBe(false);
    expect(
      isFiscalUnitCandidateSnapshot({ ...result.candidate, label: 'Other' }),
    ).toBe(false);
  });

  it.each([
    ['source release', { sourceReleaseLabel: 'other release' }],
    ['worksheet', { worksheet: 'OtherSheet' }],
    ['control evidence', { controlChangeEvidence: 'altered evidence' }],
    ['control row', { controlChangeRow: 17 }],
    ['control label', { controlChangeLabel: 'Other table' }],
    ['verification date', { verifiedAt: '2026-12-05' }],
    ['extra metadata', { unexpected: true }],
  ] as const)('rejects a frozen candidate with altered %s', (_label, patch) => {
    const result = resolveFiscalUnitCandidate('HUR');
    expect(result.status).toBe('UNIQUE');
    if (result.status !== 'UNIQUE') return;

    expect(
      isFiscalUnitCandidateSnapshot({ ...result.candidate, ...patch }),
    ).toBe(false);
  });
});
