import { bootstrapService } from '../../common/bootstrap';

// En este servicio el job de crawling está siempre apagado: lo corre el crawler-worker.
process.env.CRAWLER_ENABLED = 'false';

async function main() {
  const { SitesApiModule } = await import('./sites-api.module');
  await bootstrapService(SitesApiModule, {
    name: 'sites-api',
    defaultPort: 3000,
    swaggerPath: 'api',
    swaggerTitle: 'Search Service — sites-api',
  });
}
main();
