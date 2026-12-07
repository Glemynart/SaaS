import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { TenantsModule } from '../tenants/tenants.module';
import { ElectronicInvoiceConfigurationController } from './electronic-invoice-configuration.controller';
import { ElectronicInvoiceConfigurationService } from './electronic-invoice-configuration.service';
import { ElectronicInvoiceTransmissionService } from './electronic-invoice-transmission.service';
import { FiscalTaxTreatmentController } from './fiscal-tax-treatment.controller';
import { FiscalTaxTreatmentService } from './fiscal-tax-treatment.service';
import { TaxAuthorityCapabilityService } from '../billing/tax-authority-capability.service';

@Module({
  imports: [AuditModule, TenantsModule],
  controllers: [
    ElectronicInvoiceConfigurationController,
    FiscalTaxTreatmentController,
  ],
  providers: [
    ElectronicInvoiceConfigurationService,
    ElectronicInvoiceTransmissionService,
    FiscalTaxTreatmentService,
    TaxAuthorityCapabilityService,
  ],
  exports: [
    ElectronicInvoiceConfigurationService,
    ElectronicInvoiceTransmissionService,
  ],
})
export class ElectronicInvoicingModule {}
