import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from './db/database.module';
import { SitesModule } from './modules/sites.module';
import { DocumentsModule } from './modules/documents.module';
import { AccountsModule } from './modules/accounts.module';
import { CrawlerModule } from './modules/crawler.module';
import { SnapshotsModule } from './modules/snapshots.module';
import { SearchModule } from './modules/search.module';
import { AdminModule } from './modules/admin.module';
import { ChatModule } from './modules/chat.module';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { AppController } from './app.controller';
import { AppService } from './app.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AccountsModule,
    CrawlerModule,
    SitesModule,
    DocumentsModule,
    SnapshotsModule,
    SearchModule,
    AdminModule,
    ChatModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Todos los endpoints requieren login SSO (Auth0) salvo los marcados con @Public()
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Después del login: endpoints con @Roles(...) exigen ese rol (leído de la DB)
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
