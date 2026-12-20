import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AdminService } from '../services/admin.service';
import { Roles } from '../decorators/roles.decorator';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument, Role } from '../models/account.schema';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import {
  AdminAccountsQueryDto,
  AdminSitesQueryDto,
  SetAccountStatusDto,
} from '../dto/admin-query.dto';

/**
 * Endpoints exclusivos de administradores (rol "admin" en la colección `accounts`).
 * Para ver/editar/crawlear el sitio de cualquier usuario, el admin usa los mismos
 * endpoints de /sites/:id y /snapshots/:id: allí el alcance ya contempla su rol.
 */
@ApiTags('admin')
@ApiBearerAuth()
@Roles(Role.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Métricas globales (solo admin)' })
  stats() {
    return this.adminService.stats();
  }

  @Get('accounts')
  @ApiOperation({ summary: 'Lista de cuentas registradas (solo admin)' })
  listAccounts(@Query() query: AdminAccountsQueryDto) {
    return this.adminService.listAccounts(query);
  }

  @Patch('accounts/:id/status')
  @ApiOperation({
    summary: 'Habilita o deshabilita una cuenta de usuario (solo admin)',
  })
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: SetAccountStatusDto })
  setStatus(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: SetAccountStatusDto,
    @CurrentAccount() account: AccountDocument,
  ) {
    return this.adminService.setAccountDisabled(
      id,
      dto.disabled,
      String(account._id),
    );
  }

  @Get('sites')
  @ApiOperation({
    summary: 'Todos los sitios del sistema con su dueño (solo admin)',
  })
  listSites(@Query() query: AdminSitesQueryDto) {
    return this.adminService.listSites(query);
  }
}
