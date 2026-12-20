import {
  Injectable,
  Logger,
  MessageEvent,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { filter, interval, map, merge, Observable, of, Subject } from 'rxjs';
import { Message } from '../models/message.schema';
import { Conversation } from '../models/conversation.schema';
import { Role } from '../models/account.schema';

export type ChatEvent =
  | {
      type: 'message';
      userId: string;
      conversationId: string;
      message: Record<string, unknown>;
    }
  | {
      type: 'conversation';
      userId: string;
      conversation: Record<string, unknown>;
    };

interface StreamAccount {
  _id: unknown;
  role?: Role;
}

/**
 * Reparte los eventos del chat a las conexiones abiertas (SSE).
 *
 * En el cluster (3 nodos detrás de Nginx) el usuario y el admin pueden estar
 * conectados a nodos distintos. Por eso cada nodo escucha los cambios de las
 * colecciones `messages` y `conversations` con Change Streams de MongoDB y los
 * reenvía a sus propias conexiones. Si los Change Streams no están disponibles
 * (Mongo sin replica set), se publica directamente en memoria del nodo.
 */
@Injectable()
export class ChatEventsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ChatEventsService.name);
  private readonly events$ = new Subject<ChatEvent>();
  private readonly heartbeatMs =
    (Number(process.env.CHAT_HEARTBEAT_SECONDS) || 25) * 1000;
  private readonly useChangeStreams =
    process.env.CHAT_CHANGE_STREAMS !== 'false';
  private streamsHealthy = false;
  private streams: { close: () => unknown }[] = [];
  private stopping = false;

  constructor(
    @InjectModel(Message.name) private readonly messageModel: Model<Message>,
    @InjectModel(Conversation.name)
    private readonly conversationModel: Model<Conversation>,
  ) {}

  onApplicationBootstrap() {
    if (this.useChangeStreams) this.watch();
  }

  async onApplicationShutdown() {
    this.stopping = true;
    this.events$.complete();
    await Promise.all(
      this.streams.map((s) =>
        Promise.resolve(s.close()).catch(() => undefined),
      ),
    );
  }

  /**
   * Publica un evento generado en este nodo. Si los Change Streams funcionan,
   * el evento llega (a este y a los demás nodos) por ahí; si no, se emite directo.
   */
  publishLocal(event: ChatEvent) {
    if (!this.streamsHealthy) this.events$.next(event);
  }

  /** Flujo SSE para una cuenta: el admin recibe todo, el usuario solo lo de su conversación. */
  streamFor(account: StreamAccount): Observable<MessageEvent> {
    const isAdmin = account.role === Role.ADMIN;
    const accountId = String(account._id);
    const chat$ = this.events$.pipe(
      filter((e) => isAdmin || e.userId === accountId),
      map((e): MessageEvent => ({ type: e.type, data: e })),
    );
    // Mantiene viva la conexión a través de proxies (Nginx corta conexiones inactivas)
    const ping$ = interval(this.heartbeatMs).pipe(
      map((): MessageEvent => ({ type: 'ping', data: {} })),
    );
    return merge(
      of<MessageEvent>({
        type: 'ready',
        data: { role: isAdmin ? Role.ADMIN : Role.USER },
      }),
      chat$,
      ping$,
    );
  }

  static toConversationEvent(conv: Record<string, any>): ChatEvent {
    const userId = String(conv.user?._id ?? conv.user);
    return { type: 'conversation', userId, conversation: conv };
  }

  static toMessageEvent(msg: Record<string, any>): ChatEvent {
    return {
      type: 'message',
      userId: String(msg.conversationUser),
      conversationId: String(msg.conversation),
      message: msg,
    };
  }

  private watch() {
    if (this.stopping) return;
    try {
      const messages = this.messageModel.watch([
        { $match: { operationType: 'insert' } },
      ]);
      const conversations = this.conversationModel.watch(
        [
          {
            $match: { operationType: { $in: ['insert', 'update', 'replace'] } },
          },
        ],
        { fullDocument: 'updateLookup' },
      );
      this.streams = [messages, conversations];
      this.streamsHealthy = true;

      messages.on(
        'change',
        (c: any) =>
          c.fullDocument &&
          this.events$.next(ChatEventsService.toMessageEvent(c.fullDocument)),
      );
      conversations.on(
        'change',
        (c: any) =>
          c.fullDocument &&
          this.events$.next(
            ChatEventsService.toConversationEvent(c.fullDocument),
          ),
      );

      const onError = (err: Error) => {
        if (!this.streamsHealthy) return;
        this.streamsHealthy = false;
        this.logger.warn(
          `Change Streams del chat no disponibles (${err.message}); uso eventos locales. Reintento en 15 s`,
        );
        this.streams.forEach((s) =>
          Promise.resolve(s.close()).catch(() => undefined),
        );
        setTimeout(() => this.watch(), 15_000).unref?.();
      };
      messages.on('error', onError);
      conversations.on('error', onError);
    } catch (err) {
      this.streamsHealthy = false;
      this.logger.warn(
        `No se pudieron abrir los Change Streams del chat: ${(err as Error).message}`,
      );
    }
  }
}
