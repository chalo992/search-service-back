import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiParam, ApiTags } from '@nestjs/swagger';
import { DocumentsService } from '../services/documents.service';
import { CreateDocumentDto } from '../dto/create-document.dto';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument } from '../models/account.schema';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { scopeOf } from '../utils/access-scope.util';
import { Roles } from '../decorators/roles.decorator';
import { Role } from '../models/account.schema';

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiBody({ type: CreateDocumentDto })
  create(
    @Body() createDocumentDto: CreateDocumentDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.documentsService.create(createDocumentDto, scopeOf(account));
  }

  @Get()
  findAll(
    @Query() pagination: PaginationQueryDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.documentsService.findAll(scopeOf(account), pagination);
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: String })
  findOne(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.documentsService.findOne(id, scopeOf(account));
  }

  @Get('site/:siteId')
  @ApiParam({ name: 'siteId', type: String })
  findBySite(
    @Param('siteId', ParseObjectIdPipe) siteId: string,
    @Query() pagination: PaginationQueryDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.documentsService.findBySite(
      siteId,
      scopeOf(account),
      pagination,
    );
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.documentsService.remove(id, scopeOf(account));
  }
}
