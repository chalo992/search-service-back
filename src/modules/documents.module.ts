import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Document, DocumentSchema } from '../models/document.schema';
import { Site, SiteSchema } from '../models/site.schema';
import { DocumentsController } from '../controllers/documents.controller';
import { DocumentsService } from '../services/documents.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Document.name, schema: DocumentSchema },
      { name: Site.name, schema: SiteSchema },
    ]),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService],
})
export class DocumentsModule {}
