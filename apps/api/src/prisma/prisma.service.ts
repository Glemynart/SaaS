import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config?: ConfigService) {
    const datasourceUrl = config?.get<string>('databaseUrl');
    if (config && !datasourceUrl) {
      throw new Error('DATABASE_URL is required by PrismaService.');
    }
    super(datasourceUrl ? { datasourceUrl } : {});
  }

  async onModuleInit() {
    try {
      await this.$connect();
      // Run a simple query to ensure the connection is active and responsive
      await this.$queryRaw`SELECT 1`;
      this.logger.log(
        'Prisma Client: Conexión exitosa a la base de datos PostgreSQL.',
      );
    } catch (error) {
      const candidateCode =
        error !== null && typeof error === 'object'
          ? (error as { code?: unknown }).code
          : undefined;
      const safeCode =
        typeof candidateCode === 'string' &&
        /^[A-Z][A-Z0-9_]{0,31}$/.test(candidateCode)
          ? ` (${candidateCode})`
          : '';
      this.logger.error(
        `Prisma Client: Error al conectar con la base de datos.${safeCode}`,
      );
      throw new Error('Prisma Client could not connect to the database.');
    }
  }

  cleanDb() {
    if (process.env.NODE_ENV === 'production') return;
    // Auxiliary method for future testing cleanups
  }
}
