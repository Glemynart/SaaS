import {
  ElectronicInvoicePaymentTermsApiError,
  getPreIssueElectronicInvoicePaymentTerms,
  recordPreIssueElectronicInvoicePaymentTerms,
} from './electronic-invoice-payment-terms-api';

const response = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  }) as unknown as Response;

describe('electronic invoice payment terms API client', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads the authenticated pre-issue capture without caching and supports cancellation', async () => {
    const controller = new AbortController();
    fetchMock.mockResolvedValue(response(null));

    await expect(
      getPreIssueElectronicInvoicePaymentTerms('invoice/one', controller.signal),
    ).resolves.toBeNull();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice%2Fone/payment-declaration/pre-issue',
      { method: 'GET', cache: 'no-store', signal: controller.signal },
    );
  });

  it('posts the declaration to the same-origin pre-issue endpoint', async () => {
    const body = {
      paymentForm: 'CONTADO',
      paymentMeans: 'CASH',
      expectedRevision: 0,
      idempotencyKey: '70f0a77f-2237-4a11-8a9c-0c8eac539903',
      attestsTermsAtSale: true,
    } as const;
    const recorded = {
      id: 'declaration-a',
      billingInvoiceId: 'invoice-a',
      revision: 1,
      paymentForm: 'CONTADO',
      paymentDueDate: null,
      paymentMeans: 'CASH',
      otherPaymentMeansDescription: null,
      technicalPaymentMeansCode: null,
      source: 'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS',
      captureStage: 'BEFORE_BILLING_ISSUE',
      legalReference: 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
      technicalReferenceVersion: 'FEV_1.9',
      attestedTermsAtSale: true,
      actorType: 'HUMAN',
      declaredAt: '2026-12-07T12:00:00.000Z',
      capturedAt: '2026-12-07T12:00:00.000Z',
      idempotentReplay: false,
    };
    fetchMock.mockResolvedValue(response(recorded));

    await expect(recordPreIssueElectronicInvoicePaymentTerms('invoice-a', body)).resolves.toEqual(
      recorded,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/electronic-invoicing/invoices/invoice-a/payment-declaration/pre-issue',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(body),
      },
    );
  });

  it('surfaces safe API failures and rejects malformed success payloads', async () => {
    fetchMock.mockResolvedValueOnce(response({ message: 'Revision conflict' }, 409));
    await expect(getPreIssueElectronicInvoicePaymentTerms('invoice-a')).rejects.toEqual(
      expect.objectContaining({
        name: 'ElectronicInvoicePaymentTermsApiError',
        message: 'Revision conflict',
        status: 409,
      }),
    );

    fetchMock.mockResolvedValueOnce(response({ unexpected: true }));
    await expect(getPreIssueElectronicInvoicePaymentTerms('invoice-a')).rejects.toBeInstanceOf(
      ElectronicInvoicePaymentTermsApiError,
    );
  });
});
