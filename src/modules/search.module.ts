import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Document, DocumentSchema } from '../models/document.schema';
import { Site, SiteSchema } from '../models/site.schema';
import { SearchController } from '../controllers/search.controller';
import { SearchService } from '../services/search.service';
import { AccountsModule } from './accounts.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Document.name, schema: DocumentSchema },
      { name: Site.name, schema: SiteSchema },
    ]),
    AccountsModule,
  ],
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
