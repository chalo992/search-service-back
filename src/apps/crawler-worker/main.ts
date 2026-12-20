import { bootstrapService } from '../../common/bootstrap';

process.env.CRAWLER_ENABLED = 'true';

async function main() {
  const { CrawlerWorkerModule } = await import('./crawler-worker.module');
  await bootstrapService(CrawlerWorkerModule, { name: 'crawler-worker', defaultPort: 3003 });
}
main();
