import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

export async function GET(request: NextRequest) {
  const auth = await getAuthenticatedUser(request);
  if (!auth) {
    return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
  }

  try {
    const search = request.nextUrl.searchParams.get('search') ?? '';
    const query = new URLSearchParams({ search });
    const data = await backendFetch(
      `/electronic-invoicing/catalogs/unit-of-measure?${query.toString()}`,
      { method: 'GET' },
      auth.token,
    );
    const response = privateNoStore(NextResponse.json(data));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    const response = privateNoStore(jsonError(error));
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }
}
