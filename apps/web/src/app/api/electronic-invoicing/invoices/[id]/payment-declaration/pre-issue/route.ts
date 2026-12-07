import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

const invoiceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;
    const { id } = await params;
    if (!invoiceIdPattern.test(id)) {
      return privateNoStore(
        NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
        sessionResponse,
      );
    }

    const data = await backendFetch<{ declaration: unknown }>(
      `/electronic-invoicing/invoices/${encodeURIComponent(id)}/payment-declaration/pre-issue`,
      { method: 'GET', cache: 'no-store' },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data.declaration), sessionResponse);
  } catch (error) {
    return privateNoStore(jsonError(error), sessionResponse);
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;
    const { id } = await params;
    if (!invoiceIdPattern.test(id)) {
      return privateNoStore(
        NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
        sessionResponse,
      );
    }

    const body = await request.text();
    const data = await backendFetch(
      `/electronic-invoicing/invoices/${encodeURIComponent(id)}/payment-declaration/pre-issue`,
      { method: 'POST', body, headers: { 'Content-Type': 'application/json' } },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data), sessionResponse);
  } catch (error) {
    return privateNoStore(jsonError(error), sessionResponse);
  }
}
