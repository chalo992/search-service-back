import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AccountsService } from '../services/accounts.service';

/**
 * Autoriza las búsquedas con la API Key de la cuenta.
 * Acepta: "Authorization: <key>", "Authorization: ApiKey <key>",
 * "Authorization: Bearer <key>" o el header "x-api-key: <key>".
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly accountsService: AccountsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const raw: string | undefined =
      request.headers?.['x-api-key'] ?? request.headers?.authorization;
    const apiKey = raw?.replace(/^(apikey|bearer)\s+/i, '').trim();
    if (!apiKey)
      throw new UnauthorizedException(
        'Falta la API Key en el header Authorization',
      );

    const account = await this.accountsService.findByApiKey(apiKey);
    if (!account) throw new UnauthorizedException('API Key inválida');
    if (account.disabled)
      throw new ForbiddenException(
        'La cuenta de esta API Key está deshabilitada',
      );

    request.account = account;
    return true;
  }
}
