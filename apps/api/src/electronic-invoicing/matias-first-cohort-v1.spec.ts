import {
  computeExactPercentageTaxCents,
  createMatiasFirstCohortDryRunReport,
  mapMatiasFirstCohortDryRun,
  MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
} from '../../scripts/matias-first-cohort-v1';

describe('MATIAS first-cohort experimental dry-run mapper', () => {
  const candidate = mapMatiasFirstCohortDryRun(
    MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
  );

  it('maps only the experimental type-7 fixture', () => {
    expect(candidate.type_document_id).toBe(7);
    expect(candidate.operation_type_id).toBe(1);
    expect(candidate.resolution_number).toBe('SYNTHETIC_NOT_ISSUABLE');
  });

  it('uses the same type for resolution and invoice', () => {
    const mismatched = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      resolution: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.resolution,
        documentTypeId: 1,
      },
    };
    expect(() => mapMatiasFirstCohortDryRun(mismatched)).toThrow();
  });

  it('rejects inactive, expired, and out-of-range resolution fixtures', () => {
    const inactive = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      resolution: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.resolution,
        active: false,
      },
    };
    const expired = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      resolution: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.resolution,
        validThrough: '2026-12-07',
      },
    };
    const outOfRange = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      resolution: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.resolution,
        rangeThrough: 0,
      },
    };
    expect(() => mapMatiasFirstCohortDryRun(inactive)).toThrow();
    expect(() => mapMatiasFirstCohortDryRun(expired)).toThrow();
    expect(() => mapMatiasFirstCohortDryRun(outOfRange)).toThrow();
  });

  it('computes tax exactly in integer cents', () => {
    expect(computeExactPercentageTaxCents(1000n, '19.00')).toBe(190n);
    expect(() => computeExactPercentageTaxCents(1003n, '19.00')).toThrow();
    expect(() => computeExactPercentageTaxCents(1000n, '19.01')).toThrow();
  });

  it('keeps serialized totals and payment consistent', () => {
    expect(candidate.lines).toHaveLength(1);
    expect(candidate.lines[0].invoiced_quantity).toBe('1');
    expect(candidate.lines[0].price_amount).toBe('10.00');
    expect(candidate.lines[0].line_extension_amount).toBe('10.00');
    expect(candidate.lines[0].tax_totals[0].tax_amount).toBe(1.9);
    expect(candidate.legal_monetary_totals.payable_amount).toBe(11.9);
    expect(candidate.payments[0].value_paid).toBe('11.90');
  });

  it('omits customer and attachments and disables email', () => {
    expect(candidate).not.toHaveProperty('customer');
    expect(candidate).not.toHaveProperty('attachments');
    expect(candidate.send_email).toBe(0);
  });

  it('uses stable event identity and creates a reproducible hash', () => {
    const first = createMatiasFirstCohortDryRunReport();
    const second = createMatiasFirstCohortDryRunReport();
    expect(first.payload.uuid).toBe(second.payload.uuid);
    expect(first.payloadSha256).toBe(second.payloadSha256);
    const changedIdentity = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      identity: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.identity,
        eventId: 'synthetic-matias-cohort-correction-v1',
      },
    };
    const changed = mapMatiasFirstCohortDryRun(changedIdentity);
    expect(changed.uuid).not.toBe(candidate.uuid);
  });

  it('rejects non-synthetic identifiers and unknown input fields', () => {
    const realIdentity = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      identity: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.identity,
        tenantId: 'tenant-12345',
      },
    };
    const unknown = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      customer: { company_name: 'canary' },
    };
    expect(() => mapMatiasFirstCohortDryRun(realIdentity)).toThrow();
    expect(() => mapMatiasFirstCohortDryRun(unknown)).toThrow();

    const realLookingResolution = {
      ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
      resolution: {
        ...MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE.resolution,
        authorizationNumber: 'not-a-synthetic-placeholder',
      },
    };
    expect(() => mapMatiasFirstCohortDryRun(realLookingResolution)).toThrow();
  });

  it('keeps the dry-run disconnected from an emission transport', () => {
    const report = createMatiasFirstCohortDryRunReport();
    expect(report.emissionRequestsSent).toBe(0);
    expect(report.maxEmissionRequestsForFutureSeparatelyAuthorizedRun).toBe(1);
    expect(report.futureEndpoint).toMatch(/not implemented/);
    expect(report.payload.send_email).toBe(0);
  });
});
