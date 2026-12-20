import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SearchService } from '../services/search.service';
import { SearchQueryDto } from '../dto/search-query.dto';
import { Public } from '../decorators/public.decorator';
import { ApiKeyGuard } from '../guards/api-key.guard';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument } from '../models/account.schema';

/**
 * Endpoint pensado para integrarse en otros sitios:
 *   GET /search?q=palabra1+palabra2
 *   Authorization: <API Key generada>
 * No usa el login SSO (@Public) sino la API Key de la cuenta.
 */
@ApiTags('search')
@ApiSecurity('api-key')
@Public()
@UseGuards(ApiKeyGuard)
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({
    summary: 'Busca documentos por keyphrase (MongoDB $text). Requiere API Key',
  })
  search(
    @Query() query: SearchQueryDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.searchService.search(String(account._id), query);
  }
}
