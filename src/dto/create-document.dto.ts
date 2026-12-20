import {
  IsMongoId,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDocumentDto {
  @ApiProperty({ type: String, description: 'Id del Site al que pertenece' })
  @IsMongoId()
  site: string;

  @ApiProperty({ type: String })
  @IsUrl()
  url: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    type: Object,
    description: 'Datos arbitrarios extraídos por el extractorScript del Site',
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, any>;
}
