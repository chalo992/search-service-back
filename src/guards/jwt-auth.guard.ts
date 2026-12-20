import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AccountsService } from '../services/accounts.service';

/**
 * Guard global de Single Sign On.
 * Valida el access token (JWT RS256) emitido por Auth0 contra sus claves públicas (JWKS).
 * Auth0 se encarga del login con Google; el backend solo verifica el token.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly accountsService: AccountsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();

    // Solo para desarrollo local: AUTH_DISABLED=true usa una cuenta ficticia.
    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      request.account = await this.accountsService.findOrCreateFromClaims({
        sub: 'dev|local',
        email: 'dev@localhost',
        name: 'Usuario de desarrollo',
      });
      this.assertEnabled(request.account);
      return true;
    }

    const domain = this.normalizeDomain(
      this.config.get<string>('AUTH0_DOMAIN'),
    );
    const audience = this.config.get<string>('AUTH0_AUDIENCE');
    if (!domain || !audience) {
      throw new InternalServerErrorException(
        'Auth0 no está configurado (faltan AUTH0_DOMAIN / AUTH0_AUDIENCE)',
      );
    }

    const token = this.extractBearer(request.headers?.authorization);
    if (!token)
      throw new UnauthorizedException(
        'Falta el header Authorization: Bearer <token>',
      );

    let payload: JWTPayload;
    try {
      this.jwks ??= createRemoteJWKSet(
        new URL(`https://${domain}/.well-known/jwks.json`),
      );
      ({ payload } = await jwtVerify(token, this.jwks, {
        issuer: `https://${domain}/`,
        audience,
      }));
    } catch (err) {
      this.logger.debug(`Token inválido: ${(err as Error).message}`);
      throw new UnauthorizedException('Token inválido o expirado');
    }

    // Los access tokens de Auth0 no traen email/nombre. Se aceptan claims con
    // namespace (ej. https://search-service/email, vía una Action) y, si no hay,
    // se piden una sola vez al endpoint /userinfo de Auth0 para guardarlos en la cuenta.
    const ns = this.config.get<string>('AUTH0_CLAIMS_NAMESPACE');
    const claim = (key: string) =>
      (payload[key] ?? (ns ? payload[`${ns}/${key}`] : undefined)) as
        string | undefined;
    const claims = {
      sub: payload.sub,
      email: claim('email'),
      name: claim('name'),
      picture: claim('picture'),
    };
    if (!claims.email && payload.sub) {
      const existing = await this.accountsService.findByAuthId(payload.sub);
      if (!existing?.email) {
        const info = await this.fetchUserInfo(domain, token);
        claims.email ??= info?.email;
        claims.name ??= info?.name;
        claims.picture ??= info?.picture;
      }
    }

    request.account = await this.accountsService.findOrCreateFromClaims(claims);
    this.assertEnabled(request.account);
    return true;
  }

  private assertEnabled(account?: { disabled?: boolean }) {
    if (account?.disabled) {
      throw new ForbiddenException(
        'Tu cuenta está deshabilitada. Contactá a un administrador.',
      );
    }
  }

  private async fetchUserInfo(
    domain: string,
    token: string,
  ): Promise<{ email?: string; name?: string; picture?: string } | null> {
    try {
      const res = await fetch(`https://${domain}/userinfo`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      });
      return res.ok ? await res.json() : null;
    } catch (err) {
      this.logger.debug(`No se pudo leer /userinfo: ${(err as Error).message}`);
      return null;
    }
  }

  private extractBearer(header?: string): string | undefined {
    if (!header) return undefined;
    const [type, value] = header.split(' ');
    return type?.toLowerCase() === 'bearer' && value ? value.trim() : undefined;
  }

  private normalizeDomain(domain?: string): string | undefined {
    return domain?.replace(/^https?:\/\//, '').replace(/\/+$/, '') || undefined;
  }
}
