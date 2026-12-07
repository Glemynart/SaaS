import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { invalidJsonBodyResponse, privateNoStore } from '@/lib/private-response';
import { InvalidJsonBodyError, serializeJsonBody } from '@/lib/request-body';

type RouteContext = { params: Promise<{ segments: string[] }> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function proxy(request: NextRequest, method: 'GET' | 'POST', path: string, withBody = false) {
  const auth = await getAuthenticatedUser(request);
  if (!auth)
    return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
  try {
    const body = withBody ? await serializeJsonBody(request) : undefined;
    const result = await backendFetch(
      path,
      {
        method,
        ...(body === undefined ? {} : { body, headers: { 'Content-Type': 'application/json' } }),
      },
      auth.token,
    );
    const response = privateNoStore(NextResponse.json(result));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) return invalidJsonBodyResponse(auth.response);
    const response = privateNoStore(jsonError(error));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { segments } = await params;
  if (segments.length === 1 && ['capabilities', 'applicability-evidence'].includes(segments[0])) {
    return proxy(request, 'GET', `/billing/tax-authority/${segments[0]}`);
  }
  return privateNoStore(
    NextResponse.json({ message: 'Ruta de autoridad tributaria no válida.' }, { status: 400 }),
  );
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const { segments } = await params;
  if (segments.length === 1 && segments[0] === 'delegations') {
    return proxy(request, 'POST', '/billing/tax-authority/delegations', true);
  }
  if (
    segments.length === 3 &&
    segments[0] === 'delegations' &&
    uuid.test(segments[1]) &&
    segments[2] === 'revoke'
  ) {
    return proxy(
      request,
      'POST',
      `/billing/tax-authority/delegations/${encodeURIComponent(segments[1])}/revoke`,
      true,
    );
  }
  return privateNoStore(
    NextResponse.json({ message: 'Ruta de autoridad tributaria no válida.' }, { status: 400 }),
  );
}
