import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Site, SiteSchema } from '../models/site.schema';
import { Snapshot, SnapshotSchema } from '../models/snapshot.schema';
import { Document, DocumentSchema } from '../models/document.schema';
import { Account, AccountSchema } from '../models/account.schema';
import { SitesController } from '../controllers/sites.controller';
import { SitesService } from '../services/sites.service';
import { CrawlerModule } from './crawler.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Site.name, schema: SiteSchema },
      { name: Snapshot.name, schema: SnapshotSchema },
      { name: Document.name, schema: DocumentSchema },
      { name: Account.name, schema: AccountSchema },
    ]),
    CrawlerModule,
  ],
  controllers: [SitesController],
  providers: [SitesService],
})
export class SitesModule {}
