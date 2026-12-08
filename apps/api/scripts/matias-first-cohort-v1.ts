import { createHash } from 'node:crypto';
import { deriveMatiasSandboxUuid } from '../src/electronic-invoicing/provider/matias-sandbox-electronic-invoice.provider';

/** One non-issuable, test-only MATIAS payload candidate. Never register as an application mapper. */
export const MATIAS_FIRST_COHORT_CANDIDATE_VERSION =
  'matias-sandbox-first-cohort-v1-experimental';

const FIXTURE_MARKER = 'SYNTHETIC_NOT_ISSUABLE';
const MONEY_PATTERN = /^(0|[1-9]\d*)\.\d{2}$/;

type Identity = Readonly<{
  tenantId: string;
  invoiceId: string;
  eventId: string;
  idempotencyKey: string;
}>;

export type MatiasFirstCohortDryRunInput = Readonly<{
  assessmentDate: string;
  identity: Identity;
  resolution: Readonly<{
    origin: 'SYNTHETIC_DRY_RUN_ONLY';
    documentTypeId: number;
    active: boolean;
    validFrom: string;
    validThrough: string;
    rangeFrom: number;
    rangeThrough: number;
    number: number;
    authorizationNumber: string;
    prefix: string;
  }>;
}>;

export const MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE: MatiasFirstCohortDryRunInput =
  {
    assessmentDate: '2026-12-08',
    identity: {
      tenantId: 'synthetic-matias-cohort-tenant-v1',
      invoiceId: 'synthetic-matias-cohort-invoice-v1',
      eventId: 'synthetic-matias-cohort-issue-v1',
      idempotencyKey: 'synthetic-matias-cohort-key-v1',
    },
    resolution: {
      origin: 'SYNTHETIC_DRY_RUN_ONLY',
      documentTypeId: 7,
      active: true,
      validFrom: '2026-01-01',
      validThrough: '2027-12-31',
      rangeFrom: 1,
      rangeThrough: 99,
      number: 1,
      authorizationNumber: FIXTURE_MARKER,
      prefix: 'SYNTHETIC',
    },
  };

/** Parse an exact non-negative amount with two decimal places into cents. */
export function parseExactCents(value: string): bigint {
  if (!MONEY_PATTERN.test(value)) {
    throw new Error('Amount must be a non-negative decimal with two places.');
  }
  const [whole, fraction] = value.split('.');
  return BigInt(whole) * 100n + BigInt(fraction);
}

/** Compute percentage tax without floating point and reject sub-cent results. */
export function computeExactPercentageTaxCents(
  taxableCents: bigint,
  percent: string,
): bigint {
  const percentCents = parseExactCents(percent);
  if (taxableCents < 0n || percentCents > 10_000n) {
    throw new Error('Tax inputs are outside the experimental fixture limits.');
  }
  const numerator = taxableCents * percentCents;
  if (numerator % 10_000n !== 0n) {
    throw new Error('Tax result contains a fractional cent.');
  }
  return numerator / 10_000n;
}

export function mapMatiasFirstCohortDryRun(input: unknown) {
  const root = asRecord(input, 'input');
  exactKeys(root, ['assessmentDate', 'identity', 'resolution'], 'input');
  const assessmentDate = requiredDate(root.assessmentDate, 'assessmentDate');

  const identity = asRecord(root.identity, 'identity');
  exactKeys(
    identity,
    ['tenantId', 'invoiceId', 'eventId', 'idempotencyKey'],
    'identity',
  );
  for (const field of ['tenantId', 'invoiceId', 'eventId', 'idempotencyKey']) {
    requiredIdentifier(identity[field], `identity.${field}`);
  }

  const resolution = asRecord(root.resolution, 'resolution');
  exactKeys(
    resolution,
    [
      'origin',
      'documentTypeId',
      'active',
      'validFrom',
      'validThrough',
      'rangeFrom',
      'rangeThrough',
      'number',
      'authorizationNumber',
      'prefix',
    ],
    'resolution',
  );
  if (
    resolution.origin !== 'SYNTHETIC_DRY_RUN_ONLY' ||
    resolution.documentTypeId !== 7 ||
    resolution.active !== true ||
    resolution.authorizationNumber !== FIXTURE_MARKER ||
    resolution.prefix !== 'SYNTHETIC'
  ) {
    throw new Error(
      'Resolution must be the fixed non-issuable type-7 fixture.',
    );
  }
  const validFrom = requiredDate(resolution.validFrom, 'resolution.validFrom');
  const validThrough = requiredDate(
    resolution.validThrough,
    'resolution.validThrough',
  );
  if (
    validFrom > validThrough ||
    assessmentDate < validFrom ||
    assessmentDate > validThrough
  ) {
    throw new Error('Synthetic resolution is not valid on assessment date.');
  }
  const rangeFrom = positiveSafeInteger(
    resolution.rangeFrom,
    'resolution.rangeFrom',
  );
  const rangeThrough = positiveSafeInteger(
    resolution.rangeThrough,
    'resolution.rangeThrough',
  );
  const number = positiveSafeInteger(resolution.number, 'resolution.number');
  if (rangeThrough < rangeFrom || number < rangeFrom || number > rangeThrough) {
    throw new Error(
      'Synthetic invoice number is outside the resolution range.',
    );
  }

  // These values are a single official sample-shaped test case, not business defaults.
  const quantity = '1';
  const unitPrice = '10.00';
  const taxPercent = '19.00';
  const taxableCents = parseExactCents(unitPrice);
  const taxCents = computeExactPercentageTaxCents(taxableCents, taxPercent);
  const totalCents = taxableCents + taxCents;
  const amount = formatCents(taxableCents);
  const total = formatCents(totalCents);
  const taxAmountNumber = exactJsonNumber(taxCents);
  const taxableAmountNumber = exactJsonNumber(taxableCents);
  const totalNumber = exactJsonNumber(totalCents);

  const stableUuid = deriveMatiasSandboxUuid(identity as Identity);
  return {
    resolution_number: FIXTURE_MARKER,
    prefix: 'SYNTHETIC',
    document_number: String(number),
    send_email: 0,
    operation_type_id: 1,
    type_document_id: 7,
    uuid: stableUuid,
    payments: [
      {
        payment_method_id: 1,
        means_payment_id: 10,
        value_paid: total,
      },
    ],
    lines: [
      {
        invoiced_quantity: quantity,
        quantity_units_id: '1093',
        line_extension_amount: amount,
        free_of_charge_indicator: false,
        description: 'Producto sintético; solo preparación local',
        code: 'SYNTHETIC-ITEM-001',
        type_item_identifications_id: '4',
        reference_price_id: '1',
        price_amount: unitPrice,
        base_quantity: quantity,
        tax_totals: [
          {
            tax_id: '1',
            tax_amount: taxAmountNumber,
            taxable_amount: taxableAmountNumber,
            percent: 19,
          },
        ],
      },
    ],
    legal_monetary_totals: {
      line_extension_amount: amount,
      tax_exclusive_amount: amount,
      tax_inclusive_amount: total,
      payable_amount: totalNumber,
    },
    tax_totals: [
      {
        tax_id: '1',
        tax_amount: taxAmountNumber,
        taxable_amount: taxableAmountNumber,
        percent: 19,
      },
    ],
  } as const;
}

