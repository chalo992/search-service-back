import { jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';
import { AccountsService } from '../services/accounts.service';

describe('ApiKeyGuard', () => {
  const account = { _id: 'acc1' };
  const accounts = {
    findByApiKey: jest.fn(async (key: string) =>
      key === 'valid-key' ? account : null,
    ),
  } as unknown as AccountsService;
  const guard = new ApiKeyGuard(accounts);
  const ctx = (headers: Record<string, string>) => {
    const req: any = { headers };
    return {
      req,
      ctx: { switchToHttp: () => ({ getRequest: () => req }) } as any,
    };
  };

  it.each([['valid-key'], ['ApiKey valid-key'], ['Bearer valid-key']])(
    'acepta Authorization: %s',
    async (h) => {
      const { req, ctx: c } = ctx({ authorization: h });
      await expect(guard.canActivate(c)).resolves.toBe(true);
      expect(req.account).toBe(account);
    },
  );

  it('rechaza sin key o con key inválida', async () => {
    await expect(guard.canActivate(ctx({}).ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(ctx({ authorization: 'nope' }).ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('hashea la key con SHA-256', () => {
    expect(AccountsService.hashApiKey('abc')).toHaveLength(64);
  });
});
