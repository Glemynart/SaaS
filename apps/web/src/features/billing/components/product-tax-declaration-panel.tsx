'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getUserFacingError } from '@/lib/error-message';
import {
  useCreateProductTaxDeclaration,
  useProductTaxDeclarations,
  type ProductTaxDeclarationIdentity,
} from '../hooks/use-product-tax-declarations';
import type {
  ProductTaxComponentKind,
  ProductTaxReferenceSystem,
} from '../services/product-tax-declarations-api';

type DraftComponent = {
  componentKind: ProductTaxComponentKind | '';
  referenceSystem: ProductTaxReferenceSystem | '';
  referenceCode: string;
  referenceLabelSnapshot: string;
  sourceLabel: string;
  sourceVersion: string;
  sourceReference: string;
  declaredRate: string;
};

function blankComponent(): DraftComponent {
  return {
    componentKind: '',
    referenceSystem: '',
    referenceCode: '',
    referenceLabelSnapshot: '',
    sourceLabel: '',
    sourceVersion: '',
    sourceReference: '',
    declaredRate: '',
  };
}

function hasValidDeclaredRate(value: string): boolean {
  if (!value.trim()) return true;
  if (!/^\d+(?:\.\d{1,4})?$/.test(value.trim())) return false;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 100;
}

export function ProductTaxDeclarationPanel({
  productServiceId,
  identity,
}: {
  productServiceId: string;
  identity: ProductTaxDeclarationIdentity;
}) {
  const [expanded, setExpanded] = useState(false);
  const [declaredEffectiveFrom, setDeclaredEffectiveFrom] = useState('');
  const [declaredEffectiveTo, setDeclaredEffectiveTo] = useState('');
  const [components, setComponents] = useState<DraftComponent[]>([blankComponent()]);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [savedVersion, setSavedVersion] = useState<number | null>(null);
  const declarations = useProductTaxDeclarations(productServiceId, expanded);
  const createDeclaration = useCreateProductTaxDeclaration(identity);
  const pending = createDeclaration.isPending;
  const componentsReady = components.every(
    (component) =>
      component.componentKind !== '' &&
      component.referenceSystem !== '' &&
      Boolean(component.referenceCode.trim()) &&
      Boolean(component.referenceLabelSnapshot.trim()) &&
      Boolean(component.sourceLabel.trim()) &&
      hasValidDeclaredRate(component.declaredRate),
  );
  const datesReady =
    !declaredEffectiveFrom || !declaredEffectiveTo || declaredEffectiveFrom <= declaredEffectiveTo;
  const canSubmit = components.length > 0 && componentsReady && datesReady && !pending;

  const updateComponent = <K extends keyof DraftComponent>(
    index: number,
    field: K,
    value: DraftComponent[K],
  ) => {
    setComponents((current) =>
      current.map((component, itemIndex) =>
        itemIndex === index ? { ...component, [field]: value } : component,
      ),
    );
    setIdempotencyKey(null);
    createDeclaration.reset();
  };

  const resetDraft = () => {
    setDeclaredEffectiveFrom('');
    setDeclaredEffectiveTo('');
    setComponents([blankComponent()]);
    setIdempotencyKey(null);
    createDeclaration.reset();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    const key = idempotencyKey ?? globalThis.crypto.randomUUID();
    setIdempotencyKey(key);
    setSavedVersion(null);
    createDeclaration.mutate(
      {
        productServiceId,
        input: {
          idempotencyKey: key,
          declaredEffectiveFrom: declaredEffectiveFrom || null,
          declaredEffectiveTo: declaredEffectiveTo || null,
          components: components.map((component) => ({
            componentKind: component.componentKind as ProductTaxComponentKind,
            referenceSystem: component.referenceSystem as ProductTaxReferenceSystem,
            referenceCode: component.referenceCode.trim(),
            referenceLabelSnapshot: component.referenceLabelSnapshot.trim(),
            sourceLabel: component.sourceLabel.trim(),
            sourceVersion: component.sourceVersion.trim() || null,
            sourceReference: component.sourceReference.trim() || null,
            declaredRate: component.declaredRate.trim() ? Number(component.declaredRate) : null,
          })),
        },
      },
      {
        onSuccess: (result) => {
          setSavedVersion(result.version);
          resetDraft();
        },
      },
    );
  };

  return (
    <section
      className="mt-3 max-w-3xl rounded-lg border p-3"
      aria-label="Declaraciones tributarias propuestas"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Declaraciones tributarias propuestas</p>
          <p className="text-xs text-muted-foreground">
            Son datos pendientes de revisión; no se aplican a facturas ni habilitan emisión.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Ocultar' : 'Consultar y declarar'}
        </Button>
      </div>

      {expanded && (
        <div className="mt-3 space-y-4">
          {declarations.isLoading ? (
            <p role="status" className="text-sm text-muted-foreground">
              Consultando declaraciones…
            </p>
          ) : declarations.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-2" role="alert">
              <p className="text-sm text-destructive">
                No se pudo confirmar el historial de declaraciones.
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void declarations.refetch()}
                disabled={declarations.isFetching}
              >
                {declarations.isFetching ? 'Consultando…' : 'Reintentar'}
              </Button>
            </div>
          ) : (
            <ol className="space-y-2" aria-label="Historial de versiones">
              {(declarations.data ?? []).map((declaration) => (
                <li key={declaration.id} className="rounded-md bg-muted/40 px-3 py-2 text-sm">
                  Versión {declaration.version} · Pendiente de revisión ·{' '}
                  {new Date(declaration.createdAt).toLocaleDateString()}
                  <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                    {declaration.components.map((component) => (
                      <li key={`${declaration.id}-${component.position}`}>
                        {component.componentKind}: {component.referenceSystem}{' '}
                        {component.referenceCode}
                        {' — '}
                        {component.referenceLabelSnapshot}
                        {component.declaredRate !== null &&
                          ` · tarifa declarada ${component.declaredRate}%`}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
              {declarations.data?.length === 0 && (
                <li className="text-sm text-muted-foreground">
                  No hay propuestas registradas para este producto.
                </li>
              )}
            </ol>
          )}

          {savedVersion !== null && (
            <p role="status" className="text-sm text-success">
              Propuesta versión {savedVersion} registrada como pendiente de revisión.
            </p>
          )}
          {createDeclaration.error && (
            <p role="alert" className="text-sm text-destructive">
              {getUserFacingError(
                createDeclaration.error,
                'No se pudo confirmar la propuesta. Revisa el historial antes de repetirla.',
              )}
            </p>
          )}

          <form onSubmit={submit} className="space-y-3 rounded-md border p-3">
            <p className="text-sm font-medium">Nueva declaración propuesta</p>
            <p className="text-xs text-muted-foreground">
              Registra referencias y vigencia declaradas. Una tasa o un código no determinan por sí
              solos el tratamiento fiscal.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`tax-from-${productServiceId}`}>Vigencia declarada desde</Label>
                <Input
                  id={`tax-from-${productServiceId}`}
                  type="date"
                  value={declaredEffectiveFrom}
                  disabled={pending}
                  onChange={(event) => {
                    setDeclaredEffectiveFrom(event.target.value);
                    setIdempotencyKey(null);
                    createDeclaration.reset();
                  }}
                />
              </div>
              <div>
                <Label htmlFor={`tax-to-${productServiceId}`}>Vigencia declarada hasta</Label>
                <Input
                  id={`tax-to-${productServiceId}`}
                  type="date"
                  value={declaredEffectiveTo}
                  disabled={pending}
                  onChange={(event) => {
                    setDeclaredEffectiveTo(event.target.value);
                    setIdempotencyKey(null);
                    createDeclaration.reset();
                  }}
                />
              </div>
            </div>
            {!datesReady && (
              <p role="alert" className="text-xs text-destructive">
                La fecha final no puede ser anterior a la inicial.
              </p>
            )}
            {components.map((component, index) => (
              <fieldset
                key={index}
                disabled={pending}
                className="grid gap-2 rounded-md border p-3 sm:grid-cols-2"
              >
                <legend className="px-1 text-xs font-medium">Componente {index + 1}</legend>
                <div>
                  <Label htmlFor={`tax-kind-${productServiceId}-${index}`}>
                    Tipo de referencia
                  </Label>
                  <select
                    id={`tax-kind-${productServiceId}-${index}`}
                    value={component.componentKind}
                    onChange={(event) =>
                      updateComponent(
                        index,
                        'componentKind',
                        event.target.value as DraftComponent['componentKind'],
                      )
                    }
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Seleccionar</option>
                    <option value="TAX_REFERENCE">Referencia de tributo</option>
                    <option value="CLASSIFICATION_REFERENCE">Referencia de clasificación</option>
                    <option value="OTHER_REFERENCE">Otra referencia</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor={`tax-system-${productServiceId}-${index}`}>
                    Sistema de referencia
                  </Label>
                  <select
                    id={`tax-system-${productServiceId}-${index}`}
                    value={component.referenceSystem}
                    onChange={(event) =>
                      updateComponent(
                        index,
                        'referenceSystem',
                        event.target.value as DraftComponent['referenceSystem'],
                      )
                    }
                    className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Seleccionar</option>
                    <option value="DIAN">DIAN</option>
                    <option value="MATIAS">MATIAS</option>
                    <option value="INTERNAL">Interno</option>
                    <option value="OTHER">Otro</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor={`tax-code-${productServiceId}-${index}`}>
                    Código de referencia
                  </Label>
                  <Input
                    id={`tax-code-${productServiceId}-${index}`}
                    maxLength={80}
                    value={component.referenceCode}
                    onChange={(event) =>
                      updateComponent(index, 'referenceCode', event.target.value)
                    }
                  />
                </div>
                <div>
                  <Label htmlFor={`tax-label-${productServiceId}-${index}`}>
                    Etiqueta de referencia
                  </Label>
                  <Input
                    id={`tax-label-${productServiceId}-${index}`}
                    maxLength={160}
                    value={component.referenceLabelSnapshot}
                    onChange={(event) =>
                      updateComponent(index, 'referenceLabelSnapshot', event.target.value)
                    }
                  />
                </div>
                <div>
                  <Label htmlFor={`tax-source-${productServiceId}-${index}`}>
                    Fuente declarada
                  </Label>
                  <Input
                    id={`tax-source-${productServiceId}-${index}`}
                    maxLength={160}
                    value={component.sourceLabel}
                    onChange={(event) => updateComponent(index, 'sourceLabel', event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor={`tax-rate-${productServiceId}-${index}`}>
                    Tarifa declarada (opcional)
                  </Label>
                  <Input
                    id={`tax-rate-${productServiceId}-${index}`}
                    type="number"
                    min={0}
                    max={100}
                    step="0.0001"
                    value={component.declaredRate}
                    onChange={(event) => updateComponent(index, 'declaredRate', event.target.value)}
                    aria-invalid={!hasValidDeclaredRate(component.declaredRate)}
                  />
                </div>
                <div>
                  <Label htmlFor={`tax-version-${productServiceId}-${index}`}>
                    Versión de fuente (opcional)
                  </Label>
                  <Input
                    id={`tax-version-${productServiceId}-${index}`}
                    maxLength={80}
                    value={component.sourceVersion}
                    onChange={(event) =>
                      updateComponent(index, 'sourceVersion', event.target.value)
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor={`tax-reference-${productServiceId}-${index}`}>
                    Referencia documental (opcional)
                  </Label>
                  <Input
                    id={`tax-reference-${productServiceId}-${index}`}
                    maxLength={500}
                    value={component.sourceReference}
                    onChange={(event) =>
                      updateComponent(index, 'sourceReference', event.target.value)
                    }
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    No incluyas credenciales ni datos personales en esta referencia.
                  </p>
                </div>
                {components.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="sm:col-span-2 sm:justify-self-start"
                    onClick={() => {
                      setComponents((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      );
                      setIdempotencyKey(null);
                      createDeclaration.reset();
                    }}
                  >
                    Quitar componente
                  </Button>
                )}
              </fieldset>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setComponents((current) => [...current, blankComponent()]);
                  setIdempotencyKey(null);
                  createDeclaration.reset();
                }}
              >
                Añadir componente
              </Button>
              <Button type="submit" size="sm" disabled={!canSubmit}>
                {pending ? 'Guardando propuesta…' : 'Registrar propuesta pendiente'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={resetDraft}
              >
                Limpiar
              </Button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
