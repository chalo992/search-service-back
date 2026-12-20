import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Account, Role } from '../models/account.schema';
import { Site } from '../models/site.schema';
import { Snapshot, SnapshotStatus } from '../models/snapshot.schema';
import { Document } from '../models/document.schema';
import {
  AdminAccountsQueryDto,
  AdminSitesQueryDto,
} from '../dto/admin-query.dto';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Operaciones exclusivas de administradores. */
@Injectable()
export class AdminService {
  constructor(
    @InjectModel(Account.name) private readonly accountModel: Model<Account>,
    @InjectModel(Site.name) private readonly siteModel: Model<Site>,
    @InjectModel(Snapshot.name) private readonly snapshotModel: Model<Snapshot>,
    @InjectModel(Document.name) private readonly documentModel: Model<Document>,
  ) {}

  /** Métricas globales del sistema. */
  async stats() {
    const now = new Date();
    const [
      accounts,
      admins,
      disabledAccounts,
      sites,
      activeSites,
      runningSites,
      failedSites,
      snapshots,
      documents,
    ] = await Promise.all([
      this.accountModel.countDocuments().exec(),
      this.accountModel.countDocuments({ role: Role.ADMIN }).exec(),
      this.accountModel.countDocuments({ disabled: true }).exec(),
      this.siteModel.countDocuments().exec(),
      this.siteModel.countDocuments({ active: { $ne: false } }).exec(),
      this.siteModel.countDocuments({ lockedUntil: { $gt: now } }).exec(),
      this.siteModel
        .countDocuments({ lastStatus: SnapshotStatus.FAILED })
        .exec(),
      this.snapshotModel.countDocuments().exec(),
      this.documentModel.estimatedDocumentCount().exec(),
    ]);
    return {
      accounts: {
        total: accounts,
        admins,
        users: accounts - admins,
        disabled: disabledAccounts,
      },
      sites: {
        total: sites,
        active: activeSites,
        running: runningSites,
        failed: failedSites,
      },
      snapshots,
      documents,
    };
  }

  /** Lista de cuentas con la cantidad de sitios de cada una. */
  async listAccounts({ page = 1, limit = 20, q, role }: AdminAccountsQueryDto) {
    const filter: Record<string, unknown> = {};
    if (q?.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    if (role === Role.ADMIN) filter.role = Role.ADMIN;
    if (role === Role.USER) filter.role = { $ne: Role.ADMIN }; // incluye cuentas viejas sin rol

    const [items, total] = await Promise.all([
      this.accountModel
        .find(filter)
        .select(
          'email name picture role disabled apiKeyPrefix createdAt lastSeenAt',
        )
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.accountModel.countDocuments(filter).exec(),
    ]);

    const counts = await this.siteModel
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { owner: { $in: items.map((a) => a._id) } } },
        { $group: { _id: '$owner', count: { $sum: 1 } } },
      ])
      .exec();
    const countByOwner = new Map(counts.map((c) => [String(c._id), c.count]));

    return {
      page,
      limit,
      total,
      items: items.map(({ apiKeyPrefix, ...a }) => ({
        ...a,
        role: a.role ?? Role.USER,
        disabled: !!a.disabled,
        hasApiKey: !!apiKeyPrefix,
        sitesCount: countByOwner.get(String(a._id)) ?? 0,
      })),
    };
  }

  /**
   * Habilita o deshabilita una cuenta. No se puede usar sobre uno mismo ni sobre
   * otro admin: los admins se gestionan únicamente desde la base de datos.
   */
  async setAccountDisabled(id: string, disabled: boolean, actorId: string) {
    if (id === actorId)
      throw new BadRequestException('No podés deshabilitar tu propia cuenta');
    const account = await this.accountModel.findById(id).exec();
    if (!account) throw new NotFoundException(`Cuenta ${id} no encontrada`);
    if (account.role === Role.ADMIN) {
      throw new BadRequestException(
        'Las cuentas de administrador se gestionan desde la base de datos',
      );
    }
    account.disabled = disabled;
    await account.save();
    return { id: account._id, disabled: account.disabled };
  }

  /** Todos los sitios del sistema, con su dueño. */
  async listSites({ page = 1, limit = 20, q, owner }: AdminSitesQueryDto) {
    const filter: Record<string, unknown> = {};
    if (q?.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ name: rx }, { url: rx }];
    }
    if (owner) filter.owner = owner;

    const [items, total] = await Promise.all([
      this.siteModel
        .find(filter)
        .select('-extractorScript -pageResolverScript')
        .populate('owner', 'name email picture role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.siteModel.countDocuments(filter).exec(),
    ]);
    return { page, limit, total, items };
  }
}
