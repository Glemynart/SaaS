import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Authenticated } from '../auth/authorization/authorization-policy';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { CurrentUserPayload } from '../auth/decorators/current-user.decorator';
import { ActiveTenantGuard } from '../auth/guards/active-tenant.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateTaxCapabilityDelegationDto } from './dto/create-tax-capability-delegation.dto';
import { TaxAuthorityReasonDto } from './dto/tax-authority-reason.dto';
import { TaxAuthorityDelegationService } from './tax-authority-delegation.service';

@Authenticated()
@UseGuards(JwtAuthGuard, ActiveTenantGuard, RolesGuard)
@Controller('billing/tax-authority')
export class TaxAuthorityController {
  constructor(private readonly authority: TaxAuthorityDelegationService) {}

  @Get('capabilities')
  myCapabilities() {
    return this.authority.myCapabilities();
  }

  @Get('applicability-evidence')
  listApplicabilityEvidence() {
    return this.authority.listApplicabilityEvidence();
  }

  @Post('delegations')
  delegate(
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateTaxCapabilityDelegationDto,
  ) {
    return this.authority.delegate(user.userId, dto);
  }

  @Post('delegations/:grantId/revoke')
  revokeDelegation(
    @CurrentUser() user: CurrentUserPayload,
    @Param('grantId') grantId: string,
    @Body() dto: TaxAuthorityReasonDto,
  ) {
    return this.authority.revokeDelegation(user.userId, grantId, dto);
  }
}
