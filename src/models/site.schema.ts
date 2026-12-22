import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  Document as MongooseDocument,
  Types,
  Schema as MongooseSchema,
} from 'mongoose';

export type SiteDocument = Site & MongooseDocument;

@Schema({ timestamps: true })
export class Site {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: Number, required: true, min: 1 })
  depth: number;

  // Frecuencia en minutos
  @Prop({ type: Number, required: true, min: 1 })
  frequency: number;

  @Prop({ type: String, required: true })
  extractorScript: string;

  @Prop({ type: String })
  pageResolverScript?: string;

  @Prop({ type: Boolean, default: true })
  active: boolean;

  // Cuenta dueña del sitio (no es required para no romper sitios viejos)
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Account', index: true })
  owner?: Types.ObjectId;

  // --- Estado del job de crawling ---
  @Prop({ type: Date, default: () => new Date(), index: true })
  nextRunAt?: Date;

  // Lock distribuido: evita que varios nodos del cluster crawleen el mismo sitio
  @Prop({ type: Date, default: null })
  lockedUntil?: Date;

  @Prop({ type: Date })
  lastRunAt?: Date;

  // Última revisión que salió BIEN (la que usa la búsqueda)
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Snapshot' })
  lastSnapshot?: Types.ObjectId;

  @Prop({ type: String })
  lastStatus?: string;
}

export const SiteSchema = SchemaFactory.createForClass(Site);
