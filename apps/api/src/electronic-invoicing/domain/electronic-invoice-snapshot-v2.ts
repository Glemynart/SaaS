import { createHash } from 'node:crypto';
import type { ElectronicInvoicePartySnapshot } from './electronic-invoice';
import type { FiscalCatalogReferenceV2, FiscalDecimalV2 } from '@saas/types';

export type { FiscalCatalogReferenceV2, FiscalDecimalV2 } from '@saas/types';

export type ElectronicInvoiceEnvironmentV2 = 'HABILITACION' | 'PRODUCCION';

export interface FiscalTotalsV2 {
  readonly subtotal: FiscalDecimalV2;
  readonly taxes: FiscalDecimalV2;
  readonly total: FiscalDecimalV2;
}

export type FiscalTaxTreatmentV2 =
  | { readonly status: 'UNRESOLVED' }
  | {
      readonly status: 'MAPPED';
      readonly reference: FiscalCatalogReferenceV2;
    };

export type FiscalPaymentDeclarationV2 =
  | { readonly status: 'UNRESOLVED' }
  | {
      readonly status: 'DECLARED';
      readonly kind: 'CASH';
      readonly methods: readonly FiscalCatalogReferenceV2[];
    }
  | {
      readonly status: 'DECLARED';
      readonly kind: 'CREDIT';
      readonly dueDate: string;
    };

export interface ElectronicInvoiceSnapshotV2 {
  readonly version: 2;
  readonly environment: ElectronicInvoiceEnvironmentV2;
  readonly source: {
    readonly tenantId: string;
    readonly billingInvoiceId: string;
    readonly billingSnapshotHash: string;
    readonly totals: FiscalTotalsV2;
  };
  readonly fiscalIdentity: {
    readonly documentType: FiscalCatalogReferenceV2;
    readonly prefix: string;
    readonly number: string;
    readonly authorization: {
      readonly reference: string;
      readonly resolutionNumber: string;
      readonly rangeStart: string;
      readonly rangeEnd: string;
      readonly validFrom: string;
      readonly validTo: string;
    };
  };
  readonly issuedAt: {
    /** RFC 3339 instant with an explicit UTC offset. */
    readonly instant: string;
    /** Explicit IANA timezone; no process-local timezone default is used. */
    readonly timeZone: string;
  };
  readonly currency: {
    readonly reference: FiscalCatalogReferenceV2;
    readonly scale: number;
  };
  readonly issuer: ElectronicInvoicePartySnapshot;
  readonly buyer: ElectronicInvoicePartySnapshot;
  readonly lines: readonly {
    readonly sourceBillingLineId: string;
    readonly description: string;
    readonly unit: FiscalCatalogReferenceV2;
    readonly quantity: FiscalDecimalV2;
    readonly unitPrice: FiscalDecimalV2;
    readonly baseAmount: FiscalDecimalV2;
    readonly taxTreatment: FiscalTaxTreatmentV2;
    readonly taxComponents: readonly {
      readonly classification: FiscalCatalogReferenceV2;
      readonly base: FiscalDecimalV2;
      readonly rate: FiscalDecimalV2;
      readonly amount: FiscalDecimalV2;
    }[];
    readonly taxes: FiscalDecimalV2;
    readonly total: FiscalDecimalV2;
  }[];
  readonly totals: FiscalTotalsV2;
  /** A declaration at issuance; never evidence that money was actually paid. */
  readonly payment: FiscalPaymentDeclarationV2;
}

export interface SnapshotV2ValidationIssue {
  readonly path: string;
  readonly code:
    | 'REQUIRED'
    | 'INVALID_FORMAT'
    | 'INVALID_DECIMAL'
    | 'INVALID_DATE'
    | 'UNKNOWN_FIELD'
    | 'UNSUPPORTED_VERSION'
    | 'UNRESOLVED_TAX_CLASSIFICATION'
    | 'UNRESOLVED_PAYMENT_TERMS'
    | 'INCONSISTENT_TOTAL';
}

