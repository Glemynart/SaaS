'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Loader2, RefreshCw, Save } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useMunicipios } from '@/features/sedes/hooks/use-municipios';
import {
  useIssuerFiscalLocation,
  useUpdateIssuerFiscalLocation,
} from '../hooks/use-electronic-invoicing';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'No fue posible completar la solicitud.';
}

export function canSaveIssuerFiscalLocation(input: {
  hasIdentity: boolean;
  isAdmin: boolean;
  hasLocationData: boolean;
  isFetching: boolean;
  isError: boolean;
  municipalitiesLoading: boolean;
  municipalitiesError: boolean;
  direccion: string;
  municipioId: string;
  motivo: string;
  updatePending: boolean;
}): boolean {
  return Boolean(
    input.hasIdentity &&
    input.isAdmin &&
    input.hasLocationData &&
    !input.isFetching &&
    !input.isError &&
    !input.municipalitiesLoading &&
    !input.municipalitiesError &&
    input.direccion.trim().length > 0 &&
    input.direccion.trim().length <= 500 &&
    input.municipioId &&
    input.motivo.trim().length >= 8 &&
    input.motivo.trim().length <= 500 &&
    !input.updatePending,
  );
}

export function IssuerFiscalLocationForm() {
  const location = useIssuerFiscalLocation();
  const municipalities = useMunicipios();
  const update = useUpdateIssuerFiscalLocation(
    location.identity ?? { tenantId: '__unverified__', userId: '__unverified__' },
  );
  const [direccion, setDireccion] = useState('');
  const [municipioId, setMunicipioId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!location.data) return;
    setDireccion(location.data.ubicacionFiscal?.direccion ?? '');
    setMunicipioId(location.data.ubicacionFiscal?.municipioId ?? '');
  }, [location.data]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccess('');
    if (!location.identity) return;
    update.mutate(
      { direccion: direccion.trim(), municipioId, motivo: motivo.trim() },
      {
        onSuccess: (result) => {
          setMotivo('');
          setSuccess(
            result.changed
              ? 'Ubicación fiscal guardada y auditada.'
              : 'La ubicación fiscal ya estaba actualizada; no se creó otro evento de auditoría.',
          );
        },
      },
    );
  }

  const hasLocationData = Boolean(location.data);
  const canSave = canSaveIssuerFiscalLocation({
    hasIdentity: Boolean(location.identity),
    isAdmin: location.isAdmin,
    hasLocationData,
    isFetching: location.isFetching,
    isError: location.isError,
    municipalitiesLoading: municipalities.isLoading,
    municipalitiesError: municipalities.isError,
    direccion,
    municipioId,
    motivo,
    updatePending: update.isPending,
  });

  if (!location.isLoading && !location.isAdmin) return null;

  return (
    <section className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <div>
        <h2 className="text-sm font-semibold">Ubicación fiscal del emisor</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Se conserva aparte de la dirección general de la empresa y se usa como dato candidato para
          la preparación fiscal. El catálogo DANE local es una referencia técnica, no una
          confirmación del RUT.
        </p>
      </div>

      {location.isLoading ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" />
          Verificando la empresa y cargando su ubicación fiscal…
        </div>
      ) : !location.identity ? (
        <Alert className="mt-4" variant="destructive">
          <AlertTriangle className="mr-2 inline size-4" />
          No se pudo confirmar la sesión y la empresa activa. Recarga la pantalla antes de editar.
          <Button
            type="button"
            className="ml-3"
            variant="outline"
            size="sm"
            onClick={() => window.location.reload()}
          >
            Recargar
          </Button>
        </Alert>
      ) : location.isError && !hasLocationData ? (
        <Alert className="mt-4" variant="destructive">
          <AlertTriangle className="mr-2 inline size-4" />
          {errorMessage(location.error)}
          <Button
            type="button"
            className="ml-3"
            variant="outline"
            size="sm"
            onClick={() => void location.refetch()}
            disabled={location.isFetching}
          >
            {location.isFetching ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 size-4" />
            )}
            Reintentar
          </Button>
        </Alert>
      ) : (
        <>
          {location.isError && (
            <Alert className="mt-3" variant="destructive">
              No se pudo actualizar el estado del servidor; conserva los datos cargados y vuelve a
              intentar antes de guardar.
            </Alert>
          )}
          {municipalities.isError && (
            <Alert className="mt-3" variant="destructive">
              No se pudo cargar el catálogo de municipios. La ubicación no se puede guardar sin una
              referencia vigente.
            </Alert>
          )}
          {update.error && (
            <Alert className="mt-3" variant="destructive">
              {errorMessage(update.error)}
            </Alert>
          )}
          {success && (
            <Alert className="mt-3" variant="success">
              {success}
            </Alert>
          )}

          <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={save}>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="issuer-fiscal-address">Dirección fiscal</Label>
              <Input
                id="issuer-fiscal-address"
                autoComplete="street-address"
                value={direccion}
                onChange={(event) => setDireccion(event.target.value)}
                maxLength={500}
                required
                disabled={!hasLocationData || location.isFetching || update.isPending}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="issuer-fiscal-municipality">Municipio fiscal</Label>
              <Select
                id="issuer-fiscal-municipality"
                value={municipioId}
                onChange={(event) => setMunicipioId(event.target.value)}
                required
                disabled={
                  !hasLocationData ||
                  municipalities.isLoading ||
                  municipalities.isError ||
                  location.isFetching ||
                  update.isPending
                }
              >
                <option value="">
                  {municipalities.isLoading ? 'Cargando municipios…' : 'Selecciona un municipio'}
                </option>
                {municipalities.data?.map((municipality) => (
                  <option key={municipality.id} value={municipality.id}>
                    {municipality.nombre} — {municipality.departamento}
                  </option>
                ))}
              </Select>
              {location.data?.ubicacionFiscal && (
                <p className="text-xs text-muted-foreground">
                  Referencia guardada: código {location.data.ubicacionFiscal.municipioCodigo} · DANE{' '}
                  {location.data.ubicacionFiscal.catalogVersion}
                </p>
              )}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="issuer-fiscal-location-reason">
                Motivo de actualización de ubicación fiscal
              </Label>
              <Input
                id="issuer-fiscal-location-reason"
                value={motivo}
                onChange={(event) => setMotivo(event.target.value)}
                minLength={8}
                maxLength={500}
                required
                disabled={!hasLocationData || location.isFetching || update.isPending}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={!canSave}>
                {update.isPending ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Save className="mr-2 size-4" />
                )}
                {update.isPending ? 'Guardando…' : 'Guardar ubicación fiscal'}
              </Button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
