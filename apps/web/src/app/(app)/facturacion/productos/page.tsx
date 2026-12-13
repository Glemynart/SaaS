'use client';

import { useState, useCallback } from 'react';
import {
  useProducts,
  useCreateProduct,
  useUpdateProduct,
} from '@/features/billing/hooks/use-billing';
import { useMe } from '@/features/auth/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Plus, Loader2, Pencil } from 'lucide-react';
import { ProductTaxDeclarationPanel } from '@/features/billing/components/product-tax-declaration-panel';
import type {
  FiscalProductServiceReferenceInputV1,
  FiscalProductServiceReferenceSnapshotV1,
  FiscalUnitCandidateV2,
  ProductServiceReferenceSchemeIdV1,
} from '@saas/types';
import { FiscalUnitCandidatePicker } from '@/features/electronic-invoicing/components/fiscal-unit-candidate-picker';

const productReferenceSchemes: readonly {
  id: ProductServiceReferenceSchemeIdV1;
  label: string;
  agencyId: string | null;
  codeHint: string;
}[] = [
  { id: '001', label: '001 · UNSPSC', agencyId: '10', codeHint: '8 dígitos' },
  { id: '010', label: '010 · GTIN', agencyId: '9', codeHint: '8, 12, 13 o 14 dígitos' },
  { id: '020', label: '020 · Partida arancelaria', agencyId: '195', codeHint: '10 dígitos' },
  { id: '999', label: '999 · Estándar propio', agencyId: null, codeHint: 'Código de la empresa' },
];

type ProductReferenceFormRow = {
  schemeId: ProductServiceReferenceSchemeIdV1 | '';
  code: string;
  schemeName: string;
};

function productReferenceInputs(
  snapshot: FiscalProductServiceReferenceSnapshotV1 | null,
): ProductReferenceFormRow[] {
  return (snapshot?.references ?? []).map((reference) => ({
    schemeId: reference.schemeId,
    code: reference.code,
    schemeName: reference.schemeId === '999' ? reference.schemeName : '',
  }));
}

function isProductReferenceFormComplete(rows: readonly ProductReferenceFormRow[]) {
  return rows.every(
    (row) =>
      row.schemeId !== '' &&
      row.code.trim().length > 0 &&
      (row.schemeId !== '999' || row.schemeName.trim().length > 0),
  );
}

function productReferencePayload(
  rows: readonly ProductReferenceFormRow[],
): readonly FiscalProductServiceReferenceInputV1[] | null {
  if (rows.length === 0) return null;
  if (!isProductReferenceFormComplete(rows)) return null;
  return rows.map((row) => ({
    schemeId: row.schemeId as ProductServiceReferenceSchemeIdV1,
    code: row.code.trim(),
    ...(row.schemeId === '999' ? { schemeName: row.schemeName.trim() } : {}),
  }));
}

function cop(n: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
  }).format(n);
}