const MAX_DECIMAL_SCALE = 18;
const MAX_DECIMAL_DIGITS = 120;
const COEFFICIENT_PATTERN = /^(?:0|-?[1-9]\d*)$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const RFC3339_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class IncompleteElectronicInvoiceSnapshotV2Error extends Error {
  constructor(readonly issues: readonly SnapshotV2ValidationIssue[]) {
    super('El snapshot fiscal v2 no está completo.');
    this.name = 'IncompleteElectronicInvoiceSnapshotV2Error';
  }
}

/** Adds exact decimal values without converting them to binary floating point. */
export function addFiscalDecimalsV2(
  left: FiscalDecimalV2,
  right: FiscalDecimalV2,
): FiscalDecimalV2 {
  const parsedLeft = parseDecimal(left);
  const parsedRight = parseDecimal(right);
  if (!parsedLeft || !parsedRight) {
    throw new TypeError('Decimal fiscal v2 inválido.');
  }
  const scale = Math.max(parsedLeft.scale, parsedRight.scale);
  const coefficient =
    parsedLeft.coefficient * 10n ** BigInt(scale - parsedLeft.scale) +
    parsedRight.coefficient * 10n ** BigInt(scale - parsedRight.scale);
  const result = { coefficient: coefficient.toString(), scale };
  if (!parseDecimal(result)) throw new TypeError('Decimal fiscal v2 inválido.');
  return result;
}

export function areFiscalDecimalsEqualV2(
  left: FiscalDecimalV2,
  right: FiscalDecimalV2,
): boolean {
  const parsedLeft = parseDecimal(left);
  const parsedRight = parseDecimal(right);
  if (!parsedLeft || !parsedRight) return false;
  const scale = Math.max(parsedLeft.scale, parsedRight.scale);
  return (
    parsedLeft.coefficient * 10n ** BigInt(scale - parsedLeft.scale) ===
    parsedRight.coefficient * 10n ** BigInt(scale - parsedRight.scale)
  );
}

/**
 * Checks structure and exact total reconciliation only. It does not determine
 * tax law, rate arithmetic, catalog correctness, DIAN validity, or permission
 * to issue. Unresolved tax/payment semantics are reported as blocking issues.
 */
