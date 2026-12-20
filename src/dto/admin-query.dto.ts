import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from './pagination-query.dto';
import { Role } from '../models/account.schema';

export class AdminAccountsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: String,
    description: 'Busca por nombre o email',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;
}

export class AdminSitesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Busca por nombre o URL' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Solo los sitios de esta cuenta',
  })
  @IsOptional()
  @IsMongoId()
  owner?: string;
}

export class SetAccountStatusDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'true = deshabilitar la cuenta',
  })
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  disabled: boolean;
}
