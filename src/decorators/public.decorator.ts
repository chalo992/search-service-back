import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Marca un endpoint como público: no requiere login (JWT de Auth0). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
