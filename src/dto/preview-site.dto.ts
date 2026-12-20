import { IsOptional, IsString, IsUrl } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Datos para probar los scripts de un sitio contra una página, sin guardarlo. */
export class PreviewSiteDto {
  @ApiProperty({ type: String, example: 'https://example.com' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  url: string;

  @ApiProperty({ type: String })
  @IsString()
  extractorScript: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  pageResolverScript?: string;
}
