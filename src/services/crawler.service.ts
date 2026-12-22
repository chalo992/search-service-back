import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as cheerio from 'cheerio';
import { Site } from '../models/site.schema';
import {
  Snapshot,
  SnapshotDocument,
  SnapshotStatus,
} from '../models/snapshot.schema';
import { Document } from '../models/document.schema';
import {
  CrawlRequest,
  CrawlResponse,
  PreparedScript,
  ScriptSandboxService,
} from './script-sandbox.service';
import { buildSearchText } from '../utils/search-text.util';

type SiteLike = Site & { _id: Types.ObjectId | string };

interface FetchedPage {
  url: string;
  status: number;
  headers: Record<string, string>;
  body: string;
}

const MAX_CRAWL_ERRORS = 50;

/**
 * Job de crawling: visita el sitio por niveles (BFS) hasta `depth`,
 * ejecuta el Document extractor en cada página, resuelve los links con el
 * Page resolver (o con <a href> por defecto) y guarda todo en un Snapshot.
 */
@Injectable()
export class CrawlerService {
  private readonly logger = new Logger(CrawlerService.name);
  private readonly maxPages = Number(process.env.CRAWLER_MAX_PAGES) || 200;
  private readonly concurrency =
    Number(process.env.CRAWLER_PAGE_CONCURRENCY) || 5;
  private readonly fetchTimeoutMs =
    Number(process.env.CRAWLER_FETCH_TIMEOUT_MS) || 15000;
  private readonly maxBodyBytes =
    Number(process.env.CRAWLER_MAX_BODY_BYTES) || 5 * 1024 * 1024;
  private readonly keepSnapshots =
    Number(process.env.CRAWLER_KEEP_SNAPSHOTS) || 10;
  private readonly sameDomainOnly =
    process.env.CRAWLER_SAME_DOMAIN_ONLY !== 'false';
  private readonly userAgent =
    process.env.CRAWLER_USER_AGENT || 'SearchServiceBot/1.0';

  constructor(
    @InjectModel(Snapshot.name) private readonly snapshotModel: Model<Snapshot>,
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
    private readonly sandbox: ScriptSandboxService,
  ) {}

  async crawl(site: SiteLike): Promise<SnapshotDocument> {
    const snapshot = (await this.snapshotModel.create({
      site: site._id,
      status: SnapshotStatus.RUNNING,
      startedAt: new Date(),
    })) as SnapshotDocument;
    this.logger.log(
      `Crawling "${site.name}" (${site.url}) depth=${site.depth} snapshot=${snapshot._id}`,
    );

    const stats = { pagesVisited: 0, pagesFailed: 0, documentsCount: 0 };
    const crawlErrors: { url: string; message: string }[] = [];
    const addError = (url: string, err: unknown) => {
      stats.pagesFailed++;
      if (crawlErrors.length < MAX_CRAWL_ERRORS) {
        crawlErrors.push({
          url,
          message: String((err as Error)?.message ?? err).slice(0, 500),
        });
      }
    };

    try {
      const extractor = this.sandbox.prepare(site.extractorScript, 'extractor');
      const resolver = site.pageResolverScript?.trim()
        ? this.sandbox.prepare(site.pageResolverScript, 'pageResolver')
        : undefined;

      const rootUrl = this.normalizeUrl(site.url);
      if (!rootUrl) throw new Error(`URL inválida: ${site.url}`);
      const rootHost = this.hostKey(rootUrl);

      const visited = new Set<string>([rootUrl]);
      let currentLevel = [rootUrl];

      for (let level = 1; level <= site.depth && currentLevel.length; level++) {
        const nextLevel: string[] = [];

        for (let i = 0; i < currentLevel.length; i += this.concurrency) {
          const batch = currentLevel.slice(i, i + this.concurrency);
          await Promise.all(
            batch.map(async (url) => {
              try {
                const links = await this.processPage(
                  url,
                  level,
                  site,
                  snapshot._id as Types.ObjectId,
                  extractor,
                  resolver,
                  stats,
                );
                if (level >= site.depth) return;
                for (const link of links) {
                  if (visited.size >= this.maxPages) break;
                  if (visited.has(link)) continue;
                  if (this.sameDomainOnly && this.hostKey(link) !== rootHost)
                    continue;
                  visited.add(link);
                  nextLevel.push(link);
                }
              } catch (err) {
                addError(url, err);
              }
            }),
          );
        }
        currentLevel = nextLevel;
      }

      snapshot.status =
        stats.pagesVisited === 0 && stats.pagesFailed > 0
          ? SnapshotStatus.FAILED
          : SnapshotStatus.COMPLETED;
    } catch (err) {
      this.logger.error(
        `Error crawleando "${site.name}": ${(err as Error).message}`,
      );
      if (crawlErrors.length < MAX_CRAWL_ERRORS)
        crawlErrors.push({ url: site.url, message: (err as Error).message });
      snapshot.status = SnapshotStatus.FAILED;
    }

    Object.assign(snapshot, stats, { crawlErrors, finishedAt: new Date() });
    await snapshot.save();
    this.logger.log(
      `Fin "${site.name}": ${snapshot.status}, páginas=${stats.pagesVisited}, documentos=${stats.documentsCount}, errores=${stats.pagesFailed}`,
    );

    await this.pruneOldSnapshots(site._id);
    return snapshot;
  }

