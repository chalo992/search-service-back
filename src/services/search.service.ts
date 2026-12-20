import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Document } from '../models/document.schema';
import { Site } from '../models/site.schema';
import { SearchQueryDto } from '../dto/search-query.dto';

@Injectable()
export class SearchService {
  constructor(
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
  ) {}

  /**
   * Búsqueda full-text con MongoDB $text sobre los documentos de los sitios de la cuenta.
   * Por defecto solo busca en el último snapshot de cada sitio (evita duplicados entre fotos).
   */
  async search(
    ownerId: string,
    { q, page = 1, limit = 20, allSnapshots = false }: SearchQueryDto,
  ) {
    const sites = await this.siteModel
      .find({ owner: ownerId })
      .select('_id lastSnapshot')
      .lean()
      .exec();

    const scope = allSnapshots
      ? { site: { $in: sites.map((s) => s._id) } }
      : { snapshot: { $in: sites.map((s) => s.lastSnapshot).filter(Boolean) } };
    const filter = { ...scope, $text: { $search: q } };

    const [results, total] = await Promise.all([
      this.documentModel
        .find(filter, { score: { $meta: 'textScore' } })
        .sort({ score: { $meta: 'textScore' } })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('site', 'name url')
        .lean()
        .exec(),
      this.documentModel.countDocuments(filter).exec(),
    ]);

    return { query: q, page, limit, total, results };
  }
}
