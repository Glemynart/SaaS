import {
  electronicInvoiceConfigurationQueryKey,
  recentElectronicInvoiceTransmissionsQueryKey,
} from './use-electronic-invoicing';

describe('electronic invoicing admin query identity', () => {
  const alpha = { tenantId: 'tenant-alpha', userId: 'admin-a' };
  const beta = { tenantId: 'tenant-beta', userId: 'admin-b' };

  it('keeps configuration and transmission caches distinct by tenant and user', () => {
    expect(electronicInvoiceConfigurationQueryKey(alpha)).not.toEqual(
      electronicInvoiceConfigurationQueryKey(beta),
    );
    expect(recentElectronicInvoiceTransmissionsQueryKey(alpha)).not.toEqual(
      recentElectronicInvoiceTransmissionsQueryKey(beta),
    );
  });

  it('uses an unverified cache namespace until identity is confirmed', () => {
    expect(electronicInvoiceConfigurationQueryKey()).toEqual([
      'electronic-invoicing',
      'configuration',
      '__unverified__',
      '__unverified__',
    ]);
    expect(recentElectronicInvoiceTransmissionsQueryKey()).toEqual([
      'electronic-invoicing',
      'transmissions',
      '__unverified__',
      '__unverified__',
    ]);
  });
});
