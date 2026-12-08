import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ElectronicInvoicePreflightService } from './electronic-invoice-preflight.service';

@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing')
export class ElectronicInvoicePreflightController {
  constructor(private readonly preflight: ElectronicInvoicePreflightService) {}

  @Roles(UserRole.ADMIN)
  @Get('invoices/:invoiceId/preflight')
  evaluate(@Param('invoiceId') invoiceId: string) {
    return this.preflight.evaluateBillingInvoice(invoiceId);
  }
}