export function validateElectronicInvoiceSnapshotV2(
  input: unknown,
): SnapshotV2ValidationIssue[] {
  const issues: SnapshotV2ValidationIssue[] = [];
  const snapshot = objectAt(input, '', issues);
  if (!snapshot) return issues;
  exactKeys(
    snapshot,
    '',
    [
      'version',
      'environment',
      'source',
      'fiscalIdentity',
      'issuedAt',
      'currency',
      'issuer',
      'buyer',
      'lines',
      'totals',
      'payment',
    ],
    issues,
  );
  if (snapshot.version !== 2) {
    issues.push({
      path: 'version',
      code: 'UNSUPPORTED_VERSION',
    });
  }
  if (
    snapshot.environment !== 'HABILITACION' &&
    snapshot.environment !== 'PRODUCCION'
  ) {
    issues.push({ path: 'environment', code: 'INVALID_FORMAT' });
  }

  const source = objectAt(snapshot.source, 'source', issues);
  if (source) {
    exactKeys(
      source,
      'source',
      ['tenantId', 'billingInvoiceId', 'billingSnapshotHash', 'totals'],
      issues,
    );
    requiredString(source.tenantId, 'source.tenantId', issues);
    requiredString(source.billingInvoiceId, 'source.billingInvoiceId', issues);
    if (
      typeof source.billingSnapshotHash !== 'string' ||
      !HASH_PATTERN.test(source.billingSnapshotHash)
    ) {
      issues.push({
        path: 'source.billingSnapshotHash',
        code: 'INVALID_FORMAT',
      });
    }
  }

  const identity = objectAt(snapshot.fiscalIdentity, 'fiscalIdentity', issues);
  if (identity) {
    exactKeys(
      identity,
      'fiscalIdentity',
      ['documentType', 'prefix', 'number', 'authorization'],
      issues,
    );
    validateCatalogReference(
      identity.documentType,
      'fiscalIdentity.documentType',
      issues,
    );
    requiredString(identity.prefix, 'fiscalIdentity.prefix', issues);
    const number = positiveIntegerString(identity.number);
    if (!number) {
      issues.push({ path: 'fiscalIdentity.number', code: 'INVALID_FORMAT' });
    }
    const authorization = objectAt(
      identity.authorization,
      'fiscalIdentity.authorization',
      issues,
    );
    if (authorization) {
      const path = 'fiscalIdentity.authorization';
      exactKeys(
        authorization,
        path,
        [
          'reference',
          'resolutionNumber',
          'rangeStart',
          'rangeEnd',
          'validFrom',
          'validTo',
        ],
        issues,
      );
      requiredString(authorization.reference, `${path}.reference`, issues);
      requiredString(
        authorization.resolutionNumber,
        `${path}.resolutionNumber`,
        issues,
      );
      const start = positiveIntegerString(authorization.rangeStart);
      const end = positiveIntegerString(authorization.rangeEnd);
      if (!start)
        issues.push({ path: `${path}.rangeStart`, code: 'INVALID_FORMAT' });
      if (!end)
        issues.push({ path: `${path}.rangeEnd`, code: 'INVALID_FORMAT' });
      if (start && end && start > end) {
        issues.push({ path: `${path}.rangeEnd`, code: 'INVALID_FORMAT' });
      }
      if (number && start && end && (number < start || number > end)) {
        issues.push({ path: 'fiscalIdentity.number', code: 'INVALID_FORMAT' });
      }
      validateIsoDate(authorization.validFrom, `${path}.validFrom`, issues);
      validateIsoDate(authorization.validTo, `${path}.validTo`, issues);
      if (
        typeof authorization.validFrom === 'string' &&
        typeof authorization.validTo === 'string' &&
        authorization.validFrom > authorization.validTo
      ) {
        issues.push({ path: `${path}.validTo`, code: 'INVALID_DATE' });
      }
    }
  }

  const issuedAt = objectAt(snapshot.issuedAt, 'issuedAt', issues);
  if (issuedAt) {
    exactKeys(issuedAt, 'issuedAt', ['instant', 'timeZone'], issues);
    if (
      typeof issuedAt.instant !== 'string' ||
      !isValidRfc3339Instant(issuedAt.instant)
    ) {
      issues.push({ path: 'issuedAt.instant', code: 'INVALID_DATE' });
    }
    if (typeof issuedAt.timeZone !== 'string' || !issuedAt.timeZone.trim()) {
      issues.push({ path: 'issuedAt.timeZone', code: 'REQUIRED' });
    } else {
      try {
        new Intl.DateTimeFormat('en', { timeZone: issuedAt.timeZone });
      } catch {
        issues.push({ path: 'issuedAt.timeZone', code: 'INVALID_FORMAT' });
      }
    }
  }

  const currency = objectAt(snapshot.currency, 'currency', issues);
  if (currency) {
    exactKeys(currency, 'currency', ['reference', 'scale'], issues);
    validateCatalogReference(currency.reference, 'currency.reference', issues);
    if (
      !Number.isSafeInteger(currency.scale) ||
      (currency.scale as number) < 0 ||
      (currency.scale as number) > MAX_DECIMAL_SCALE
    ) {
      issues.push({ path: 'currency.scale', code: 'INVALID_FORMAT' });
    }
  }

  validateParty(snapshot.issuer, 'issuer', issues);
  validateParty(snapshot.buyer, 'buyer', issues);

  const lines = denseArrayAt(snapshot.lines, 'lines', issues);
  if (!lines?.length) {
    issues.push({ path: 'lines', code: 'REQUIRED' });
  }
  const lineSubtotals: FiscalDecimalV2[] = [];
  const lineTaxes: FiscalDecimalV2[] = [];
  const lineTotals: FiscalDecimalV2[] = [];
  lines?.forEach((rawLine, index) => {
    const path = `lines.${index}`;
    const line = objectAt(rawLine, path, issues);
    if (!line) return;
    exactKeys(
      line,
      path,
      [
        'sourceBillingLineId',
        'description',
        'unit',
        'quantity',
        'unitPrice',
        'baseAmount',
        'taxTreatment',
        'taxComponents',
        'taxes',
        'total',
      ],
      issues,
    );
    requiredString(
      line.sourceBillingLineId,
      `${path}.sourceBillingLineId`,
      issues,
    );
    requiredString(line.description, `${path}.description`, issues);
    validateCatalogReference(line.unit, `${path}.unit`, issues);
    const quantity = validateDecimal(line.quantity, `${path}.quantity`, issues);
    if (quantity && quantity.coefficient === 0n) {
      issues.push({ path: `${path}.quantity`, code: 'INVALID_DECIMAL' });
    }
    validateDecimal(line.unitPrice, `${path}.unitPrice`, issues);
    const base = validateCurrencyAmount(
      line.baseAmount,
      `${path}.baseAmount`,
      currency?.scale,
      issues,
    );
    const taxTotal = validateCurrencyAmount(
      line.taxes,
      `${path}.taxes`,
      currency?.scale,
      issues,
    );
    const total = validateCurrencyAmount(
      line.total,
      `${path}.total`,
      currency?.scale,
      issues,
    );

    const treatment = objectAt(
      line.taxTreatment,
      `${path}.taxTreatment`,
      issues,
    );
    if (treatment?.status === 'UNRESOLVED') {
      exactKeys(treatment, `${path}.taxTreatment`, ['status'], issues);
      issues.push({
        path: `${path}.taxTreatment`,
        code: 'UNRESOLVED_TAX_CLASSIFICATION',
      });
    } else if (treatment?.status === 'MAPPED') {
      exactKeys(
        treatment,
        `${path}.taxTreatment`,
        ['status', 'reference'],
        issues,
      );
      validateCatalogReference(
        treatment.reference,
        `${path}.taxTreatment.reference`,
        issues,
      );
    } else if (treatment) {
      issues.push({
        path: `${path}.taxTreatment.status`,
        code: 'INVALID_FORMAT',
      });
    }

    const components = denseArrayAt(
      line.taxComponents,
      `${path}.taxComponents`,
      issues,
    );
    const componentAmounts: FiscalDecimalV2[] = [];
    components?.forEach((rawComponent, componentIndex) => {
      const componentPath = `${path}.taxComponents.${componentIndex}`;
      const component = objectAt(rawComponent, componentPath, issues);
      if (!component) return;
      exactKeys(
        component,
        componentPath,
        ['classification', 'base', 'rate', 'amount'],
        issues,
      );
      validateCatalogReference(
        component.classification,
        `${componentPath}.classification`,
        issues,
      );
      validateCurrencyAmount(
        component.base,
        `${componentPath}.base`,
        currency?.scale,
        issues,
      );
      validateDecimal(component.rate, `${componentPath}.rate`, issues);
      const amount = validateCurrencyAmount(
        component.amount,
        `${componentPath}.amount`,
        currency?.scale,
        issues,
      );
      if (amount) componentAmounts.push(toFiscalDecimal(amount));
    });
    if (
      taxTotal &&
      !areFiscalDecimalsEqualV2(
        sumDecimals(componentAmounts),
        toFiscalDecimal(taxTotal),
      )
    ) {
      issues.push({ path: `${path}.taxes`, code: 'INCONSISTENT_TOTAL' });
    }
    if (base && taxTotal && total) {
      const calculatedTotal = addFiscalDecimalsV2(
        toFiscalDecimal(base),
        toFiscalDecimal(taxTotal),
      );
      if (!areFiscalDecimalsEqualV2(calculatedTotal, toFiscalDecimal(total))) {
        issues.push({ path: `${path}.total`, code: 'INCONSISTENT_TOTAL' });
      }
      lineSubtotals.push(toFiscalDecimal(base));
      lineTaxes.push(toFiscalDecimal(taxTotal));
      lineTotals.push(toFiscalDecimal(total));
    }
  });

  const totals = validateTotals(
    snapshot.totals,
    'totals',
    currency?.scale,
    issues,
  );
  const sourceTotals = source
    ? validateTotals(source.totals, 'source.totals', currency?.scale, issues)
    : null;
  if (totals) {
    if (
      !areFiscalDecimalsEqualV2(totals.subtotal, sumDecimals(lineSubtotals)) ||
      !areFiscalDecimalsEqualV2(totals.taxes, sumDecimals(lineTaxes)) ||
      !areFiscalDecimalsEqualV2(totals.total, sumDecimals(lineTotals)) ||
      !areFiscalDecimalsEqualV2(
        addFiscalDecimalsV2(totals.subtotal, totals.taxes),
        totals.total,
      )
    ) {
      issues.push({ path: 'totals', code: 'INCONSISTENT_TOTAL' });
    }
    if (
      sourceTotals &&
      (!areFiscalDecimalsEqualV2(totals.subtotal, sourceTotals.subtotal) ||
        !areFiscalDecimalsEqualV2(totals.taxes, sourceTotals.taxes) ||
        !areFiscalDecimalsEqualV2(totals.total, sourceTotals.total))
    ) {
      issues.push({ path: 'source.totals', code: 'INCONSISTENT_TOTAL' });
    }
  }

  validatePaymentDeclaration(snapshot.payment, issues);
  return issues;
}

