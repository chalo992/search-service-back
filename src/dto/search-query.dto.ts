import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

export class SearchQueryDto extends PaginationQueryDto {
  @ApiProperty({
    type: String,
    description: 'Keyphrase. Ej: palabra1+palabra2 o "frase exacta"',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  q: string;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'true = buscar en todos los snapshots; false = solo en el último de cada sitio',
  })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  allSnapshots?: boolean = false;
}
