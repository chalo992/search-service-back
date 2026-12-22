import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { EventEmitter } from 'node:events';
import { CrawlSchedulerService } from './crawl-scheduler.service';

const MIN = 60 * 1000;

/** Modelo de Mongo en memoria con lo mínimo que usa el scheduler. */
function fakeSiteModel(db: Map<string, any>, stream: EventEmitter) {
  const exec = (v: any) => ({
    exec: async () => v,
    lean: () => ({ exec: async () => v }),
  });
  return {
    find: () => ({
      select: () => ({
        lean: () => ({
          exec: async () => [...db.values()].filter((s) => s.active !== false),
        }),
      }),
    }),
    findById: (id: string) => ({
      select: () => ({
        lean: () => ({ exec: async () => db.get(String(id)) ?? null }),
      }),
    }),
    watch: () => Object.assign(stream, { close: () => undefined }),
    findOneAndUpdate: (filter: any, update: any) => {
      const site = db.get(String(filter._id));
      const now = Date.now();
      if (Array.isArray(update)) {
        // fin del crawling: libera lock y programa con la frecuencia vigente
        if (site)
          Object.assign(site, {
            lockedUntil: null,
            lastRunAt: new Date(now),
            nextRunAt: new Date(now + site.frequency * MIN),
            lastStatus: update[0].$set.lastStatus,
            ...('lastSnapshot' in update[0].$set
              ? { lastSnapshot: update[0].$set.lastSnapshot }
              : {}),
          });
        return exec(site ? { ...site } : null);
      }
      // reserva (claim)
      const due = !site?.nextRunAt || site.nextRunAt.getTime() <= now + 1000;
      const free = !site?.lockedUntil || site.lockedUntil.getTime() <= now;
      if (!site || site.active === false || !due || !free) return exec(null);
      site.lockedUntil = update.$set.lockedUntil;
      return exec({ ...site });
    },
  };
}

describe('CrawlSchedulerService', () => {
  let db: Map<string, any>;
  let stream: EventEmitter;
  let crawled: string[];
  let nextResult: { _id: string; status: string };
  let scheduler: CrawlSchedulerService;

  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T12:00:00Z') });
    db = new Map();
    stream = new EventEmitter();
    crawled = [];
    nextResult = { _id: 'snap', status: 'completed' };
    const crawler: any = {
      crawl: async (site: any) => (
        crawled.push(site.name),
        nextResult
      ),
    };
    scheduler = new CrawlSchedulerService(
      fakeSiteModel(db, stream) as any,
      crawler,
    );
  });

  afterEach(async () => {
    await scheduler.onApplicationShutdown();
    jest.useRealTimers();
  });

  const addSite = (
    id: string,
    frequency: number,
    nextInMin: number,
    extra: any = {},
  ) =>
    db.set(id, {
      _id: id,
      name: id,
      frequency,
      active: true,
      nextRunAt: new Date(Date.now() + nextInMin * MIN),
      lockedUntil: null,
      ...extra,
    });

  it('cada sitio corre según SU frecuencia, no en un intervalo fijo', async () => {
    addSite('A', 5, 5);
    addSite('B', 60, 60);
    await scheduler.onApplicationBootstrap();

    await jest.advanceTimersByTimeAsync(4 * MIN);
    expect(crawled).toEqual([]);

    await jest.advanceTimersByTimeAsync(1 * MIN); // minuto 5
    expect(crawled).toEqual(['A']);

    await jest.advanceTimersByTimeAsync(5 * MIN); // minuto 10
    expect(crawled).toEqual(['A', 'A']);

    await jest.advanceTimersByTimeAsync(50 * MIN); // minuto 60
    expect(crawled.filter((n) => n === 'A')).toHaveLength(12);
    expect(crawled.filter((n) => n === 'B')).toHaveLength(1);
  });

  it('alta: corre enseguida y después cada `frequency` minutos', async () => {
    await scheduler.onApplicationBootstrap();
    addSite('Nuevo', 30, 0);
    scheduler.schedule(db.get('Nuevo'));
    await jest.advanceTimersByTimeAsync(10);
    expect(crawled).toEqual(['Nuevo']);
    await jest.advanceTimersByTimeAsync(29 * MIN);
    expect(crawled).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1 * MIN);
    expect(crawled).toHaveLength(2);
  });

  it('modificación desde otro nodo (Change Stream): reprograma con la nueva frecuencia', async () => {
    addSite('A', 60, 60);
    await scheduler.onApplicationBootstrap();

    Object.assign(db.get('A'), {
      frequency: 10,
      nextRunAt: new Date(Date.now() + 10 * MIN),
    });
    stream.emit('change', {
      operationType: 'update',
      fullDocument: { ...db.get('A') },
    });

    await jest.advanceTimersByTimeAsync(10 * MIN);
    expect(crawled).toEqual(['A']);
    await jest.advanceTimersByTimeAsync(10 * MIN);
    expect(crawled).toEqual(['A', 'A']);
  });

  it('desactivar o borrar el sitio cancela su timer', async () => {
    addSite('A', 5, 5);
    addSite('B', 5, 5);
    await scheduler.onApplicationBootstrap();
    expect(scheduler.scheduledCount).toBe(2);

    db.get('A').active = false;
    stream.emit('change', {
      operationType: 'update',
      fullDocument: { ...db.get('A') },
    });
    db.delete('B');
    stream.emit('change', {
      operationType: 'delete',
      documentKey: { _id: 'B' },
    });

    expect(scheduler.scheduledCount).toBe(0);
    await jest.advanceTimersByTimeAsync(30 * MIN);
    expect(crawled).toEqual([]);
  });

  it('una revisión fallida no reemplaza a la última buena (la que usa la búsqueda)', async () => {
    addSite('A', 5, 5);
    await scheduler.onApplicationBootstrap();

    nextResult = { _id: 'buena', status: 'completed' };
    await jest.advanceTimersByTimeAsync(5 * MIN);
    expect(db.get('A')).toMatchObject({ lastSnapshot: 'buena', lastStatus: 'completed' });

    nextResult = { _id: 'caido', status: 'failed' };
    await jest.advanceTimersByTimeAsync(5 * MIN);
    expect(db.get('A')).toMatchObject({ lastSnapshot: 'buena', lastStatus: 'failed' });

    nextResult = { _id: 'nueva', status: 'completed' };
    await jest.advanceTimersByTimeAsync(5 * MIN);
    expect(db.get('A')).toMatchObject({ lastSnapshot: 'nueva', lastStatus: 'completed' });
  });

  it('si otro nodo ya lo tomó, no lo corre dos veces', async () => {
    addSite('A', 5, 0, { lockedUntil: new Date(Date.now() + 2 * MIN) });
    await scheduler.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(1 * MIN);
    expect(crawled).toEqual([]);
  });
});
