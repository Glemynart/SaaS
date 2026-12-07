import { BadRequestException } from '@nestjs/common';
import { ElectronicInvoiceUnitCatalogController } from './electronic-invoice-unit-catalog.controller';

describe('ElectronicInvoiceUnitCatalogController', () => {
  const controller = new ElectronicInvoiceUnitCatalogController();

  it('returns source candidates for an authenticated tenant request', () => {
    const result = controller.findUnitCandidates('94');

    expect(result.candidates[0]).toMatchObject({
      code: '94',
      catalogId: 'DIAN_FE_UNIT_OF_MEASURE',
      validFrom: null,
    });
  });

  it('rejects excessively broad queries', () => {
    expect(() => controller.findUnitCandidates('a'.repeat(101))).toThrow(
      BadRequestException,
    );
  });
});
