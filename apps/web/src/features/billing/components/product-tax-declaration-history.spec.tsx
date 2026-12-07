import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProductTaxDeclaration } from '../services/product-tax-declarations-api';
import { ProductTaxDeclarationHistory } from './product-tax-declaration-history';

const declaration: ProductTaxDeclaration = {
  id: 'proposal-a',
  version: 2,
  status: 'PENDING_REVIEW',
  contentHash: 'a'.repeat(64),
  declaredEffectiveFrom: '2026-01-01',
  declaredEffectiveTo: '2026-12-31',
  createdAt: '2026-12-04T10:00:00.000Z',
  components: [
    {
      position: 0,
      componentKind: 'TAX_REFERENCE',
      referenceSystem: 'DIAN',
      referenceCode: '01',
      referenceLabelSnapshot: 'IVA',
      sourceLabel: 'Caja DIAN FEV',
      sourceVersion: '1.9',
      sourceReference: 'https://example.test/catalog?edition=2026&row=01',
      declaredRate: '0.0000',
    },
  ],
};

describe('ProductTaxDeclarationHistory', () => {
  it('shows declared validity and the complete source provenance after reload', () => {
    const html = renderToStaticMarkup(
      createElement(ProductTaxDeclarationHistory, { declarations: [declaration] }),
    );

    expect(html).toContain('Vigencia declarada');
    expect(html).toContain('2026-01-01');
    expect(html).toContain('2026-12-31');
    expect(html).toContain('Caja DIAN FEV');
    expect(html).toContain('Versión de fuente: 1.9');
    expect(html).toContain('https://example.test/catalog?edition=2026&amp;row=01');
    expect(html).toContain('tarifa declarada 0.0000%');
  });

  it('renders the registration timestamp in a timezone-stable UTC format', () => {
    const html = renderToStaticMarkup(
      createElement(ProductTaxDeclarationHistory, {
        declarations: [{ ...declaration, createdAt: '2026-12-04T02:00:00.000Z' }],
      }),
    );

    expect(html).toContain('Registrada: 2026-12-04 02:00:00 UTC');
    expect(html).toContain('dateTime="2026-12-04T02:00:00.000Z"');
  });

  it('renders user-supplied references as escaped text, not executable markup', () => {
    const html = renderToStaticMarkup(
      createElement(ProductTaxDeclarationHistory, {
        declarations: [
          {
            ...declaration,
            components: [
              {
                ...declaration.components[0],
                sourceReference: '<img src=x onerror=alert(1)>',
              },
            ],
          },
        ],
      }),
    );

    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });
});
