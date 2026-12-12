import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoRangoNumeracionElectronica,
  Prisma,
  UserRole,
} from '@prisma/client';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';
import { readIssuerTaxResponsibilityReferences } from './domain/tax-responsibility-references';
import {
  buildElectronicInvoicePreparationDraftV3,
  inspectFrozenBuyerFiscalLocation,
  type PreparationPaymentDeclarationSource,
  type PreparationSourceIntegrityIssue,
} from './domain/electronic-invoice-preparation-draft';

export type PreparationEnvironment = 'HABILITACION' | 'PRODUCCION';

const UNIT_CAPTURE_SOURCES = new Set([
  'PRODUCT_DEFAULT',
  'INVOICE_LINE_OVERRIDE',
  'NOT_SELECTED',
]);

function parseUnitCaptureSource(
  value: string | null,
): 'PRODUCT_DEFAULT' | 'INVOICE_LINE_OVERRIDE' | 'NOT_SELECTED' | null {
  return value && UNIT_CAPTURE_SOURCES.has(value)
    ? (value as 'PRODUCT_DEFAULT' | 'INVOICE_LINE_OVERRIDE' | 'NOT_SELECTED')
    : null;
}

@Injectable()
export class ElectronicInvoicePreparationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly preflight: ElectronicInvoicePreflightService,
  ) {}

  async buildDraft(invoiceId: string, environmentInput: string | undefined) {
    const environment = this.parseEnvironment(environmentInput);

    return this.tenantPrisma.execute(
      async (prisma, context) => {
        if (context.rol !== UserRole.ADMIN) {
          throw new ForbiddenException(
            'Se requiere rol ADMIN para preparar el borrador fiscal.',
          );
        }

        const tenant = await prisma.tenant.findFirst({
          where: { id: context.tenantId, activo: true },
          select: {
            id: true,
            razonSocial: true,
            nombre: true,
            nit: true,
            digitoVerif: true,
            electronicInvoiceIssuerLocation: {
              select: {
                direccion: true,
                municipioId: true,
                municipioCodigo: true,
                municipioNombre: true,
                departamento: true,
                catalogId: true,
                catalogVersion: true,
              },
            },
          },
        });
        if (!tenant) {
          throw new NotFoundException('Empresa no encontrada.');
        }

        const invoice = await prisma.invoice.findFirst({
          where: { id: invoiceId, tenantId: context.tenantId },
          select: {
            id: true,
            tenantId: true,
            numero: true,
            status: true,
            fechaEmision: true,
            fechaVencimiento: true,
            subtotal: true,
            impuestos: true,
            total: true,
            customerId: true,
            terceroId: true,
            customerRazonSocialSnapshot: true,
            customerNitSnapshot: true,
            terceroRazonSocialSnapshot: true,
            terceroTipoDocumentoSnapshot: true,
            terceroTipoPersonaSnapshot: true,
            terceroNumeroDocumentoSnapshot: true,
            terceroDigitoVerificacionSnapshot: true,
            terceroDireccionFiscalSnapshot: true,
            terceroMunicipioFiscalIdSnapshot: true,
            terceroMunicipioFiscalCodigoDaneSnapshot: true,
            terceroMunicipioFiscalNombreSnapshot: true,
            terceroDepartamentoFiscalCodigoDaneSnapshot: true,
            terceroDepartamentoFiscalSnapshot: true,
            terceroCatalogoMunicipioFiscalIdSnapshot: true,
            terceroCatalogoMunicipioFiscalVersionSnapshot: true,
            terceroUbicacionFiscalOrigenSnapshot: true,
            terceroUbicacionFiscalCapturadaEnSnapshot: true,
            items: {
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                productServiceId: true,
                descripcion: true,
                cantidad: true,
                valorUnitario: true,
                subtotal: true,
                porcentajeImpuesto: true,
                valorImpuesto: true,
                unidadComercialSnapshot: true,
                unidadComercialSource: true,
                unidadComercialCapturedAt: true,
                fiscalUnitCandidateSnapshot: true,
                fiscalUnitSelectionSource: true,
                fiscalUnitCapturedAt: true,
              },
            },
          },
        });
        if (!invoice || invoice.tenantId !== context.tenantId) {
          throw new NotFoundException('Factura origen no encontrada.');
        }

        // Nested execute reuses this tenant transaction, so preflight and draft
        // read the same repeatable-read snapshot without duplicating its rules.
        const preflight = await this.preflight.evaluateBillingInvoice(
          invoice.id,
        );
        const [profile, customer, thirdParty, paymentDeclaration] =
          await Promise.all([
            prisma.perfilEmisorElectronico.findFirst({
              where: {
                tenantId: context.tenantId,
                ambiente: environment,
              },
              select: {
                id: true,
                ambiente: true,
                responsabilidadesTributarias: true,
                responsabilidadesTributariasReferencias: true,
                zonaHorariaFiscal: true,
                rangos: {
                  where: { estado: EstadoRangoNumeracionElectronica.ACTIVO },
                  select: { id: true },
                },
              },
            }),
            prisma.customer.findFirst({
              where: { id: invoice.customerId, tenantId: context.tenantId },
              select: {
                id: true,
                razonSocial: true,
                nit: true,
                direccion: true,
                status: true,
              },
            }),
            invoice.terceroId
              ? prisma.tercero.findFirst({
                  where: { id: invoice.terceroId, tenantId: context.tenantId },
                  select: {
                    id: true,
                    razonSocial: true,
                    nombreComercial: true,
                    tipoDocumento: true,
                    numeroDocumento: true,
                    digitoVerificacion: true,
                    tipoPersona: true,
                    primerNombre: true,
                    segundoNombre: true,
                    primerApellido: true,
                    segundoApellido: true,
                    direccion: true,
                    direccionFiscal: true,
                    municipioFiscalId: true,
                    municipioFiscalCodigoDane: true,
                    municipioFiscalNombre: true,
                    departamentoFiscalCodigoDane: true,
                    departamentoFiscal: true,
                    catalogoMunicipioFiscalId: true,
                    catalogoMunicipioFiscalVersion: true,
                    ubicacionFiscalCapturadaEn: true,
                    municipio: {
                      select: {
                        id: true,
                        codigo: true,
                        nombre: true,
                        departamento: true,
                      },
                    },
                  },
                })
              : Promise.resolve(null),
            prisma.electronicInvoicePaymentDeclaration.findFirst({
              where: {
                tenantId: context.tenantId,
                billingInvoiceId: invoice.id,
              },
              orderBy: { revision: 'desc' },
              select: {
                id: true,
                revision: true,
                paymentForm: true,
                paymentDueDate: true,
                paymentMeans: true,
                otherPaymentMeansDescription: true,
                source: true,
                legalReference: true,
                technicalReferenceVersion: true,
                attestedTerms: true,
                actorType: true,
                createdAt: true,
              },
            }),
          ]);

        const sourceIntegrityIssues: PreparationSourceIntegrityIssue[] = [];
        if (!customer) {
          sourceIntegrityIssues.push({
            code: 'CUSTOMER_MASTER_NOT_FOUND_IN_TENANT',
            path: 'buyer.currentMasterSuggestions.customer',
          });
        }
        if (invoice.terceroId && !thirdParty) {
          sourceIntegrityIssues.push({
            code: 'THIRD_PARTY_MASTER_NOT_FOUND_IN_TENANT',
            path: 'buyer.currentMasterSuggestions.thirdParty',
          });
        }
        if (customer) {
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.customer.legalName',
            invoice.customerRazonSocialSnapshot,
            customer.razonSocial,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.customer.taxId',
            invoice.customerNitSnapshot,
            customer.nit,
          );
        }
        if (thirdParty) {
          const currentThirdPartyName =
            thirdParty.razonSocial ??
            [
              thirdParty.primerNombre,
              thirdParty.segundoNombre,
              thirdParty.primerApellido,
              thirdParty.segundoApellido,
            ]
              .filter(Boolean)
              .join(' ');
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.legalName',
            invoice.terceroRazonSocialSnapshot,
            currentThirdPartyName,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.documentType',
            invoice.terceroTipoDocumentoSnapshot,
            thirdParty.tipoDocumento,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.personType',
            invoice.terceroTipoPersonaSnapshot,
            thirdParty.tipoPersona,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.documentNumber',
            invoice.terceroNumeroDocumentoSnapshot,
            thirdParty.numeroDocumento,
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.verificationDigit',
            invoice.terceroDigitoVerificacionSnapshot,
            thirdParty.digitoVerificacion,
          );
        }
        const frozenFiscalLocationState = inspectFrozenBuyerFiscalLocation({
          thirdPartyFiscalAddressSnapshot:
            invoice.terceroDireccionFiscalSnapshot,
          thirdPartyFiscalMunicipalityIdSnapshot:
            invoice.terceroMunicipioFiscalIdSnapshot,
          thirdPartyFiscalMunicipalityDaneCodeSnapshot:
            invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
          thirdPartyFiscalMunicipalityNameSnapshot:
            invoice.terceroMunicipioFiscalNombreSnapshot,
          thirdPartyFiscalDepartmentDaneCodeSnapshot:
            invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
          thirdPartyFiscalDepartmentNameSnapshot:
            invoice.terceroDepartamentoFiscalSnapshot,
          thirdPartyFiscalMunicipalityCatalogIdSnapshot:
            invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
          thirdPartyFiscalMunicipalityCatalogVersionSnapshot:
            invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
          thirdPartyFiscalLocationSourceSnapshot:
            invoice.terceroUbicacionFiscalOrigenSnapshot,
          thirdPartyFiscalLocationCapturedAtSnapshot:
            invoice.terceroUbicacionFiscalCapturadaEnSnapshot?.toISOString() ??
            null,
        });
        if (frozenFiscalLocationState === 'INCONSISTENT') {
          sourceIntegrityIssues.push({
            code: 'BUYER_FISCAL_LOCATION_SNAPSHOT_INVALID',
            path: 'buyer.fiscalLocationSnapshot',
          });
        }
        if (frozenFiscalLocationState === 'CAPTURED' && thirdParty) {
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.address',
            invoice.terceroDireccionFiscalSnapshot,
            thirdParty.direccionFiscal,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityCode',
            invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
            thirdParty.municipioFiscalCodigoDane,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityId',
            invoice.terceroMunicipioFiscalIdSnapshot,
            thirdParty.municipioFiscalId,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.municipalityName',
            invoice.terceroMunicipioFiscalNombreSnapshot,
            thirdParty.municipioFiscalNombre,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.departmentCode',
            invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
            thirdParty.departamentoFiscalCodigoDane,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.departmentName',
            invoice.terceroDepartamentoFiscalSnapshot,
            thirdParty.departamentoFiscal,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.catalogId',
            invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
            thirdParty.catalogoMunicipioFiscalId,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
          addFrozenBuyerMismatch(
            sourceIntegrityIssues,
            'buyer.currentMasterSuggestions.thirdParty.fiscalLocation.catalogVersion',
            invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
            thirdParty.catalogoMunicipioFiscalVersion,
            'BUYER_FISCAL_LOCATION_DIFFERS_FROM_FROZEN_SNAPSHOT',
          );
        }
        if (preflight.source.commercialStatus !== invoice.status) {
          sourceIntegrityIssues.push({
            code: 'BILLING_STATUS_CHANGED_DURING_PREPARATION',
            path: 'source.commercialStatus',
          });
        }

        return buildElectronicInvoicePreparationDraftV3({
          tenantId: context.tenantId,
          environment,
          preparedAt: new Date(),
          preflight,
          invoice: {
            id: invoice.id,
            tenantId: invoice.tenantId,
            number: invoice.numero,
            status: invoice.status,
            commercialIssuedAt: invoice.fechaEmision.toISOString(),
            commercialDueDate:
              invoice.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
            subtotal: invoice.subtotal.toFixed(2),
            taxes: invoice.impuestos.toFixed(2),
            total: invoice.total.toFixed(2),
            customerId: invoice.customerId,
            thirdPartyId: invoice.terceroId,
            customerLegalNameSnapshot: invoice.customerRazonSocialSnapshot,
            customerTaxIdSnapshot: invoice.customerNitSnapshot,
            thirdPartyLegalNameSnapshot: invoice.terceroRazonSocialSnapshot,
            thirdPartyDocumentTypeSnapshot:
              invoice.terceroTipoDocumentoSnapshot,
            thirdPartyPersonTypeSnapshot: invoice.terceroTipoPersonaSnapshot,
            thirdPartyDocumentNumberSnapshot:
              invoice.terceroNumeroDocumentoSnapshot,
            thirdPartyVerificationDigitSnapshot:
              invoice.terceroDigitoVerificacionSnapshot,
            thirdPartyFiscalAddressSnapshot:
              invoice.terceroDireccionFiscalSnapshot,
            thirdPartyFiscalMunicipalityIdSnapshot:
              invoice.terceroMunicipioFiscalIdSnapshot,
            thirdPartyFiscalMunicipalityDaneCodeSnapshot:
              invoice.terceroMunicipioFiscalCodigoDaneSnapshot,
            thirdPartyFiscalMunicipalityNameSnapshot:
              invoice.terceroMunicipioFiscalNombreSnapshot,
            thirdPartyFiscalDepartmentDaneCodeSnapshot:
              invoice.terceroDepartamentoFiscalCodigoDaneSnapshot,
            thirdPartyFiscalDepartmentNameSnapshot:
              invoice.terceroDepartamentoFiscalSnapshot,
            thirdPartyFiscalMunicipalityCatalogIdSnapshot:
              invoice.terceroCatalogoMunicipioFiscalIdSnapshot,
            thirdPartyFiscalMunicipalityCatalogVersionSnapshot:
              invoice.terceroCatalogoMunicipioFiscalVersionSnapshot,
            thirdPartyFiscalLocationSourceSnapshot:
              invoice.terceroUbicacionFiscalOrigenSnapshot,
            thirdPartyFiscalLocationCapturedAtSnapshot:
              invoice.terceroUbicacionFiscalCapturadaEnSnapshot?.toISOString() ??
              null,
            lines: invoice.items.map((item) => ({
              id: item.id,
              productServiceId: item.productServiceId,
              description: item.descripcion,
              commercialUnitSnapshot: item.unidadComercialSnapshot,
              commercialUnitSource: parseUnitCaptureSource(
                item.unidadComercialSource,
              ),
              commercialUnitCapturedAt: item.unidadComercialCapturedAt,
              fiscalUnitCandidateSnapshot: item.fiscalUnitCandidateSnapshot,
              fiscalUnitSelectionSource: parseUnitCaptureSource(
                item.fiscalUnitSelectionSource,
              ),
              fiscalUnitCapturedAt: item.fiscalUnitCapturedAt,
              quantity: item.cantidad.toFixed(3),
              unitPrice: item.valorUnitario.toFixed(2),
              subtotal: item.subtotal.toFixed(2),
              taxRate: item.porcentajeImpuesto?.toFixed(2) ?? null,
              taxes: item.valorImpuesto?.toFixed(2) ?? null,
            })),
          },
          tenant: {
            legalName: tenant.razonSocial,
            displayName: tenant.nombre,
            taxId: tenant.nit,
            verificationDigit: tenant.digitoVerif,
            address: tenant.electronicInvoiceIssuerLocation?.direccion ?? null,
            city:
              tenant.electronicInvoiceIssuerLocation?.municipioNombre ?? null,
            department:
              tenant.electronicInvoiceIssuerLocation?.departamento ?? null,
            municipality: tenant.electronicInvoiceIssuerLocation
              ? {
                  id: tenant.electronicInvoiceIssuerLocation.municipioId,
                  code: tenant.electronicInvoiceIssuerLocation.municipioCodigo,
                  name: tenant.electronicInvoiceIssuerLocation.municipioNombre,
                  department:
                    tenant.electronicInvoiceIssuerLocation.departamento,
                  catalogId: tenant.electronicInvoiceIssuerLocation.catalogId,
                  catalogVersion:
                    tenant.electronicInvoiceIssuerLocation.catalogVersion,
                }
              : null,
          },
          issuerProfile: profile
            ? {
                id: profile.id,
                environment,
                declaredTaxResponsibilities:
                  profile.responsabilidadesTributarias,
                taxResponsibilityReferences:
                  readIssuerTaxResponsibilityReferences(
                    profile.responsabilidadesTributariasReferencias,
                  ),
                activeNumberingRangeCount: profile.rangos.length,
                fiscalTimeZone: profile.zonaHorariaFiscal,
              }
            : null,
          customerMaster: customer
            ? {
                id: customer.id,
                legalName: customer.razonSocial,
                taxId: customer.nit,
                address: customer.direccion,
                status: customer.status,
              }
            : null,
          thirdPartyMaster: thirdParty
            ? {
                id: thirdParty.id,
                legalName: thirdParty.razonSocial,
                commercialName: thirdParty.nombreComercial,
                documentType: thirdParty.tipoDocumento,
                documentNumber: thirdParty.numeroDocumento,
                verificationDigit: thirdParty.digitoVerificacion,
                personType: thirdParty.tipoPersona,
                address: thirdParty.direccion,
                municipality: thirdParty.municipio
                  ? {
                      id: thirdParty.municipio.id,
                      code: thirdParty.municipio.codigo,
                      name: thirdParty.municipio.nombre,
                      department: thirdParty.municipio.departamento,
                    }
                  : null,
                fiscalLocation: {
                  address: thirdParty.direccionFiscal,
                  municipality:
                    thirdParty.municipioFiscalId &&
                    thirdParty.municipioFiscalCodigoDane &&
                    thirdParty.municipioFiscalNombre &&
                    thirdParty.departamentoFiscalCodigoDane &&
                    thirdParty.departamentoFiscal
                      ? {
                          id: thirdParty.municipioFiscalId,
                          daneCode: thirdParty.municipioFiscalCodigoDane,
                          name: thirdParty.municipioFiscalNombre,
                          departmentDaneCode:
                            thirdParty.departamentoFiscalCodigoDane,
                          departmentName: thirdParty.departamentoFiscal,
                        }
                      : null,
                  catalogId: thirdParty.catalogoMunicipioFiscalId,
                  catalogVersion: thirdParty.catalogoMunicipioFiscalVersion,
                  capturedAt:
                    thirdParty.ubicacionFiscalCapturadaEn?.toISOString() ??
                    null,
                },
              }
            : null,
          paymentDeclaration: paymentDeclaration
            ? {
                ...paymentDeclaration,
                paymentForm: paymentDeclaration.paymentForm as
                  | 'CONTADO'
                  | 'CREDITO',
                paymentMeans:
                  paymentDeclaration.paymentMeans as PreparationPaymentDeclarationSource['paymentMeans'],
                source:
                  paymentDeclaration.source as PreparationPaymentDeclarationSource['source'],
                captureStage:
                  paymentDeclaration.source ===
                  'ADMIN_PRE_ISSUE_CAPTURE_OF_SALE_TERMS'
                    ? 'BEFORE_BILLING_ISSUE'
                    : 'AFTER_BILLING_ISSUE',
                legalReference:
                  paymentDeclaration.legalReference as 'DIAN_RESOLUTION_227_2025_1.5.1.2.2.1',
                technicalReferenceVersion:
                  paymentDeclaration.technicalReferenceVersion as 'FEV_1.9',
                attestedTerms: paymentDeclaration.attestedTerms as true,
                actorType: paymentDeclaration.actorType as 'HUMAN',
              }
            : null,
          sourceIntegrityIssues,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private parseEnvironment(value: string | undefined): PreparationEnvironment {
    if (value === 'HABILITACION' || value === 'PRODUCCION') return value;
    throw new BadRequestException(
      'El ambiente debe ser HABILITACION o PRODUCCION.',
    );
  }
}

function addFrozenBuyerMismatch(
  issues: PreparationSourceIntegrityIssue[],
  path: string,
  frozenValue: string | null,
  currentValue: string | null,
  code: PreparationSourceIntegrityIssue['code'] = 'BUYER_MASTER_DIFFERS_FROM_FROZEN_SNAPSHOT',
): void {
  if (
    frozenValue !== null &&
    frozenValue.trim().length > 0 &&
    frozenValue !== currentValue
  ) {
    issues.push({
      code,
      path,
    });
  }
}
