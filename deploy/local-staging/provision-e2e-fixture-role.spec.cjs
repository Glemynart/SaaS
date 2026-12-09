const assert = require('node:assert/strict');
const { test } = require('node:test');
const { hasExactFixtureColumnPrivileges } = require('./provision-e2e-fixture-role.cjs');

const expected = [
  ['users', 'id', 'SELECT'],
  ['tax_authority_evidence', 'id', 'SELECT'],
  ['tax_authority_designations', 'id', 'SELECT'],
  ['tax_capability_grants', 'id', 'SELECT'],
  ['users', 'rol', 'UPDATE'],
].map(([table_name, column_name, privilege_type]) => ({
  table_schema: 'public',
  table_name,
  column_name,
  privilege_type,
  is_grantable: false,
}));

test('accepts only explicit fixture column ACLs, independent of table-level INSERT grants', () => {
  assert.equal(hasExactFixtureColumnPrivileges(expected), true);
});

test('rejects missing, duplicate, grantable, or out-of-scope column ACLs', () => {
  assert.equal(hasExactFixtureColumnPrivileges(expected.slice(1)), false);
  assert.equal(hasExactFixtureColumnPrivileges([...expected, expected[0]]), false);
  assert.equal(
    hasExactFixtureColumnPrivileges(
      expected.map((privilege, index) =>
        index === 0 ? { ...privilege, is_grantable: true } : privilege,
      ),
    ),
    false,
  );
  assert.equal(
    hasExactFixtureColumnPrivileges([
      ...expected.slice(1),
      { ...expected[0], column_name: 'passwordHash' },
    ]),
    false,
  );
});
