import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import configuration from './configuration';

const validateConfiguration = {
  provide: 'APP_CONFIGURATION_VALIDATED',
  inject: [ConfigService],
  useFactory: (config: ConfigService): true => {
    for (const [name, value] of [
      ['DATABASE_URL', config.get<string>('databaseUrl')],
      ['JWT_SECRET', config.get<string>('jwt.secret')],
      ['AUDIT_LOG_SIGNING_KEY', config.get<string>('auditLog.signingKey')],
    ] as const) {
      if (!value) {
        throw new Error(`FATAL: ${name} no está configurada.`);
      }
    }

    const encodedAuditKey = config.get<string>('auditLog.signingKey');
    if (!encodedAuditKey) throw new Error('AUDIT_LOG_SIGNING_KEY is required.');
    const decodedAuditKey = Buffer.from(encodedAuditKey, 'base64');
    if (
      decodedAuditKey.length < 32 ||
      decodedAuditKey.toString('base64') !== encodedAuditKey
    ) {
      throw new Error(
        'FATAL: AUDIT_LOG_SIGNING_KEY debe ser Base64 canónico de al menos 32 bytes.',
      );
    }

    const auditKeyId = config.get<string>('auditLog.signingKeyId') ?? 'v1';
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(auditKeyId)) {
      throw new Error('FATAL: AUDIT_LOG_SIGNING_KEY_ID no es válido.');
    }

    if (config.get<string>('jwt.secret') === 'dev-secret-key-321-go') {
      new Logger('AppConfigModule').warn(
        'ADVERTENCIA: JWT_SECRET está usando el valor inseguro por defecto.',
      );
    }
    return true;
  },
};

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
  ],
  providers: [validateConfiguration],
})
export class AppConfigModule implements OnModuleInit {
  private readonly logger = new Logger(AppConfigModule.name);

  onModuleInit() {
    this.logger.log('Configuración crítica validada.');
  }
}