/** Stable JSON for the same v2 facts. Object keys sort; array order is retained. */
export function serializeElectronicInvoiceSnapshotV2(input: unknown): string {
  const issues = validateElectronicInvoiceSnapshotV2(input);
  if (issues.length)
    throw new IncompleteElectronicInvoiceSnapshotV2Error(issues);
  return canonicalJson(input);
}

/** SHA-256 of the deterministic UTF-8 JSON; this does not authorize issuance. */
export function hashElectronicInvoiceSnapshotV2(input: unknown): string {
  return createHash('sha256')
    .update(serializeElectronicInvoiceSnapshotV2(input), 'utf8')
    .digest('hex');
}

function validateParty(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): void {
  const party = objectAt(value, path, issues);
  if (!party) return;
  exactKeys(
    party,
    path,
    [
      'legalName',
      'documentType',
      'documentNumber',
      'verificationDigit',
      'address',
      'municipalityCode',
      'email',
      'phone',
      'taxResponsibilities',
    ],
    issues,
    ['legalName', 'documentType', 'documentNumber'],
  );
  requiredString(party.legalName, `${path}.legalName`, issues);
  requiredString(party.documentType, `${path}.documentType`, issues);
  requiredString(party.documentNumber, `${path}.documentNumber`, issues);
  for (const key of [
    'verificationDigit',
    'address',
    'municipalityCode',
    'email',
    'phone',
  ]) {
    if (party[key] !== undefined && typeof party[key] !== 'string') {
      issues.push({ path: `${path}.${key}`, code: 'INVALID_FORMAT' });
    }
  }
  if (party.taxResponsibilities !== undefined) {
    const responsibilities = denseArrayAt(
      party.taxResponsibilities,
      `${path}.taxResponsibilities`,
      issues,
    );
    if (responsibilities?.some((value) => typeof value !== 'string')) {
      issues.push({
        path: `${path}.taxResponsibilities`,
        code: 'INVALID_FORMAT',
      });
    }
  }
}

