import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Authenticated } from '../auth/authorization/authorization-policy';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { searchUniqueFiscalUnitCandidates } from './domain/fiscal-unit-candidates';

@Authenticated()
@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('electronic-invoicing/catalogs')
export class ElectronicInvoiceUnitCatalogController {
  @Roles(UserRole.ADMIN, UserRole.OPERADOR)
  @Get('unit-of-measure')
  findUnitCandidates(@Query('search') search = '') {
    if (search.length > 100) {
      throw new BadRequestException(
        'La búsqueda de unidad supera el máximo permitido.',
      );
    }
    return searchUniqueFiscalUnitCandidates(search);
  }
}
