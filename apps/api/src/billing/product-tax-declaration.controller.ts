import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';

@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('billing/products/:productServiceId/tax-declarations')
export class ProductTaxDeclarationController {
  constructor(private readonly declarations: ProductTaxDeclarationService) {}

  @Roles(UserRole.ADMIN)
  @Get()
  list(@Param('productServiceId') productServiceId: string) {
    return this.declarations.list(productServiceId);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Param('productServiceId') productServiceId: string,
    @Body() dto: CreateProductTaxDeclarationDto,
  ) {
    return this.declarations.create(user.userId, productServiceId, dto);
  }
}
