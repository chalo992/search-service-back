import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { SnapshotsService } from '../services/snapshots.service';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { DocumentsQueryDto } from '../dto/documents-query.dto';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument } from '../models/account.schema';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { scopeOf } from '../utils/access-scope.util';

@ApiTags('snapshots')
@ApiBearerAuth()
@Controller()
export class SnapshotsController {
  constructor(private readonly snapshotsService: SnapshotsService) {}

  @Get('sites/:siteId/snapshots')
  @ApiOperation({
    summary: 'Lista las "fotos" (ejecuciones del crawler) de un sitio',
  })
  @ApiParam({ name: 'siteId', type: String })
  findBySite(
    @Param('siteId', ParseObjectIdPipe) siteId: string,
    @Query() pagination: PaginationQueryDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.snapshotsService.findBySite(
      siteId,
      scopeOf(account),
      pagination,
    );
  }

  @Get('snapshots/:id')
  @ApiOperation({
    summary: 'Detalle de un snapshot (estado, páginas, errores)',
  })
  @ApiParam({ name: 'id', type: String })
  findOne(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.snapshotsService.findOne(id, scopeOf(account));
  }

  @Get('snapshots/:id/documents')
  @ApiOperation({ summary: 'Documentos extraídos en un snapshot' })
  @ApiParam({ name: 'id', type: String })
  findDocuments(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() pagination: DocumentsQueryDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.snapshotsService.findDocuments(
      id,
      scopeOf(account),
      pagination,
    );
  }
}
