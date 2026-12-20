import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  IsMongoId,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const EXTRACTOR_EXAMPLE = `function extract(request, response) {
  let $ = response.$; // o: cheerio.load(response.body)
  return [{
    name: $('title').text(),
    url: request.url,
    description: $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || $('p').text()
  }];
}`;

const RESOLVER_EXAMPLE = `function pageResolver(request, response) {
  let $ = response.$;
  var links = [];
  $("a").each(function () { links.push(this.href); });
  return links;
}`;

export class CreateSiteDto {
  @ApiProperty({ type: String, example: 'Mi sitio' })
  @IsString()
  name: string;

  @ApiProperty({ type: String, example: 'https://example.com' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  url: string;

  @ApiProperty({
    type: Number,
    description: 'Niveles de profundidad a crawlear (1 = solo la home)',
    example: 2,
  })
  @IsInt()
  @Min(1)
  @Max(10)
  depth: number;

  @ApiProperty({
    type: Number,
    description: 'Frecuencia en minutos',
    example: 60,
  })
  @IsInt()
  @Min(1)
  frequency: number;

  @ApiProperty({
    type: String,
    description:
      'Document extractor: snippet JS con function extract(request, response). Disponibles: cheerio, response.$, response.body',
    example: EXTRACTOR_EXAMPLE,
  })
  @IsString()
  extractorScript: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Page resolver (opcional): function pageResolver(request, response) que devuelve un array de URLs',
    example: RESOLVER_EXAMPLE,
  })
  @IsOptional()
  @IsString()
  pageResolverScript?: string;

  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiPropertyOptional({
    type: String,
    description:
      'Id de la cuenta (usuario) a la que se asigna el sitio. Si se omite, queda a nombre del admin que lo crea.',
  })
  @IsOptional()
  @IsMongoId()
  owner?: string;
}
