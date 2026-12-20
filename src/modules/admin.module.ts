import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Account, AccountSchema } from '../models/account.schema';
import { Site, SiteSchema } from '../models/site.schema';
import { Snapshot, SnapshotSchema } from '../models/snapshot.schema';
import { Document, DocumentSchema } from '../models/document.schema';
import { AdminController } from '../controllers/admin.controller';
import { AdminService } from '../services/admin.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Account.name, schema: AccountSchema },
      { name: Site.name, schema: SiteSchema },
      { name: Snapshot.name, schema: SnapshotSchema },
      { name: Document.name, schema: DocumentSchema },
    ]),
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
