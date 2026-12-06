import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from './prisma.service';

describe('PrismaService startup logging', () => {
  it('does not log or rethrow a datasource error that may contain credentials', async () => {
    const config = {
      get: jest
        .fn()
        .mockReturnValue(
          'postgresql://staging_runtime:synthetic-password@localhost:5432/test?schema=public',
        ),
    } as unknown as ConfigService;
    const service = new PrismaService(config);
    const secretMarker = 'synthetic-database-password-canary';
    const safeLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    service.$connect = jest
      .fn()
      .mockRejectedValue(new Error(`connection failed for ${secretMarker}`));
    service.$disconnect = jest.fn().mockResolvedValue(undefined);

    try {
      await expect(service.onModuleInit()).rejects.toThrow(
        'Prisma Client could not connect to the database.',
      );
      expect(safeLog).toHaveBeenCalledWith(
        'Prisma Client: Error al conectar con la base de datos.',
      );
      expect(JSON.stringify(safeLog.mock.calls)).not.toContain(secretMarker);
    } finally {
      safeLog.mockRestore();
      await service.$disconnect();
    }
  });
});
