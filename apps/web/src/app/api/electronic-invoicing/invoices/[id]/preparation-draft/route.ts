import { NextRequest, NextResponse } from 'next/server';
import { BackendError, backendFetch, getAuthenticatedUser, jsonError } from '@/lib/server-api';
import { privateNoStore } from '@/lib/private-response';

const invoiceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
const e2eConflictDiagnosticCodes = new Map<string, string>([
  [
    'La factura requiere revisión comercial o fiscal antes de guardar el borrador.',
    'DRAFT_ELIGIBILITY_CONFLICT',
  ],
  [
    'La preparación fiscal cambió durante la solicitud; vuelva a consultar antes de reintentar.',
    'PERSIST_SERIALIZATION_CONFLICT',
  ],
  [
    'La solicitud concurrente no dejó un borrador recuperable; vuelva a consultar antes de repetirla.',
    'UNIQUE_RACE_WITHOUT_CURRENT',
  ],
  [
    'La preparación fiscal cambió durante la recuperación concurrente; vuelva a consultar antes de reintentar.',
    'RECOVERY_SERIALIZATION_CONFLICT',
  ],
  [
    'El puntero de preparación no coincide con un borrador tenant-scoped; requiere conciliación.',
    'CURRENT_POINTER_MISMATCH',
  ],
  [
    'Existe un borrador persistido sin historial de ciclo de vida; requiere conciliación antes de crear otro.',
    'UNMANAGED_DRAFT_EXISTS',
  ],
  [
    'El documento fiscal existente requiere conciliación; no se sustituirá ni reabrirá automáticamente.',
    'EXISTING_DRAFT_REQUIRES_REVIEW',
  ],
  [
    'La fuente comercial difiere del snapshot persistido; el borrador no se sobrescribirá.',
    'BILLING_SNAPSHOT_MISMATCH',
  ],
  [
    'El contexto fiscal de preparación cambió; el borrador existente no se actualizará automáticamente.',
    'PREPARATION_CONTEXT_MISMATCH',
  ],
  [
    'Las líneas congeladas del borrador persistido no coinciden con la factura; requiere conciliación.',
    'DRAFT_LINE_SNAPSHOT_MISMATCH',
  ],
  ['La moneda del borrador debe estar resuelta antes de persistirlo.', 'CURRENCY_UNRESOLVED'],
  [
    'La línea no conserva todos los importes comerciales necesarios para guardarse sin inferencias.',
    'COMMERCIAL_LINE_AMOUNTS_INCOMPLETE',
  ],
  ['No se puede guardar un borrador fiscal sin líneas comerciales.', 'NO_COMMERCIAL_LINES'],
  [
    'Los totales congelados de la factura interna no son consistentes.',
    'COMMERCIAL_TOTALS_INCONSISTENT',
  ],
]);

function addE2EPersistConflictDiagnostic(response: NextResponse, error: unknown): NextResponse {
  if (
    process.env.CI !== 'true' ||
    process.env.E2E_DIAGNOSTICS !== 'true' ||
    !(error instanceof BackendError) ||
    error.status !== 409
  ) {
    return response;
  }

  const code = e2eConflictDiagnosticCodes.get(error.message) ?? 'UNMAPPED_409';
  response.headers.set('X-Dusema-E2E-Conflict-Code', code);
  return response;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;

    const { id } = await params;
    const environments = request.nextUrl.searchParams.getAll('environment');
    const environment = environments.length === 1 ? environments[0] : null;
    if (!invoiceIdPattern.test(id)) {
      return privateNoStore(
        NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
        sessionResponse,
      );
    }
    if (environment !== 'HABILITACION' && environment !== 'PRODUCCION') {
      return privateNoStore(
        NextResponse.json(
          { message: 'Seleccione un ambiente de preparación válido.' },
          { status: 400 },
        ),
        sessionResponse,
      );
    }

    const data = await backendFetch(
      `/electronic-invoicing/invoices/${encodeURIComponent(id)}/preparation-draft?environment=${environment}`,
      { method: 'GET' },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data), sessionResponse);
  } catch (error) {
    return privateNoStore(jsonError(error), sessionResponse);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let sessionResponse: NextResponse | undefined;
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth) {
      return privateNoStore(NextResponse.json({ message: 'No autenticado' }, { status: 401 }));
    }
    sessionResponse = auth.response;

    const { id } = await params;
    const environments = request.nextUrl.searchParams.getAll('environment');
    const environment = environments.length === 1 ? environments[0] : null;
    if (!invoiceIdPattern.test(id)) {
      return privateNoStore(
        NextResponse.json({ message: 'Identificador de factura inválido.' }, { status: 400 }),
        sessionResponse,
      );
    }
    if (environment !== 'HABILITACION' && environment !== 'PRODUCCION') {
      return privateNoStore(
        NextResponse.json(
          { message: 'Seleccione un ambiente de preparación válido.' },
          { status: 400 },
        ),
        sessionResponse,
      );
    }

    const data = await backendFetch(
      `/electronic-invoicing/invoices/${encodeURIComponent(id)}/preparation-draft?environment=${environment}`,
      { method: 'POST' },
      auth.token,
    );
    return privateNoStore(NextResponse.json(data), sessionResponse);
  } catch (error) {
    return privateNoStore(
      addE2EPersistConflictDiagnostic(jsonError(error), error),
      sessionResponse,
    );
  }
}
