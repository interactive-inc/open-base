import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development/development"
import {
  developmentSnapshotSchema,
  type DevelopmentSnapshot,
  type DevelopmentEntity,
} from "@open-base/core/talent/development/domain/entities/development.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: developmentCatalogRevisions, target: "development" }
export class DevelopmentRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<DevelopmentSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.kind')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => developmentSnapshotSchema.parse(value),
    )
  }
  save(entity: DevelopmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) throw new Error("invalid_employee")
    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.baseRevision,
        name: entity.name,
        kind: entity.kind,
        action: entity.action,
        on: entity.on,
        expires_on: entity.expiresOn,
        evidence: entity.evidence,
        level: entity.level,
        reason: entity.reason,
      },
      name: entity.name,
      kind: entity.kind,
      status: entity.status,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }
  /** 本人の育成の記録を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の記録は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${storage.table.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}
