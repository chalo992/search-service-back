import { SetMetadata } from '@nestjs/common';
import { Role } from '../models/account.schema';

export const ROLES_KEY = 'roles';

/** Restringe un controller o endpoint a ciertos roles. Ej: @Roles(Role.ADMIN) */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
