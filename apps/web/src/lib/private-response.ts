import { NextResponse } from 'next/server';
import type { NextResponse as NextResponseType } from 'next/server';

export function privateNoStore<T extends NextResponseType>(
  response: T,
  sessionResponse?: NextResponseType | null,
): T {
  response.headers.set('Cache-Control', 'private, no-store');
  sessionResponse?.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

export function invalidJsonBodyResponse(sessionResponse?: NextResponseType | null) {
  return privateNoStore(
    NextResponse.json(
      { message: 'El cuerpo de la solicitud debe ser JSON válido' },
      { status: 400 },
    ),
    sessionResponse,
  );
}
