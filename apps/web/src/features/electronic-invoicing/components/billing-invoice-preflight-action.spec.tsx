import { renderToStaticMarkup } from 'react-dom/server';
import { BillingInvoicePreflightSummary } from './billing-invoice-preflight-action';
import type { ElectronicInvoicePreflightResult } from '../services/electronic-invoicing-api';

const advisoryResult: ElectronicInvoicePreflightResult = {
  evaluation: 'BLOCKED',
  source: { invoiceId: 'invoice-a', commercialStatus: 'ISSUED', tenantScoped: true },
  commercial: { status: 'ELIGIBLE', blockers: [] },
  accounting: { status: 'BLOCKED', blockers: ['LEDGER_VOUCHER_MISSING'] },
  fiscal: { status: 'NO_CONFLICTS', conflicts: [] },
  pendingFiscalConditions: ['DIAN_TAX_RULES_NOT_APPROVED'],
  pendingOperationalConditions: ['MATIAS_CONTRACT_AND_SANDBOX_NOT_VERIFIED'],
  finalIssuanceAuthorization: 'NOT_AUTHORIZED',
  consistency: 'ADVISORY_READ_ONLY_RECHECK_REQUIRED_BEFORE_ISSUANCE',
  businessSideEffects: 'NONE',
};

describe('billing invoice preflight summary', () => {
  it('explains blockers and pending conditions without implying issuance is authorized', () => {
    const html = renderToStaticMarkup(<BillingInvoicePreflightSummary result={advisoryResult} />);

    expect(html).toContain('No se encontró el comprobante contable de emisión.');
    expect(html).toContain('Falta aprobar las reglas tributarias aplicables.');
    expect(html).toContain('Falta validar el contrato y sandbox del proveedor.');
    expect(html).toContain('no autoriza la emisión');
    expect(html).toContain('no contacta al proveedor fiscal');
  });

  it('keeps a local pass explicitly advisory while unresolved conditions remain', () => {
    const html = renderToStaticMarkup(
      <BillingInvoicePreflightSummary
        result={{
          ...advisoryResult,
          evaluation: 'LOCAL_CHECKS_PASSED',
          accounting: { status: 'COHERENT', blockers: [] },
        }}
      />,
    );

    expect(html).toContain('Las verificaciones locales no detectaron bloqueos conocidos.');
    expect(html).toContain('Pendiente de validación');
    expect(html).toContain('no autoriza la emisión');
  });
});
