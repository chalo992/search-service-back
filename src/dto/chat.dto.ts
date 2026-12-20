import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MAX_MESSAGE_LENGTH } from '../models/message.schema';
import { PaginationQueryDto } from './pagination-query.dto';

export class SendMessageDto {
  @ApiProperty({ type: String, maxLength: MAX_MESSAGE_LENGTH })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'El mensaje está vacío' })
  @MaxLength(MAX_MESSAGE_LENGTH)
  text: string;
}

export class MessagesQueryDto {
  @ApiPropertyOptional({
    type: String,
    description:
      'Trae los mensajes anteriores a este id (paginación hacia atrás)',
  })
  @IsOptional()
  @IsMongoId()
  before?: string;

  @ApiPropertyOptional({ type: Number, default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

export class ConversationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: String,
    description: 'Busca por nombre o email del usuario',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class StartConversationDto {
  @ApiProperty({ type: String, description: 'Id de la cuenta del usuario' })
  @IsMongoId()
  userId: string;
}