function validateTotals(
  value: unknown,
  path: string,
  currencyScale: unknown,
  issues: SnapshotV2ValidationIssue[],
): FiscalTotalsV2 | null {
  const totals = objectAt(value, path, issues);
  if (!totals) return null;
  exactKeys(totals, path, ['subtotal', 'taxes', 'total'], issues);
  const subtotal = validateCurrencyAmount(
    totals.subtotal,
    `${path}.subtotal`,
    currencyScale,
    issues,
  );
  const taxes = validateCurrencyAmount(
    totals.taxes,
    `${path}.taxes`,
    currencyScale,
    issues,
  );
  const total = validateCurrencyAmount(
    totals.total,
    `${path}.total`,
    currencyScale,
    issues,
  );
  if (!subtotal || !taxes || !total) return null;
  return {
    subtotal: toFiscalDecimal(subtotal),
    taxes: toFiscalDecimal(taxes),
    total: toFiscalDecimal(total),
  };
}

function validatePaymentDeclaration(
  value: unknown,
  issues: SnapshotV2ValidationIssue[],
): void {
  const payment = objectAt(value, 'payment', issues);
  if (!payment) return;
  if (payment.status === 'UNRESOLVED') {
    exactKeys(payment, 'payment', ['status'], issues);
    issues.push({ path: 'payment', code: 'UNRESOLVED_PAYMENT_TERMS' });
    return;
  }
  if (payment.status !== 'DECLARED') {
    issues.push({ path: 'payment.status', code: 'INVALID_FORMAT' });
    return;
  }
  if (payment.kind === 'CASH') {
    exactKeys(payment, 'payment', ['status', 'kind', 'methods'], issues);
    const methods = denseArrayAt(payment.methods, 'payment.methods', issues);
    if (!methods?.length) {
      issues.push({ path: 'payment.methods', code: 'REQUIRED' });
    } else {
      methods.forEach((method, index) =>
        validateCatalogReference(method, `payment.methods.${index}`, issues),
      );
    }
    return;
  }
  if (payment.kind === 'CREDIT') {
    exactKeys(payment, 'payment', ['status', 'kind', 'dueDate'], issues);
    validateIsoDate(payment.dueDate, 'payment.dueDate', issues);
    return;
  }
  issues.push({ path: 'payment.kind', code: 'INVALID_FORMAT' });
}

