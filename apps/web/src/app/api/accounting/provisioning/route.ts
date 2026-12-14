import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

export async function POST(request: NextRequest) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;

    if (auth.user.rol !== 'ADMIN') {
      return privateNoStore(
        NextResponse.json({ message: 'Se requiere rol ADMIN' }, { status: 403 }),
        sessionResponse,
      );
    }

    const data = await backendFetch(
      `/accounting/provisioning/${encodeURIComponent(auth.user.tenantId)}`,
      { method: 'POST' },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data), sessionResponse);
  } catch (error) {
    return privateNoStore(jsonError(error), sessionResponse);
  }
}
