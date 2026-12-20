import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import {
  Document as MongooseDocument,
  Schema as MongooseSchema,
  Types,
} from 'mongoose';
import { Site } from './site.schema';

// Nota: la clase se llama "Document" (igual que en la versión JS) a propósito,
// para que Document.name siga siendo 'Document' y Mongoose siga usando la misma
// colección 'documents' que ya tenías en Atlas. El tipo de mongoose se importa
// con alias (MongooseDocument) para no pisar el nombre.
export type DocumentEntity = Document & MongooseDocument;

@Schema({ timestamps: true })
export class Document {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Site.name,
    required: true,
    index: true,
  })
  site: Types.ObjectId;

  // Snapshot ("foto") del crawling que generó este documento
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Snapshot', index: true })
  snapshot?: Types.ObjectId;

  @Prop({ type: String, required: true })
  url: string;

  @Prop({ type: String })
  name?: string;

  @Prop({ type: String })
  title?: string;

  @Prop({ type: String })
  description?: string;

  // Todo lo que devolvió el extractorScript
  @Prop({ type: MongooseSchema.Types.Mixed })
  data?: Record<string, any>;

  // Texto plano con todos los strings del documento, para el índice $text
  @Prop({ type: String, select: false })
  searchText?: string;
}

export const DocumentSchema = SchemaFactory.createForClass(Document);

// Índice de texto para GET /search (MongoDB $text)
DocumentSchema.index(
  { name: 'text', title: 'text', description: 'text', searchText: 'text' },
  {
    name: 'documents_text_search',
    weights: { name: 10, title: 10, description: 5, searchText: 1 },
    default_language: process.env.SEARCH_LANGUAGE || 'spanish',
  },
);
