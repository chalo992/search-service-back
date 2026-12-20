import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Site, SiteSchema } from '../models/site.schema';
import { Snapshot, SnapshotSchema } from '../models/snapshot.schema';
import { Document, DocumentSchema } from '../models/document.schema';
import { CrawlerService } from '../services/crawler.service';
import { CrawlSchedulerService } from '../services/crawl-scheduler.service';
import { ScriptSandboxService } from '../services/script-sandbox.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Site.name, schema: SiteSchema },
      { name: Snapshot.name, schema: SnapshotSchema },
      { name: Document.name, schema: DocumentSchema },
    ]),
  ],
  providers: [ScriptSandboxService, CrawlerService, CrawlSchedulerService],
  exports: [ScriptSandboxService, CrawlerService, CrawlSchedulerService],
})
export class CrawlerModule {}