function validateCatalogReference(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): void {
  const reference = objectAt(value, path, issues);
  if (!reference) return;
  exactKeys(
    reference,
    path,
    [
      'source',
      'catalogId',
      'catalogVersion',
      'code',
      'label',
      'validFrom',
      'validTo',
    ],
    issues,
    ['source', 'catalogId', 'catalogVersion', 'code', 'label', 'validFrom'],
  );
  for (const key of [
    'source',
    'catalogId',
    'catalogVersion',
    'code',
    'label',
  ]) {
    requiredString(reference[key], `${path}.${key}`, issues);
  }
  validateIsoDate(reference.validFrom, `${path}.validFrom`, issues);
  if (reference.validTo !== undefined) {
    validateIsoDate(reference.validTo, `${path}.validTo`, issues);
    if (
      typeof reference.validFrom === 'string' &&
      typeof reference.validTo === 'string' &&
      reference.validTo < reference.validFrom
    ) {
      issues.push({ path: `${path}.validTo`, code: 'INVALID_DATE' });
    }
  }
}

function validateCurrencyAmount(
  value: unknown,
  path: string,
  currencyScale: unknown,
  issues: SnapshotV2ValidationIssue[],
): ParsedDecimal | null {
  const parsed = validateDecimal(value, path, issues);
  if (
    parsed &&
    Number.isSafeInteger(currencyScale) &&
    parsed.scale !== currencyScale
  ) {
    issues.push({ path: `${path}.scale`, code: 'INVALID_DECIMAL' });
    return null;
  }
  return parsed;
}

function validateDecimal(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): ParsedDecimal | null {
  const parsed = parseDecimal(value);
  if (!parsed) issues.push({ path, code: 'INVALID_DECIMAL' });
  return parsed;
}

interface ParsedDecimal {
  readonly coefficient: bigint;
  readonly scale: number;
}

function parseDecimal(value: unknown): ParsedDecimal | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  if (
    typeof value.coefficient !== 'string' ||
    !COEFFICIENT_PATTERN.test(value.coefficient) ||
    value.coefficient.length > MAX_DECIMAL_DIGITS ||
    !Number.isSafeInteger(value.scale) ||
    (value.scale as number) < 0 ||
    (value.scale as number) > MAX_DECIMAL_SCALE
  ) {
    return null;
  }
  return {
    coefficient: BigInt(value.coefficient),
    scale: value.scale as number,
  };
}

function toFiscalDecimal(value: ParsedDecimal): FiscalDecimalV2 {
  return { coefficient: value.coefficient.toString(), scale: value.scale };
}

function sumDecimals(values: readonly FiscalDecimalV2[]): FiscalDecimalV2 {
  return values.reduce<FiscalDecimalV2>(
    (sum, value) => addFiscalDecimalsV2(sum, value),
    { coefficient: '0', scale: values[0]?.scale ?? 0 },
  );
}

