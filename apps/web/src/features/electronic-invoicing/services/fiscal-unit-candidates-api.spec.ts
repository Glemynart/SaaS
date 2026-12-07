import { getFiscalUnitCandidates } from './fiscal-unit-candidates-api';

const candidate = {
  status: 'SOURCE_ARCHIVE_VALUE_VERIFIED_EFFECTIVE_DATE_UNKNOWN',
  provenance: 'OFFICIAL_URL_BYTE_IDENTITY_VERIFIED',
  source: 'DIAN_FE_TOOLBOX',
  catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
  catalogVersion: null,
  validFrom: null,
  sourceReleaseLabel: 'Caja de herramientas FE - V1.9 - (v2026-2)',
  sourceArchiveSha256: 'a'.repeat(64),
  sourceWorkbookPath: '13.3.6 Unidades de Cantidad.xlsx',
  sourceWorkbookSha256: 'b'.repeat(64),
  worksheet: 'Hoja1',
  controlChangeEvidence: 'vigencia desconocida',
  controlChangeRow: 16,
  controlChangeLabel: '13.3.6 Unidades de Cantidad',
  verifiedAt: '2026-12-04',
  code: 'HUR',
  label: 'Hora',
  sourceCell: 'F3',
};

describe('fiscal unit candidate API', () => {
  afterEach(() => jest.restoreAllMocks());

  it('validates the candidate contract and avoids cache reuse', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ candidates: [candidate], ambiguousCodes: [], truncated: false }),
          { status: 200 },
        ),
      );

    await expect(getFiscalUnitCandidates(' Hora ')).resolves.toMatchObject({
      candidates: [expect.objectContaining({ code: 'HUR' })],
      ambiguousCodes: [],
      truncated: false,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/electronic-invoicing/catalogs/unit-of-measure?search=Hora',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('rejects malformed candidate payloads', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ ...candidate, status: 'EFFECTIVE' }],
          ambiguousCodes: [],
          truncated: false,
        }),
        { status: 200 },
      ),
    );

    await expect(getFiscalUnitCandidates('hora')).rejects.toThrow('no cumple el contrato');
  });
});
