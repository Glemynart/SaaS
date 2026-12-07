import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { invalidJsonBodyResponse, privateNoStore } from '@/lib/private-response';
import { InvalidJsonBodyError, serializeJsonBody } from '@/lib/request-body';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.test(id)) {
    return privateNoStore(
      NextResponse.json({ message: 'Línea de factura no encontrada.' }, { status: 400 }),
    );
  }
  const auth = await getAuthenticatedUser(request);
  if (!auth)
    return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
  try {
    const body = await serializeJsonBody(request);
    const data = await backendFetch(
      `/electronic-invoicing/lines/${encodeURIComponent(id)}/tax-treatment-snapshot`,
      { method: 'POST', body, headers: { 'Content-Type': 'application/json' } },
      auth.token,
    );
    const response = privateNoStore(NextResponse.json(data));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) return invalidJsonBodyResponse(auth.response);
    const response = privateNoStore(jsonError(error));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }
}
