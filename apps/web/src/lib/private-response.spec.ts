import { NextResponse } from 'next/server';
import { invalidJsonBodyResponse, privateNoStore } from './private-response';

describe('private response helpers', () => {
  it('marks a response private and non-cacheable', () => {
    const response = privateNoStore(NextResponse.json({ ok: true }));

    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('returns a private 400 for malformed JSON bodies', async () => {
    const response = invalidJsonBodyResponse();

    expect(response.status).toBe(400);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    await expect(response.json()).resolves.toEqual({
      message: 'El cuerpo de la solicitud debe ser JSON válido',
    });
  });
});
