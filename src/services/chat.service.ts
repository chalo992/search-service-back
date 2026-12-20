import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Conversation } from '../models/conversation.schema';
import { Message } from '../models/message.schema';
import { Account, AccountDocument, Role } from '../models/account.schema';
import { ChatEventsService } from './chat-events.service';
import { ConversationsQueryDto, MessagesQueryDto } from '../dto/chat.dto';

const USER_FIELDS = 'name email picture role disabled';
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Chat de soporte: cada usuario tiene una conversación con los administradores. */
@Injectable()
export class ChatService {
  constructor(
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<Conversation>,
    @InjectModel(Message.name) private readonly messageModel: Model<Message>,
    @InjectModel(Account.name) private readonly accountModel: Model<Account>,
    private readonly events: ChatEventsService,
  ) {}

  // ---------------------------------------------------------------- usuario

  /** Conversación del usuario logueado (se crea la primera vez) con sus últimos mensajes. */
  async getMine(account: AccountDocument, query: MessagesQueryDto) {
    const conversation = await this.getOrCreateFor(String(account._id));
    const messages = await this.listMessages(String(conversation._id), query);
    return { conversation, ...messages };
  }

  async sendMine(account: AccountDocument, text: string) {
    const conversation = await this.getOrCreateFor(String(account._id));
    return this.send(String(conversation._id), account, text);
  }

  async markMineRead(account: AccountDocument) {
    const conversation = await this.conversationModel
      .findOne({ user: account._id })
      .exec();
    if (!conversation) return { unread: 0 };
    return this.markRead(String(conversation._id), Role.USER);
  }

  // ---------------------------------------------------------------- admin

