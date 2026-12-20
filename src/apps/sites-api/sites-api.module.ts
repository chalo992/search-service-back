import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from '../../db/database.module';
import { AccountsModule } from '../../modules/accounts.module';
import { CrawlerModule } from '../../modules/crawler.module';
import { SitesModule } from '../../modules/sites.module';
import { DocumentsModule } from '../../modules/documents.module';
import { SnapshotsModule } from '../../modules/snapshots.module';
import { AdminModule } from '../../modules/admin.module';
import { ChatModule } from '../../modules/chat.module';
import { JwtAuthGuard } from '../../guards/jwt-auth.guard';
import { RolesGuard } from '../../guards/roles.guard';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';

/**
 * Microservicio "sites-api": la API que usa el front.
 * Login SSO, cuentas, sitios, snapshots, documentos, administración y chat.
 * NO ejecuta el crawling (eso es del crawler-worker): solo guarda los sitios
 * y el worker se entera de los cambios por los Change Streams de MongoDB.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    AccountsModule,
    CrawlerModule, // solo para probar scripts (preview); el scheduler queda apagado
    SitesModule,
    DocumentsModule,
    SnapshotsModule,
    AdminModule,
    ChatModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class SitesApiModule {}
