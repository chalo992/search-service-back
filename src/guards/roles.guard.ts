import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { Role } from '../models/account.schema';

/**
 * Guard global que corre DESPUÉS de JwtAuthGuard: si el endpoint tiene @Roles(...),
 * verifica que la cuenta autenticada (leída de la base de datos) tenga uno de esos roles.
 * El rol nunca se toma del token ni del front: siempre de la colección `accounts`.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) return true;

    const account = context.switchToHttp().getRequest().account;
    const role: Role = account?.role ?? Role.USER;
    if (!required.includes(role)) {
      throw new ForbiddenException('No tenés permisos para esta acción');
    }
    return true;
  }
}
