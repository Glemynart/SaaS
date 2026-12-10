import { renderToStaticMarkup } from 'react-dom/server';
import type { FiscalUnitCandidateV2 } from '@saas/types';
import { FiscalUnitCandidatePicker } from './fiscal-unit-candidate-picker';
import { useFiscalUnitCandidates } from '../hooks/use-fiscal-unit-candidates';

jest.mock('../hooks/use-fiscal-unit-candidates', () => ({
  useFiscalUnitCandidates: jest.fn(),
}));

const useCandidates = jest.mocked(useFiscalUnitCandidates);

const selectedCandidate: FiscalUnitCandidateV2 = {
  status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
  provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
  source: 'DIAN_FE_TOOLBOX',
  catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
  catalogVersion: null,
  validFrom: null,
  sourceReleaseLabel: 'synthetic-release',
  sourceArchiveSha256: 'a'.repeat(64),
  sourceWorkbookPath: 'catalogs/synthetic.xlsx',
  sourceWorkbookSha256: 'b'.repeat(64),
  worksheet: 'Units',
  controlChangeEvidence: 'synthetic control evidence',
  controlChangeRow: 1,
  controlChangeLabel: 'synthetic control',
  verifiedAt: '2026-12-10',
  code: 'HUR',
  label: 'Hora',
  sourceCell: 'A2',
};

describe('fiscal unit candidate picker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useCandidates.mockReturnValue({
      data: undefined,
      isFetching: false,
      isError: false,
    } as never);
  });

  it('shows the inherited candidate before a catalogue search is performed', () => {
    const markup = renderToStaticMarkup(
      <FiscalUnitCandidatePicker
        value="HUR"
        selectedCandidate={selectedCandidate}
        onChange={jest.fn()}
      />,
    );

    expect(markup).toContain('Unidad fiscal candidata seleccionada');
    expect(markup).toContain('HUR — Hora');
    expect(markup).toContain('vigencia individual no está verificada');
  });

  it('does not show a selected-candidate summary when the line has no candidate', () => {
    const markup = renderToStaticMarkup(
      <FiscalUnitCandidatePicker value={null} onChange={jest.fn()} />,
    );

    expect(markup).not.toContain('Unidad fiscal candidata seleccionada');
  });
});
