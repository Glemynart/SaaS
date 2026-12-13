import { Controller, Get, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AppModule } from '../../app.module';
import { Roles } from '../decorators/roles.decorator';
import { ActiveTenantGuard } from '../guards/active-tenant.guard';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { PlatformS2sGuard } from '../../platform-admin/guards/platform-s2s.guard';
import {
  AUTHENTICATION_GUARD_KEY,
  Authenticated,
  AuthorizationClassificationSource,
  AuthorizationClassificationStatus,
  AuthorizationDecisionPending,
  AuthorizationPolicyKind,
  Unauthenticated,
} from './authorization-policy';
import { AuthorizationSurfaceClassifier } from './authorization-surface.classifier';

describe('AuthorizationSurfaceClassifier', () => {
  const classifier = new AuthorizationSurfaceClassifier();

  it('classifies the complete current HTTP surface without ambiguity', () => {
    const operations = classifier.classifyModuleGraph(AppModule);

    expect(operations).toHaveLength(256);
    expect(new Set(operations.map(({ operationId }) => operationId)).size).toBe(
      operations.length,
    );
    expect(
      operations.filter(
        ({ status }) => status !== AuthorizationClassificationStatus.CLASSIFIED,
      ),
    ).toEqual([]);
    expect(operations.filter(({ policy }) => policy === undefined)).toEqual([]);
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'AuthController.validateResetToken',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'validate-reset-token',
      policy: AuthorizationPolicyKind.UNAUTHENTICATED,
      requiresAuthentication: false,
      requiresActiveTenant: false,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'ElectronicInvoicePreparationController.buildDraft',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'electronic-invoicing',
      operationPath: 'invoices/:invoiceId/preparation-draft',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'ElectronicInvoicePreparationController.persistDraft',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      controllerPath: 'electronic-invoicing',
      operationPath: 'invoices/:invoiceId/preparation-draft',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId ===
          'ElectronicInvoicePreparationController.readDraftHistory',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'electronic-invoicing',
      operationPath: 'invoices/:invoiceId/preparation-draft/history',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'ElectronicInvoicePreparationController.replaceDraft',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      controllerPath: 'electronic-invoicing',
      operationPath: 'invoices/:invoiceId/preparation-draft/replace',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PilaExportReconciliationController.reconcile',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.updatePilaFspSourceScope',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      operationPath: 'payroll/runs/:runId/pila-fsp-source-scope',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.updatePilaVoluntaryPensionStatus',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      operationPath: 'payroll/runs/:runId/pila-voluntary-pension-status',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    const disbursementPolicies = [
      [
        'EmployeeDisbursementController.listObligations',
        'GET',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      [
        'EmployeeDisbursementController.listPendingVerification',
        'GET',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      [
        'EmployeeDisbursementController.create',
        'POST',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      [
        'EmployeeDisbursementController.getSummary',
        'GET',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      [
        'EmployeeDisbursementController.attachSupport',
        'POST',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      ['EmployeeDisbursementController.verify', 'POST', [UserRole.ADMIN]],
      [
        'EmployeeDisbursementController.cancel',
        'POST',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      ['EmployeeDisbursementController.reverse', 'POST', [UserRole.ADMIN]],
      [
        'EmployeeDisbursementController.downloadSupport',
        'GET',
        [UserRole.ADMIN, UserRole.OPERADOR],
      ],
      [
        'EmployeeDisbursementReconciliationController.reconcileSupports',
        'POST',
        [UserRole.ADMIN],
      ],
    ] as const;
    for (const [operationId, requestMethod, roles] of disbursementPolicies) {
      expect(
        operations.find((operation) => operation.operationId === operationId),
      ).toMatchObject({
        requestMethod,
        policy: AuthorizationPolicyKind.RBAC,
        roles,
        requiresAuthentication: true,
        requiresActiveTenant: true,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      });
    }

    for (const expected of [
      {
        operationId: 'ProductTaxDeclarationController.list',
        requestMethod: 'GET',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: '/',
      },
      {
        operationId: 'ProductTaxDeclarationController.create',
        requestMethod: 'POST',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: '/',
      },
      {
        operationId: 'ProductTaxDeclarationController.access',
        requestMethod: 'GET',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: 'access',
      },
      {
        operationId: 'ProductTaxDeclarationController.decide',
        requestMethod: 'POST',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: ':declarationId/decisions',
      },
      {
        operationId: 'ProductTaxDeclarationController.revoke',
        requestMethod: 'POST',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: ':declarationId/decisions/:decisionId/revoke',
      },
      {
        operationId: 'ProductTaxDeclarationController.supersede',
        requestMethod: 'POST',
        controllerPath: 'billing/products/:productServiceId/tax-declarations',
        operationPath: ':declarationId/decisions/:decisionId/supersede',
      },
      {
        operationId: 'TaxAuthorityController.myCapabilities',
        requestMethod: 'GET',
        controllerPath: 'billing/tax-authority',
        operationPath: 'capabilities',
      },
      {
        operationId: 'TaxAuthorityController.listApplicabilityEvidence',
        requestMethod: 'GET',
        controllerPath: 'billing/tax-authority',
        operationPath: 'applicability-evidence',
      },
      {
        operationId: 'TaxAuthorityController.delegate',
        requestMethod: 'POST',
        controllerPath: 'billing/tax-authority',
        operationPath: 'delegations',
      },
      {
        operationId: 'TaxAuthorityController.revokeDelegation',
        requestMethod: 'POST',
        controllerPath: 'billing/tax-authority',
        operationPath: 'delegations/:grantId/revoke',
      },
      {
        operationId: 'FiscalTaxTreatmentController.apply',
        requestMethod: 'POST',
        controllerPath: 'electronic-invoicing',
        operationPath: 'lines/:lineId/tax-treatment-snapshot',
      },
      {
        operationId: 'FiscalTaxTreatmentController.readDraftLineStatus',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing',
        operationPath:
          'invoices/:invoiceId/preparation-draft/tax-treatment-status',
      },
    ]) {
      expect(
        operations.find(
          (operation) => operation.operationId === expected.operationId,
        ),
      ).toMatchObject({
        ...expected,
        policy: AuthorizationPolicyKind.AUTHENTICATED,
        roles: [],
        requiresAuthentication: true,
        requiresActiveTenant: true,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      });
    }

    for (const expected of [
      {
        operationId: 'ElectronicInvoicePreflightController.evaluate',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing',
        operationPath: 'invoices/:invoiceId/preflight',
        roles: [UserRole.ADMIN],
      },
      {
        operationId:
          'ElectronicInvoiceUnitCatalogController.findUnitCandidates',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing/catalogs',
        operationPath: 'unit-of-measure',
      },
      {
        operationId: 'ElectronicInvoiceIssuerLocationController.get',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing/issuer-location',
        operationPath: '/',
        roles: [UserRole.ADMIN],
      },
      {
        operationId: 'ElectronicInvoiceIssuerLocationController.update',
        requestMethod: 'PUT',
        controllerPath: 'electronic-invoicing/issuer-location',
        operationPath: '/',
        roles: [UserRole.ADMIN],
      },
      {
        operationId: 'PilaExportController.list',
        requestMethod: 'GET',
        controllerPath: 'payroll/periods/:periodId/pila-exports',
        operationPath: '/',
      },
      {
        operationId: 'PilaExportController.create',
        requestMethod: 'POST',
        controllerPath: 'payroll/periods/:periodId/pila-exports',
        operationPath: '/',
      },
      {
        operationId: 'PilaExportController.download',
        requestMethod: 'GET',
        controllerPath: 'payroll/periods/:periodId/pila-exports',
        operationPath: ':exportId/:fileType',
      },
    ]) {
      expect(
        operations.find(
          ({ operationId }) => operationId === expected.operationId,
        ),
      ).toMatchObject({
        ...expected,
        policy: AuthorizationPolicyKind.RBAC,
        roles: expected.roles ?? [UserRole.ADMIN, UserRole.OPERADOR],
        requiresAuthentication: true,
        requiresActiveTenant: true,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      });
    }

    for (const expected of [
      {
        operationId:
          'ElectronicInvoicePaymentDeclarationController.findBeforeIssue',
        requestMethod: 'GET',
        controllerPath:
          'electronic-invoicing/invoices/:invoiceId/payment-declaration',
        operationPath: 'pre-issue',
      },
      {
        operationId:
          'ElectronicInvoicePaymentDeclarationController.recordBeforeIssue',
        requestMethod: 'POST',
        controllerPath:
          'electronic-invoicing/invoices/:invoiceId/payment-declaration',
        operationPath: 'pre-issue',
      },
      {
        operationId: 'ElectronicInvoicePaymentDeclarationController.record',
        requestMethod: 'POST',
        controllerPath:
          'electronic-invoicing/invoices/:invoiceId/payment-declaration',
        operationPath: '/',
      },
    ]) {
      expect(
        operations.find(
          ({ operationId }) => operationId === expected.operationId,
        ),
      ).toMatchObject({
        ...expected,
        policy: AuthorizationPolicyKind.RBAC,
        roles: [UserRole.ADMIN],
        requiresAuthentication: true,
        requiresActiveTenant: true,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      });
    }

    for (const expected of [
      {
        operationId:
          'ElectronicInvoiceConfigurationController.getConfiguration',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing',
        operationPath: 'configuration',
      },
      {
        operationId:
          'ElectronicInvoiceConfigurationController.listRecentTransmissions',
        requestMethod: 'GET',
        controllerPath: 'electronic-invoicing',
        operationPath: 'transmissions',
      },
      {
        operationId:
          'ElectronicInvoiceConfigurationController.upsertIssuerProfile',
        requestMethod: 'PUT',
        controllerPath: 'electronic-invoicing',
        operationPath: 'profiles',
      },
      {
        operationId:
          'ElectronicInvoiceConfigurationController.createNumberingRange',
        requestMethod: 'POST',
        controllerPath: 'electronic-invoicing',
        operationPath: 'ranges',
      },
      {
        operationId:
          'ElectronicInvoiceConfigurationController.deactivateNumberingRange',
        requestMethod: 'PATCH',
        controllerPath: 'electronic-invoicing',
        operationPath: 'ranges/:id/deactivate',
      },
    ]) {
      expect(
        operations.find(
          ({ operationId }) => operationId === expected.operationId,
        ),
      ).toMatchObject({
        ...expected,
        policy: AuthorizationPolicyKind.RBAC,
        roles: [UserRole.ADMIN],
        requiresAuthentication: true,
        requiresActiveTenant: true,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      });
    }

    expect(countBy(operations, 'policy')).toEqual({
      [AuthorizationPolicyKind.UNAUTHENTICATED]: 12,
      [AuthorizationPolicyKind.AUTHENTICATED]: 78,
      [AuthorizationPolicyKind.RBAC]: 166,
    });
    expect(countBy(operations, 'source')).toEqual({
      [AuthorizationClassificationSource.EXPLICIT]: 90,
      [AuthorizationClassificationSource.EXISTING_RBAC]: 166,
    });
    expect(
      operations.filter(
        ({ source }) =>
          source === AuthorizationClassificationSource.LEGACY_INFERRED,
      ),
    ).toEqual([]);
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'CustomerReceiptsController.findReceivableInvoices',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'billing/customers/:id/receivable-invoices',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'CustomerReceiptsController.findInvoiceApplications',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'billing/invoices/:id/receipts',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'CustomerReceiptsController.create',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'billing/receipts',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'CustomerReceiptsController.reverse',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'billing/receipts/:id/reversal',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId ===
          'EmployeeImportController.downloadPilaAffiliationsTemplate',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'employees/import',
      operationPath: 'pila-affiliations/template',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeeImportController.importPilaAffiliations',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      controllerPath: 'employees/import',
      operationPath: 'pila-affiliations',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId ===
          'EmployeeImportController.downloadPilaWorkLocationsTemplate',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'employees/import',
      operationPath: 'pila-work-locations/template',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeeImportController.importPilaWorkLocations',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      controllerPath: 'employees/import',
      operationPath: 'pila-work-locations',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId ===
          'EmployeeImportController.downloadPilaWorkAssignmentsTemplate',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'employees/import',
      operationPath: 'pila-work-assignments/template',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeeImportController.importPilaWorkAssignments',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      controllerPath: 'employees/import',
      operationPath: 'pila-work-assignments',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.getPilaPreparation',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'payroll/periods/:id/pila-preparation',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PilaWorkCentersController.listCenters',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'pila-centros-trabajo',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PilaWorkCentersController.createCenter',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'pila-centros-trabajo',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'ExpedienteDocsController.uploadManual',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'employees/:id/expediente',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeesController.listSocialSecurityAffiliations',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: ':id/afiliaciones-seguridad-social',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeesController.createSocialSecurityAffiliation',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: ':id/afiliaciones-seguridad-social',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) => operationId === 'PilaWorkLocationsController.list',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PilaWorkLocationsController.create',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PilaWorkLocationsController.close',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });

    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.updatePilaPaymentDate',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      operationPath: 'payroll/periods/:id/fecha-prevista-pago-pila',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) => operationId === 'PayrollController.findPilaEvents',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'payroll/periods/:id/pila-events',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.createPilaEvent',
      ),
    ).toMatchObject({
      requestMethod: 'POST',
      operationPath: 'payroll/periods/:id/pila-events',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'PayrollController.deletePilaEvent',
      ),
    ).toMatchObject({
      requestMethod: 'DELETE',
      operationPath: 'payroll/pila-events/:eventId',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'TenantBrandingController.getPilaEmployerProfile',
      ),
    ).toMatchObject({
      requestMethod: 'GET',
      operationPath: 'pila',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'TenantBrandingController.updatePilaEmployerProfile',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      operationPath: 'pila',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
    expect(
      operations.find(
        ({ operationId }) =>
          operationId === 'EmployeesController.closeSocialSecurityAffiliation',
      ),
    ).toMatchObject({
      requestMethod: 'PATCH',
      operationPath: ':id/afiliaciones-seguridad-social/:affiliationId',
      policy: AuthorizationPolicyKind.RBAC,
      roles: [UserRole.ADMIN, UserRole.OPERADOR],
      requiresAuthentication: true,
      requiresActiveTenant: true,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
  });

  it('detects a declaration that contradicts the effective legacy policy', () => {
    @Controller('ambiguous')
    class AmbiguousController {
      @Authenticated()
      @Get()
      findAll() {}
    }

    const [operation] = classifier.classifyController(AmbiguousController);

    expect(operation.status).toBe(AuthorizationClassificationStatus.AMBIGUOUS);
    expect(operation.reasons).toContain(
      'La política explícita AUTHENTICATED contradice el comportamiento actual UNAUTHENTICATED.',
    );
  });

  it('detects operations explicitly marked as pending a decision', () => {
    @Controller('pending')
    class PendingController {
      @AuthorizationDecisionPending('Requiere decisión del módulo propietario.')
      @Get()
      findAll() {}
    }

    const [operation] = classifier.classifyController(PendingController);

    expect(operation.status).toBe(
      AuthorizationClassificationStatus.PENDING_DECISION,
    );
    expect(operation.reasons).toEqual([
      'Requiere decisión del módulo propietario.',
    ]);
  });

  it('recognizes all three approved policy categories', () => {
    @UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
    @Controller('classified')
    class ClassifiedController {
      @Unauthenticated()
      @Get('public')
      publicOperation() {}

      @Authenticated()
      @Get('authenticated')
      authenticatedOperation() {}

      @Roles(UserRole.ADMIN)
      @Get('restricted')
      restrictedOperation() {}
    }

    const operations = classifier.classifyController(ClassifiedController);

    expect(
      operations.map(({ policy, status }) => ({ policy, status })),
    ).toEqual([
      {
        policy: AuthorizationPolicyKind.UNAUTHENTICATED,
        status: AuthorizationClassificationStatus.AMBIGUOUS,
      },
      {
        policy: AuthorizationPolicyKind.AUTHENTICATED,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      },
      {
        policy: AuthorizationPolicyKind.RBAC,
        status: AuthorizationClassificationStatus.CLASSIFIED,
      },
    ]);
  });

  it('classifies PlatformS2sGuard as authentication for deny-by-default', () => {
    expect(
      Reflect.getMetadata(AUTHENTICATION_GUARD_KEY, PlatformS2sGuard),
    ).toBe(true);

    const operation = classifier
      .classifyModuleGraph(AppModule)
      .find(
        ({ operationId }) =>
          operationId === 'PlatformTenantsController.findOne',
      );

    expect(operation).toMatchObject({
      requestMethod: 'GET',
      controllerPath: 'platform/admin/v1/tenants',
      operationPath: ':tenantId',
      policy: AuthorizationPolicyKind.AUTHENTICATED,
      source: AuthorizationClassificationSource.EXPLICIT,
      requiresAuthentication: true,
      requiresActiveTenant: false,
      status: AuthorizationClassificationStatus.CLASSIFIED,
    });
  });
});

function countBy(
  operations: ReturnType<AuthorizationSurfaceClassifier['classifyModuleGraph']>,
  field: 'policy' | 'source',
): Record<string, number> {
  return operations.reduce<Record<string, number>>((counts, operation) => {
    const value = operation[field];
    if (value) counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}
