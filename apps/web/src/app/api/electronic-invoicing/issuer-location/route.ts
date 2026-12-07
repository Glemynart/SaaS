import { NextRequest, NextResponse } from 'next/server';
import { backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { message: 'No autenticado' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
    const data = await backendFetch(
      '/electronic-invoicing/issuer-location',
      { method: 'GET' },
      auth.token,
    );
    const response = NextResponse.json(data, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return NextResponse.json(
        { message: 'No autenticado' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }
    const body = await request.json();
    const data = await backendFetch(
      '/electronic-invoicing/issuer-location',
      { method: 'PUT', body: JSON.stringify(body) },
      auth.token,
    );
    const response = NextResponse.json(data, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
    auth.response.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
