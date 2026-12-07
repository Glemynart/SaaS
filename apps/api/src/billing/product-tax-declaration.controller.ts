import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Authenticated } from '../auth/authorization/authorization-policy';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateProductTaxDeclarationDto } from './dto/create-product-tax-declaration.dto';
import { RecordProductTaxDecisionDto } from './dto/record-product-tax-decision.dto';
import { TransitionProductTaxDecisionDto } from './dto/transition-product-tax-decision.dto';
import { ProductTaxDeclarationService } from './product-tax-declaration.service';
import { ProductTaxReviewService } from './product-tax-review.service';

@Authenticated()
@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('billing/products/:productServiceId/tax-declarations')
export class ProductTaxDeclarationController {
  constructor(
    private readonly declarations: ProductTaxDeclarationService,
    private readonly review: ProductTaxReviewService,
  ) {}

  @Get()
  list(@Param('productServiceId') productServiceId: string) {
    return this.declarations.list(productServiceId);
  }

  @Post()
  create(
    @CurrentUser() user: CurrentUserPayload,
    @Param('productServiceId') productServiceId: string,
    @Body() dto: CreateProductTaxDeclarationDto,
  ) {
    return this.declarations.create(user.userId, productServiceId, dto);
  }

  @Get('access')
  access(@Param('productServiceId') productServiceId: string) {
    return this.review.access(productServiceId);
  }

  @Post(':declarationId/decisions')
  decide(
    @CurrentUser() user: CurrentUserPayload,
    @Param('productServiceId') productServiceId: string,
    @Param('declarationId') declarationId: string,
    @Body() dto: RecordProductTaxDecisionDto,
  ) {
    return this.review.decide(
      user.userId,
      productServiceId,
      declarationId,
      dto,
    );
  }

  @Post(':declarationId/decisions/:decisionId/revoke')
  revoke(
    @CurrentUser() user: CurrentUserPayload,
    @Param('productServiceId') productServiceId: string,
    @Param('declarationId') declarationId: string,
    @Param('decisionId') decisionId: string,
    @Body() dto: TransitionProductTaxDecisionDto,
  ) {
    return this.review.transition(
      user.userId,
      productServiceId,
      declarationId,
      decisionId,
      'REVOKE',
      dto,
    );
  }

  @Post(':declarationId/decisions/:decisionId/supersede')
  supersede(
    @CurrentUser() user: CurrentUserPayload,
    @Param('productServiceId') productServiceId: string,
    @Param('declarationId') declarationId: string,
    @Param('decisionId') decisionId: string,
    @Body() dto: TransitionProductTaxDecisionDto,
  ) {
    return this.review.transition(
      user.userId,
      productServiceId,
      declarationId,
      decisionId,
      'SUPERSEDE',
      dto,
    );
  }
}
