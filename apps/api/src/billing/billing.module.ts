import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { TenantsModule } from '../tenants/tenants.module';
import { AccountingModule } from '../accounting/accounting.module';
import { CustomerReceiptsController } from './customer-receipts.controller';
import { CustomerReceiptsService } from './customer-receipts.service';
import { ProductTaxDeclarationController } from './product-tax-declaration.controller';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TenantsModule, AccountingModule, AuditModule],
  controllers: [
    BillingController,
    CustomerReceiptsController,
    ProductTaxDeclarationController,
  ],
  providers: [
    BillingService,
    CustomerReceiptsService,
    ProductTaxDeclarationService,
  ],
})
export class BillingModule {}
