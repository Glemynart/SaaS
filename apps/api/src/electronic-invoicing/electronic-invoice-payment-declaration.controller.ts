import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { RecordFiscalPaymentTermsDto } from './dto/record-fiscal-payment-terms.dto';
import { ElectronicInvoicePaymentDeclarationService } from './electronic-invoice-payment-declaration.service';

@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing/invoices/:invoiceId/payment-declaration')
export class ElectronicInvoicePaymentDeclarationController {
  constructor(
    private readonly declarations: ElectronicInvoicePaymentDeclarationService,
  ) {}

  @Roles(UserRole.ADMIN)
  @Get('pre-issue')
  async findBeforeIssue(@Param('invoiceId') invoiceId: string) {
    return {
      declaration: await this.declarations.findBeforeIssue(invoiceId),
    };
  }

  @Roles(UserRole.ADMIN)
  @Post('pre-issue')
  recordBeforeIssue(
    @CurrentUser() user: CurrentUserPayload,
    @Param('invoiceId') invoiceId: string,
    @Body() dto: RecordFiscalPaymentTermsDto,
  ) {
    return this.declarations.recordBeforeIssue(user.userId, invoiceId, dto);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  record(
    @CurrentUser() user: CurrentUserPayload,
    @Param('invoiceId') invoiceId: string,
    @Body() dto: RecordFiscalPaymentTermsDto,
  ) {
    return this.declarations.record(user.userId, invoiceId, dto);
  }
}