function validateIsoDate(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): void {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    issues.push({ path, code: 'INVALID_DATE' });
    return;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    issues.push({ path, code: 'INVALID_DATE' });
  }
}

function isValidRfc3339Instant(value: string): boolean {
  if (!RFC3339_WITH_OFFSET.test(value) || Number.isNaN(Date.parse(value))) {
    return false;
  }
  const match = value.match(
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](\d{2}):(\d{2}))$/,
  );
  if (!match) return false;
  const [, date, hour, minute, second, offsetHour, offsetMinute] = match;
  const issues: SnapshotV2ValidationIssue[] = [];
  validateIsoDate(date, 'instant', issues);
  return (
    issues.length === 0 &&
    Number(hour) <= 23 &&
    Number(minute) <= 59 &&
    Number(second) <= 59 &&
    (offsetHour === undefined || Number(offsetHour) <= 23) &&
    (offsetMinute === undefined || Number(offsetMinute) <= 59)
  );
}

function positiveIntegerString(value: unknown): bigint | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,39}$/.test(value)) {
    return null;
  }
  return BigInt(value);
}

function requiredString(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): void {
  if (typeof value !== 'string' || !value.trim()) {
    issues.push({ path, code: 'REQUIRED' });
  }
}

function objectAt(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): Record<string, unknown> | null {
  if (!isRecord(value)) {
    issues.push({ path, code: 'INVALID_FORMAT' });
    return null;
  }
  return value;
}

function denseArrayAt(
  value: unknown,
  path: string,
  issues: SnapshotV2ValidationIssue[],
): unknown[] | null {
  if (!Array.isArray(value)) {
    issues.push({ path, code: 'INVALID_FORMAT' });
    return null;
  }
  for (let index = 0; index < value.length; index += 1) {
    if (!Object.prototype.hasOwnProperty.call(value, index)) {
      issues.push({ path: `${path}.${index}`, code: 'INVALID_FORMAT' });
    }
  }
  for (const key of Object.keys(value)) {
    if (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= value.length) {
      issues.push({ path: `${path}.${key}`, code: 'UNKNOWN_FIELD' });
    }
  }
  return value as unknown[];
}

function exactKeys(
  object: Record<string, unknown>,
  path: string,
  allowedKeys: readonly string[],
  issues: SnapshotV2ValidationIssue[],
  requiredKeys: readonly string[] = allowedKeys,
): void {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) {
      issues.push({
        path: path ? `${path}.${key}` : key,
        code: 'UNKNOWN_FIELD',
      });
    }
  }
  for (const key of requiredKeys) {
    if (!(key in object)) {
      issues.push({
        path: path ? `${path}.${key}` : key,
        code: 'REQUIRED',
      });
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  ) {
    return Reflect.ownKeys(value).every((key) => {
      if (typeof key !== 'string') return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return Boolean(descriptor?.enumerable && 'value' in descriptor);
    });
  }
  return false;
}

function canonicalJson(value: unknown, ancestors = new Set<object>()): string {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new TypeError(
        'El JSON fiscal v2 solo admite números enteros seguros.',
      );
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (ancestors.has(value))
      throw new TypeError('El JSON fiscal v2 es cíclico.');
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, index)) {
        throw new TypeError('El JSON fiscal v2 no admite arreglos dispersos.');
      }
    }
    ancestors.add(value);
    const result = `[${Array.from({ length: value.length }, (_, index) =>
      canonicalJson(value[index], ancestors),
    ).join(',')}]`;
    ancestors.delete(value);
    return result;
  }
  if (!isRecord(value)) {
    throw new TypeError('El JSON fiscal v2 contiene un valor no serializable.');
  }
  if (ancestors.has(value))
    throw new TypeError('El JSON fiscal v2 es cíclico.');
  ancestors.add(value);
  const result = `{${Object.keys(value)
    .sort()
    .map((key) => {
      const child = value[key];
      if (child === undefined) {
        throw new TypeError(
          'El JSON fiscal v2 no admite propiedades undefined.',
        );
      }
      return `${JSON.stringify(key)}:${canonicalJson(child, ancestors)}`;
    })
    .join(',')}}`;
  ancestors.delete(value);
  return result;
}
