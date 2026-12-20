import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { Account, AccountDocument, Role } from '../models/account.schema';

export interface IdentityClaims {
  sub?: string;
  email?: string;
  name?: string;
  picture?: string;
}

@Injectable()
export class AccountsService {
  constructor(
    @InjectModel(Account.name) private readonly accountModel: Model<Account>,
  ) {}

  static hashApiKey(apiKey: string): string {
    return createHash('sha256').update(apiKey).digest('hex');
  }

  async findByAuthId(authProviderId: string): Promise<AccountDocument | null> {
    return this.accountModel
      .findOne({ authProviderId })
      .exec() as Promise<AccountDocument | null>;
  }

  /**
   * Busca la cuenta del usuario logueado por SSO o la crea la primera vez.
   * Toda cuenta nueva se crea SIEMPRE con rol "user": el rol nunca se toma del
   * token ni se modifica desde la app (los admins se asignan en la base de datos).
   */
  async findOrCreateFromClaims(
    claims: IdentityClaims,
  ): Promise<AccountDocument> {
    if (!claims.sub) throw new NotFoundException('El token no tiene "sub"');
    const profile: Partial<Account> = {};
    if (claims.email) profile.email = claims.email;
    if (claims.name) profile.name = claims.name;
    if (claims.picture) profile.picture = claims.picture;

    return this.accountModel
      .findOneAndUpdate(
        { authProviderId: claims.sub },
        {
          $set: { ...profile, lastSeenAt: new Date() },
          $setOnInsert: {
            authProviderId: claims.sub,
            role: Role.USER,
            disabled: false,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec() as Promise<AccountDocument>;
  }

  async findByApiKey(apiKey: string): Promise<AccountDocument | null> {
    return this.accountModel
      .findOne({ apiKeyHash: AccountsService.hashApiKey(apiKey) })
      .exec() as Promise<AccountDocument | null>;
  }

  /**
   * Genera (o regenera) la API Key de la cuenta: un UUID aleatorio.
   * Se devuelve en claro UNA sola vez; en la base queda solo su hash.
   */
  async generateApiKey(accountId: string) {
    const apiKey = randomUUID();
    const account = await this.accountModel
      .findByIdAndUpdate(
        accountId,
        {
          $set: {
            apiKeyHash: AccountsService.hashApiKey(apiKey),
            apiKeyPrefix: apiKey.slice(0, 8),
            apiKeyCreatedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!account) throw new NotFoundException('Cuenta no encontrada');
    return {
      apiKey,
      apiKeyPrefix: account.apiKeyPrefix,
      apiKeyCreatedAt: account.apiKeyCreatedAt,
      message:
        'Guardá esta API Key: no se vuelve a mostrar. Si la perdés, generá una nueva.',
    };
  }

  async revokeApiKey(accountId: string) {
    await this.accountModel
      .findByIdAndUpdate(accountId, {
        $unset: { apiKeyHash: 1, apiKeyPrefix: 1, apiKeyCreatedAt: 1 },
      })
      .exec();
    return { revoked: true };
  }
}
