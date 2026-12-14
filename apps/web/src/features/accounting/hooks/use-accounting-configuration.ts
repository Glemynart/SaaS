'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  accountingApi,
  type CentroCostoFilters,
  type CuentaContableFilters,
  type LedgerVoucherPage,
  type PeriodoContableFilters,
  type TerceroFilters,
} from '../services/accounting-api';

export const accountingConfigurationKeys = {
  all: ['accounting-configuration'] as const,
  cuentas: () => [...accountingConfigurationKeys.all, 'cuentas'] as const,
  cuentaList: (filters: CuentaContableFilters) =>
    [...accountingConfigurationKeys.cuentas(), filters] as const,
  mapas: () => [...accountingConfigurationKeys.all, 'mapas'] as const,
  terceros: () => [...accountingConfigurationKeys.all, 'terceros'] as const,
  terceroList: (filters: TerceroFilters) =>
    [...accountingConfigurationKeys.terceros(), filters] as const,
  centrosCosto: () => [...accountingConfigurationKeys.all, 'centros-costo'] as const,
  centroCostoList: (filters: CentroCostoFilters) =>
    [...accountingConfigurationKeys.centrosCosto(), filters] as const,
  periodos: () => [...accountingConfigurationKeys.all, 'periodos'] as const,
  tiposComprobante: () => [...accountingConfigurationKeys.all, 'tipos-comprobante'] as const,
  comprobantes: () => [...accountingConfigurationKeys.all, 'comprobantes'] as const,
  comprobantePage: (page: number, limit: number) =>
    [...accountingConfigurationKeys.comprobantes(), { page, limit }] as const,
  periodoList: (filters: PeriodoContableFilters) =>
    [...accountingConfigurationKeys.periodos(), filters] as const,
};

export function useCuentasContables(filters: CuentaContableFilters = {}) {
  return useQuery({
    queryKey: accountingConfigurationKeys.cuentaList(filters),
    queryFn: () => accountingApi.cuentas.getAll(filters),
  });
}

export function useProvisionAccounting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.provisioning.run,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.cuentas() }),
        queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.mapas() }),
      ]);
    },
  });
}

export function useCreateCuentaContable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.cuentas.create,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.cuentas() }),
  });
}

export function useUpdateCuentaContable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.cuentas.update,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.cuentas() }),
  });
}

export function useCuentaSistemaMaps() {
  return useQuery({
    queryKey: accountingConfigurationKeys.mapas(),
    queryFn: accountingApi.mapas.getAll,
  });
}

export function useCreateCuentaSistemaMap() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.mapas.create,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.mapas() }),
  });
}

export function useUpdateCuentaSistemaMap() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.mapas.update,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.mapas() }),
  });
}

export function useTerceros(filters: TerceroFilters = {}) {
  return useQuery({
    queryKey: accountingConfigurationKeys.terceroList(filters),
    queryFn: () => accountingApi.terceros.getAll(filters),
  });
}

export function useCreateTercero() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.terceros.create,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.terceros() }),
  });
}

export function useUpdateTercero() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.terceros.update,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.terceros() }),
  });
}

export function useCentrosCosto(filters: CentroCostoFilters = {}, enabled = true) {
  return useQuery({
    queryKey: accountingConfigurationKeys.centroCostoList(filters),
    queryFn: () => accountingApi.centrosCosto.getAll(filters),
    enabled,
  });
}

export function useCreateCentroCosto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.centrosCosto.create,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.centrosCosto() }),
  });
}

export function useUpdateCentroCosto() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.centrosCosto.update,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.centrosCosto() }),
  });
}

export function usePeriodosContables(filters: PeriodoContableFilters = {}) {
  return useQuery({
    queryKey: accountingConfigurationKeys.periodoList(filters),
    queryFn: () => accountingApi.periodos.getAll(filters),
  });
}

export function useCreatePeriodoContable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.periodos.create,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.periodos() }),
  });
}

export function useGenerarAnioContable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.periodos.generarAnio,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.periodos() }),
  });
}

export function useValidarCierrePeriodo() {
  return useMutation({ mutationFn: accountingApi.cierres.validar });
}

export function useCerrarPeriodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.cierres.cerrar,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.periodos() }),
  });
}

export function useReabrirPeriodo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.cierres.reabrir,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.periodos() }),
  });
}

export function useCerrarAnioContable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.cierres.cerrarAnio,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.periodos() }),
  });
}

export function useTiposComprobante() {
  return useQuery({
    queryKey: accountingConfigurationKeys.tiposComprobante(),
    queryFn: accountingApi.tiposComprobante.getAll,
  });
}

export function useComprobantesContabilizados(page = 1, limit = 20) {
  return useQuery({
    queryKey: accountingConfigurationKeys.comprobantePage(page, limit),
    queryFn: () =>
      accountingApi.reportes.get<LedgerVoucherPage>('libro-diario', {
        page,
        limit,
      }),
  });
}

export function useRegistrarComprobante() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.comprobantes.registrar,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.comprobantes() }),
  });
}

export function useAnularComprobante() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountingApi.comprobantes.anular,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountingConfigurationKeys.comprobantes() }),
  });
}
