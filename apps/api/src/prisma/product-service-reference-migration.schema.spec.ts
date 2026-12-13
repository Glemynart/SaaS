import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
  resolve(
    process.cwd(),
    'prisma/migrations/20261212160000_product_service_fiscal_reference_snapshots/migration.sql',
  ),
  'utf8',
);

type SqlBoolean = boolean | null;

function sqlAnd(...values: SqlBoolean[]): SqlBoolean {
  if (values.includes(false)) return false;
  return values.every((value) => value === true) ? true : null;
}

function sqlOr(...values: SqlBoolean[]): SqlBoolean {
  if (values.includes(true)) return true;
  return values.every((value) => value === false) ? false : null;
}

describe('product service reference snapshot migration', () => {
  it('turns an invalid provenance tuple that evaluates to SQL UNKNOWN into FALSE', () => {
    // JSON snapshot + NULL source + non-NULL timestamp makes the middle
    // disjunct UNKNOWN, while the other two are FALSE. PostgreSQL CHECK accepts
    // UNKNOWN, so the complete expression must coalesce it to FALSE.
    const legacyTuple = sqlAnd(false, true, false);
    const productDefaultTuple = sqlAnd(true, null, true);
    const notSelectedTuple = sqlAnd(false, null, true);
    const rawCheckResult = sqlOr(
      legacyTuple,
      productDefaultTuple,
      notSelectedTuple,
    );
    expect(rawCheckResult).toBeNull();
    expect(rawCheckResult ?? false).toBe(false);

    const constraintStart = migration.indexOf(
      'CONSTRAINT "invoice_items_product_service_reference_provenance_check"',
    );
    const constraintEnd = migration.indexOf(
      'CONSTRAINT "invoice_items_product_service_reference_snapshot_check"',
      constraintStart,
    );
    const provenanceConstraint = migration.slice(
      constraintStart,
      constraintEnd,
    );
    expect(provenanceConstraint).toMatch(
      /CHECK\s*\(\s*COALESCE\(\([\s\S]*\),\s*FALSE\)\s*\)/,
    );
  });
});
