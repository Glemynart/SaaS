import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

const invoiceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;
    const { id } = await params;
    const environments = request.nextUrl.searchParams.getAll('environment');
    const environment = environments.length === 1 ? environments[0] : null;
    if (!invoiceIdPattern.test(id)) {
      return privateNoStore(
        NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
        sessionResponse,
      );
    }
    if (environment !== 'HABILITACION' && environment !== 'PRODUCCION') {
      return privateNoStore(
        NextResponse.json({ message: 'Seleccione un ambiente válido.' }, { status: 400 }),
        sessionResponse,
      );
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return privateNoStore(
        NextResponse.json({ message: 'Solicitud inválida.' }, { status: 400 }),
        sessionResponse,
      );
    }

    const data = await backendFetch(
      `/electronic-invoicing/invoices/${encodeURIComponent(id)}/preparation-draft/replace?environment=${environment}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data), sessionResponse);
  } catch (error) {
    return privateNoStore(jsonError(error), sessionResponse);
  }
}
