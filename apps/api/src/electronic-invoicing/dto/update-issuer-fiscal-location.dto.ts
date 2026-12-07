import { Transform } from 'class-transformer';
import {
  IsUUID,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

function trimValue({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateIssuerFiscalLocationDto {
  @Transform(trimValue)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  direccion: string;

  @Transform(trimValue)
  @IsUUID()
  municipioId: string;

  @Transform(trimValue)
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  motivo: string;
}
