import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Snapshot } from '../models/snapshot.schema';
import { Site } from '../models/site.schema';
import { Document } from '../models/document.schema';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { DocumentsQueryDto } from '../dto/documents-query.dto';
import {
  AccessScope,
  canAccessOwner,
  siteFilter,
} from '../utils/access-scope.util';

/** Navegación de las "fotos" (snapshots) de un sitio y sus documentos. */
@Injectable()
export class SnapshotsService {
  constructor(
    @InjectModel(Snapshot.name) private readonly snapshotModel: Model<Snapshot>,
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
  ) {}

  async findBySite(
    siteId: string,
    scope: AccessScope,
    { page = 1, limit = 20 }: PaginationQueryDto,
  ) {
    await this.assertSiteOwned(siteId, scope);
    const filter = { site: siteId };
    const [items, total] = await Promise.all([
      this.snapshotModel
        .find(filter)
        .select('-crawlErrors')
        .sort({ startedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.snapshotModel.countDocuments(filter).exec(),
    ]);
    return { page, limit, total, items };
  }

  async findOne(id: string, scope: AccessScope) {
    const snapshot = await this.snapshotModel
      .findById(id)
      .populate('site', 'name url owner')
      .exec();
    const site = snapshot?.site as unknown as { owner?: unknown };
    if (!snapshot || !canAccessOwner(scope, site?.owner))
      throw new NotFoundException(`Snapshot ${id} no encontrado`);
    return snapshot;
  }

  async findDocuments(
    id: string,
    scope: AccessScope,
    { page = 1, limit = 20, q }: DocumentsQueryDto,
  ) {
    await this.findOne(id, scope);
    const filter: Record<string, unknown> = { snapshot: id };
    const text = q?.trim();
    if (text) {
      // Coincidencia parcial, sin distinguir mayúsculas. El texto se escapa: se busca
      // literal (no es una expresión regular del usuario, así que no hay riesgo de ReDoS).
      const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { name: pattern },
        { title: pattern },
        { description: pattern },
        { url: pattern },
        { searchText: pattern },
      ];
    }
    const [items, total] = await Promise.all([
      this.documentModel
        .find(filter)
        .sort({ _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.documentModel.countDocuments(filter).exec(),
    ]);
    return { snapshotId: id, page, limit, total, items };
  }

  private async assertSiteOwned(siteId: string, scope: AccessScope) {
    const exists = await this.siteModel
      .exists(siteFilter(scope, { _id: siteId }))
      .exec();
    if (!exists) throw new NotFoundException(`Site ${siteId} no encontrado`);
  }
}
