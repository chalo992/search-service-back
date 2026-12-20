import {
  Body,
  Controller,
  Get,
  HttpCode,
  MessageEvent,
  Param,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { ChatService } from '../services/chat.service';
import { ChatEventsService } from '../services/chat-events.service';
import { CurrentAccount } from '../decorators/current-account.decorator';
import { Roles } from '../decorators/roles.decorator';
import { AccountDocument, Role } from '../models/account.schema';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import {
  ConversationsQueryDto,
  MessagesQueryDto,
  SendMessageDto,
  StartConversationDto,
} from '../dto/chat.dto';

/**
 * Chat de soporte en tiempo real entre usuarios y administradores.
 * - Enviar / leer: endpoints REST.
 * - Recibir en vivo: GET /chat/stream (Server-Sent Events).
 */
@ApiTags('chat')
@ApiBearerAuth()
@Controller('chat')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly events: ChatEventsService,
  ) {}

  @Sse('stream')
  @ApiOperation({
    summary:
      'Eventos del chat en tiempo real (SSE). Usuario: su conversación; admin: todas',
  })
  stream(@CurrentAccount() account: AccountDocument): Observable<MessageEvent> {
    return this.events.streamFor(account);
  }

  @Get('unread')
  @ApiOperation({
    summary: 'Cantidad de mensajes sin leer (para el badge del menú)',
  })
  unread(@CurrentAccount() account: AccountDocument) {
    return this.chatService.unreadCount(account);
  }

  // ---------- Usuario: su conversación con los administradores ----------

  @Get('me')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'Mi conversación con los administradores y sus mensajes',
  })
  getMine(
    @CurrentAccount() account: AccountDocument,
    @Query() query: MessagesQueryDto,
  ) {
    return this.chatService.getMine(account, query);
  }

  @Post('me/messages')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'Enviar un mensaje a los administradores' })
  @ApiBody({ type: SendMessageDto })
  sendMine(
    @CurrentAccount() account: AccountDocument,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMine(account, dto.text);
  }

  @Post('me/read')
  @HttpCode(200)
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'Marcar como leídos los mensajes de los administradores',
  })
  markMineRead(@CurrentAccount() account: AccountDocument) {
    return this.chatService.markMineRead(account);
  }

  // ---------- Admin: bandeja de entrada ----------

  @Get('conversations')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Conversaciones con usuarios (solo admin)' })
  listConversations(@Query() query: ConversationsQueryDto) {
    return this.chatService.listConversations(query);
  }

  @Post('conversations')
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Abrir (o crear) la conversación con un usuario (solo admin)',
  })
  @ApiBody({ type: StartConversationDto })
  start(@Body() dto: StartConversationDto) {
    return this.chatService.startWith(dto.userId);
  }

  @Get('conversations/:id')
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({ summary: 'Conversación y sus mensajes (solo admin)' })
  getConversation(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: MessagesQueryDto,
  ) {
    return this.chatService.getConversationWithMessages(id, query);
  }

  @Post('conversations/:id/messages')
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  @ApiBody({ type: SendMessageDto })
  @ApiOperation({ summary: 'Responder a un usuario (solo admin)' })
  sendAsAdmin(
    @Param('id', ParseObjectIdPipe) id: string,
    @CurrentAccount() account: AccountDocument,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendAsAdmin(id, account, dto.text);
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  @Roles(Role.ADMIN)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({ summary: 'Marcar la conversación como leída (solo admin)' })
  markReadAsAdmin(@Param('id', ParseObjectIdPipe) id: string) {
    return this.chatService.markReadAsAdmin(id);
  }
}
