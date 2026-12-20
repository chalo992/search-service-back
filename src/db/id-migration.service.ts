import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

/**
 * Corrige datos viejos: hasta esta versión, los campos que referencian a otros
 * documentos (owner, site, snapshot…) se declaraban de una forma que Mongoose 9
 * trataba como "Mixed", y algunos ids quedaron guardados como texto. Las búsquedas
 * ahora usan ObjectId, así que al arrancar se convierten esos textos a ObjectId.
 * Es idempotente: si no hay nada para convertir, no hace nada.
 */
const REFERENCE_FIELDS: Record<string, string[]> = {
  sites: ['owner', 'lastSnapshot'],
  snapshots: ['site'],
  documents: ['site', 'snapshot'],
  conversations: ['user'],
  messages: ['conversation', 'conversationUser', 'sender'],
};

@Injectable()
export class IdMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IdMigrationService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    if (process.env.MIGRATE_IDS_ON_START === 'false') return;
    try {
      let total = 0;
      for (const [collection, fields] of Object.entries(REFERENCE_FIELDS)) {
        for (const field of fields) {
          const res = await this.connection
            .collection(collection)
            .updateMany(
              { [field]: { $type: 'string', $regex: /^[0-9a-fA-F]{24}$/ } },
              [{ $set: { [field]: { $toObjectId: `$${field}` } } }],
            );
          if (res.modifiedCount) {
            this.logger.log(
              `${collection}.${field}: ${res.modifiedCount} id(s) convertidos a ObjectId`,
            );
            total += res.modifiedCount;
          }
        }
      }
      if (total)
        this.logger.log(
          `Migración de ids terminada (${total} documentos corregidos)`,
        );
    } catch (err) {
      this.logger.warn(`No se pudo migrar ids: ${(err as Error).message}`);
    }
  }
}
