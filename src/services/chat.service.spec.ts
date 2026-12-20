import { firstValueFrom, take, toArray, filter } from 'rxjs';
import { Types } from 'mongoose';
import { ChatService } from './chat.service';
import { ChatEventsService } from './chat-events.service';
import { Role } from '../models/account.schema';

/** Query encadenable mínima (populate/select/sort/limit/lean/exec) sobre un valor. */
const q = (get: () => any) => {
  const chain: any = {};
  for (const m of ['populate', 'select', 'sort', 'skip', 'limit', 'lean'])
    chain[m] = () => chain;
  chain.exec = async () => get();
  return chain;
};

function fakeModels() {
  const conversations: any[] = [];
  const messages: any[] = [];
  const apply = (doc: any, update: any) => {
    Object.assign(doc, update.$set ?? {});
    for (const [k, v] of Object.entries(update.$inc ?? {}))
      doc[k] = (doc[k] ?? 0) + (v as number);
    return doc;
  };
  const conversationModel: any = {
    findOneAndUpdate: (filter: any, update: any) =>
      q(() => {
        let c = conversations.find(
          (x) => String(x.user) === String(filter.user),
        );
        if (!c)
          conversations.push(
            (c = { _id: new Types.ObjectId(), ...update.$setOnInsert }),
          );
        return { ...c };
      }),
    findOne: (filter: any) =>
      q(
        () =>
          conversations.find((x) => String(x.user) === String(filter.user)) ??
          null,
      ),
    findById: (id: any) =>
      q(() => conversations.find((x) => String(x._id) === String(id)) ?? null),
    findByIdAndUpdate: (id: any, update: any) =>
      q(() => {
        const c = conversations.find((x) => String(x._id) === String(id));
        return c ? { ...apply(c, update) } : null;
      }),
  };
  const messageModel: any = {
    create: async (data: any) => {
      const m = { _id: new Types.ObjectId(), createdAt: new Date(), ...data };
      messages.push(m);
      return { ...m, toObject: () => ({ ...m }) };
    },
    find: (filter: any) =>
      q(() =>
        messages
          .filter((m) => String(m.conversation) === String(filter.conversation))
          .filter((m) => !filter._id || String(m._id) < String(filter._id.$lt))
          .sort((a, b) => (String(a._id) < String(b._id) ? 1 : -1)),
      ),
  };
  const accountModel: any = {};
  return {
    conversations,
    messages,
    conversationModel,
    messageModel,
    accountModel,
  };
}

describe('Chat', () => {
  const user = {
    _id: new Types.ObjectId(),
    role: Role.USER,
    name: 'María',
  } as any;
  const other = {
    _id: new Types.ObjectId(),
    role: Role.USER,
    name: 'Juan',
  } as any;
  const admin = {
    _id: new Types.ObjectId(),
    role: Role.ADMIN,
    name: 'Gonzalo',
  } as any;
  let events: ChatEventsService;
  let chat: ChatService;
  let db: ReturnType<typeof fakeModels>;

  beforeEach(() => {
    db = fakeModels();
    events = new ChatEventsService(db.messageModel, db.conversationModel); // sin Change Streams: eventos locales
    chat = new ChatService(
      db.conversationModel,
      db.messageModel,
      db.accountModel,
      events,
    );
  });

  it('el usuario escribe y el admin ve el mensaje sin leer', async () => {
    const { conversation } = await chat.sendMine(
      user,
      '  Hola, quiero agregar https://ejemplo.com  ',
    );
    expect(db.messages[0]).toMatchObject({
      text: 'Hola, quiero agregar https://ejemplo.com',
      senderRole: Role.USER,
    });
    expect(conversation).toMatchObject({
      unreadForAdmin: 1,
      unreadForUser: 0,
      lastMessageFrom: Role.USER,
    });
    expect(conversation.lastMessagePreview).toContain('ejemplo.com');
  });

  it('el admin responde: se marca leído para el admin y queda sin leer para el usuario', async () => {
    const { conversation } = await chat.sendMine(user, 'Hola');
    const res = await chat.sendAsAdmin(
      String(conversation._id),
      admin,
      'Listo, ya lo agregué',
    );
    expect(res.conversation).toMatchObject({
      unreadForAdmin: 0,
      unreadForUser: 1,
      lastMessageFrom: Role.ADMIN,
    });
    expect(res.message.senderName).toBe('Gonzalo');

    const read = await chat.markMineRead(user);
    expect(read.conversation).toMatchObject({ unreadForUser: 0 });
    expect(read.conversation.userLastReadAt).toBeInstanceOf(Date);
  });

  it('getMine devuelve los mensajes en orden cronológico', async () => {
    await chat.sendMine(user, 'uno');
    await chat.sendMine(user, 'dos');
    const { messages, hasMore } = await chat.getMine(user, { limit: 50 });
    expect(messages.map((m: any) => m.text)).toEqual(['uno', 'dos']);
    expect(hasMore).toBe(false);
  });

  it('rechaza mensajes vacíos', async () => {
    await expect(chat.sendMine(user, '   ')).rejects.toThrow(/vacío/);
  });

  it('tiempo real: el usuario recibe solo lo suyo y el admin recibe todo', async () => {
    const userEvents = firstValueFrom(
      events.streamFor(user).pipe(
        filter((e) => e.type === 'message'),
        take(1),
        toArray(),
      ),
    );
    const adminEvents = firstValueFrom(
      events.streamFor(admin).pipe(
        filter((e) => e.type === 'message'),
        take(2),
        toArray(),
      ),
    );
    await chat.sendMine(other, 'mensaje de Juan'); // no debe llegarle a María
    await chat.sendMine(user, 'mensaje de María');

    const u = await userEvents;
    const a = await adminEvents;
    expect(u.map((e: any) => e.data.message.text)).toEqual([
      'mensaje de María',
    ]);
    expect(a.map((e: any) => e.data.message.text)).toEqual([
      'mensaje de Juan',
      'mensaje de María',
    ]);
  });

  it('el stream arranca con un evento "ready"', async () => {
    const first = await firstValueFrom(events.streamFor(user));
    expect(first).toMatchObject({ type: 'ready', data: { role: Role.USER } });
  });
});
