import { jest } from '@jest/globals';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { CrawlerService } from './crawler.service';
import { ScriptSandboxService } from './script-sandbox.service';
import { SnapshotStatus } from '../models/snapshot.schema';

// Sitio de la consigna: home -> page1, page2 ; page1 -> page3 ; page2 -> page4
const PAGES: Record<string, string> = {
  '/': '<title>Home</title><a href="/page1">p1</a><a href="/page2">p2</a><a href="https://otro-sitio.com/">ext</a>',
  '/page1':
    '<title>Page 1</title><p>contenido uno</p><a href="/page3">p3</a><a href="/">home</a>',
  '/page2':
    '<title>Page 2</title><p>contenido dos</p><a href="/page4#seccion">p4</a>',
  '/page3': '<title>Page 3</title>',
  '/page4': '<title>Page 4</title>',
};

const EXTRACTOR = `function extract(request, response) {
  let $ = response.$;
  return [{ name: $('title').text(), url: request.url, description: $('p').text() }];
}`;

describe('CrawlerService', () => {
  let server: Server;
  let baseUrl: string;
  let inserted: any[];
  let crawler: CrawlerService;
  let oldSnapshots: { _id: string }[];
  let lastGood: { _id: string } | null;
  let deletedSnapshots: string[];

  beforeAll(async () => {
    server = createServer((req, res) => {
      const html = PAGES[req.url ?? ''];
      if (!html) return res.writeHead(404).end();
      res
        .writeHead(200, { 'Content-Type': 'text/html' })
        .end(`<html><body>${html}</body></html>`);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => server.close());

  beforeEach(() => {
    inserted = [];
    oldSnapshots = [];
    lastGood = null;
    deletedSnapshots = [];
    const chain = {
      sort: () => chain,
      skip: () => chain,
      select: () => chain,
      lean: () => chain,
      exec: async () => oldSnapshots,
    };
    const lastGoodChain = {
      sort: () => lastGoodChain,
      select: () => lastGoodChain,
      lean: () => lastGoodChain,
      exec: async () => lastGood,
    };
    const snapshotModel: any = {
      create: async (data: any) => ({ _id: 'snap1', ...data, save: jest.fn() }),
      find: () => chain,
      findOne: () => lastGoodChain,
      deleteMany: (filter: any) => ({
        exec: async () => void deletedSnapshots.push(...filter._id.$in),
      }),
    };
    const documentModel: any = {
      insertMany: async (docs: any[]) => inserted.push(...docs),
      deleteMany: () => ({ exec: async () => undefined }),
    };
    crawler = new CrawlerService(
      snapshotModel,
      documentModel,
      new ScriptSandboxService(),
    );
  });

  const site = (depth: number, extra: Record<string, unknown> = {}) =>
    ({
      _id: 'site1',
      name: 'Test',
      url: `${baseUrl}/`,
      depth,
      frequency: 60,
      extractorScript: EXTRACTOR,
      ...extra,
    }) as any;

  const names = () => inserted.map((d) => d.name).sort();

  it('depth 2: visita home, page1 y page2', async () => {
    const snapshot = await crawler.crawl(site(2));
    expect(names()).toEqual(['Home', 'Page 1', 'Page 2']);
    expect(snapshot.status).toBe(SnapshotStatus.COMPLETED);
    expect(snapshot).toMatchObject({ pagesVisited: 3, documentsCount: 3 });
  });

  it('depth 3: incluye page3 y page4, sin repetir home ni salir del dominio', async () => {
    await crawler.crawl(site(3));
    expect(names()).toEqual(['Home', 'Page 1', 'Page 2', 'Page 3', 'Page 4']);
    expect(
      inserted.every((d) => d.snapshot === 'snap1' && d.site === 'site1'),
    ).toBe(true);
    expect(inserted.find((d) => d.name === 'Page 1').searchText).toContain(
      'contenido uno',
    );
  });

  it('usa el Page resolver si está definido', async () => {
    const resolver = `function pageResolver(request, response) {
      let $ = response.$; var links = [];
      $("a").each(function () { if (this.href !== '/page1') links.push(this.href); });
      return links;
    }`;
    await crawler.crawl(site(2, { pageResolverScript: resolver }));
    expect(names()).toEqual(['Home', 'Page 2']);
  });

  it('marca el snapshot como failed si el sitio no responde', async () => {
    const snapshot = await crawler.crawl(
      site(2, { url: `${baseUrl}/no-existe` }),
    );
    expect(snapshot.status).toBe(SnapshotStatus.FAILED);
    expect(snapshot.crawlErrors[0].message).toContain('404');
  });

  it('la limpieza no borra la última revisión buena aunque sea vieja', async () => {
    oldSnapshots = [{ _id: 'buena' }, { _id: 'vieja' }];
    lastGood = { _id: 'buena' };
    await crawler.crawl(site(1, { url: `${baseUrl}/no-existe` }));
    expect(deletedSnapshots).toEqual(['vieja']);
  });

  it('preview: devuelve documentos y links de una página sin guardar nada', async () => {
    const result = await crawler.preview({
      url: `${baseUrl}/`,
      extractorScript: EXTRACTOR,
    });
    expect(result.error).toBeUndefined();
    expect(result.documents).toEqual([
      expect.objectContaining({ name: 'Home', url: `${baseUrl}/` }),
    ]);
    expect(result.links).toEqual([`${baseUrl}/page1`, `${baseUrl}/page2`]);
    expect(inserted).toHaveLength(0);
  });

  it('preview: informa el error del script', async () => {
    const result = await crawler.preview({
      url: `${baseUrl}/`,
      extractorScript: 'function extract(){ throw new Error("boom") }',
    });
    expect(result.error).toBe('boom');
  });
});
