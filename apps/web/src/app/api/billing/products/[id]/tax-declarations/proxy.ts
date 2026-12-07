import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { invalidJsonBodyResponse, privateNoStore } from '@/lib/private-response';
import { InvalidJsonBodyError, serializeJsonBody } from '@/lib/request-body';

export const isTaxRouteUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function proxyTaxDeclarationRequest(
  request: NextRequest,
  method: 'GET' | 'POST',
  path: string,
  includeBody = false,
) {
  const auth = await getAuthenticatedUser(request);
  if (!auth)
    return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
  try {
    const serializedBody = includeBody ? await serializeJsonBody(request) : undefined;
    const data = await backendFetch(
      path,
      {
        method,
        ...(serializedBody === undefined
          ? {}
          : { body: serializedBody, headers: { 'Content-Type': 'application/json' } }),
      },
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
