import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../../db/database.module';
import { CrawlerModule } from '../../modules/crawler.module';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';

/**
 * Microservicio "crawler-worker": ejecuta el job de crawling de cada sitio según
 * su frecuencia. No expone la API de negocio; solo un health check (/ y /whoami).
 * Se entera de altas/cambios/bajas de sitios por los Change Streams de MongoDB.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, CrawlerModule],
  controllers: [AppController],
  providers: [AppService],
})
export class CrawlerWorkerModule {}