  /** Visita una página, guarda sus documentos y devuelve los links encontrados. */
  private async processPage(
    url: string,
    level: number,
    site: SiteLike,
    snapshotId: Types.ObjectId,
    extractor: PreparedScript,
    resolver: PreparedScript | undefined,
    stats: { pagesVisited: number; documentsCount: number },
  ): Promise<string[]> {
    const page = await this.fetchPage(url);
    stats.pagesVisited++;

    const $ = cheerio.load(page.body);
    const request: CrawlRequest = {
      url: page.url,
      depth: level,
      site: { name: site.name, url: site.url },
    };
    const response: CrawlResponse = { ...page, $ };

    const extracted = await extractor(request, response);
    const docs = this.toDocuments(extracted, page.url, site._id, snapshotId);
    if (docs.length) {
      await this.documentModel.insertMany(docs, { ordered: false });
      stats.documentsCount += docs.length;
    }

    if (level >= site.depth) return [];
    const rawLinks = resolver
      ? await resolver(request, response)
      : $('a[href]')
          .map((_, el) => $(el).attr('href'))
          .get();
    const links = Array.isArray(rawLinks) ? rawLinks : [];
    return [
      ...new Set(
        links
          .map((l) => this.normalizeUrl(l, page.url))
          .filter(Boolean) as string[],
      ),
    ];
  }

  /**
   * Prueba los scripts contra UNA página sin guardar nada (botón "Probar" del front).
   * Devuelve los documentos que generaría el extractor y los links que seguiría el crawler.
   */
  async preview(input: {
    url: string;
    depth?: number;
    extractorScript: string;
    pageResolverScript?: string;
  }) {
    const started = Date.now();
    const result: {
      url: string;
      status?: number;
      durationMs?: number;
      documents: Record<string, unknown>[];
      links: string[];
      error?: string;
    } = { url: input.url, documents: [], links: [] };

    try {
      const extractor = this.sandbox.prepare(
        input.extractorScript,
        'extractor',
      );
      const resolver = input.pageResolverScript?.trim()
        ? this.sandbox.prepare(input.pageResolverScript, 'pageResolver')
        : undefined;

      const page = await this.fetchPage(input.url);
      result.url = page.url;
      result.status = page.status;
      const $ = cheerio.load(page.body);
      const request: CrawlRequest = {
        url: page.url,
        depth: 1,
        site: { name: 'preview', url: input.url },
      };
      const response: CrawlResponse = { ...page, $ };

      result.documents = this.toDocuments(
        await extractor(request, response),
        page.url,
        undefined,
        undefined,
      ).map(({ url, name, title, description, data }) => ({
        url,
        name,
        title,
        description,
        data,
      }));

      const rawLinks = resolver
        ? await resolver(request, response)
        : $('a[href]')
            .map((_, el) => $(el).attr('href'))
            .get();
      const rootHost = this.hostKey(page.url);
      result.links = [
        ...new Set(
          (Array.isArray(rawLinks) ? rawLinks : [])
            .map((l) => this.normalizeUrl(l, page.url))
            .filter(Boolean) as string[],
        ),
      ]
        .filter((l) => !this.sameDomainOnly || this.hostKey(l) === rootHost)
        .slice(0, 100);
    } catch (err) {
      result.error = (err as Error).message;
    }
    result.durationMs = Date.now() - started;
    return result;
  }

