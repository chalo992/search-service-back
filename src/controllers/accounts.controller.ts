import { Controller, Delete, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccountsService } from '../services/accounts.service';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { AccountDocument } from '../models/account.schema';

@ApiTags('accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get('me')
  @ApiOperation({
    summary: 'Datos de la cuenta logueada (se crea en el primer login SSO)',
  })
  me(@CurrentAccount() account: AccountDocument) {
    return {
      id: account._id,
      email: account.email,
      name: account.name,
      picture: account.picture,
      role: account.role ?? 'user',
      hasApiKey: !!account.apiKeyPrefix,
      apiKeyPrefix: account.apiKeyPrefix,
      apiKeyCreatedAt: account.apiKeyCreatedAt,
    };
  }

  @Post('me/api-key')
  @ApiOperation({
    summary:
      'Genera (o regenera) la API Key de la cuenta para usar GET /search',
  })
  generateApiKey(@CurrentAccount() account: AccountDocument) {
    return this.accountsService.generateApiKey(String(account._id));
  }

  @Delete('me/api-key')
  @ApiOperation({ summary: 'Revoca la API Key actual' })
  revokeApiKey(@CurrentAccount() account: AccountDocument) {
    return this.accountsService.revokeApiKey(String(account._id));
  }
}
