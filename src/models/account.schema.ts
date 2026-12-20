import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document as MongooseDocument } from 'mongoose';

export type AccountDocument = Account & MongooseDocument;

/**
 * Roles del sistema.
 * - user:  cualquiera que se registra o inicia sesión desde la app.
 * - admin: SOLO se asigna directamente en la base de datos (colección `accounts`,
 *          campo `role`), nunca desde la API. Ver `npm run set-role`.
 */
export enum Role {
  USER = 'user',
  ADMIN = 'admin',
}

/**
 * Cuenta de usuario. Se crea automáticamente la primera vez que alguien entra
 * con Single Sign On (Auth0 / Google). `authProviderId` es el `sub` del token.
 */
@Schema({ timestamps: true })
export class Account {
  @Prop({ type: String, required: true, unique: true })
  authProviderId: string;

  @Prop({ type: String })
  email?: string;

  @Prop({ type: String })
  name?: string;

  @Prop({ type: String })
  picture?: string;

  // Solo se guarda el hash SHA-256 de la API Key, nunca la key en claro.
  @Prop({ type: String, unique: true, sparse: true, select: false })
  apiKeyHash?: string;

  // Primeros caracteres de la key, para que el usuario pueda reconocerla.
  @Prop({ type: String })
  apiKeyPrefix?: string;

  @Prop({ type: Date })
  apiKeyCreatedAt?: Date;

  // Rol de la cuenta. Por defecto "user"; los admins se dan de alta en la DB.
  @Prop({
    type: String,
    enum: Object.values(Role),
    default: Role.USER,
    index: true,
  })
  role: Role;

  // Un admin puede deshabilitar una cuenta: no puede usar la app ni su API Key.
  @Prop({ type: Boolean, default: false })
  disabled: boolean;

  @Prop({ type: Date })
  lastSeenAt?: Date;
}

export const AccountSchema = SchemaFactory.createForClass(Account);
