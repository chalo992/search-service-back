import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  Document as MongooseDocument,
  Types,
  Schema as MongooseSchema,
} from 'mongoose';

export type SnapshotDocument = Snapshot & MongooseDocument;

export enum SnapshotStatus {
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
}

@Schema({ _id: false })
export class CrawlError {
  @Prop({ type: String })
  url: string;

  @Prop({ type: String })
  message: string;
}
const CrawlErrorSchema = SchemaFactory.createForClass(CrawlError);

/**
 * "Foto" de un sitio: cada ejecución del job de crawling genera un Snapshot,
 * y los Documents extraídos en esa ejecución apuntan a él.
 */
@Schema({ timestamps: true })
export class Snapshot {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Site',
    required: true,
    index: true,
  })
  site: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(SnapshotStatus),
    default: SnapshotStatus.RUNNING,
  })
  status: SnapshotStatus;

  @Prop({ type: Date, required: true })
  startedAt: Date;

  @Prop({ type: Date })
  finishedAt?: Date;

  @Prop({ type: Number, default: 0 })
  pagesVisited: number;

  @Prop({ type: Number, default: 0 })
  pagesFailed: number;

  @Prop({ type: Number, default: 0 })
  documentsCount: number;

  // Se llama crawlErrors porque "errors" es una palabra reservada de Mongoose.
  @Prop({ type: [CrawlErrorSchema], default: [] })
  crawlErrors: CrawlError[];
}

export const SnapshotSchema = SchemaFactory.createForClass(Snapshot);
SnapshotSchema.index({ site: 1, startedAt: -1 });
