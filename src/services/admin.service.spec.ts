import { BadRequestException } from '@nestjs/common';
import { AdminService } from './admin.service';
import { Role } from '../models/account.schema';

describe('AdminService.setAccountDisabled', () => {
  const accounts: Record<string, any> = {
    user1: {
      _id: 'user1',
      role: Role.USER,
      disabled: false,
      save: async () => undefined,
    },
    admin2: {
      _id: 'admin2',
      role: Role.ADMIN,
      disabled: false,
      save: async () => undefined,
    },
  };
  const accountModel: any = {
    findById: (id: string) => ({ exec: async () => accounts[id] ?? null }),
  };
  const service = new AdminService(
    accountModel,
    {} as any,
    {} as any,
    {} as any,
  );

  it('deshabilita y vuelve a habilitar a un usuario normal', async () => {
    await expect(
      service.setAccountDisabled('user1', true, 'admin1'),
    ).resolves.toMatchObject({ disabled: true });
    await expect(
      service.setAccountDisabled('user1', false, 'admin1'),
    ).resolves.toMatchObject({ disabled: false });
  });

  it('no permite deshabilitarse a sí mismo', async () => {
    await expect(
      service.setAccountDisabled('admin1', true, 'admin1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no permite tocar a otro admin (se gestionan desde la DB)', async () => {
    await expect(
      service.setAccountDisabled('admin2', true, 'admin1'),
    ).rejects.toThrow(/base de datos/);
  });
});
