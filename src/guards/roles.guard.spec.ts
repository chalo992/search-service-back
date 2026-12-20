import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { Role } from '../models/account.schema';
import {
  scopeOf,
  siteFilter,
  canAccessOwner,
} from '../utils/access-scope.util';

describe('RolesGuard', () => {
  const ctx = (account: unknown) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ account }) }),
    }) as any;
  const guardWith = (roles?: Role[]) =>
    new RolesGuard({ getAllAndOverride: () => roles } as unknown as Reflector);

  it('deja pasar si el endpoint no pide roles', () => {
    expect(guardWith(undefined).canActivate(ctx({ role: Role.USER }))).toBe(
      true,
    );
  });

  it('un admin accede a endpoints de admin', () => {
    expect(guardWith([Role.ADMIN]).canActivate(ctx({ role: Role.ADMIN }))).toBe(
      true,
    );
  });

  it('un usuario normal recibe 403 en endpoints de admin', () => {
    expect(() =>
      guardWith([Role.ADMIN]).canActivate(ctx({ role: Role.USER })),
    ).toThrow(ForbiddenException);
  });

  it('una cuenta vieja sin rol se trata como usuario normal', () => {
    expect(() => guardWith([Role.ADMIN]).canActivate(ctx({}))).toThrow(
      ForbiddenException,
    );
  });
});

describe('Alcance de acceso', () => {
  const user = scopeOf({ _id: 'u1', role: Role.USER } as any);
  const admin = scopeOf({ _id: 'a1', role: Role.ADMIN } as any);

  it('el usuario normal solo ve sus sitios', () => {
    expect(siteFilter(user, { _id: 's1' })).toEqual({ _id: 's1', owner: 'u1' });
    expect(canAccessOwner(user, 'u1')).toBe(true);
    expect(canAccessOwner(user, 'otro')).toBe(false);
  });

  it('el admin ve los sitios de cualquiera', () => {
    expect(siteFilter(admin, { _id: 's1' })).toEqual({ _id: 's1' });
    expect(canAccessOwner(admin, 'otro')).toBe(true);
  });
});
