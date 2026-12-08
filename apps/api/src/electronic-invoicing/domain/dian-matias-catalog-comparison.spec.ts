import { compareDianMatiasCatalogs } from './dian-matias-catalog-comparison';

describe('compareDianMatiasCatalogs', () => {
  it('reports exact code and label without selecting an operational mapping', () => {
    const result = compareDianMatiasCatalogs(
      [{ code: '01', label: 'Factura electrónica de venta' }],
      [
        {
          code: '01',
          label: ' FACTURA ELECTRÓNICA DE VENTA ',
          internalId: '7',
          active: true,
        },
      ],
    );

    expect(result).toMatchObject({
      dianCount: 1,
      matiasCount: 1,
      exactCodeAndLabelCount: 1,
      validity: 'UNKNOWN',
      mappingSelected: false,
      findings: [
        {
          kind: 'EXACT_CODE_AND_LABEL',
          dian: { code: '01' },
          matias: [{ code: '01', internalId: '7' }],
        },
      ],
    });
  });

  it('distinguishes equal codes with different labels and never normalizes away code differences', () => {
    const result = compareDianMatiasCatalogs(
      [
        { code: '01', label: 'Factura electrónica' },
        { code: '001', label: 'Factura electrónica' },
      ],
      [{ code: '01', label: 'Factura de venta', internalId: '7' }],
    );

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'SAME_CODE_LABEL_DIFFERENCE',
          code: '01',
        }),
        expect.objectContaining({
          kind: 'DIAN_CODE_MISSING_IN_MATIAS',
          code: '001',
        }),
      ]),
    );
    expect(result.exactCodeAndLabelCount).toBe(0);
  });

  it('preserves duplicate source rows and MATIAS internal IDs as an ambiguous finding', () => {
    const result = compareDianMatiasCatalogs(
      [
        { code: '48', label: 'Tarjeta de crédito' },
        { code: '48', label: 'Tarjeta crédito' },
      ],
      [
        { code: '48', label: 'Credit card', internalId: '11' },
        { code: '48', label: 'Tarjeta crédito', internalId: '77' },
      ],
    );

    const duplicateDianCode = result.findings.find(
      ({ kind }) => kind === 'DUPLICATE_DIAN_CODE',
    );
    const duplicateMatiasCode = result.findings.find(
      ({ kind }) => kind === 'DUPLICATE_MATIAS_CODE',
    );
    expect(duplicateDianCode?.code).toBe('48');
    expect(duplicateMatiasCode?.code).toBe('48');
    expect(
      duplicateMatiasCode?.matias?.map(({ internalId }) => internalId).sort(),
    ).toEqual(['11', '77']);
    expect(result.mappingSelected).toBe(false);
  });

  it('marks label-only candidates as ambiguous and reports additional codes', () => {
    const result = compareDianMatiasCatalogs(
      [
        { code: '10', label: 'Efectivo' },
        { code: '99', label: 'No disponible' },
      ],
      [
        { code: 'CASH', label: 'Efectivo', internalId: '3' },
        { code: 'X1', label: 'Registro extra', internalId: '8' },
      ],
    );

    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'AMBIGUOUS_MAPPING_CANDIDATE',
          code: '10',
        }),
        expect.objectContaining({
          kind: 'DIAN_CODE_MISSING_IN_MATIAS',
          code: '99',
        }),
        expect.objectContaining({ kind: 'MATIAS_CODE_ADDITIONAL', code: 'X1' }),
      ]),
    );
    expect(result.validity).toBe('UNKNOWN');
  });

  it('flags repeated normalized labels under distinct codes for manual review', () => {
    const result = compareDianMatiasCatalogs(
      [
        { code: 'A', label: 'Cuenta común' },
        { code: 'B', label: 'cuenta   común' },
      ],
      [
        { code: 'X', label: 'Cuenta común', internalId: '1' },
        { code: 'Y', label: 'CUENTA COMÚN', internalId: '2' },
      ],
    );

    expect(
      result.findings.filter(({ kind }) => kind === 'DUPLICATE_LABEL'),
    ).toHaveLength(2);
  });

  it('detects duplicate MATIAS internal IDs independently of duplicated codes', () => {
    const result = compareDianMatiasCatalogs(
      [],
      [
        { code: '01', label: 'Primera fila', internalId: '7' },
        { code: '02', label: 'Segunda fila', internalId: '7' },
      ],
    );

    const duplicateInternalId = result.findings.find(
      ({ kind }) => kind === 'DUPLICATE_MATIAS_INTERNAL_ID',
    );
    expect(duplicateInternalId?.code).toBe('7');
    expect(duplicateInternalId?.matias?.map(({ code }) => code).sort()).toEqual(
      ['01', '02'],
    );
  });
});
