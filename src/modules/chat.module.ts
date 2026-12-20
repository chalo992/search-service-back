import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Conversation,
  ConversationSchema,
} from '../models/conversation.schema';
import { Message, MessageSchema } from '../models/message.schema';
import { Account, AccountSchema } from '../models/account.schema';
import { ChatController } from '../controllers/chat.controller';
import { ChatService } from '../services/chat.service';
import { ChatEventsService } from '../services/chat-events.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Conversation.name, schema: ConversationSchema },
      { name: Message.name, schema: MessageSchema },
      { name: Account.name, schema: AccountSchema },
    ]),
  ],
  controllers: [ChatController],
  providers: [ChatService, ChatEventsService],
})
export class ChatModule {}
