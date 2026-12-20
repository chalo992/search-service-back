import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';

/** Paginación + filtro de texto para los documentos de un snapshot. */
export class DocumentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: String,
    description:
      'Filtra los documentos del snapshot que contienen este texto (sin distinguir mayúsculas). Busca en todo el snapshot, no solo en la página.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}
