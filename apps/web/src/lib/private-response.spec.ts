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

  it('copies session cookies while keeping the response private', () => {
    const sessionResponse = NextResponse.json({ ok: true });
    sessionResponse.cookies.set('session', 'synthetic-session', {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });

    const response = invalidJsonBodyResponse(sessionResponse);

    expect(response.cookies.get('session')).toMatchObject({
      value: 'synthetic-session',
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });
});
