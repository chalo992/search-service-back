import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Site, SiteDocument } from '../models/site.schema';
import { SnapshotStatus } from '../models/snapshot.schema';
import { CrawlerService } from './crawler.service';

type SiteTiming = Pick<
  Site,
  'frequency' | 'active' | 'nextRunAt' | 'lockedUntil'
> & {
  _id: Types.ObjectId | string;
};

// setTimeout no admite más de ~24,8 días; para frecuencias mayores se encadena.
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Programa el job de crawling de CADA sitio según su propia `frequency` (minutos).
 *
 * - Cada sitio tiene su propio timer, que vence exactamente en `nextRunAt`.
 * - Alta: el primer crawling corre apenas se registra el sitio; después, cada `frequency` minutos.
 * - Modificación: si cambia la frecuencia, el timer se reprograma con la nueva
 *   (desde la última ejecución); si se desactiva, se cancela.
 * - Baja: se cancela el timer.
 *
 * Los cambios se enteran de dos formas:
 *  1. Directo, cuando el alta/modificación entra por este mismo nodo (SitesService).
 *  2. Por un Change Stream de MongoDB sobre la colección `sites`, cuando entra por otro
 *     nodo del cluster (Atlas es replica set, así que lo soporta).
 *
 * Cuando vence un timer, el sitio se "reserva" con un findOneAndUpdate atómico sobre
 * `lockedUntil`, así que aunque haya varios nodos crawler cada sitio corre una sola vez.
 * Con CRAWLER_ENABLED=false el nodo solo atiende la API (ver docker-compose).
 */