export default function ProductosPage() {
  const me = useMe();
  const user = me.data?.user;
  const taxDeclarationIdentity =
    !me.isError &&
    !me.isLoading &&
    !me.isFetching &&
    user?.rol === 'ADMIN' &&
    user.id &&
    user.tenantId
      ? { userId: user.id, tenantId: user.tenantId }
      : undefined;
  const [search, setSearch] = useState('');
  const { data: products, isLoading } = useProducts(search || undefined);
  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct();
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [selectedFiscalUnitCandidate, setSelectedFiscalUnitCandidate] =
    useState<FiscalUnitCandidateV2 | null>(null);
  const [form, setForm] = useState<{
    nombre: string;
    descripcion: string;
    unidadComercial: string;
    fiscalUnitCode: string | null;
    fiscalProductReferences: ProductReferenceFormRow[];
    precio: number;
    impuesto: number | '';
  }>({
    nombre: '',
    descripcion: '',
    unidadComercial: '',
    fiscalUnitCode: null,
    fiscalProductReferences: [],
    precio: 0,
    impuesto: '',
  });

  const reset = () => {
    setForm({
      nombre: '',
      descripcion: '',
      unidadComercial: '',
      fiscalUnitCode: null,
      fiscalProductReferences: [],
      precio: 0,
      impuesto: '',
    });
    setSelectedFiscalUnitCandidate(null);
    setEditId(null);
  };
  const handleSubmit = useCallback(() => {
    if (form.impuesto === '') return;
    if (!isProductReferenceFormComplete(form.fiscalProductReferences)) return;
    const payload = {
      ...form,
      unidadComercial: form.unidadComercial.trim() || null,
      impuesto: Number(form.impuesto),
      fiscalProductReferences: productReferencePayload(form.fiscalProductReferences),
    };
    if (editId) {
      updateMutation.mutate(
        { id: editId, data: payload },
        {
          onSuccess: () => {
            setShowForm(false);
            reset();
          },
        },
      );
    } else {
      createMutation.mutate(payload, {
        onSuccess: () => {
          setShowForm(false);
          reset();
        },
      });
    }
  }, [form, editId, createMutation, updateMutation]);

  const startEdit = (p: NonNullable<typeof products>[number]) => {
    setForm({
      nombre: p.nombre,
      descripcion: p.descripcion ?? '',
      unidadComercial: p.unidadComercial ?? '',
      fiscalUnitCode: p.fiscalUnitCode,
      fiscalProductReferences: productReferenceInputs(p.fiscalProductReferenceSnapshot),
      precio: p.precio,
      impuesto: p.impuesto,
    });
    setSelectedFiscalUnitCandidate(p.fiscalUnitCandidateSnapshot);
    setEditId(p.id);
    setShowForm(true);
  };

  if (isLoading)
    return (
      <div className="mx-auto max-w-4xl">
        <Skeleton className="h-64 w-full" />
      </div>
    );

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Productos y servicios</h1>
          <p className="mt-1 text-sm text-muted-foreground">Catálogo para facturación interna.</p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            reset();
            setShowForm(!showForm);
          }}
        >
          <Plus className="size-4" />
          Nuevo
        </Button>
      </div>
      {showForm && (
        <div className="mb-6 rounded-xl border bg-surface p-5 shadow-sm grid gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <Label htmlFor="product-name">Nombre</Label>
            <Input
              id="product-name"
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="product-price">Precio</Label>
            <Input
              id="product-price"
              type="number"
              value={form.precio}
              onChange={(e) => setForm({ ...form, precio: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label htmlFor="product-commercial-unit">Unidad comercial</Label>
            <Input
              id="product-commercial-unit"
              value={form.unidadComercial}
              onChange={(e) => setForm({ ...form, unidadComercial: e.target.value })}
              placeholder="Ej. Caja de 6"
              maxLength={120}
            />
          </div>
          <div>
            <Label htmlFor="product-tax-rate">IVA configurado</Label>
            <select
              id="product-tax-rate"
              value={form.impuesto}
              onChange={(e) =>
                setForm({
                  ...form,
                  impuesto: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
              className="h-10 w-full rounded-md border px-3 text-sm"
            >
              <option value="">Seleccionar tasa</option>
              <option value={0}>0% — sin IVA en asiento</option>
              <option value={5}>5%</option>
              <option value={19}>19%</option>
            </select>
          </div>
          <div className="sm:col-span-4">
            <FiscalUnitCandidatePicker
              value={form.fiscalUnitCode}
              selectedCandidate={selectedFiscalUnitCandidate}
              onChange={(code, candidate) => {
                setForm({ ...form, fiscalUnitCode: code });
                setSelectedFiscalUnitCandidate(candidate);
              }}
            />
          </div>
          <div className="sm:col-span-4 rounded-lg border p-3">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Identificación fiscal del producto o servicio</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Se registra por separado del identificador interno o SKU. DIAN admite hasta tres
                  estándares por ítem; los códigos ingresados aquí quedan como referencias
                  informadas por la empresa. El catálogo y la vigencia de cada código siguen sin
                  verificar.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={form.fiscalProductReferences.length >= 3}
                onClick={() =>
                  setForm({
                    ...form,
                    fiscalProductReferences: [
                      ...form.fiscalProductReferences,
                      { schemeId: '', code: '', schemeName: '' },
                    ],
                  })
                }
              >
                + Referencia
              </Button>
            </div>
            {form.fiscalProductReferences.map((reference, index) => {
              const scheme = productReferenceSchemes.find(
                (candidate) => candidate.id === reference.schemeId,
              );
              return (
                <div
                  key={index}
                  className="mb-3 grid gap-2 rounded-md bg-muted/30 p-3 sm:grid-cols-4"
                >
                  <div>
                    <Label htmlFor={`product-reference-scheme-${index}`}>Estándar DIAN</Label>
                    <select
                      id={`product-reference-scheme-${index}`}
                      value={reference.schemeId}
                      onChange={(event) => {
                        const schemeId = event.target.value as ProductReferenceFormRow['schemeId'];
                        const references = [...form.fiscalProductReferences];
                        references[index] = {
                          ...references[index],
                          schemeId,
                          schemeName: schemeId === '999' ? references[index].schemeName : '',
                        };
                        setForm({ ...form, fiscalProductReferences: references });
                      }}
                      className="h-10 w-full rounded-md border px-3 text-sm"
                    >
                      <option value="">Seleccionar estándar</option>
                      {productReferenceSchemes.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.label}
                        </option>
                      ))}
                    </select>
                    {scheme && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Agencia {scheme.agencyId ?? 'no aplica'} · {scheme.codeHint}
                      </p>
                    )}
                  </div>
                  {reference.schemeId === '999' && (
                    <div>
                      <Label htmlFor={`product-reference-name-${index}`}>
                        Nombre del estándar propio
                      </Label>
                      <Input
                        id={`product-reference-name-${index}`}
                        value={reference.schemeName}
                        maxLength={512}
                        onChange={(event) => {
                          const references = [...form.fiscalProductReferences];
                          references[index] = {
                            ...references[index],
                            schemeName: event.target.value,
                          };
                          setForm({ ...form, fiscalProductReferences: references });
                        }}
                      />
                    </div>
                  )}
                  <div className={reference.schemeId === '999' ? '' : 'sm:col-span-2'}>
                    <Label htmlFor={`product-reference-code-${index}`}>Código</Label>
                    <Input
                      id={`product-reference-code-${index}`}
                      value={reference.code}
                      maxLength={512}
                      placeholder={scheme?.codeHint ?? 'Código del estándar'}
                      onChange={(event) => {
                        const references = [...form.fiscalProductReferences];
                        references[index] = { ...references[index], code: event.target.value };
                        setForm({ ...form, fiscalProductReferences: references });
                      }}
                    />
                  </div>
                  <div className="flex items-end sm:justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() =>
                        setForm({
                          ...form,
                          fiscalProductReferences: form.fiscalProductReferences.filter(
                            (_, referenceIndex) => referenceIndex !== index,
                          ),
                        })
                      }
                    >
                      Quitar
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="sm:col-span-4 flex gap-2">
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={
                createMutation.isPending ||
                updateMutation.isPending ||
                form.impuesto === '' ||
                !isProductReferenceFormComplete(form.fiscalProductReferences)
              }
            >
              {createMutation.isPending && <Loader2 className="mr-1 size-3 animate-spin" />}
              {editId ? 'Guardar' : 'Crear'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
      {(createMutation.error ?? updateMutation.error) instanceof Error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {(createMutation.error ?? updateMutation.error)?.message}
        </p>
      )}
      <p className="mb-4 text-xs text-muted-foreground">
        Revisa la tasa según cada servicio. 0% solo omite IVA del asiento: no determina si la
        operación es exenta o excluida ni valida requisitos DIAN.
      </p>
      <div className="mb-6">
        <Input
          placeholder="Buscar..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>
      <div className="overflow-hidden rounded-xl border bg-surface">
        <div className="divide-y">
          {(products ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between px-5 py-3.5">
              <div>
                <p className="text-sm font-medium">{p.nombre}</p>
                <p className="text-xs text-muted-foreground">
                  {cop(p.precio)} — IVA {p.impuesto}%
                  {p.unidadComercial ? ` — ${p.unidadComercial}` : ''}
                </p>
                {p.fiscalUnitCandidateSnapshot && (
                  <p className="text-xs text-muted-foreground">
                    Unidad fiscal candidata: {p.fiscalUnitCandidateSnapshot.code} —{' '}
                    {p.fiscalUnitCandidateSnapshot.label}
                  </p>
                )}
                {p.fiscalProductReferenceSnapshot?.references.map((reference, index) => (
                  <p
                    key={`${reference.schemeId}-${reference.code}-${index}`}
                    className="text-xs text-muted-foreground"
                  >
                    Referencia DIAN {reference.schemeId} {reference.schemeName}
                    {reference.schemeAgencyId ? ` · agencia ${reference.schemeAgencyId}` : ''}
                    {' · '}
                    {reference.code} · informada por la empresa; código y vigencia sin verificar
                  </p>
                ))}
                {taxDeclarationIdentity && (
                  <ProductTaxDeclarationPanel
                    key={JSON.stringify([
                      taxDeclarationIdentity.tenantId,
                      taxDeclarationIdentity.userId,
                    ])}
                    productServiceId={p.id}
                    identity={taxDeclarationIdentity}
                  />
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={() => startEdit(p)}>
                <Pencil className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
