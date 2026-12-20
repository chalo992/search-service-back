import { bootstrapService } from './common/bootstrap';
import { AppModule } from './app.module';

/**
 * Modo "todo en uno" para desarrollo (npm run start:dev): levanta la API, la
 * búsqueda y el crawler en un solo proceso. En Docker cada parte corre como un
 * microservicio separado (ver src/apps y docker-compose.yml).
 */
bootstrapService(AppModule, {
  name: 'monolito-dev',
  defaultPort: 3000,
  swaggerPath: 'api',
  swaggerTitle: 'Search Service API (desarrollo, todo en uno)',
});
