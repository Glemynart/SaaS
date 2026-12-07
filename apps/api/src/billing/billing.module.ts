import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { TenantsModule } from '../tenants/tenants.module';
import { AccountingModule } from '../accounting/accounting.module';
import { CustomerReceiptsController } from './customer-receipts.controller';
import { CustomerReceiptsService } from './customer-receipts.service';
import { ProductTaxDeclarationController } from './product-tax-declaration.controller';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';
import { ProductTaxReviewService } from './product-tax-review.service';
import { TaxAuthorityCapabilityService } from './tax-authority-capability.service';
import { TaxAuthorityController } from './tax-authority.controller';
import { TaxAuthorityDelegationService } from './tax-authority-delegation.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TenantsModule, AccountingModule, AuditModule],
  controllers: [
    BillingController,
    CustomerReceiptsController,
    ProductTaxDeclarationController,
    TaxAuthorityController,
  ],
  providers: [
    BillingService,
    CustomerReceiptsService,
    ProductTaxDeclarationService,
    ProductTaxReviewService,
    TaxAuthorityCapabilityService,
    TaxAuthorityDelegationService,
  ],
})
export class BillingModule {}
