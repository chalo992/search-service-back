import 'reflect-metadata';
import { SiteSchema } from './site.schema';
import { SnapshotSchema } from './snapshot.schema';
import { DocumentSchema } from './document.schema';
import { ConversationSchema } from './conversation.schema';
import { MessageSchema } from './message.schema';

/**
 * Regresión: con @nestjs/mongoose 12 + Mongoose 9, `type: Types.ObjectId` en @Prop
 * crea el campo como "Mixed" y los ids no se convierten (las búsquedas fallan).
 * Las referencias tienen que ser ObjectId de verdad.
 */
describe('Campos de referencia', () => {
  const cases: [string, any, string][] = [
    ['sites.owner', SiteSchema, 'owner'],
    ['sites.lastSnapshot', SiteSchema, 'lastSnapshot'],
    ['snapshots.site', SnapshotSchema, 'site'],
    ['documents.site', DocumentSchema, 'site'],
    ['documents.snapshot', DocumentSchema, 'snapshot'],
    ['conversations.user', ConversationSchema, 'user'],
    ['messages.conversation', MessageSchema, 'conversation'],
    ['messages.conversationUser', MessageSchema, 'conversationUser'],
    ['messages.sender', MessageSchema, 'sender'],
  ];
  it.each(cases)('%s es ObjectId', (_name, schema, path) => {
    expect(schema.path(path).instance).toBe('ObjectId');
  });
});
