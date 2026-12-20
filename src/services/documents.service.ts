import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Document } from '../models/document.schema';
import { Site } from '../models/site.schema';
import { CreateDocumentDto } from '../dto/create-document.dto';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { buildSearchText } from '../utils/search-text.util';
import {
  AccessScope,
  canAccessOwner,
  siteFilter,
} from '../utils/access-scope.util';

@Injectable()
export class DocumentsService {
  constructor(
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
  ) {}

  /** Alta manual (normalmente los documentos los crea el crawler). */
  async create(createDocumentDto: CreateDocumentDto, scope: AccessScope) {
    await this.assertSiteOwned(createDocumentDto.site, scope);
    const document = new this.documentModel({
      ...createDocumentDto,
      name: createDocumentDto.title,
      searchText: buildSearchText(createDocumentDto),
    });
    return document.save();
  }

  async findAll(
    scope: AccessScope,
    { page = 1, limit = 20 }: PaginationQueryDto,
  ) {
    const siteIds = await this.ownedSiteIds(scope.accountId);
    return this.paginate({ site: { $in: siteIds } }, page, limit, true);
  }

  async findOne(id: string, scope: AccessScope) {
    const document = await this.documentModel
      .findById(id)
      .populate('site', 'name url owner')
      .exec();
    const site = document?.site as unknown as { owner?: Types.ObjectId };
    if (!document || !canAccessOwner(scope, site?.owner))
      throw new NotFoundException(`Document ${id} no encontrado`);
    return document;
  }

  async findBySite(
    siteId: string,
    scope: AccessScope,
    { page = 1, limit = 20 }: PaginationQueryDto,
  ) {
    await this.assertSiteOwned(siteId, scope);
    return this.paginate({ site: siteId }, page, limit);
  }

  async remove(id: string, scope: AccessScope) {
    await this.findOne(id, scope);
    return this.documentModel.findByIdAndDelete(id).exec();
  }

  private async paginate(
    filter: Record<string, unknown>,
    page: number,
    limit: number,
    populateSite = false,
  ) {
    const query = this.documentModel
      .find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    if (populateSite) query.populate('site', 'name url');
    const [items, total] = await Promise.all([
      query.exec(),
      this.documentModel.countDocuments(filter).exec(),
    ]);
    return { page, limit, total, items };
  }

  private async ownedSiteIds(ownerId: string) {
    const sites = await this.siteModel
      .find({ owner: ownerId })
      .select('_id')
      .lean()
      .exec();
    return sites.map((s) => s._id);
  }

  private async assertSiteOwned(siteId: string, scope: AccessScope) {
    const exists = await this.siteModel
      .exists(siteFilter(scope, { _id: siteId }))
      .exec();
    if (!exists) throw new NotFoundException(`Site ${siteId} no encontrado`);
  }
}