export function createMatiasFirstCohortDryRunReport() {
  const payload = mapMatiasFirstCohortDryRun(
    MATIAS_FIRST_COHORT_DRY_RUN_FIXTURE,
  );
  const payloadJson = JSON.stringify(payload);
  const payloadSha256 = createHash('sha256')
    .update(payloadJson, 'utf8')
    .digest('hex');
  return {
    mode: 'DRY_RUN_ONLY',
    candidateVersion: MATIAS_FIRST_COHORT_CANDIDATE_VERSION,
    destination: 'https://sandbox-api.matias-api.com/api/ubl2.1',
    futureEndpoint: 'POST /invoice (not implemented in this harness)',
    companyScope:
      'Existing Developer Sandbox account own-company context; issuer authorization unconfirmed.',
    documentTypeId: 7,
    resolutionSource:
      'synthetic non-issuable placeholder; no account values included',
    currency: 'COP (currency_id omitted; documented provider default)',
    taxFixture:
      '19% / tax_id 1 copied only as an official sample fixture; no tax applicability inferred.',
    emailEnabled: false,
    attachments: 0,
    emissionRequestsSent: 0,
    maxEmissionRequestsForFutureSeparatelyAuthorizedRun: 1,
    payloadSha256,
    payload,
    limitations: [
      'This dry-run has no credential reader, HTTP client, POST path, retry, or evidence download.',
      'Synthetic resolution placeholders make this payload intentionally non-issuable.',
      'The experimental type-7 candidate is not an approved production mapping.',
      'Quota consumed by any future emission is not contractually known.',
    ],
  } as const;
}

function asRecord(value: unknown, field: string): Record<string, unknown> {
  const prototype: unknown =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.getPrototypeOf(value)
      : undefined;
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    (prototype !== Object.prototype && prototype !== null)
  ) {
    throw new Error(`${field} must be a plain object.`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  field: string,
) {
  const actual = Object.keys(value).sort();
  const allowed = [...expected].sort();
  if (
    actual.length !== allowed.length ||
    actual.some((key, index) => key !== allowed[index])
  ) {
    throw new Error(`${field} contains missing or unknown fields.`);
  }
}

function requiredIdentifier(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^synthetic-[A-Za-z0-9._:-]{1,111}$/.test(value)
  ) {
    throw new Error(`${field} is not a valid synthetic identifier.`);
  }
  return value;
}

function requiredDate(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`${field} must be an exact calendar date.`);
  }
  return value;
}

function positiveSafeInteger(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    throw new Error(`${field} must be a positive safe integer.`);
  }
  return value as number;
}

function formatCents(cents: bigint): string {
  if (cents < 0n) throw new Error('Negative amounts are not supported.');
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

function exactJsonNumber(cents: bigint): number {
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Amount exceeds the exact JSON numeric range.');
  }
  const value = Number(cents) / 100;
  if (!Number.isFinite(value) || value.toFixed(2) !== formatCents(cents)) {
    throw new Error(
      'Amount cannot be represented as an exact two-place JSON number.',
    );
  }
  return value;
}
