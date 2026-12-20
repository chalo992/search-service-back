import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Site } from '../models/site.schema';
import { Snapshot } from '../models/snapshot.schema';
import { Document } from '../models/document.schema';
import { Account } from '../models/account.schema';
import { CreateSiteDto } from '../dto/create-site.dto';
import { UpdateSiteDto } from '../dto/update-site.dto';
import { ScriptSandboxService } from './script-sandbox.service';
import { CrawlSchedulerService } from './crawl-scheduler.service';
import { CrawlerService } from './crawler.service';
import { PreviewSiteDto } from '../dto/preview-site.dto';
import { AccessScope, siteFilter } from '../utils/access-scope.util';

@Injectable()
export class SitesService {
  constructor(
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
    @InjectModel(Snapshot.name) private readonly snapshotModel: Model<Snapshot>,
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
    @InjectModel(Account.name) private readonly accountModel: Model<Account>,
    private readonly sandbox: ScriptSandboxService,
    private readonly scheduler: CrawlSchedulerService,
    private readonly crawler: CrawlerService,
  ) {}

  /** Prueba extractor/resolver contra una URL sin guardar nada. */
  async preview(dto: PreviewSiteDto) {
    this.validateScripts(dto);
    return this.crawler.preview(dto);
  }

  /** Solo admin (ver controller): crea el sitio y lo asigna al usuario elegido. */
  async create(createSiteDto: CreateSiteDto, scope: AccessScope) {
    this.validateScripts(createSiteDto);
    const owner = createSiteDto.owner ?? scope.accountId;
    await this.assertAccountExists(owner);
    const site = new this.siteModel({
      ...createSiteDto,
      owner, // el usuario al que el admin le asigna el sitio
      nextRunAt: new Date(), // primer crawling apenas se registra el sitio
    });
    const saved = await site.save();
    this.scheduler.schedule(saved); // después, cada `frequency` minutos
    return saved;
  }

  /** "Mis sitios": incluso para un admin, solo los propios (todos están en /admin/sites). */
  async findAll(scope: AccessScope) {
    return this.siteModel
      .find({ owner: scope.accountId })
      .sort({ createdAt: -1 })
      .exec();
  }

  async findOne(id: string, scope: AccessScope) {
    const site = await this.siteModel
      .findOne(siteFilter(scope, { _id: id }))
      .exec();
    if (!site) throw new NotFoundException(`Site ${id} no encontrado`);
    return site;
  }

  async update(id: string, updateSiteDto: UpdateSiteDto, scope: AccessScope) {
    const current = await this.findOne(id, scope);
    this.validateScripts(updateSiteDto);
    if (updateSiteDto.owner)
      await this.assertAccountExists(updateSiteDto.owner); // reasignar

    const changes: Record<string, unknown> = { ...updateSiteDto };
    const frequencyChanged =
      !!updateSiteDto.frequency &&
      updateSiteDto.frequency !== current.frequency;
    const reactivated =
      updateSiteDto.active === true && current.active === false;
    if (frequencyChanged || reactivated) {
      // Se reprograma con la frecuencia vigente, contando desde la última ejecución.
      // Si con la nueva frecuencia ya estaría vencido, corre ahora.
      const frequency = updateSiteDto.frequency ?? current.frequency;
      const base = current.lastRunAt?.getTime() ?? Date.now();
      changes.nextRunAt = new Date(
        Math.max(Date.now(), base + frequency * 60 * 1000),
      );
    }

    const updated = await this.siteModel
      .findOneAndUpdate(
        siteFilter(scope, { _id: id }),
        { $set: changes },
        { returnDocument: 'after' },
      )
      .exec();
    if (updated) this.scheduler.schedule(updated);
    return updated;
  }

  async remove(id: string, scope: AccessScope) {
    const result = await this.siteModel
      .findOneAndDelete(siteFilter(scope, { _id: id }))
      .exec();
    if (!result) throw new NotFoundException(`Site ${id} no encontrado`);
    this.scheduler.cancel(result._id);
    // Borra también sus snapshots y documentos
    await this.documentModel.deleteMany({ site: result._id }).exec();
    await this.snapshotModel.deleteMany({ site: result._id }).exec();
    return result;
  }

  /**
   * Pide un crawling inmediato (además de los programados). No lo ejecuta en este
   * request: adelanta nextRunAt y el scheduler (en el nodo con CRAWLER_ENABLED)
   * lo toma al instante. Después sigue con su frecuencia normal.
   */
  async requestCrawl(id: string, scope: AccessScope) {
    const site = await this.siteModel
      .findOneAndUpdate(
        siteFilter(scope, { _id: id }),
        { $set: { nextRunAt: new Date() } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!site) throw new NotFoundException(`Site ${id} no encontrado`);
    this.scheduler.schedule(site);
    return {
      siteId: site._id,
      message: 'Crawling encolado; se ejecuta en este momento',
    };
  }

  private async assertAccountExists(accountId: string) {
    const exists = await this.accountModel.exists({ _id: accountId }).exec();
    if (!exists)
      throw new BadRequestException(`La cuenta ${accountId} no existe`);
  }

  private validateScripts(dto: Partial<CreateSiteDto>) {
    if (dto.extractorScript !== undefined)
      this.sandbox.validate(dto.extractorScript, 'extractor');
    if (dto.pageResolverScript?.trim())
      this.sandbox.validate(dto.pageResolverScript, 'pageResolver');
  }
}
