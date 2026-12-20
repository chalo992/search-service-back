import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AccountDocument } from '../models/account.schema';

/** Inyecta la cuenta autenticada (por JWT o por API Key). */
export const CurrentAccount = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AccountDocument =>
    ctx.switchToHttp().getRequest().account,
);
