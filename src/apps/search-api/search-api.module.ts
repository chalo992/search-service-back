import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '../../db/database.module';
import { SearchModule } from '../../modules/search.module';
import { AppController } from '../../app.controller';
import { AppService } from '../../app.service';

/**
 * Microservicio "search-api": expone SOLO GET /search, autorizado con la API Key
 * de la cuenta. Es el que integran los sitios externos, por eso se escala aparte
 * de la API de administración.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, SearchModule],
  controllers: [AppController],
  providers: [AppService],
})
export class SearchApiModule {}
