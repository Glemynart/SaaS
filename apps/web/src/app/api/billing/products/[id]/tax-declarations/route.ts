import { NextRequest, NextResponse } from 'next/server';
import { privateNoStore } from '@/lib/private-response';
import { isTaxRouteUuid, proxyTaxDeclarationRequest as proxy } from './proxy';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isTaxRouteUuid(id)) {
    return privateNoStore(
      NextResponse.json({ message: 'Producto no encontrado.' }, { status: 400 }),
    );
  }
  return proxy(request, 'GET', `/billing/products/${encodeURIComponent(id)}/tax-declarations`);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isTaxRouteUuid(id)) {
    return privateNoStore(
      NextResponse.json({ message: 'Producto no encontrado.' }, { status: 400 }),
    );
  }
  return proxy(
    request,
    'POST',
    `/billing/products/${encodeURIComponent(id)}/tax-declarations`,
    true,
  );
}