  /** Bandeja de entrada de los admins: conversaciones ordenadas por último mensaje. */
  async listConversations({ page = 1, limit = 20, q }: ConversationsQueryDto) {
    const filter: Record<string, unknown> = {};
    if (q?.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      const users = await this.accountModel
        .find({ $or: [{ name: rx }, { email: rx }] })
        .select('_id')
        .lean()
        .exec();
      filter.user = { $in: users.map((u) => u._id) };
    } else {
      // Sin búsqueda: solo las que tienen mensajes
      filter.lastMessageAt = { $ne: null };
    }
    const [items, total] = await Promise.all([
      this.conversationModel
        .find(filter)
        .populate('user', USER_FIELDS)
        .sort({ unreadForAdmin: -1, lastMessageAt: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.conversationModel.countDocuments(filter).exec(),
    ]);
    return { page, limit, total, items };
  }

  /** Abre (o crea) la conversación con un usuario, por ej. desde la lista de usuarios. */
  async startWith(userId: string) {
    const user = await this.accountModel
      .findById(userId)
      .select('role')
      .lean()
      .exec();
    if (!user) throw new NotFoundException(`Cuenta ${userId} no encontrada`);
    if (user.role === Role.ADMIN)
      throw new BadRequestException(
        'El chat es entre usuarios y administradores',
      );
    const conversation = await this.getOrCreateFor(userId);
    return this.getConversation(String(conversation._id));
  }

  async getConversation(id: string) {
    const conversation = await this.conversationModel
      .findById(id)
      .populate('user', USER_FIELDS)
      .lean()
      .exec();
    if (!conversation)
      throw new NotFoundException(`Conversación ${id} no encontrada`);
    return conversation;
  }

  async getConversationWithMessages(id: string, query: MessagesQueryDto) {
    const conversation = await this.getConversation(id);
    return { conversation, ...(await this.listMessages(id, query)) };
  }

  async sendAsAdmin(
    conversationId: string,
    account: AccountDocument,
    text: string,
  ) {
    await this.getConversation(conversationId);
    return this.send(conversationId, account, text);
  }

  async markReadAsAdmin(conversationId: string) {
    await this.getConversation(conversationId);
    return this.markRead(conversationId, Role.ADMIN);
  }

  // ---------------------------------------------------------------- ambos

  /** Cantidad de mensajes sin leer para el badge del menú. */
  async unreadCount(account: AccountDocument) {
    if (account.role === Role.ADMIN) {
      const [res] = await this.conversationModel
        .aggregate<{ total: number; conversations: number }>([
          { $match: { unreadForAdmin: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              total: { $sum: '$unreadForAdmin' },
              conversations: { $sum: 1 },
            },
          },
        ])
        .exec();
      return {
        unread: res?.total ?? 0,
        conversations: res?.conversations ?? 0,
      };
    }
    const conversation = await this.conversationModel
      .findOne({ user: account._id })
      .select('unreadForUser')
      .lean()
      .exec();
    return {
      unread: conversation?.unreadForUser ?? 0,
      conversations: conversation?.unreadForUser ? 1 : 0,
    };
  }

  // ---------------------------------------------------------------- internos

  private getOrCreateFor(userId: string) {
    return this.conversationModel
      .findOneAndUpdate(
        { user: userId },
        {
          $setOnInsert: {
            user: new Types.ObjectId(userId),
            unreadForAdmin: 0,
            unreadForUser: 0,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
  }

  private async listMessages(
    conversationId: string,
    { before, limit = 50 }: MessagesQueryDto,
  ) {
    const filter: Record<string, unknown> = { conversation: conversationId };
    if (before) filter._id = { $lt: new Types.ObjectId(before) };
    const docs = await this.messageModel
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean()
      .exec();
    const hasMore = docs.length > limit;
    return { messages: docs.slice(0, limit).reverse(), hasMore };
  }

  private async send(
    conversationId: string,
    account: AccountDocument,
    rawText: string,
  ) {
    const text = rawText?.trim();
    if (!text) throw new BadRequestException('El mensaje está vacío');
    const role = account.role === Role.ADMIN ? Role.ADMIN : Role.USER;
    const conversation = await this.conversationModel
      .findById(conversationId)
      .select('user')
      .lean()
      .exec();
    if (!conversation)
      throw new NotFoundException(
        `Conversación ${conversationId} no encontrada`,
      );

    const message = await this.messageModel.create({
      conversation: conversationId,
      conversationUser: conversation.user,
      sender: account._id,
      senderRole: role,
      senderName:
        account.name ||
        account.email ||
        (role === Role.ADMIN ? 'Administrador' : 'Usuario'),
      text,
    });

    const now = message.createdAt ?? new Date();
    const updated = await this.conversationModel
      .findByIdAndUpdate(
        conversationId,
        {
          $set: {
            lastMessageAt: now,
            lastMessagePreview: text.slice(0, 140),
            lastMessageFrom: role,
            // quien escribe ya leyó todo lo anterior
            ...(role === Role.ADMIN
              ? { adminLastReadAt: now, unreadForAdmin: 0 }
              : { userLastReadAt: now, unreadForUser: 0 }),
          },
          $inc:
            role === Role.ADMIN ? { unreadForUser: 1 } : { unreadForAdmin: 1 },
        },
        { returnDocument: 'after' },
      )
      .populate('user', USER_FIELDS)
      .lean()
      .exec();

    const plain = message.toObject();
    this.events.publishLocal(ChatEventsService.toMessageEvent(plain));
    if (updated)
      this.events.publishLocal(ChatEventsService.toConversationEvent(updated));
    return { message: plain, conversation: updated };
  }

  private async markRead(conversationId: string, role: Role) {
    const now = new Date();
    const updated = await this.conversationModel
      .findByIdAndUpdate(
        conversationId,
        {
          $set:
            role === Role.ADMIN
              ? { unreadForAdmin: 0, adminLastReadAt: now }
              : { unreadForUser: 0, userLastReadAt: now },
        },
        { returnDocument: 'after' },
      )
      .populate('user', USER_FIELDS)
      .lean()
      .exec();
    if (updated)
      this.events.publishLocal(ChatEventsService.toConversationEvent(updated));
    return { unread: 0, conversation: updated };
  }
}
