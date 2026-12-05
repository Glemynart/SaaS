import { NextRequest, NextResponse } from 'next/server';
import { privateNoStore } from '@/lib/private-response';
import { isTaxRouteUuid, proxyTaxDeclarationRequest } from '../proxy';

type RouteContext = { params: Promise<{ id: string; segments: string[] }> };

function invalidRoute() {
  return privateNoStore(
    NextResponse.json({ message: 'Ruta de autoridad tributaria no válida.' }, { status: 400 }),
  );
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { id, segments } = await params;
  if (!isTaxRouteUuid(id)) return invalidRoute();
  if (segments.length !== 1 || segments[0] !== 'access') return invalidRoute();
  return proxyTaxDeclarationRequest(
    request,
    'GET',
    `/billing/products/${encodeURIComponent(id)}/tax-declarations/access`,
  );
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const { id, segments } = await params;
  if (!isTaxRouteUuid(id)) return invalidRoute();

  if (segments.length === 2 && isTaxRouteUuid(segments[0]) && segments[1] === 'decisions') {
    return proxyTaxDeclarationRequest(
      request,
      'POST',
      `/billing/products/${encodeURIComponent(id)}/tax-declarations/${encodeURIComponent(segments[0])}/decisions`,
      true,
    );
  }

  if (
    segments.length === 4 &&
    isTaxRouteUuid(segments[0]) &&
    segments[1] === 'decisions' &&
    isTaxRouteUuid(segments[2]) &&
    ['revoke', 'supersede'].includes(segments[3])
  ) {
    return proxyTaxDeclarationRequest(
      request,
      'POST',
      `/billing/products/${encodeURIComponent(id)}/tax-declarations/${encodeURIComponent(segments[0])}/decisions/${encodeURIComponent(segments[2])}/${segments[3]}`,
      true,
    );
  }

  return invalidRoute();
}
