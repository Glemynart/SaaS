import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ProductTaxDeclarationComponentKind,
  ProductTaxReferenceSystem,
} from '@prisma/client';

function trimOptionalString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateProductTaxDeclarationComponentDto {
  @IsEnum(ProductTaxDeclarationComponentKind)
  componentKind: ProductTaxDeclarationComponentKind;

  @IsEnum(ProductTaxReferenceSystem)
  referenceSystem: ProductTaxReferenceSystem;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @Matches(/\S/)
  @MaxLength(80)
  referenceCode: string;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  referenceLabelSnapshot: string;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  sourceLabel: string;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(80)
  @IsOptional()
  sourceVersion?: string | null;

  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(500)
  @IsOptional()
  sourceReference?: string | null;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(100)
  @IsOptional()
  declaredRate?: number | null;
}

export class CreateProductTaxDeclarationDto {
  @IsUUID()
  idempotencyKey: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsOptional()
  declaredEffectiveFrom?: string | null;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsOptional()
  declaredEffectiveTo?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateProductTaxDeclarationComponentDto)
  components: CreateProductTaxDeclarationComponentDto[];
}
