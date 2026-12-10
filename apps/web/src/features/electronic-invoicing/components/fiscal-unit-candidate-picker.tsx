'use client';

import { useState } from 'react';
import type { FiscalUnitCandidateV2 } from '@saas/types';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFiscalUnitCandidates } from '../hooks/use-fiscal-unit-candidates';

interface FiscalUnitCandidatePickerProps {
  readonly value: string | null;
  readonly selectedCandidate?: FiscalUnitCandidateV2 | null;
  readonly onChange: (code: string | null, candidate: FiscalUnitCandidateV2 | null) => void;
  readonly label?: string;
}

export function FiscalUnitCandidatePicker({
  value,
  selectedCandidate,
  onChange,
  label = 'Unidad fiscal candidata DIAN',
}: FiscalUnitCandidatePickerProps) {
  const [search, setSearch] = useState('');
  const query = useFiscalUnitCandidates(search);
  const candidates = query.data?.candidates ?? [];
  const current =
    candidates.find((candidate) => candidate.code === value) ??
    (selectedCandidate?.code === value ? selectedCandidate : null);

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar por código o descripción"
        aria-label={`Buscar ${label.toLocaleLowerCase('es-CO')}`}
      />
      {value && (
        <p role="status" className="text-xs text-muted-foreground">
          Unidad fiscal candidata seleccionada:{' '}
          <strong>
            {value} — {current?.label ?? 'descripción no disponible'}
          </strong>
          .
        </p>
      )}
      {query.isFetching && <p className="text-xs text-muted-foreground">Buscando referencias…</p>}
      {query.isError && (
        <p role="alert" className="text-xs text-destructive">
          No se pudo cargar el catálogo de unidades.
        </p>
      )}
      {search.trim() && !query.isFetching && !query.isError && candidates.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No hay candidatos unívocos para la búsqueda.
        </p>
      )}
      {(candidates.length > 0 || value !== null) && (
        <select
          aria-label={label}
          value={value ?? ''}
          onChange={(event) => {
            const code = event.target.value || null;
            onChange(code, candidates.find((candidate) => candidate.code === code) ?? null);
          }}
          className="h-10 w-full rounded-md border px-3 text-sm"
        >
          <option value="">Sin seleccionar</option>
          {value && !candidates.some((candidate) => candidate.code === value) && (
            <option value={value}>
              {value} — {current?.label ?? 'referencia guardada'}
            </option>
          )}
          {candidates.map((candidate) => (
            <option key={`${candidate.code}:${candidate.sourceCell}`} value={candidate.code}>
              {candidate.code} — {candidate.label}
            </option>
          ))}
        </select>
      )}
      {query.data?.ambiguousCodes.length ? (
        <p role="status" className="text-xs text-warning">
          Se omitieron códigos con varias filas fuente: {query.data.ambiguousCodes.join(', ')}.
        </p>
      ) : null}
      {query.data?.truncated && (
        <p className="text-xs text-muted-foreground">
          Hay más resultados; refine la búsqueda para mostrar una lista acotada.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Referencia candidata de la Caja de Herramientas DIAN. La vigencia individual no está
        verificada; seleccionar una unidad no habilita transmisión ni certifica cumplimiento.
      </p>
    </div>
  );
}
