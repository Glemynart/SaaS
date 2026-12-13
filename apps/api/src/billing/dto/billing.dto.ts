import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsNumber,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  Min,
  IsEmail,
  IsIn,
  IsUUID,
  IsDateString,
  MaxLength,
  MinLength,
  ArrayMaxSize,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { InvoiceStatus } from '@prisma/client';

function trimOptionalString(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class FiscalProductServiceReferenceInputDto {
  @IsIn(['001', '010', '020', '999'])
  schemeId: '001' | '010' | '020' | '999';

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  code: string;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(512)
  @IsOptional()
  schemeName?: string | null;
}

export enum CustomerStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}
export class CreateCustomerDto {
  @IsString() @IsNotEmpty() razonSocial: string;
  @IsString() @IsNotEmpty() nit: string;
  @IsEmail() @IsOptional() email?: string;
  @IsString() @IsOptional() telefono?: string;
  @IsString() @IsOptional() direccion?: string;
  @IsString() @IsOptional() terceroId?: string | null;
}

export class UpdateCustomerDto {
  @IsString() @IsOptional() razonSocial?: string;
  @IsString() @IsOptional() nit?: string;
  @IsString() @IsOptional() email?: string;
  @IsString() @IsOptional() telefono?: string;
  @IsString() @IsOptional() direccion?: string;
  @IsString() @IsOptional() terceroId?: string | null;
  @IsEnum(CustomerStatus) @IsOptional() status?: CustomerStatus;
}

export class CreateProductDto {
  @IsString() @IsNotEmpty() nombre: string;
  @IsString() @IsOptional() descripcion?: string;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(120)
  @IsOptional()
  unidadComercial?: string | null;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(32)
  @IsOptional()
  fiscalUnitCode?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => FiscalProductServiceReferenceInputDto)
  fiscalProductReferences?: FiscalProductServiceReferenceInputDto[] | null;
  @IsNumber() @Min(0) precio: number;
  @IsIn([0, 5, 19]) impuesto: number;
}

export class UpdateProductDto {
  @IsString() @IsOptional() nombre?: string;
  @IsString() @IsOptional() descripcion?: string;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(120)
  @IsOptional()
  unidadComercial?: string | null;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(32)
  @IsOptional()
  fiscalUnitCode?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => FiscalProductServiceReferenceInputDto)
  fiscalProductReferences?: FiscalProductServiceReferenceInputDto[] | null;
  @IsNumber() @Min(0) @IsOptional() precio?: number;
  @IsIn([0, 5, 19]) @IsOptional() impuesto?: number;
  @IsOptional() activo?: boolean;
}

export class InvoiceItemDto {
  @IsString() @IsOptional() productServiceId?: string;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(120)
  @IsOptional()
  unidadComercial?: string | null;
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(32)
  @IsOptional()
  fiscalUnitCode?: string | null;
  @IsString() @IsNotEmpty() descripcion: string;
  @IsNumber() @Min(0.001) cantidad: number;
  @IsNumber() @Min(0) valorUnitario: number;
  @IsIn([0, 5, 19]) porcentajeImpuesto: number;
}

export class CreateInvoiceDto {
  @IsString() @IsNotEmpty() customerId: string;
  @IsString() @IsNotEmpty() numero: string;
  @IsDateString() fechaVencimiento: string;
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemDto)
  items: InvoiceItemDto[];
}

export class UpdateInvoiceStatusDto {
  @IsEnum(InvoiceStatus) @IsNotEmpty() status: InvoiceStatus;
  @IsString() @IsOptional() motivo?: string;
}

export enum ReceiptMethod {
  EFECTIVO = 'EFECTIVO',
  TRANSFERENCIA = 'TRANSFERENCIA',
}

export class InvoiceReceiptAllocationDto {
  @IsUUID() invoiceId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
}

export class CreateCustomerReceiptDto {
  @IsUUID() customerId: string;
  @IsDateString() fechaRecibo: string;
  @IsEnum(ReceiptMethod) medio: ReceiptMethod;
  @IsString() @IsOptional() @MaxLength(120) referencia?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) monto: number;
  @IsUUID() idempotencyKey: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => InvoiceReceiptAllocationDto)
  aplicaciones: InvoiceReceiptAllocationDto[];
}

export class ReverseCustomerReceiptDto {
  @IsString() @MinLength(3) @MaxLength(500) reason: string;
}
