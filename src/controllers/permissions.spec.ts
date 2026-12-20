import 'reflect-metadata';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { Role } from '../models/account.schema';
import { SitesController } from './sites.controller';
import { DocumentsController } from './documents.controller';
import { SnapshotsController } from './snapshots.controller';
import { AdminController } from './admin.controller';
import { ChatController } from './chat.controller';

const roles = (target: any, method: string) =>
  Reflect.getMetadata(ROLES_KEY, target.prototype[method]);

describe('Permisos por rol', () => {
  it('solo el admin crea, prueba, edita, elimina y crawlea sitios', () => {
    for (const m of ['create', 'preview', 'update', 'remove', 'crawl']) {
      expect(roles(SitesController, m)).toEqual([Role.ADMIN]);
    }
  });

  it('el usuario normal puede ver sus sitios, snapshots y documentos', () => {
    expect(roles(SitesController, 'findAll')).toBeUndefined();
    expect(roles(SitesController, 'findOne')).toBeUndefined();
    for (const m of ['findBySite', 'findOne', 'findDocuments']) {
      expect(roles(SnapshotsController, m)).toBeUndefined();
    }
    expect(roles(DocumentsController, 'findAll')).toBeUndefined();
  });

  it('solo el admin crea o borra documentos a mano', () => {
    expect(roles(DocumentsController, 'create')).toEqual([Role.ADMIN]);
    expect(roles(DocumentsController, 'remove')).toEqual([Role.ADMIN]);
  });

  it('todo /admin es solo para admin', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminController)).toEqual([
      Role.ADMIN,
    ]);
  });

  it('chat: el usuario usa su conversación y el admin la bandeja de entrada', () => {
    for (const m of ['getMine', 'sendMine', 'markMineRead'])
      expect(roles(ChatController, m)).toEqual([Role.USER]);
    for (const m of [
      'listConversations',
      'start',
      'getConversation',
      'sendAsAdmin',
      'markReadAsAdmin',
    ]) {
      expect(roles(ChatController, m)).toEqual([Role.ADMIN]);
    }
    expect(roles(ChatController, 'stream')).toBeUndefined();
    expect(roles(ChatController, 'unread')).toBeUndefined();
  });
});
