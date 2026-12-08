import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TenantsModule } from '../tenants/tenants.module';
import { ElectronicInvoiceConfigurationController } from './electronic-invoice-configuration.controller';
import { ElectronicInvoiceConfigurationService } from './electronic-invoice-configuration.service';
import { ElectronicInvoiceTransmissionService } from './electronic-invoice-transmission.service';
import { FiscalTaxTreatmentController } from './fiscal-tax-treatment.controller';
import { FiscalTaxTreatmentService } from './fiscal-tax-treatment.service';
import { TaxAuthorityCapabilityService } from '../billing/tax-authority-capability.service';
import { ElectronicInvoiceUnitCatalogController } from './electronic-invoice-unit-catalog.controller';
import { ElectronicInvoiceIssuerLocationController } from './electronic-invoice-issuer-location.controller';
import { ElectronicInvoiceIssuerLocationService } from './electronic-invoice-issuer-location.service';
import { ElectronicInvoicePaymentDeclarationController } from './electronic-invoice-payment-declaration.controller';
import { ElectronicInvoicePaymentDeclarationService } from './electronic-invoice-payment-declaration.service';
import { ElectronicInvoicePreflightController } from './electronic-invoice-preflight.controller';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';

@Module({
  imports: [AuditModule, TenantsModule],
  controllers: [
    ElectronicInvoiceConfigurationController,
    FiscalTaxTreatmentController,
    ElectronicInvoiceUnitCatalogController,
    ElectronicInvoiceIssuerLocationController,
    ElectronicInvoicePaymentDeclarationController,
    ElectronicInvoicePreflightController,
  ],
  providers: [
    ElectronicInvoiceConfigurationService,
    ElectronicInvoiceTransmissionService,
    FiscalTaxTreatmentService,
    TaxAuthorityCapabilityService,
    ElectronicInvoiceIssuerLocationService,
    ElectronicInvoicePaymentDeclarationService,
    ElectronicInvoicePreflightService,
  ],
  exports: [
    ElectronicInvoiceConfigurationService,
    ElectronicInvoiceTransmissionService,
  ],
})
export class ElectronicInvoicingModule {}
