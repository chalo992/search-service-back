import { bootstrapService } from '../../common/bootstrap';

async function main() {
  const { SearchApiModule } = await import('./search-api.module');
  await bootstrapService(SearchApiModule, {
    name: 'search-api',
    defaultPort: 3002,
    swaggerPath: 'search-docs',
    swaggerTitle: 'Search Service — search-api',
  });
}
main();
