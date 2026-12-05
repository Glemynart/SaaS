import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { invalidJsonBodyResponse, privateNoStore } from '@/lib/private-response';
import { InvalidJsonBodyError, serializeJsonBody } from '@/lib/request-body';

async function proxy(
  request: NextRequest,
  method: 'GET' | 'POST',
  path: string,
  body?: () => Promise<string>,
) {
  const auth = await getAuthenticatedUser(request);
  if (!auth)
    return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
  try {
    const serializedBody = body ? await body() : undefined;
    const data = await backendFetch(
      path,
      {
        method,
        ...(serializedBody === undefined
          ? {}
          : {
              body: serializedBody,
              headers: { 'Content-Type': 'application/json' },
            }),
      },
      auth.token,
    );
    const response = privateNoStore(NextResponse.json(data));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) {
      return invalidJsonBodyResponse(auth.response);
    }
    const response = privateNoStore(jsonError(error));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return privateNoStore(
      NextResponse.json({ message: 'Producto no encontrado.' }, { status: 400 }),
    );
  }
  return proxy(request, 'GET', `/billing/products/${encodeURIComponent(id)}/tax-declarations`);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return privateNoStore(
      NextResponse.json({ message: 'Producto no encontrado.' }, { status: 400 }),
    );
  }
  return proxy(
    request,
    'POST',
    `/billing/products/${encodeURIComponent(id)}/tax-declarations`,
    () => serializeJsonBody(request),
  );
}
