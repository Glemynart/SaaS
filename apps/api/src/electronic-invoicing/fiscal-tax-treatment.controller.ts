import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Authenticated } from '../auth/authorization/authorization-policy';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ApplyFiscalTaxTreatmentDto } from './dto/apply-fiscal-tax-treatment.dto';
import { FiscalTaxTreatmentService } from './fiscal-tax-treatment.service';

@Authenticated()
@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing')
export class FiscalTaxTreatmentController {
  constructor(private readonly treatments: FiscalTaxTreatmentService) {}

  @Get('invoices/:invoiceId/preparation-draft/tax-treatment-status')
  readDraftLineStatus(
    @CurrentUser() user: CurrentUserPayload,
    @Param('invoiceId') invoiceId: string,
    @Query('environment') environment: string | undefined,
  ) {
    return this.treatments.readDraftLineStatus(
      user.userId,
      invoiceId,
      environment,
    );
  }

  @Post('lines/:lineId/tax-treatment-snapshot')
  apply(
    @CurrentUser() user: CurrentUserPayload,
    @Param('lineId') lineId: string,
    @Body() dto: ApplyFiscalTaxTreatmentDto,
  ) {
    return this.treatments.apply(user.userId, lineId, dto);
  }
}
