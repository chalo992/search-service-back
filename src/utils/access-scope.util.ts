import { AccountDocument, Role } from '../models/account.schema';

/**
 * Qué datos puede ver/modificar quien hace el request.
 * - Un usuario normal: solo sus propios sitios (y sus snapshots/documentos).
 * - Un admin: los de cualquier usuario.
 */
export interface AccessScope {
  accountId: string;
  isAdmin: boolean;
}

export function scopeOf(
  account: Pick<AccountDocument, '_id' | 'role'>,
): AccessScope {
  return {
    accountId: String(account._id),
    isAdmin: account.role === Role.ADMIN,
  };
}

/** Filtro de sitios según el alcance: el admin no se restringe por dueño. */
export function siteFilter(
  scope: AccessScope,
  extra: Record<string, unknown> = {},
) {
  return scope.isAdmin ? { ...extra } : { ...extra, owner: scope.accountId };
}

/** ¿Puede acceder a un recurso cuyo sitio pertenece a `ownerId`? */
export function canAccessOwner(scope: AccessScope, ownerId: unknown): boolean {
  return scope.isAdmin || String(ownerId) === scope.accountId;
}
