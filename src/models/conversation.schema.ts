import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  Document as MongooseDocument,
  Types,
  Schema as MongooseSchema,
} from 'mongoose';
import { Role } from './account.schema';

export type ConversationDocument = Conversation & MongooseDocument;

/**
 * Conversación de soporte entre UN usuario y los administradores
 * (cualquier admin puede responder). Hay una sola por usuario.
 */
@Schema({ timestamps: true })
export class Conversation {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Account',
    required: true,
    unique: true,
  })
  user: Types.ObjectId;

  @Prop({ type: Date, index: true })
  lastMessageAt?: Date;

  @Prop({ type: String })
  lastMessagePreview?: string;

  @Prop({ type: String, enum: Object.values(Role) })
  lastMessageFrom?: Role;

  // Mensajes que el admin todavía no leyó (enviados por el usuario)
  @Prop({ type: Number, default: 0 })
  unreadForAdmin: number;

  // Mensajes que el usuario todavía no leyó (enviados por un admin)
  @Prop({ type: Number, default: 0 })
  unreadForUser: number;

  // Para el indicador "Visto"
  @Prop({ type: Date })
  userLastReadAt?: Date;

  @Prop({ type: Date })
  adminLastReadAt?: Date;
}

export const ConversationSchema = SchemaFactory.createForClass(Conversation);
