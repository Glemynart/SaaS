import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  Req,
  Ip,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { UserInvitationsService } from '../users/user-invitations.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ValidateResetTokenDto } from './dto/validate-reset-token.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { ActiveTenantGuard } from './guards/active-tenant.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { CurrentUserPayload } from './decorators/current-user.decorator';
import type { Request } from 'express';
import {
  Authenticated,
  Unauthenticated,
} from './authorization/authorization-policy';
import { AuthRateLimited } from '../security/auth-rate-limiting';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private passwordResetService: PasswordResetService,
    private readonly userInvitationsService: UserInvitationsService,
  ) {}

  @Unauthenticated()
  @Post('register')
  @AuthRateLimited('register')
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Unauthenticated()
  @Post('login')
  @AuthRateLimited('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Ip() ip: string) {
    const userAgent = req.headers['user-agent'];
    const result = await this.authService.login({
      ...dto,
      userAgent,
      ipAddress: ip,
    });
    return result;
  }

  @Unauthenticated()
  @Post('refresh')
  @AuthRateLimited('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Ip() ip: string,
  ) {
    const userAgent = req.headers['user-agent'];
    return this.authService.refresh(dto.refreshToken, userAgent, ip);
  }

  @Unauthenticated()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body() dto: RefreshDto) {
    await this.authService.logout(dto.refreshToken);
    return { message: 'Sesión cerrada exitosamente.' };
  }

  @Authenticated()
  @UseGuards(JwtAuthGuard, ActiveTenantGuard)
  @Get('me')
  getMe(@CurrentUser() user: CurrentUserPayload) {
    return user;
  }

  @Unauthenticated()
  @Post('forgot-password')
  @AuthRateLimited('forgotPassword')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body() dto: ForgotPasswordDto,
    @Req() req: Request,
    @Ip() ip: string,
  ) {
    const userAgent = req.headers['user-agent'];
    return this.passwordResetService.requestReset({
      tenantNit: dto.tenantNit,
      email: dto.email,
      ipAddress: ip,
      userAgent: String(userAgent ?? ''),
    });
  }

  @Unauthenticated()
  @Post('validate-reset-token')
  @AuthRateLimited('validateResetToken')
  @HttpCode(HttpStatus.OK)
  async validateResetToken(@Body() dto: ValidateResetTokenDto) {
    return this.passwordResetService.validateResetToken(dto?.token);
  }

  @Unauthenticated()
  @Post('reset-password')
  @AuthRateLimited('resetPassword')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
    @Ip() ip: string,
  ) {
    const userAgent = req.headers['user-agent'];
    return this.passwordResetService.consumeReset({
      token: dto.token,
      newPassword: dto.newPassword,
      ipAddress: ip,
      userAgent: String(userAgent ?? ''),
    });
  }

  @Unauthenticated()
  @Post('accept-invitation')
  @AuthRateLimited('resetPassword')
  @HttpCode(HttpStatus.OK)
  async acceptInvitation(
    @Body() dto: ResetPasswordDto,
    @Req() req: Request,
    @Ip() ip: string,
  ) {
    const userAgent = req.headers['user-agent'];
    return this.userInvitationsService.accept({
      token: dto.token,
      newPassword: dto.newPassword,
      ipAddress: ip,
      userAgent: String(userAgent ?? ''),
    });
  }
}
