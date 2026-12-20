import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Snapshot, SnapshotSchema } from '../models/snapshot.schema';
import { Site, SiteSchema } from '../models/site.schema';
import { Document, DocumentSchema } from '../models/document.schema';
import { SnapshotsController } from '../controllers/snapshots.controller';
import { SnapshotsService } from '../services/snapshots.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Snapshot.name, schema: SnapshotSchema },
      { name: Site.name, schema: SiteSchema },
      { name: Document.name, schema: DocumentSchema },
    ]),
  ],
  controllers: [SnapshotsController],
  providers: [SnapshotsService],
})
export class SnapshotsModule {}
