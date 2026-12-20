import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  Document as MongooseDocument,
  Types,
  Schema as MongooseSchema,
} from 'mongoose';
import { Role } from './account.schema';

export type MessageDocument = Message & MongooseDocument;

export const MAX_MESSAGE_LENGTH = 2000;

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Message {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Conversation',
    required: true,
  })
  conversation: Types.ObjectId;

  // Dueño de la conversación (el usuario). Permite filtrar los eventos en tiempo real.
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Account',
    required: true,
    index: true,
  })
  conversationUser: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Account', required: true })
  sender: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(Role), required: true })
  senderRole: Role;

  // Nombre a mostrar (copiado al enviar, para no tener que hacer populate)
  @Prop({ type: String })
  senderName?: string;

  @Prop({ type: String, required: true, maxlength: MAX_MESSAGE_LENGTH })
  text: string;

  createdAt?: Date;
}

export const MessageSchema = SchemaFactory.createForClass(Message);
MessageSchema.index({ conversation: 1, _id: -1 });
