import { NextResponse } from 'next/server';
import type { NextResponse as NextResponseType } from 'next/server';

export function privateNoStore<T extends NextResponseType>(response: T): T {
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export function invalidJsonBodyResponse() {
  return privateNoStore(
    NextResponse.json(
      { message: 'El cuerpo de la solicitud debe ser JSON válido' },
      { status: 400 },
    ),
  );
}