  private async fetchPage(url: string): Promise<FetchedPage> {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(this.fetchTimeoutMs),
      headers: {
        'User-Agent': this.userAgent,
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType && !/html|xml/i.test(contentType))
      throw new Error(`Contenido no HTML (${contentType})`);
    const length = Number(res.headers.get('content-length'));
    if (length > this.maxBodyBytes)
      throw new Error(`Página demasiado grande (${length} bytes)`);
    const body = await res.text();
    if (body.length > this.maxBodyBytes)
      throw new Error('Página demasiado grande');
    return {
      url: res.url || url,
      status: res.status,
      headers: Object.fromEntries(res.headers.entries()),
      body,
    };
  }

  /** Convierte lo que devolvió el extractor (objeto o array) en Documents. */
  private toDocuments(
    extracted: unknown,
    pageUrl: string,
    siteId: unknown,
    snapshotId: Types.ObjectId,
  ) {
    const items = Array.isArray(extracted)
      ? extracted
      : extracted
        ? [extracted]
        : [];
    const str = (v: unknown, max: number) =>
      typeof v === 'string' && v.trim()
        ? v.replace(/\s+/g, ' ').trim().slice(0, max)
        : undefined;

    return items
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        let data: Record<string, any>;
        try {
          data = JSON.parse(JSON.stringify(item)); // quita funciones/objetos cheerio y el prototipo del vm
        } catch {
          return null;
        }
        const name = str(data.name ?? data.title, 1000);
        return {
          site: siteId,
          snapshot: snapshotId,
          url:
            (typeof data.url === 'string' &&
              this.normalizeUrl(data.url, pageUrl)) ||
            pageUrl,
          name,
          title: str(data.title, 1000) ?? name,
          description: str(data.description, 5000),
          data,
          searchText: buildSearchText(data),
        };
      })
      .filter(Boolean);
  }

  /**
   * Deja solo los últimos N snapshots del sitio (y sus documentos) para no llenar la base.
   * El último que salió bien nunca se borra, aunque después haya habido N fallidos:
   * es el que usa la búsqueda.
   */
  private async pruneOldSnapshots(siteId: unknown) {
    if (this.keepSnapshots <= 0) return;
    const lastGood = await this.snapshotModel
      .findOne({ site: siteId, status: SnapshotStatus.COMPLETED })
      .sort({ startedAt: -1 })
      .select('_id')
      .lean()
      .exec();
    const old = await this.snapshotModel
      .find({ site: siteId, status: { $ne: SnapshotStatus.RUNNING } })
      .sort({ startedAt: -1 })
      .skip(this.keepSnapshots)
      .select('_id')
      .lean()
      .exec();
    const ids = old
      .map((s) => s._id)
      .filter((id) => String(id) !== String(lastGood?._id));
    if (!ids.length) return;
    await this.documentModel.deleteMany({ snapshot: { $in: ids } }).exec();
    await this.snapshotModel.deleteMany({ _id: { $in: ids } }).exec();
  }

  private normalizeUrl(href: unknown, base?: string): string | null {
    if (typeof href !== 'string' || !href.trim()) return null;
    try {
      const url = new URL(href.trim(), base);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      url.hash = '';
      return url.toString();
    } catch {
      return null;
    }
  }

  private hostKey(url: string): string {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  }
}