@Injectable()
export class CrawlSchedulerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(CrawlSchedulerService.name);
  readonly enabled = process.env.CRAWLER_ENABLED !== 'false';
  private readonly concurrency =
    Number(process.env.CRAWLER_SITE_CONCURRENCY) || 2;
  private readonly lockMs =
    (Number(process.env.CRAWLER_LOCK_MINUTES) || 30) * 60 * 1000;
  private readonly watchRetryMs = 10_000;

  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly queue: string[] = []; // sitios vencidos esperando un lugar libre
  private running = 0;
  private stopping = false;
  private changeStream?: { close: () => Promise<unknown> | void };

  constructor(
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
    private readonly crawler: CrawlerService,
  ) {}

  async onApplicationBootstrap() {
    if (!this.enabled) {
      this.logger.log(
        'Scheduler de crawling deshabilitado en este nodo (CRAWLER_ENABLED=false)',
      );
      return;
    }
    await this.loadAll();
    this.watchSites();
  }

  async onApplicationShutdown() {
    this.stopping = true;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    await this.changeStream?.close();
  }

  /** Programa (o reprograma) el timer de un sitio según su estado actual. */
  schedule(site: SiteTiming) {
    if (!this.enabled || this.stopping) return;
    const id = String(site._id);
    this.clearTimer(id);
    if (site.active === false || !site.frequency) return;

    const now = Date.now();
    const lockedUntil = site.lockedUntil
      ? new Date(site.lockedUntil).getTime()
      : 0;
    // Si otro nodo lo está crawleando, se revisa cuando vence su lock
    // (normalmente antes llega el aviso del Change Stream con el nuevo nextRunAt).
    const dueAt =
      lockedUntil > now
        ? lockedUntil
        : site.nextRunAt
          ? new Date(site.nextRunAt).getTime()
          : now;
    const delay = Math.max(0, dueAt - now);

    const timer = setTimeout(
      () => {
        this.timers.delete(id);
        if (delay > MAX_TIMEOUT_MS) return void this.reload(id); // tramo intermedio
        this.enqueue(id);
      },
      Math.min(delay, MAX_TIMEOUT_MS),
    );
    timer.unref?.();
    this.timers.set(id, timer);
    this.logger.debug(
      `Sitio ${id} programado para ${new Date(now + delay).toISOString()}`,
    );
  }

  /** Cancela el timer de un sitio (baja). */
  cancel(siteId: string | Types.ObjectId) {
    const id = String(siteId);
    this.clearTimer(id);
    const idx = this.queue.indexOf(id);
    if (idx >= 0) this.queue.splice(idx, 1);
  }

  /** Cantidad de sitios con timer activo (útil para diagnóstico/tests). */
  get scheduledCount() {
    return this.timers.size;
  }

  // ---------------------------------------------------------------------------

  private async loadAll() {
    const sites = await this.siteModel
      .find({ active: { $ne: false } })
      .select('_id frequency active nextRunAt lockedUntil')
      .lean()
      .exec();
    sites.forEach((s) => this.schedule(s as SiteTiming));
    this.logger.log(
      `Scheduler de crawling activo: ${sites.length} sitio(s) programado(s) según su frecuencia`,
    );
  }

  private async reload(id: string) {
    const site = await this.siteModel
      .findById(id)
      .select('_id frequency active nextRunAt lockedUntil')
      .lean()
      .exec()
      .catch(() => null);
    if (site) this.schedule(site as SiteTiming);
  }

  /** Escucha altas/modificaciones/bajas hechas desde cualquier nodo del cluster. */
  private watchSites() {
    if (this.stopping) return;
    try {
      const stream = this.siteModel.watch([], { fullDocument: 'updateLookup' });
      this.changeStream = stream;
      stream.on('change', (change: any) => {
        if (change.operationType === 'delete')
          return this.cancel(change.documentKey._id);
        if (change.fullDocument) this.schedule(change.fullDocument);
      });
      stream.on('error', (err: Error) => {
        this.logger.warn(
          `Change Stream de sitios no disponible (${err.message}). Reintento en ${this.watchRetryMs / 1000}s; ` +
            'mientras tanto solo se ven los cambios hechos en este nodo.',
        );
        void Promise.resolve(stream.close()).catch(() => undefined);
        setTimeout(() => {
          void this.loadAll().catch(() => undefined);
          this.watchSites();
        }, this.watchRetryMs).unref?.();
      });
    } catch (err) {
      this.logger.warn(
        `No se pudo abrir el Change Stream de sitios: ${(err as Error).message}`,
      );
    }
  }

  private enqueue(id: string) {
    if (!this.queue.includes(id)) this.queue.push(id);
    this.drain();
  }

  private drain() {
    while (
      !this.stopping &&
      this.running < this.concurrency &&
      this.queue.length
    ) {
      const id = this.queue.shift()!;
      this.running++;
      void this.runIfDue(id).finally(() => {
        this.running--;
        this.drain();
      });
    }
  }

  private async runIfDue(id: string) {
    const site = await this.claim(id).catch((err) => {
      this.logger.error(`No se pudo reservar el sitio ${id}: ${err.message}`);
      return null;
    });
    // No se pudo reservar: lo tomó otro nodo, ya no está vencido, se desactivó o se borró.
    if (!site) return this.reload(id);
    await this.runSite(site);
  }

  private claim(id: string): Promise<SiteDocument | null> {
    const now = new Date();
    return this.siteModel
      .findOneAndUpdate(
        {
          _id: id,
          active: { $ne: false },
          $and: [
            {
              $or: [
                { nextRunAt: { $lte: new Date(now.getTime() + 1000) } },
                { nextRunAt: null },
              ],
            },
            { $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
          ],
        },
        { $set: { lockedUntil: new Date(now.getTime() + this.lockMs) } },
        { returnDocument: 'after' },
      )
      .exec() as Promise<SiteDocument | null>;
  }

  private async runSite(site: SiteDocument) {
    let goodSnapshotId: unknown;
    let status: string = SnapshotStatus.FAILED;
    try {
      const snapshot = await this.crawler.crawl(site as any);
      status = snapshot.status;
      // La búsqueda usa `lastSnapshot`: si esta revisión falló (sitio caído), se
      // mantiene la última buena para que el sitio no desaparezca de los resultados.
      if (status === SnapshotStatus.COMPLETED) goodSnapshotId = snapshot._id;
    } catch (err) {
      this.logger.error(
        `Falló el crawling de "${site.name}": ${(err as Error).message}`,
      );
    } finally {
      const finished = new Date();
      const updated = await this.siteModel
        .findOneAndUpdate(
          { _id: site._id },
          [
            {
              $set: {
                lockedUntil: null,
                lastRunAt: finished,
                lastStatus: status,
                ...(goodSnapshotId ? { lastSnapshot: goodSnapshotId } : {}),
                // Próxima ejecución con la frecuencia VIGENTE (por si se modificó durante el crawling)
                nextRunAt: {
                  $add: [
                    finished,
                    { $multiply: [{ $max: ['$frequency', 1] }, 60 * 1000] },
                  ],
                },
              },
            },
          ],
          { returnDocument: 'after', updatePipeline: true },
        )
        .lean()
        .exec()
        .catch((err) => {
          this.logger.error(`No se pudo actualizar el sitio: ${err.message}`);
          return null;
        });
      if (updated) this.schedule(updated as SiteTiming);
    }
  }

  private clearTimer(id: string) {
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
  }
}
