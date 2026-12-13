import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ReplaceElectronicInvoicePreparationDraftDto } from './electronic-invoice-preparation.dto';
import { ElectronicInvoicePreparationService } from './electronic-invoice-preparation.service';

@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing')
export class ElectronicInvoicePreparationController {
  constructor(
    private readonly preparation: ElectronicInvoicePreparationService,
  ) {}

  @Roles(UserRole.ADMIN)
  @Get('invoices/:invoiceId/preparation-draft')
  buildDraft(
    @Param('invoiceId') invoiceId: string,
    @Query('environment') environment: string | undefined,
  ) {
    return this.preparation.buildDraft(invoiceId, environment);
  }

  @Roles(UserRole.ADMIN)
  @Post('invoices/:invoiceId/preparation-draft')
  persistDraft(
    @Param('invoiceId') invoiceId: string,
    @Query('environment') environment: string | undefined,
  ) {
    return this.preparation.persistDraft(invoiceId, environment);
  }

  @Roles(UserRole.ADMIN)
  @Get('invoices/:invoiceId/preparation-draft/history')
  readDraftHistory(
    @Param('invoiceId') invoiceId: string,
    @Query('environment') environment: string | undefined,
  ) {
    return this.preparation.readDraftHistory(invoiceId, environment);
  }

  @Roles(UserRole.ADMIN)
  @Post('invoices/:invoiceId/preparation-draft/replace')
  replaceDraft(
    @Param('invoiceId') invoiceId: string,
    @Query('environment') environment: string | undefined,
    @Body() dto: ReplaceElectronicInvoicePreparationDraftDto,
  ) {
    return this.preparation.replaceDraft(invoiceId, environment, dto);
  }
}
