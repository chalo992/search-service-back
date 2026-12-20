import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { SitesService } from '../services/sites.service';
import { CreateSiteDto } from '../dto/create-site.dto';
import { UpdateSiteDto } from '../dto/update-site.dto';
import { PreviewSiteDto } from '../dto/preview-site.dto';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument } from '../models/account.schema';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { scopeOf } from '../utils/access-scope.util';
import { Roles } from '../decorators/roles.decorator';
import { Role } from '../models/account.schema';

@ApiTags('sites')
@ApiBearerAuth()
@Controller('sites')
export class SitesController {
  constructor(private readonly sitesService: SitesService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiBody({ type: CreateSiteDto })
  create(
    @Body() createSiteDto: CreateSiteDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.sitesService.create(createSiteDto, scopeOf(account));
  }

  @Post('preview')
  @Roles(Role.ADMIN)
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Prueba el extractor y el page resolver contra una URL, sin guardar nada',
  })
  @ApiBody({ type: PreviewSiteDto })
  preview(@Body() dto: PreviewSiteDto) {
    return this.sitesService.preview(dto);
  }

  @Get()
  findAll(@CurrentAccount() account: AccountDocument) {
    return this.sitesService.findAll(scopeOf(account));
  }

  @Get(':id')
  @ApiParam({ name: 'id', type: String })
  findOne(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.sitesService.findOne(id, scopeOf(account));
  }

  @Put(':id')
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: UpdateSiteDto })
  update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() updateSiteDto: UpdateSiteDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.sitesService.update(id, updateSiteDto, scopeOf(account));
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  remove(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.sitesService.remove(id, scopeOf(account));
  }

  @Post(':id/crawl')
  @Roles(Role.ADMIN)
  @HttpCode(202)
  @ApiOperation({
    summary: 'Dispara un crawling inmediato del sitio (además del programado)',
  })
  @ApiParam({ name: 'id', type: String })
  crawl(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.sitesService.requestCrawl(id, scopeOf(account));
  }
}
