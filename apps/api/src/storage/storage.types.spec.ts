import { createHash } from 'node:crypto';
import {
  assertStorageObjectSha256,
  calculateStorageObjectSha256,
  getStorageObjectIntegrityStatus,
  StorageObjectIntegrityError,
} from './storage.types';

describe('storage content integrity', () => {
  it('detects same-length content corruption when a checksum was recorded', () => {
    const original = Buffer.from('ORIGINAL');
    const corrupted = Buffer.from('TAMPERED');

    expect(corrupted.length).toBe(original.length);
    expect(() =>
      assertStorageObjectSha256(
        corrupted,
        createHash('sha256').update(original).digest('hex'),
      ),
    ).toThrow(StorageObjectIntegrityError);
  });

  it('computes a canonical lowercase SHA-256 for exact stored bytes', () => {
    const body = Buffer.from('PDF bytes');

    expect(calculateStorageObjectSha256(body)).toBe(
      createHash('sha256').update(body).digest('hex'),
    );
    expect(getStorageObjectIntegrityStatus(null)).toBe('UNVERIFIED');
    expect(
      getStorageObjectIntegrityStatus(calculateStorageObjectSha256(body)),
    ).toBe('CHECKSUM_RECORDED');
    expect(() => assertStorageObjectSha256(body, null)).not.toThrow();
  });
});
