import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { DIVIPOLA_MGN_2025_MUNICIPALITIES } from '../dane/divipola-mgn-2025';
import { TenantPrismaService } from '../tenant-prisma/tenant-prisma.service';
import { UpdateIssuerFiscalLocationDto } from './dto/update-issuer-fiscal-location.dto';

const DANE_CATALOG_ID = 'DANE_DIVIPOLA_MGN_2025';

const issuerLocationSelect = {
  direccion: true,
  municipioId: true,
  municipioCodigo: true,
  municipioNombre: true,
  departamento: true,
  catalogId: true,
  catalogVersion: true,
} as const;

@Injectable()
export class ElectronicInvoiceIssuerLocationService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async get() {
    return this.tenantPrisma.execute(async (prisma, context) => {
      this.assertAdmin(context.rol);
      const location = await prisma.electronicInvoiceIssuerLocation.findUnique({
        where: { tenantId: context.tenantId },
        select: issuerLocationSelect,
      });
      return {
        ubicacionFiscal: location,
        referencia: { catalogId: DANE_CATALOG_ID, catalogVersion: '2025' },
      };
    });
  }

  async update(userId: string, dto: UpdateIssuerFiscalLocationDto) {
    return this.tenantPrisma.execute(async (prisma, context) => {
      this.assertAdmin(context.rol);
      const [currentLocation, municipality] = await Promise.all([
        prisma.electronicInvoiceIssuerLocation.findUnique({
          where: { tenantId: context.tenantId },
          select: issuerLocationSelect,
        }),
        prisma.municipioDane.findUnique({
          where: { id: dto.municipioId },
          select: { id: true, codigo: true, nombre: true, departamento: true },
        }),
      ]);

      if (!municipality || !/^\d{5}$/.test(municipality.codigo)) {
        throw new BadRequestException(
          'El municipio seleccionado no es válido.',
        );
      }

      const reference = DIVIPOLA_MGN_2025_MUNICIPALITIES.find(
        (candidate) => candidate.codigo === municipality.codigo,
      );
      if (!reference) {
        throw new ConflictException(
          'El municipio no está incluido en la referencia local DANE DIVIPOLA MGN 2025.',
        );
      }

      const nextValues = {
        direccion: dto.direccion.trim(),
        municipioId: municipality.id,
        municipioCodigo: reference.codigo,
        municipioNombre: reference.nombre,
        departamento: reference.departamento,
        catalogId: DANE_CATALOG_ID,
        catalogVersion: '2025',
      };
      const changedFields = (
        Object.keys(nextValues) as (keyof typeof nextValues)[]
      ).filter((field) => currentLocation?.[field] !== nextValues[field]);

      if (changedFields.length === 0 && currentLocation) {
        return {
          ubicacionFiscal: currentLocation,
          referencia: {
            catalogId: DANE_CATALOG_ID,
            municipalityCode: reference.codigo,
            municipalityName: reference.nombre,
            department: reference.departamento,
          },
          changed: false,
        };
      }

      const updated = await prisma.electronicInvoiceIssuerLocation.upsert({
        where: { tenantId: context.tenantId },
        create: { tenantId: context.tenantId, ...nextValues },
        update: nextValues,
        select: issuerLocationSelect,
      });

      await this.audit.log(
        {
          tenantId: context.tenantId,
          userId,
          action: 'ELECTRONIC_INVOICE_ISSUER_LOCATION_UPDATED',
          entityType: 'ElectronicInvoiceIssuerLocation',
          entityId: context.tenantId,
          metadata: {
            fields: changedFields,
            municipalityCode: reference.codigo,
            referenceCatalog: DANE_CATALOG_ID,
            referenceVersion: '2025',
            reason: dto.motivo,
          },
        },
        prisma,
      );

      return {
        ubicacionFiscal: updated,
        referencia: {
          catalogId: DANE_CATALOG_ID,
          municipalityCode: reference.codigo,
          municipalityName: reference.nombre,
          department: reference.departamento,
        },
        changed: true,
      };
    });
  }

  private assertAdmin(role: string): void {
    if (role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Se requiere rol ADMIN para administrar la ubicación fiscal.',
      );
    }
  }
}
