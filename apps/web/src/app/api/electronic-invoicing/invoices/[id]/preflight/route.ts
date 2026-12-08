import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

function copyAuthCookies(response: NextResponse, authResponse?: NextResponse) {
  authResponse?.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let authResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    authResponse = auth.response;

    const { id } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      return privateNoStore(
        copyAuthCookies(
          NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
          authResponse,
        ),
      );
    }

    const data = await backendFetch(
      '/electronic-invoicing/invoices/' + encodeURIComponent(id) + '/preflight',
      { method: 'GET', cache: 'no-store' },
      auth.token,
    );
    return privateNoStore(copyAuthCookies(NextResponse.json(data), authResponse));
  } catch (error) {
    return privateNoStore(copyAuthCookies(jsonError(error), authResponse));
  }
}
