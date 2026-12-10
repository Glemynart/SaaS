import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AppConfigModule } from './config/app-config.module';
import { PrismaModule } from './prisma/prisma.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { EmployeesModule } from './employees/employees.module';
import { DocumentTemplatesModule } from './document-templates/document-templates.module';
import { GeneratedDocumentsModule } from './generated-documents/generated-documents.module';
import { TenantBrandingModule } from './tenant-branding/tenant-branding.module';
import { ExpedienteDocsModule } from './expediente-docs/expediente-docs.module';
import { AlertsModule } from './alerts/alerts.module';
import { PayrollModule } from './payroll/payroll.module';
import { BillingModule } from './billing/billing.module';
import { AuditModule } from './audit/audit.module';
import { DaneModule } from './dane/dane.module';
import { SedesModule } from './sedes/sedes.module';
import { EmployeeImportModule } from './employee-import/employee-import.module';
import { ContractsModule } from './contracts/contracts.module';
import { LotesModule } from './lotes/lotes.module';
import { EmailModule } from './email/email.module';
import { StorageModule } from './storage/storage.module';
import { PdfRenderModule } from './pdf-render/pdf-render.module';
import { AccountingModule } from './accounting/accounting.module';
import { ThrottlerModule } from '@nestjs/throttler';
import { authThrottlerOptions } from './security/auth-rate-limiting';
import { ScheduleModule } from '@nestjs/schedule';
import { TenantContextModule } from './tenant-context/tenant-context.module';
import { TenantPrismaModule } from './tenant-prisma/tenant-prisma.module';
import { ContractualProfilesModule } from './contractual-profiles/contractual-profiles.module';
import { LaborRelationshipsModule } from './labor-relationships/labor-relationships.module';
import { DocumentProfileConfigurationsModule } from './document-profile-configurations/document-profile-configurations.module';
import { DocumentResolutionModule } from './document-resolution/document-resolution.module';
import { BatchDocumentGenerationModule } from './batch-document-generation/batch-document-generation.module';
import { HealthModule } from './health/health.module';
import { HttpObservabilityMiddleware } from './observability/http-observability.middleware';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { ElectronicInvoicingModule } from './electronic-invoicing/electronic-invoicing.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AppConfigModule,
    PrismaModule,
    TenantsModule,
    UsersModule,
    AuthModule,
    EmployeesModule,
    DocumentTemplatesModule,
    GeneratedDocumentsModule,
    TenantBrandingModule,
    ExpedienteDocsModule,
    AlertsModule,
    PayrollModule,
    BillingModule,
    ElectronicInvoicingModule,
    AuditModule,
    DaneModule,
    SedesModule,
    EmployeeImportModule,
    // Register the static /contracts/lotes routes before /contracts/:id.
    LotesModule,
    ContractsModule,
    EmailModule,
    StorageModule,
    PdfRenderModule,
    AccountingModule,
    TenantContextModule,
    TenantPrismaModule,
    ContractualProfilesModule,
    LaborRelationshipsModule,
    DocumentProfileConfigurationsModule,
    DocumentResolutionModule,
    BatchDocumentGenerationModule,
    HealthModule,
    PlatformAdminModule,
    ThrottlerModule.forRoot(authThrottlerOptions()),
    ScheduleModule.forRoot(),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(HttpObservabilityMiddleware).forRoutes('*');
  }
}
