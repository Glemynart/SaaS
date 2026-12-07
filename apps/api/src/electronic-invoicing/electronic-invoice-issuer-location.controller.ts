import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UpdateIssuerFiscalLocationDto } from './dto/update-issuer-fiscal-location.dto';
import { ElectronicInvoiceIssuerLocationService } from './electronic-invoice-issuer-location.service';

@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing/issuer-location')
export class ElectronicInvoiceIssuerLocationController {
  constructor(
    private readonly issuerLocation: ElectronicInvoiceIssuerLocationService,
  ) {}

  @Roles(UserRole.ADMIN)
  @Get()
  get() {
    return this.issuerLocation.get();
  }

  @Roles(UserRole.ADMIN)
  @Put()
  update(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: UpdateIssuerFiscalLocationDto,
  ) {
    return this.issuerLocation.update(user.userId, dto);
  }
}
